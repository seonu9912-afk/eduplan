"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal, Notice } from "@/components/common";
import { AssessmentWeekLinkage } from "./assessment-week-linkage";
import { matchTeachingWeek } from "@/lib/teaching-calendar-grid";
import type { LinkedCalendar } from "@/lib/teaching-calendar-context";
import {
  learningPhases,
  linkedLessons,
  type AssessmentChoice,
} from "@/lib/teaching-authoring";
import type { AssessmentItem, TeachingUnit } from "@/lib/teaching";
type Link = NonNullable<TeachingUnit["assessment_links"]>[number];
export function LessonLinks({
  unit,
  choices,
  newChoices=choices,
  editable,
  onChange,
  onOpen,
}: {
  unit: TeachingUnit;
  choices: AssessmentChoice[];
  newChoices?: AssessmentChoice[];
  editable: boolean;
  onChange: (links: Link[]) => void;
  onOpen: (id: string, semester: number) => void;
}) {
  const [open, setOpen] = useState(false),
    links = unit.assessment_links ?? [];
  const [message, setMessage] = useState("");
  return (
    <div className="lesson-assessment-links">
      {links.map((l, i) => {
        const a = choices.find((c) => c.item.id === l.assessment_id);
        return (
          <button
            className="connection-chip"
            key={i}
            onClick={() => a && onOpen(a.item.id, a.semester)}
          >
            {l.phase} · {a?.item.name || "평가명 확인"}
            {l.stage_id
              ? ` / ${a?.item.stages?.find((s) => s.id === l.stage_id)?.title || "단계 확인"}`
              : ""}
          </button>
        );
      })}
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {links.length ? "연결 편집" : "평가과제 연결"}
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="수업과 평가과제 연결"
        description={`${unit.period || unit.day || "기간 미입력"} · ${unit.title || "단원명 미입력"}`}
        wide
      >
        <p>
          한 수업을 여러 과제에 연결할 수 있습니다. 준비·실시·피드백과 해당 진행
          단계를 선택하세요.
        </p>
        {links.map((l, i) => {
          const a = choices.find((c) => c.item.id === l.assessment_id)?.item;
          const legacy=!newChoices.some(c=>c.item.id===l.assessment_id);
          const update = (next: Partial<Link>) => {
            if(!editable||legacy||next.assessment_id&&!newChoices.some(c=>c.item.id===next.assessment_id))return;
            const result = links.map((v, n) =>
              n === i ? { ...v, ...next } : v,
            );
            if (
              new Set(
                result.map(
                  (v) => `${v.assessment_id}:${v.phase}:${v.stage_id ?? ""}`,
                ),
              ).size !== result.length
            ) {
              setMessage("같은 역할과 진행 단계로 이미 연결되어 있습니다.");
              return;
            }
            setMessage("");
            onChange(result);
          };
          return (
            <div className="connection-form" key={i}>
              <label>
                평가과제
                <select
                  aria-label={`${i + 1}번 연결 평가과제`}
                  value={l.assessment_id}
                  disabled={!editable||legacy}
                  onChange={(e) =>
                    update({ assessment_id: e.target.value, stage_id: null })
                  }
                >
                  {choices.filter(c=>c.item.id===l.assessment_id||newChoices.some(n=>n.item.id===c.item.id)).map((c) => (
                    <option key={c.item.id} value={c.item.id}>
                      {c.semester}학기 · {c.item.name || "이름 없는 평가"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                수업 역할
                <select
                  aria-label={`${i + 1}번 연결 역할`}
                  value={l.phase}
                  disabled={!editable||legacy}
                  onChange={(e) =>
                    update({ phase: e.target.value as Link["phase"] })
                  }
                >
                  {learningPhases.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label>
                과제 진행 단계
                <select
                  aria-label={`${i + 1}번 연결 진행 단계`}
                  value={l.stage_id ?? ""}
                  disabled={!editable||legacy}
                  onChange={(e) => update({ stage_id: e.target.value || null })}
                >
                  <option value="">과제 전체</option>
                  {a?.stages?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title || "단계명 미입력"}
                    </option>
                  ))}
                </select>
              </label>
              {legacy&&<small className="muted-small">현재 학기 범위 밖의 기존 연결 · 해제 후 다시 연결하세요.</small>}
              <Button
                variant="ghost"
                disabled={!editable}
                onClick={() => onChange(links.filter((_, n) => n !== i))}
              >
                연결 해제
              </Button>
            </div>
          );
        })}
        {editable && (
          <Button
            variant="outline"
            disabled={!newChoices.length || links.length >= 100}
            onClick={() => {
              const candidate = newChoices
                .flatMap((a) =>
                  learningPhases.map((phase) => ({
                    assessment_id: a.item.id,
                    phase,
                    stage_id: null,
                  })),
                )
                .find(
                  (l) =>
                    !links.some(
                      (v) =>
                        v.assessment_id === l.assessment_id &&
                        v.phase === l.phase &&
                        !v.stage_id,
                    ),
                );
              if (candidate) {
                setMessage("");
                onChange([...links, candidate]);
              } else
                setMessage(
                  "과제 전체 연결이 모두 추가되었습니다. 기존 연결의 진행 단계를 선택하면 단계별 연결을 추가할 수 있습니다.",
                );
            }}
          >
            연결 추가
          </Button>
        )}
        {!choices.length && (
          <p className="muted">
            평가계획에서 평가과제를 먼저 등록하세요. 수업 내용은 그대로
            유지됩니다.
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <Button onClick={() => setOpen(false)}>연결 확인</Button>
      </Modal>
    </div>
  );
}
export type LessonLinkSource = "legacy" | "table" | "loading" | { error: string; retry: () => void };

export function LessonLinkMessage({ source, editable = false }: { source: LessonLinkSource; editable?: boolean }) {
  if (typeof source === "object") return <>
    <Notice error message={source.error} />
    <Button type="button" size="sm" variant="outline" onClick={source.retry}>수업 연계 다시 불러오기</Button>
  </>;
  if (source === "loading") return <p className="muted-small" role="status">수업 연계 정보를 확인 중입니다.</p>;
  return <p className="muted-small">
    {source === "table" ? "교수학습계획 표의 평가계획 연계 열에서 이 평가를 선택하세요."
      : editable ? "아래에서 수업을 연결하거나 교수학습계획의 평가 연계 열을 이용하세요." : "연결된 수업이 없습니다."}
  </p>;
}

export function AssessmentSchedule({
  item,
  units,
  calendar,
  editable,
  onChange,
  onOpen,
  lessonLinkSource,
  onOpenTable,
}: {
  item: AssessmentItem;
  units: TeachingUnit[];
  calendar: LinkedCalendar;
  editable: boolean;
  onChange: (units: TeachingUnit[]) => void;
  onOpen: (id: string) => void;
  lessonLinkSource: LessonLinkSource;
  onOpenTable?:()=>void;
}) {
  const [unitId, setUnitId] = useState(""),
    [phase, setPhase] = useState<Link["phase"]>("준비"),
    [stageId, setStageId] = useState("");
  const linked = linkedLessons(units, item.id),
    stage = item.stages?.some((s) => s.id === stageId) ? stageId : null;
  const eligibleUnits=calendar.weeks.flatMap(w=>{const r=matchTeachingWeek(w,units);return r.unit&&!r.conflict&&!r.changed&&(r.unit.kind??"lesson")==="lesson"?[r.unit]:[];});
  const duplicate = units
    .find((u) => u.id === unitId)
    ?.assessment_links?.some(
      (l) =>
        l.assessment_id === item.id &&
        l.phase === phase &&
        (l.stage_id ?? null) === stage,
    );
  return (
    <div className="assessment-schedule">
      <h4>연결한 수업</h4>
      {lessonLinkSource === "table" && <div className="teaching-actions">
        <p className="muted-small">이 학기의 연결은 교수학습계획 표에서 관리합니다.</p>
        <Button type="button" variant="outline" size="sm" onClick={onOpenTable}>교수학습계획 열기</Button>
      </div>}
      {!linked.length && <LessonLinkMessage source={lessonLinkSource} editable={editable} />}
      <ul>
        {linked.map(({ unit, index, link }, i) => (
          <li key={i}>
            <span className="scope-tag">{link.phase}</span>
            <button className="text-link" onClick={() => onOpen(unit.id)}>
              {unit.period || unit.day || `${index + 1}번 수업`} ·{" "}
              {unit.title || "단원명 미입력"}
            </button>
            <span>
              {item.stages?.find((s) => s.id === link.stage_id)?.title}
            </span>
            {editable && (
              <button
                className="text-link"
                aria-label={`${index + 1}번 수업 ${link.phase} 연결 해제`}
                onClick={() =>
                  onChange(
                    units.map((u) =>
                      u.id === unit.id
                        ? {
                            ...u,
                            assessment_links: u.assessment_links?.filter(
                              (l) => l !== link,
                            ),
                          }
                        : u,
                    ),
                  )
                }
              >
                해제
              </button>
            )}
          </li>
        ))}
      </ul>
      <AssessmentWeekLinkage key={item.id} item={item} units={units} calendar={calendar} editable={editable} onChange={onChange}/>
      {editable && (
        <div className="connection-form">
          <label>
            수업 선택
            <select
              aria-label={`${item.name || "새 평가"} 연결할 수업`}
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
            >
              <option value="">수업 선택</option>
              {eligibleUnits.map((u, i) => (
                <option key={u.id} value={u.id}>
                  {i + 1}. {u.period || u.day || "기간 미입력"} ·{" "}
                  {u.title || "단원명 미입력"}
                </option>
              ))}
            </select>
          </label>
          <label>
            수업 역할
            <select
              aria-label={`${item.name || "새 평가"} 연결할 역할`}
              value={phase}
              onChange={(e) => setPhase(e.target.value as Link["phase"])}
            >
              {learningPhases.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            진행 단계
            <select
              aria-label={`${item.name || "새 평가"} 연결할 단계`}
              value={stage ?? ""}
              onChange={(e) => setStageId(e.target.value)}
            >
              <option value="">과제 전체</option>
              {item.stages?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title || "단계명 미입력"}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="outline"
            disabled={
              !eligibleUnits.some((u) => u.id === unitId) ||
              duplicate ||
              (units.find((u) => u.id === unitId)?.assessment_links?.length ??
                0) >= 100
            }
            onClick={() =>
              onChange(
                units.map((u) =>
                  u.id === unitId
                    ? {
                        ...u,
                        assessment_links: [
                          ...(u.assessment_links ?? []),
                          { assessment_id: item.id, phase, stage_id: stage },
                        ],
                      }
                    : u,
                ),
              )
            }
          >
            수업 연결
          </Button>
        </div>
      )}
    </div>
  );
}
