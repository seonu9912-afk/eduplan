"use client";
import { useMemo, useState } from "react";
import { z } from "zod";
import { editRoster } from "@/app/operations-actions";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Modal, Notice } from "@/components/common";
import { fixedSheet, type DynamicTable, type TableRow } from "@/lib/dynamic-table";
import type { Row } from "@/lib/models";
import { type StaffAppointment } from "@/lib/staffing";
import { toast } from "@/lib/toast-store";

const statuses = ["근무", "휴직", "파견", "배치 예정", "전출", "퇴직", "계약 종료"];
const removalStatuses = ["전출", "퇴직", "계약 종료", "휴직", "파견"] as const;
const employment = ["정규", "기간제", "시간강사", "순회", "미정"];
const derived = {
  account: ({ cells }: DynamicTable["rows"][number]) =>
    cells.linked ? "연결 완료" : cells.email ? "미연결" : "미등록",
};

function todayIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

function buildSubjectLabelMaps(subjects: readonly Row<"subjects">[]) {
  const counts = new Map<string, number>();
  for (const s of subjects) {
    counts.set(s.name, (counts.get(s.name) ?? 0) + 1);
  }
  const labelToId = new Map<string, string>();
  const idToLabel = new Map<string, string>();
  for (const s of subjects) {
    const label = (counts.get(s.name) ?? 0) > 1 ? `${s.name} · ${s.id.slice(0, 6)}` : s.name;
    labelToId.set(label, s.id);
    idToLabel.set(s.id, label);
  }
  return { labelToId, idToLabel, choices: [...labelToId.keys()] };
}

