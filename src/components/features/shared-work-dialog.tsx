"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineNotice, Modal, useMutation } from "@/components/common";
import { Dialog } from "radix-ui";
import { Drawer } from "@/components/ui/drawer";
import { previousSharedWork, writeSharedWork } from "@/app/shared-work-actions";
import { defaultAnnual } from "@/lib/academic";
import { addDays } from "@/lib/domain";
import { transferDate } from "@/lib/year-transfer";
import { operationName, workItemChoice } from "@/lib/work-operation-items";
import {
  sharedWorkFields,
  workSignature,
  workDepartmentOptions,
  defaultWorkDepartment,
  type WorkCommand,
  type WorkItem,
} from "@/lib/shared-work";
import type { Context } from "@/lib/models";
import { ResourceLinkEditor, ResourceLinks } from "./resource-links";
import { useEditGuard } from "@/lib/device-session";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { WorkBatch } from "./work-batch";

export type WorkPanel =
  | { kind: "form"; item: WorkItem; version?: number }
  | { kind: "delete"; item: WorkItem; version: number }
  | { kind: "batch" | "previous" | "settings" };
export function blankWork(
  date: string,
  department: string,
  kind: WorkItem["kind"] = "업무",
  name?: string,
): WorkItem {
  return { id: "", date, department, kind, text: "", operationName: name };
}

