"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Disclosure } from "@/components/ui/disclosure";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {
  Empty,
  InlineNotice,
  Notice,
  SaveStatus,
  useMutation,
} from "@/components/common";
import { canPlan } from "@/lib/planning-completion";
import {
  calendarPublicationInfo,
  formatCalendarModified,
} from "@/lib/school-publications";
import {
  describeDateRule,
  mergeAnnualPlans,
  sameAnnualValue,
} from "@/lib/academic-revisions";
import {
  annualSchema,
  defaultAnnual,
  planningAreas as areas,
  type AnnualPlan,
} from "@/lib/academic";
import { monthRange } from "@/lib/domain";
import { sharedWorkFields } from "@/lib/shared-work";
import { saveAnnual } from "@/app/actions";
import { downloadBlob, importLegacyEvents } from "@/lib/academic-files";
import type { Context } from "@/lib/models";

function Input({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="annual-field">
      {label}
      <input {...props} />
    </label>
  );
}

function Select({
  label,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="annual-field">
      {label}
      <select {...props}>{children}</select>
    </label>
  );
}

function fillActivityForm(
  form: HTMLFormElement | null,
  values: Record<string, unknown>,
) {
  if (!form) return;
  for (const [name, value] of Object.entries(values)) {
    const field = form.elements.namedItem(name);
    if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
      field.value = String(value);
  }
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function AnnualAcademic({
  context: c,
  onDirtyChange,
  onBusyChange,
}: {
  context: Context;
  today?: string;
  onDirtyChange: (v: boolean) => void;
  settingsOnly?: boolean;
  dataOnly?: boolean;
  onBusyChange?: (v: boolean) => void;
}) {
  const [plan, setPlan] = useState<AnnualPlan>(() =>
    c.annual ? annualSchema.parse(c.annual.document) : defaultAnnual(),
  );
  const exportPlan = useMemo(
    () => (c.sharedWork ? { ...plan, ...sharedWorkFields(c.sharedWork) } : plan),
    [plan, c.sharedWork],
  );
  const [savedPlan, setSavedPlan] = useState(plan);
  const publication = calendarPublicationInfo(c.schoolPublications);
  const lastModified = formatCalendarModified(
    publication.lastModified ?? c.annual?.updated_at,
  );
  const [version, setVersion] = useState(c.annual?.version ?? 0);
  const [dirty, setDirty] = useState(false);
  const [choices, setChoices] = useState<{
    version: number;
    items: Record<string, "draft" | "stored">;
  }>({
    version: 0,
    items: {},
  });
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<AnnualPlan | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const m = useMutation();
  useEffect(() => {
    onBusyChange?.(m.pending);
  }, [m.pending, onBusyChange]);

  const serverVersion = c.annual?.version ?? 0;
  const needsSync = serverVersion > version;
  const stored = useMemo(
    () => (c.annual ? annualSchema.parse(c.annual.document) : defaultAnnual()),
    [c.annual],
  );
  const activeChoices =
    choices.version === serverVersion ? choices.items : undefined;
  const reconciliation = useMemo(
    () =>
      needsSync && dirty && !m.pending
        ? mergeAnnualPlans(savedPlan, plan, stored, activeChoices)
        : null,
    [needsSync, dirty, m.pending, savedPlan, plan, stored, activeChoices],
  );
  if (needsSync && !dirty && !m.pending) {
    setPlan(stored);
    setSavedPlan(stored);
    setVersion(serverVersion);
  }

  const editRevision = useRef(0);
  const allocationForm = useRef<HTMLFormElement>(null);
  const editable = canPlan(c, "calendar");
  const year = c.year?.year ?? 2026;
  const start = `${year}-03-01`;
  const end = monthRange(`${year + 1}-02`).end;

  const update = (next: AnnualPlan | ((current: AnnualPlan) => AnnualPlan)) => {
    editRevision.current++;
    setPlan(next);
    setDirty(true);
    onDirtyChange(true);
  };

  if (!c.year) {
    return (
      <Empty
        title="학년도를 먼저 설정해 주세요"
        description="작업공간 설정에서 학년도와 학급을 만든 뒤 연간 기본안을 편성합니다."
      />
    );
  }

  const history = (c.annual?.history ?? []) as unknown as {
    version: number;
    at: string;
    actorId?: string;
    document: AnnualPlan;
  }[];
  const earlier = history.find((entry) => entry.version === historyVersion);
  const earlierPlan = earlier && annualSchema.safeParse(earlier.document);
  const previousPlan = earlierPlan?.success ? earlierPlan.data : undefined;
  const changedDates = previousPlan
    ? [...new Set([...Object.keys(previousPlan.days), ...Object.keys(savedPlan.days)])]
        .sort()
        .filter((date) => !sameAnnualValue(previousPlan.days[date], savedPlan.days[date]))
    : [];

  return (
    <>
      <div className="page-heading">
        <div className="heading-actions">
          {editable && (
            <Button
              disabled={m.pending || needsSync || (!dirty && version > 0)}
              onClick={() => {
                const revision = editRevision.current;
                m.execute(
                  () =>
                    saveAnnual({
                      workspaceId: c.workspace.id,
                      yearId: c.year!.id,
                      version,
                      document: plan,
                    }),
                  (v) => {
                    setVersion(v);
                    setSavedPlan(plan);
                    if (revision === editRevision.current) {
                      setDirty(false);
                      onDirtyChange(false);
                      setMessage("");
                    }
                  },
                  "연간 계획을 저장했습니다.",
                );
              }}
            >
              {m.pending ? "저장 중…" : "설정 저장"}
            </Button>
          )}
        </div>
      </div>
      <div className="annual-status no-print">
        <SaveStatus
          state={
            m.pending
              ? "saving"
              : needsSync
                ? "conflict"
                : m.notice.error
                  ? "error"
                  : dirty
                    ? "dirty"
                    : version
                      ? "saved"
                      : "draft"
          }
        >
          {m.pending
            ? "저장 중…"
            : needsSync
              ? "충돌 · 최신 저장본 확인 필요"
              : m.notice.error
                ? "저장 실패 · 입력 내용 유지"
                : dirty
                  ? "저장하지 않은 변경사항이 있습니다."
                  : version
                    ? lastModified
                      ? `최종 수정 ${lastModified}`
                      : "저장 완료"
                    : "수업·창체에서 요일별 운영 교시를 설정해 주세요."}
        </SaveStatus>
      </div>
      <InlineNotice mutation={m} />
      <Notice message={message} />
      {reconciliation && (
        <section
          className="panel annual-section no-print"
          aria-label="다른 사용자의 변경 확인"
        >
          <h2>다른 사용자가 연간 계획을 저장했습니다</h2>
          {reconciliation.conflicts.length === 0 && (
            <p>
              서로 다른 항목을 수정했습니다. 최신 저장본에 현재 편집을 합칠 수
              있습니다.
            </p>
          )}
          {reconciliation.conflicts.map(({ key, label, draft, stored }) => {
            const describe = (value: unknown) =>
              key.startsWith("days:")
                ? describeDateRule(value as AnnualPlan["days"][string] | undefined)
                : value === undefined
                  ? "항목 없음"
                  : JSON.stringify(value, null, 2);
            return (
              <fieldset key={key} className="annual-conflict">
                <legend>{label}</legend>
                <div className="annual-form-grid">
                  {(
                    [
                      ["stored", "서버 기록", stored],
                      ["draft", "내 편집", draft],
                    ] as const
                  ).map(([value, text, entry]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name={key}
                        checked={activeChoices?.[key] === value}
                        onChange={() =>
                          setChoices({
                            version: serverVersion,
                            items: { ...activeChoices, [key]: value },
                          })
                        }
                      />
                      {text}
                      <pre>{describe(entry)}</pre>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
          <Button
            disabled={reconciliation.conflicts.some(({ key }) => !activeChoices?.[key])}
            onClick={() => {
              const parsed = annualSchema.safeParse(reconciliation.plan);
              if (!parsed.success) {
                setMessage("두 편집을 합친 뒤 교시와 입력값을 다시 확인해 주세요.");
                return;
              }
              const changed = !sameAnnualValue(parsed.data, stored);
              setSavedPlan(stored);
              setPlan(parsed.data);
              setVersion(serverVersion);
              setDirty(changed);
              onDirtyChange(changed);
              setMessage(
                changed
                  ? "최신 저장본과 편집을 합쳤습니다. 연간 계획을 저장해 주세요."
                  : "최신 저장본을 불러왔습니다.",
              );
            }}
          >
            최신 저장본과 합치기
          </Button>
        </section>
      )}
      <Disclosure className="panel annual-section" label="기존 교시 배정 관리">
        <h2>행사 교시 배정</h2>
        <p>
          학년별로 다른 활동 영역을 배정할 수 있습니다. 등록된 행사의 날짜별·교시별
          편성은 교육활동 편성 화면에서 관리합니다.
        </p>
        <ul>
          {plan.allocations.map((a) => (
            <li key={a.id}>
              {a.date} {a.start}~{a.end}교시 · {a.title} ·{" "}
              {Object.entries(a.areas)
                .map(([g, area]) => {
                  const classNumber = c.classes.find(
                    (item) => item.id === a.classId,
                  )?.class_number;
                  const scope = a.classId
                    ? classNumber
                      ? `${classNumber}반`
                      : "보관된 학급"
                    : "";
                  return `${g}학년 ${scope} ${area}`;
                })
                .join(" / ")}{" "}
              {editable && !a.classId && (
                <button
                  type="button"
                  onClick={() =>
                    fillActivityForm(allocationForm.current, {
                      ...a,
                      ...Object.fromEntries(
                        Object.entries(a.areas).map(([g, area]) => [
                          "area-" + g,
                          area,
                        ]),
                      ),
                    })
                  }
                >
                  수정
                </button>
              )}
              {editable && (
                <button
                  type="button"
                  onClick={() =>
                    update({
                      ...plan,
                      allocations: plan.allocations.filter((v) => v.id !== a.id),
                    })
                  }
                >
                  삭제
                </button>
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <form
            ref={allocationForm}
            className="annual-form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const row = {
                id: String(f.get("id") || crypto.randomUUID()),
                eventId: String(f.get("eventId") || ""),
                date: String(f.get("date")),
                title: String(f.get("title")),
                department: String(f.get("department")),
                start: Number(f.get("start")),
                end: Number(f.get("end")),
                areas: Object.fromEntries(
                  c.grades.map((g) => [g, String(f.get("area-" + g))]),
                ),
              };
              const v = annualSchema.safeParse({
                ...plan,
                allocations: [
                  ...plan.allocations.filter((a) => a.id !== row.id),
                  row,
                ],
              });
              if (v.success) {
                update(v.data);
                e.currentTarget.reset();
              } else setMessage("행사 교시와 입력값을 확인해 주세요.");
            }}
          >
            <input type="hidden" name="id" defaultValue="" />
            <label>
              등록 행사에서 가져오기
              <select
                name="eventId"
                defaultValue=""
                onChange={(e) => {
                  const event = c.events.find((v) => v.id === e.target.value);
                  if (event)
                    fillActivityForm(allocationForm.current, {
                      eventId: event.id,
                      id: "",
                      date: event.start_date,
                      title: event.title,
                      department: event.department,
                      ...Object.fromEntries(
                        c.grades.map((g) => [
                          "area-" + g,
                          event.target_grades.includes(g)
                            ? event.activity_area
                            : "없음",
                        ]),
                      ),
                    });
                }}
              >
                <option value="">직접 입력</option>
                {c.events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.start_date} · {event.title} · {event.activity_area}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="교시 배정 날짜"
              name="date"
              type="date"
              min={start}
              max={end}
              required
            />
            <Input label="교시 행사명" name="title" required />
            <Input label="교시 담당부서" name="department" />
            <Input
              label="행사 시작교시"
              name="start"
              type="number"
              min={1}
              max={12}
              defaultValue={1}
            />
            <Input
              label="행사 종료교시"
              name="end"
              type="number"
              min={1}
              max={12}
              defaultValue={1}
            />
            {c.grades.map((g) => (
              <Select
                key={g}
                label={`${g}학년 행사 영역`}
                name={"area-" + g}
                defaultValue="없음"
              >
                {areas.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </Select>
            ))}
            <Button>교시 행사 적용</Button>
          </form>
        )}
      </Disclosure>
      <section className="panel annual-section">
        <h2>백업 · 변경 이력</h2>
        <Button
          variant="outline"
          onClick={() =>
            downloadBlob(
              JSON.stringify({ year, document: exportPlan }, null, 2),
              `${year}_학사일정_백업.json`,
              "application/json",
            )
          }
        >
          연간 계획 백업
        </Button>
        {editable && (
          <>
            <Input
              label="백업 JSON 가져오기 (미리보기)"
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1500000) throw Error();
                  const data = JSON.parse(await file.text());
                  if (data.year !== year) throw Error();
                  setPreview(annualSchema.parse(data.document));
                } catch {
                  setMessage("현재 학년도에 맞는 백업 JSON을 선택해 주세요.");
                }
              }}
            />
            <Input
              label="기존 행사목록 Excel 가져오기 (미리보기)"
              type="file"
              accept=".xlsx"
              onChange={async (e) => {
                try {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5000000) throw Error();
                  const rows = await importLegacyEvents(file, c.grades);
                  setPreview(
                    annualSchema.parse({
                      ...plan,
                      allocations: [...plan.allocations, ...rows],
                    }),
                  );
                } catch {
                  setMessage(
                    "행사목록 Excel의 날짜·시작·종료 교시·학년 영역을 확인해 주세요. 교시가 없는 행사는 행사 일정에서 등록합니다.",
                  );
                }
              }}
            />
          </>
        )}
        {preview && (
          <div className="info-box">
            가져오기 미리보기: 방학 {preview.vacations.length}구간 · 수동 학사일{" "}
            {Object.keys(preview.days).length}일 · 반복 활동{" "}
            {preview.recurring.length}개 · 교시 행사{" "}
            {preview.allocations.length}개{" "}
            <Button
              onClick={() => {
                update({
                  ...preview,
                  business: plan.business,
                  departments: plan.departments,
                  workSettings: plan.workSettings,
                });
                setPreview(null);
                setMessage(
                  "가져온 자료를 적용했습니다. 설정 저장을 눌러 주세요.",
                );
              }}
            >
              미리보기 적용
            </Button>
            <Button variant="outline" onClick={() => setPreview(null)}>
              취소
            </Button>
          </div>
        )}
        <h3>이전 저장본 (최대 30개)</h3>
        {history.length > 0 && (
          <Select
            label="날짜별 변경 비교"
            value={historyVersion}
            onChange={(e) => setHistoryVersion(Number(e.target.value))}
          >
            <option value={0}>이전 저장본 선택</option>
            {history.map((entry) => (
              <option key={entry.version} value={entry.version}>
                {formatCalendarModified(entry.at) || "이전 저장본"}
              </option>
            ))}
          </Select>
        )}
        {previousPlan && (
          <>
            {changedDates.length ? (
              <div className="table-scroll">
                <table className="plan-table">
                  <thead>
                    <tr>
                      <th>날짜</th>
                      <th>
                        {formatCalendarModified(earlier?.at) || "이전 저장본"}
                      </th>
                      <th>현재 저장본</th>
                      {editable && <th>복원</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {changedDates.map((date) => (
                      <tr key={date}>
                        <th>{date}</th>
                        <td>{describeDateRule(previousPlan.days[date])}</td>
                        <td>{describeDateRule(savedPlan.days[date])}</td>
                        {editable && (
                          <td>
                            <Button
                              variant="outline"
                              disabled={needsSync || m.pending}
                              onClick={() => {
                                const days = { ...plan.days };
                                const previous = previousPlan.days[date];
                                if (previous) days[date] = previous;
                                else delete days[date];
                                update({ ...plan, days });
                                setMessage(
                                  `${date}에 이전 날짜 설정을 적용했습니다. 설정 저장을 눌러 주세요.`,
                                );
                              }}
                            >
                              {date} 설정 복원
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>선택한 저장본과 현재 저장본의 개별 날짜 설정이 같습니다.</p>
            )}
          </>
        )}
        {history.map((h) => (
          <p key={h.version}>
            {new Date(h.at).toLocaleString("ko-KR", {
              timeZone: "Asia/Seoul",
            })}{" "}
            {h.actorId && (
              <span>
                ·{" "}
                {c.members.find((member) => member.user_id === h.actorId)
                  ?.display_name ?? "이전 구성원"}{" "}
              </span>
            )}
            {editable && (
              <Button
                variant="outline"
                onClick={async () => {
                  if (
                    await confirmDialog({
                      title: "이 저장본으로 복원할까요?",
                      description:
                        "현재 편집 내용이 선택한 저장본으로 바뀝니다. 적용 후 저장해야 반영됩니다.",
                      confirmLabel: "복원",
                      tone: "destructive",
                    })
                  )
                    update({
                      ...annualSchema.parse(h.document),
                      business: plan.business,
                      departments: plan.departments,
                      workSettings: plan.workSettings,
                    });
                }}
              >
                이 저장본 복원
              </Button>
            )}
          </p>
        ))}
      </section>
    </>
  );
}
