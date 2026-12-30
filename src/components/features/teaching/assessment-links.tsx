"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/common";
import { AssessmentWeekLinkage } from "./assessment-week-linkage";
import { matchTeachingWeek } from "@/lib/teaching-calendar-grid";
import type { LinkedCalendar } from "@/lib/teaching-calendar-context";
import {
  learningPhases,
  linkedLessons,
} from "@/lib/teaching-authoring";
import type { AssessmentItem, TeachingUnit } from "@/lib/teaching";
type Link = NonNullable<TeachingUnit["assessment_links"]>[number];
export type LessonLinkSource = "legacy" | "table" | "loading" | { error: string; retry: () => void };

export function LessonLinkMessage({ source, editable = false }: { source: LessonLinkSource; editable?: boolean }) {
  if (typeof source === "object") return <>
    <Notice inline error message={source.error} />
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