export function SharedWorkDialog({
  context: c,
  panel,
  onBatch,
  date,
  close,
}: {
  context: Context;
  panel: WorkPanel;
  onBatch?:()=>void;
  date: string;
  close: () => void;
}) {
  const work = c.sharedWork!,
    year = c.year!;
  const start = year.year + "-03-01",
    end = addDays(year.year + 1 + "-03-01", -1);
  const plan = useMemo(
    () => ({ ...defaultAnnual(), ...sharedWorkFields(work), departments:workDepartmentOptions(work.departments,c.operations?.directory) }),
    [work,c.operations?.directory],
  );
  const ownDepartment=defaultWorkDepartment(c.userId,c.operations?.directory);
  const [item, setItem] = useState<WorkItem>(() =>
    panel.kind === "form" ? panel.item : blankWork(date, ownDepartment),
  );
  const [version, setVersion] = useState(() =>
    panel.kind === "form"
      ? panel.version
      : panel.kind === "settings"
        ? work.version
        : undefined,
  );
  const [departments, setDepartments] = useState(work.departments.join("\n"));
  const [operations, setOperations] = useState(work.operations.join("\n"));
  const [previous, setPrevious] = useState<WorkItem[] | null>(null);
  const [selection, setSelection] = useState<number[]>([]);
  const formId = useId();
  const [batchDirty, setBatchDirty] = useState(false);
  const [error, setError] = useState("");
  const m = useMutation();
  const request = useRef<{
    signature: string;
    key: string;
    command: WorkCommand;
  } | null>(null);
  function submit(input: WorkCommand) {
    if (m.isInFlight()) return;
    setError("");
    const signature = JSON.stringify(input);
    if (request.current?.signature !== signature) {
      const command =
        input.op === "create" || input.op === "batch"
          ? {
              ...input,
              items: input.items.map((row) => ({
                ...row,
                id: crypto.randomUUID(),
              })),
            }
          : input;
      request.current = { signature, key: crypto.randomUUID(), command };
    }
    const pending = request.current;
    m.execute(
      () =>
        writeSharedWork(c.workspace.id, year.id, pending.key, pending.command),
      close,
    );
  }
  const signatures = new Map(
    plan.business.map((row) => [workSignature(row), row]),
  );
  const existing = work.entries.find((entry) => entry.item.id === item.id);
  function priorState(row: WorkItem) {
    const shifted = { ...row, date: transferDate(row.date, 1) };
    const match = signatures.get(workSignature(shifted));
    const name = operationName(row);
    const reason = !plan.departments.includes(row.department)
      ? "현재 부서 없음"
      : name && !work.operations.includes(name)
        ? "비활성 운영 항목"
        : match
          ? JSON.stringify(match.resources ?? []) ===
            JSON.stringify(row.resources ?? [])
            ? "이미 등록됨"
            : "이미 등록됨 · 자료 링크 다름"
          : "";
    return { shifted, reason };
  }
  const title =
    panel.kind === "form"
      ? version
        ? "업무 일정 수정"
        : "업무 일정 등록"
      : panel.kind === "delete"
        ? "업무 일정 삭제"
        : panel.kind === "batch"
          ? "업무 일정 일괄 입력"
          : panel.kind === "previous"
            ? "전년도 자료 불러오기"
            : "업무 계획 설정";
  useEditGuard("work-batch",batchDirty||m.pending);
  if(panel.kind==="batch")return <section className="work-batch-page">
    <InlineNotice mutation={m}/>
    {error&&<p role="alert">{error}</p>}
        <WorkBatch
          plan={plan}
          onBack={async()=>{if(!batchDirty||await confirmDialog("저장하지 않은 일괄 입력을 버릴까요?"))close();}}
          defaultDepartment={ownDepartment}
          date={date}
          start={start}
          end={end}
          disabled={m.pending}
          onDraftChange={setBatchDirty}
          onRegister={(items) => submit({ op: "batch", items })}
        />
  </section>;
  return (
    <SharedWorkOverlay
      kind={panel.kind}
      footer={panel.kind === "form" ? <>
        <Dialog.Close asChild><Button type="button" variant="ghost" disabled={m.pending}>취소</Button></Dialog.Close>
          <Button type="submit" form={formId}
            disabled={
              m.pending ||
              !item.text.trim() || !item.department ||
              (!!version && existing?.version !== version)
            }
          >
            저장
          </Button>
      </> : undefined}
      headerAction={panel.kind==="form"&&!version&&onBatch&&<Button type="button" disabled={m.pending} onClick={async()=>{
        if(JSON.stringify(item)===JSON.stringify(panel.item)||await confirmDialog("개별 입력을 버리고 일괄 등록으로 이동할까요?"))onBatch();
      }}>일괄 등록</Button>}
      closeBlocked={m.pending}
      title={title}
      onOpenChange={(open) => {
        if (!open && !m.isInFlight()) close();
      }}
    >
      <InlineNotice mutation={m} />
      {error && <p role="alert">{error}</p>}
      {m.notice.error && (
        <Button type="button" variant="outline" onClick={m.refresh}>
          최신 자료 확인
        </Button>
      )}
      {panel.kind === "form" && (
        <form
          id={formId} className="annual-form-grid"
          onSubmit={(ev) => {
            ev.preventDefault();
            submit(
              version
                ? { op: "edit", id: item.id, version, items: [item] }
                : { op: "create", items: [item] },
            );
          }}
        >
          {version && existing && existing.version !== version && (
            <section className="annual-wide" role="alert">
              <p>
                이 일정이 변경되었습니다. 현재 저장본 · {existing.item.date} ·{" "}
                {existing.item.department} · {existing.item.text}
              </p>
              {existing.deleted ? (
                <p>삭제된 일정입니다.</p>
              ) : (
                <>
                  <details>
                    <summary>최신 입력 전체 보기</summary>
                    <p>
                      {[
                        workItemChoice(existing.item),
                        existing.item.time,
                        existing.item.location,
                        existing.item.participants,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <ResourceLinks value={existing.item.resources} />
                  </details>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={m.pending}
                    onClick={() => setVersion(existing.version)}
                  >
                    내 입력을 유지하고 최신 버전에 적용 준비
                  </Button>
                </>
              )}
            </section>
          )}
          <label>
            업무 날짜
            <input
              required
              disabled={m.pending}
              type="date"
              min={start}
              max={end}
              value={item.date}
              onChange={(e) => setItem({ ...item, date: e.target.value })}
            />
          </label>
          <div className="form-two">
          <label>
            부서
            <select
              required
              disabled={m.pending||!!version&&!!existing&&existing.owner!==c.userId&&c.role!=="admin"}
              value={item.department}
              onChange={(e) => setItem({ ...item, department: e.target.value })}
            >
              <option value="">부서 선택</option>
              {[...new Set([...plan.departments, item.department])].filter(Boolean).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            업무 구분
            <select
              disabled={m.pending}
              value={workItemChoice(item)}
              onChange={(e) => {
                const v = e.target.value,
                  name = v.startsWith("operation:") ? v.slice(10) : undefined;
                setItem({
                  ...item,
                  kind: name
                    ? name === "당직"
                      ? "당직"
                      : "운영업무"
                    : (v as WorkItem["kind"]),
                  operationName: name === "당직" ? undefined : name,
                });
              }}
            >
              {["업무", "출장"].map((v) => (
                <option key={v}>{v}</option>
              ))}
              {[
                ...new Set([
                  ...work.operations,
                  ...(operationName(item) ? [operationName(item)!] : []),
                ]),
              ].map((name) => (
                <option key={name} value={"operation:" + name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          </div>
          {(
            [
              ["time", "시간"],
              ["location", "장소"],
              ["participants", "대상·참석자"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                maxLength={120}
                disabled={m.pending}
                value={item[key] ?? ""}
                onChange={(e) => setItem({ ...item, [key]: e.target.value })}
              />
            </label>
          ))}
          <label className="annual-wide">
            업무 내용
            <textarea
              required
              maxLength={2000}
              disabled={m.pending}
              rows={4}
              value={item.text}
              onChange={(e) => setItem({ ...item, text: e.target.value })}
            />
          </label>
          <ResourceLinkEditor
            value={item.resources ?? []}
            onChange={(resources) => setItem({ ...item, resources })}
            disabled={m.pending}
          />

        </form>
      )}
      {panel.kind === "delete" && (
        <div>
          <p>
            {panel.item.date} · {panel.item.text}
          </p>
          <p>연결된 할 일과 완료 기록은 보존됩니다.</p>
          <Button
            disabled={m.pending}
            onClick={() =>
              submit({
                op: "delete",
                id: panel.item.id,
                version: panel.version,
              })
            }
          >
            삭제 확인
          </Button>
        </div>
      )}
      {panel.kind === "previous" && (
        <div className="form-stack">
          {previous === null ? (
            <Button
              disabled={m.pending}
              onClick={() =>
                m.execute(
                  () => previousSharedWork(c.workspace.id, year.year),
                  setPrevious,
                  "전년도 공유 일정을 불러왔습니다.",
                )
              }
            >
              {year.year - 1}학년도 공유 일정 조회
            </Button>
          ) : (
            <>
              <p>
                선택한 일정을 새 ID로 등록합니다. 현재 부서·운영 항목에 맞지
                않는 행은 제외합니다.
              </p>
              {!previous.length && <p>전년도에 공유된 일정이 없습니다.</p>}
              <div className="operations-scroll">
                {previous.map((row, index) => {
                  const { shifted, reason } = priorState(row);
                  return (
                    <div key={row.id + ":" + index}>
                      <label>
                        <input
                          type="checkbox"
                          checked={selection.includes(index)}
                          disabled={!!reason || m.pending}
                          onChange={(e) =>
                            setSelection((old) =>
                              e.target.checked
                                ? [...old, index]
                                : old.filter((i) => i !== index),
                            )
                          }
                        />
                        {shifted.date} · {row.department} · {row.text}{" "}
                        {reason && " · " + reason}
                      </label>
                      <ResourceLinks value={row.resources} compact />
                    </div>
                  );
                })}
              </div>
              <Button
                disabled={!selection.length || m.pending}
                onClick={() => {
                  const rows = previous
                    .filter((_, index) => selection.includes(index))
                    .map(priorState);
                  if (rows.some((r) => r.reason)) {
                    setError(
                      "현재 등록할 수 없는 행이 있습니다. 선택을 해제하세요.",
                    );
                    return;
                  }
                  const seen = new Set<string>();
                  const items = rows.map((r) => r.shifted);
                  if (
                    items.some((row) => {
                      const key = workSignature(row);
                      if (seen.has(key)) return true;
                      seen.add(key);
                      return false;
                    })
                  ) {
                    setError("선택한 자료 안에 중복 일정이 있습니다.");
                    return;
                  }
                  if (items.length > 300) {
                    setError("한 번에 300건까지 선택하세요.");
                    return;
                  }
                  submit({ op: "batch", items });
                }}
              >
                선택 {selection.length}건 일정 등록
              </Button>
            </>
          )}
        </div>
      )}
      {panel.kind === "settings" && (
        <form
          className="form-stack"
          onSubmit={(ev) => {
            ev.preventDefault();
            const lines = (s: string) =>
              s
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean);
            submit({
              op: "settings",
              version: version!,
              departments: lines(departments),
              operations: lines(operations),
            });
          }}
        >
          <label>
            부서 목록 (한 줄에 하나)
            <textarea
              rows={6}
              disabled={m.pending}
              required
              value={departments}
              onChange={(e) => setDepartments(e.target.value)}
            />
          </label>
          <label>
            학교 운영 항목 (한 줄에 하나)
            <textarea
              rows={5}
              disabled={m.pending}
              value={operations}
              onChange={(e) => setOperations(e.target.value)}
            />
          </label>
          <p>
            목록에서 뺀 이름의 기존 기록은 보존됩니다. 출장은 항상 제공됩니다.
          </p>
          {version !== work.version && (
            <p role="alert">
              현재 설정 · {work.departments.join(", ")} /{" "}
              {work.operations.join(", ")}{" "}
              <Button type="button" disabled={m.pending} onClick={() => setVersion(work.version)}>
                최신 설정 확인 후 내 입력 유지
              </Button>
            </p>
          )}
          <Button disabled={m.pending || version !== work.version}>
            설정 저장
          </Button>
        </form>
      )}
    </SharedWorkOverlay>
  );
}

function SharedWorkOverlay({
  kind,
  footer,
  headerAction,
  closeBlocked,
  title,
  onOpenChange,
  children,
}: {
  kind: Exclude<WorkPanel["kind"], "batch">;
  footer?: React.ReactNode;
  headerAction?: React.ReactNode;
  closeBlocked?: boolean;
  title: string;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  if (kind === "delete") {
    return (
      <Modal
        open
        closeBlocked={closeBlocked}
        title={title}
        onOpenChange={onOpenChange}
      >
        {children}
      </Modal>
    );
  }
  return (
    <Drawer
      open
      size={kind === "previous" ? "lg" : "md"}
      footer={footer}
      headerAction={headerAction}
      closeBlocked={closeBlocked}
      title={title}
      onOpenChange={onOpenChange}
    >
      {children}
    </Drawer>
  );
}