function sameIds(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function RosterSheet({
  workspaceId,
  yearId,
  userId,
  staff,
  subjects = [],
  onImportPrevious,
  onDirty,
  onSaved,
}: {
  workspaceId: string;
  yearId: string;
  userId?: string;
  staff: StaffAppointment[];
  subjects?: readonly Row<"subjects">[];
  onImportPrevious?: () => void;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const [data, setData] = useState<{
    table: DynamicTable;
    source: StaffAppointment[];
    emails: Record<string, string>;
  }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [removalModal, setRemovalModal] = useState<{
    persisted: StaffAppointment[];
    freshRows: TableRow[];
    removeFresh: () => void;
    nextStatus: (typeof removalStatuses)[number];
    effectiveDate: string;
  } | null>(null);

  const subjectMaps = useMemo(() => buildSubjectLabelMaps(subjects), [subjects]);
  const close = () => {
    setData(undefined);
    onDirty(false);
    setError("");
    setRemovalModal(null);
  };

  async function run() {
    setPending(true);
    setError("");
    try {
      const existingNames = new Set(staff.map((s) => s.display_name.trim()));
      const newNames: string[] = [];
      const homonyms: string[] = [];

      const entries = data
        ? data.table.rows.flatMap(({ id, cells }, index) => {
            const old = data.source.find((row) => row.id === id);
            const name = String(cells.name ?? "").trim();
            const email = String(cells.email ?? "").trim();
            const status = String(
              (Array.isArray(cells.status) && cells.status[0]) || "근무",
            ).replace(/^근무$/, "재직");
            const kind = String(
              (Array.isArray(cells.employment) && cells.employment[0]) || "미정",
            );

            const rawSubjects = Array.isArray(cells.subjects)
              ? cells.subjects.map((v) => String(v).trim()).filter(Boolean)
              : [];
            const subjectIds: string[] = [];
            for (const label of rawSubjects) {
              const sid = subjectMaps.labelToId.get(label);
              if (!sid) throw Error(`${index + 1}행 담당 교과 ‘${label}’을(를) 찾을 수 없습니다.`);
              if (!subjectIds.includes(sid)) subjectIds.push(sid);
            }

            const rawPrimary = Array.isArray(cells.primarySubject)
              ? String(cells.primarySubject[0] ?? "").trim()
              : "";
            let primarySubjectId: string | null = null;
            if (rawPrimary) {
              const sid = subjectMaps.labelToId.get(rawPrimary);
              if (!sid) throw Error(`${index + 1}행 주 담당 과목 ‘${rawPrimary}’을(를) 찾을 수 없습니다.`);
              primarySubjectId = sid;
            }
            if (primarySubjectId && !subjectIds.includes(primarySubjectId)) {
              throw Error(
                `${index + 1}행(${name || "미입력"})의 주 담당 과목이 담당 교과에 포함되어 있지 않습니다. 담당 교과에 추가하거나 주 담당 과목을 다시 선택하세요.`,
              );
            }

            if (
              !old &&
              !name &&
              !email &&
              !cells.status &&
              !cells.employment &&
              !subjectIds.length &&
              !primarySubjectId
            ) {
              return [];
            }
            if (!name || (email && !z.email().safeParse(email).success)) {
              throw Error(`${index + 1}행 성명과 이메일을 확인하세요.`);
            }
            if (!old) {
              newNames.push(name);
              if (existingNames.has(name)) homonyms.push(name);
            }

            const unchanged =
              old &&
              old.display_name === name &&
              old.status === status &&
              old.employment === kind &&
              (data.emails[id] ?? "") === email &&
              sameIds(old.subject_ids, subjectIds) &&
              (old.primary_subject_id ?? null) === primarySubjectId;
            if (unchanged) return [];

            return [
              {
                id: old?.id ?? null,
                version: old?.version ?? 0,
                email,
                staff: {
                  ...(old
                    ? {
                        teacher_id: old.teacher_id,
                        user_id: old.user_id,
                        department: old.department,
                        is_department_head: old.is_department_head,
                        duties: old.duties,
                        homeroom_class_id: old.homeroom_class_id,
                        target_hours: old.target_hours,
                        reduction_hours: old.reduction_hours,
                      }
                    : {
                        user_id: null,
                        department: "",
                        duties: "",
                        homeroom_class_id: null,
                        target_hours: 18,
                        reduction_hours: 0,
                      }),
                  display_name: name,
                  status,
                  employment: kind,
                  subject_ids: subjectIds,
                  primary_subject_id: primarySubjectId,
                },
              },
            ];
          })
        : null;

      if (entries && !entries.length) {
        close();
        return;
      }
      if (entries) {
        const notes = [
          `명부 ${entries.length}건을 즉시 적용합니다. 기존 교원 ID·계정 연결·임용 이력은 보존됩니다.`,
          newNames.length ? `신규 인원 ${newNames.length}명: ${newNames.slice(0, 6).join(", ")}${newNames.length > 6 ? " 외" : ""}` : "",
          homonyms.length ? `동명이인 확인 필요: ${[...new Set(homonyms)].join(", ")} (별도 신규 인원으로 등록됩니다)` : "",
          "전출·퇴직·계약 종료 처리 시 연결용 이메일만 정리됩니다.",
        ]
          .filter(Boolean)
          .join("\n");
        const ok = await confirmDialog({
          title: "교직원 명부 일괄 반영",
          description: notes,
          confirmLabel: "일괄 반영",
        });
        if (!ok) return;
      }

      const res = await editRoster({ workspaceId, yearId, entries });
      if (!res.ok) throw Error(res.error);
      if (data) {
        toast.success(`교직원 명부 ${entries?.length ?? 0}건을 반영했습니다.`);
        close();
        onSaved();
        return;
      }

      const emails = z.record(z.string(), z.string()).parse(res.data);
      const columns = [
        { id: "name", name: "성명", width: 110 },
        ...(subjectMaps.choices.length
          ? [
              {
                id: "subjects",
                name: "담당 교과",
                type: "select",
                width: 170,
                options: { multiple: true, choices: subjectMaps.choices },
              },
              {
                id: "primarySubject",
                name: "주 담당 과목",
                type: "select",
                width: 130,
                options: { choices: subjectMaps.choices },
              },
            ]
          : []),
        {
          id: "employment",
          name: "임용·고용 형태",
          type: "select",
          width: 120,
          options: { choices: employment },
        },
        {
          id: "status",
          name: "근무 상태",
          type: "select",
          width: 110,
          options: { choices: statuses },
        },
        { id: "email", name: "이메일", width: 220 },
        { id: "account", name: "계정 상태", width: 100 },
      ];
      setData({
        source: staff,
        emails,
        table: fixedSheet(
          columns,
          staff.map((p) => ({
            id: p.id,
            cells: {
              name: p.display_name,
              subjects: p.subject_ids
                .map((sid) => subjectMaps.idToLabel.get(sid))
                .filter((label): label is string => Boolean(label)),
              primarySubject:
                p.primary_subject_id && subjectMaps.idToLabel.has(p.primary_subject_id)
                  ? [subjectMaps.idToLabel.get(p.primary_subject_id)!]
                  : [],
              status: [p.status === "재직" ? "근무" : p.status],
              employment: [p.employment],
              email: emails[p.id] ?? "",
              linked: !!p.user_id,
            },
          })),
          derived,
        ),
      });
      onDirty(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다. 입력을 유지합니다.");
    } finally {
      setPending(false);
    }
  }

  const addresses =
    data?.table.rows
      .filter((r) => r.cells.account === "미연결" && z.email().safeParse(r.cells.email).success)
      .map((r) => String(r.cells.email)) ?? [];
  const invitation =
    "에듀플랜에서 이 이메일로 가입하고 이메일 인증 후 소속 학교를 확인해 주세요.";

  function applyPersistedRemovalChoice() {
    if (!removalModal || !data) return;
    const targetIds = new Set(removalModal.persisted.map((p) => p.id));
    const freshIds = new Set(removalModal.freshRows.map((r) => r.id));
    const nextTable: DynamicTable = {
      ...data.table,
      rows: data.table.rows
        .filter((r) => !freshIds.has(r.id))
        .map((r) =>
          targetIds.has(r.id)
            ? { ...r, cells: { ...r.cells, status: [removalModal.nextStatus] } }
            : r,
        ),
    };
    setData({ ...data, table: nextTable });
    toast.info(
      `선택한 기존 교원 ${removalModal.persisted.length}명의 근무 상태를 ‘${removalModal.nextStatus}’(적용일 ${removalModal.effectiveDate})으로 표시했습니다. ‘일괄 반영’을 눌러 저장하세요.`,
    );
    setRemovalModal(null);
  }

  return (
    <>
      {error && <Notice message={error} error />}
      {data ? (
        <DynamicTableEditor
          table={data.table}
          userId={userId}
          calculated={derived}
          mode={pending ? "read" : "write"}
          frameless
          allowRows
          allowArchive={false}
          allowFormatting={false}
          extraToolbar={
            <>
              {onImportPrevious && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={onImportPrevious}
                >
                  이전 학년도 자료 가져오기
                </Button>
              )}
              {addresses.length > 0 && (
                <>
                  <Button asChild size="sm" variant="ghost">
                    <a
                      href={
                        "mailto:?bcc=" +
                        encodeURIComponent([...new Set(addresses)].join(",")) +
                        "&subject=" +
                        encodeURIComponent("에듀플랜 학교 초대") +
                        "&body=" +
                        encodeURIComponent(invitation)
                      }
                    >
                      초대 메일 작성
                    </a>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(invitation)
                        .then(() => toast.success("초대 안내 문구를 복사했습니다."))
                        .catch(() => setError(invitation))
                    }
                  >
                    초대 내용 복사
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={async () => {
                  if (await confirmDialog("명부 편집을 취소할까요?")) close();
                }}
              >
                취소
              </Button>
              <Button type="button" size="sm" disabled={pending} onClick={() => void run()}>
                일괄 반영
              </Button>
            </>
          }
          onDeleteRows={async (rows, remove) => {
            const persisted = rows
              .map((row) => data.source.find((s) => s.id === row.id))
              .filter((s): s is StaffAppointment => Boolean(s));
            const freshRows = rows.filter((row) => !data.source.some((s) => s.id === row.id));
            if (persisted.length > 0) {
              setRemovalModal({
                persisted,
                freshRows,
                removeFresh: remove,
                nextStatus: "전출",
                effectiveDate: todayIso(),
              });
              return;
            }
            if (await confirmDialog(`새로 추가한 명부 행 ${rows.length}건을 삭제할까요?`)) {
              setError("");
              remove();
            }
          }}
          onChange={(table) => setData({ ...data, table })}
        />
      ) : (
        <div className="heading-actions">
          <Button variant="outline" disabled={pending} onClick={() => void run()}>
            명부 일괄 편집
          </Button>
        </div>
      )}

      <Modal
        open={!!removalModal}
        onOpenChange={(open) => {
          if (!open) setRemovalModal(null);
        }}
        title="기존 교원 명부 제외·상태 변경 확인"
        description="이미 등록된 교원은 행 삭제로 기록을 지우지 않고 상태 변경 또는 해당 학년도 편성 제외로 처리합니다. 교원 인적 기록·계정 연결·지난 수업 배당 이력은 보존됩니다."
      >
        {removalModal && (
          <div className="ep-closing-review">
            <div className="ep-closing-group">
              <strong className="ep-closing-group-title">
                대상 교원 ({removalModal.persisted.length}명)
              </strong>
              <ul className="ep-closing-list">
                {removalModal.persisted.map((person) => (
                  <li key={person.id} className="ep-closing-item">
                    <span>
                      {person.display_name} ({person.employment} · 현재 {person.status})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="form-two">
              <label>
                변경할 근무 상태 (편성 제외 포함)
                <select
                  value={removalModal.nextStatus}
                  onChange={(e) =>
                    setRemovalModal({
                      ...removalModal,
                      nextStatus: e.target.value as (typeof removalStatuses)[number],
                    })
                  }
                >
                  {removalStatuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                적용일
                <input
                  type="date"
                  value={removalModal.effectiveDate}
                  onChange={(e) =>
                    setRemovalModal({ ...removalModal, effectiveDate: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="ep-closing-footer">
              <Button size="sm" variant="ghost" onClick={() => setRemovalModal(null)}>
                취소
              </Button>
              <Button size="sm" onClick={applyPersistedRemovalChoice}>
                상태 변경 반영
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
