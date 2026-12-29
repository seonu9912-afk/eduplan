"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { ListTable } from "@/components/ui/workspace-content";
import { levelOriginStatus } from "@/lib/achievement-level-origin";
import { basicScoreLabel, scorePolicyIssues } from "@/lib/assessment-score-policy";
import { assessmentPeriodLabel } from "@/lib/assessment-composition";
import { assessmentWeekOptions } from "@/lib/assessment-week-linkage";
import type { Context, Row } from "@/lib/models";
import { inspectLevelRows } from "@/lib/narrative-level-authoring";
import { rubricSummary } from "@/lib/rubric-authoring";
import { describeRubricScoring, getRubricScoringMode } from "@/lib/rubric-scoring";
import type { SchoolAssessmentField } from "@/lib/school-assessment-fields";
import type { AssessmentItem, TeachingUnit } from "@/lib/teaching";
import { assessmentStandardCoverage, linkedLessons } from "@/lib/teaching-authoring";
import type { LinkedCalendar } from "@/lib/teaching-calendar-context";
import { minimumRubricPoints } from "@/lib/teaching-report";
import { LessonLinkMessage, type LessonLinkSource } from "./assessment-links";
import { NationalReferenceBrowser } from "./national-reference-browser";
import { StandardPicker } from "./standards-picker";
import "./assessment-reader-detail.css";

type ReaderProps = {
  item: AssessmentItem;
  weighted: boolean;
  schoolFields?: SchoolAssessmentField[];
  standards: Row<"achievement_standards">[];
  context: Context;
  course: Row<"teaching_courses">;
  units: TeachingUnit[];
  calendar: LinkedCalendar;
  lessonLinkSource: LessonLinkSource;
  onOpenLesson: (id: string) => void;
  onOpenLessonPlan: () => void;
};

type Field = [string, string | undefined];
function Facts({ rows }: { rows: Field[] }) {
  const filled = rows.filter(([, value]) => value?.trim());
  return filled.length ? <dl className="assessment-facts">
    {filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl> : null;
}

function scoreBreakdown(item: AssessmentItem, kind: "response" | "written") {
  const points = kind === "response" ? item.response_points : item.written_points;
  const mode = kind === "response" ? item.response_points_mode : item.written_points_mode;
  if (points === undefined && !mode) return undefined;
  if (mode === "undecided" || (points == null && !mode)) return "미정";
  if (points == null) return mode === "minimum" ? "최소 배점 미입력" : "확정 배점 미입력";
  const suffix = mode === "minimum" ? " 이상" : "";
  const score = points + "점" + suffix;
  if (item.points != null && points > item.points) return score + " · 영역 배점 초과";
  if (!item.points || item.ratio == null) return score;
  return score + " · 학기말 " + Number((item.ratio * points / item.points).toFixed(6)) + "%" + suffix;
}

function Scoring({ item, weighted }: Pick<ReaderProps, "item" | "weighted">) {
  const policy = item.score_policy;
  const rows: Field[] = [];
  if (weighted && item.type !== "기타") {
    rows.push(["서답형 전체", scoreBreakdown(item, "response")], ["서·논술형", scoreBreakdown(item, "written")]);
  }
  if (weighted && policy) rows.push(["기본점수", basicScoreLabel(policy)], ["적용 조건", policy.basic_note]);
  rows.push(["미응시", policy?.absence_note], ["미제출", policy?.non_submission_note], ["유의사항", item.notes]);
  const warnings = scorePolicyIssues(item, weighted);
  if (weighted && item.type !== "기타" && item.response_points != null &&
      (item.response_points_mode ?? "exact") === "exact" && item.written_points_mode !== "undecided" &&
      item.written_points != null && item.written_points > item.response_points) {
    warnings.push("서·논술형 배점이 확정 서답형 전체 배점을 초과합니다.");
  }
  if (!rows.some(([, value]) => value?.trim())) return null;
  return <section>
    <h4>성적 처리</h4>
    <Facts rows={rows} />
    {weighted && item.type !== "기타" && item.written_points != null && item.response_points != null &&
      <p className="assessment-caption">서·논술형 배점은 서답형 전체에 포함됩니다.</p>}
    {warnings.map(message => <p key={message} className="notice notice-error">{message}</p>)}
  </section>;
}

function Criteria({ item, weighted, standards }: Pick<ReaderProps, "item" | "weighted" | "standards">) {
  const summary = rubricSummary(item.rubric, item.points, weighted);
  const minimum = weighted ? minimumRubricPoints(item) : null;
  const stages = new Map(item.stages?.map((stage, index) => [stage.id, { ...stage, index }]));
  const stageIndex = (id?: string | null) => stages.get(id ?? "")?.index ?? stages.size;
  const criteria = item.rubric.map((rule, i) => ({ rule, row: summary.rows[i] }))
    .sort((a, b) => stageIndex(a.rule.stage_id) - stageIndex(b.rule.stage_id));
  if (!criteria.length) return null;
  return <section>
    <h4>채점기준</h4>
    {weighted && <p className="assessment-caption">
      요소 배점 합계 {summary.total}점{summary.state !== "complete" && " · 배점 확인 필요"}
      {summary.missing > 0 && " · 미입력 " + summary.missing + "개"}
      {minimum != null && " · 최하점 합계 " + minimum + "점"}
    </p>}
    {criteria.map(({ rule, row }, i) => {
      const name = rule.element.trim() || "평가 요소 " + (i + 1);
      const stage = stages.get(rule.stage_id ?? "");
      const codes = rule.standard_ids?.map(id => standards.find(s => s.id === id)?.code ?? "연결 확인 필요");
      return <section className="assessment-criterion" key={rule.id}>
        <h5>{name}{weighted && <strong>{rule.points == null ? "배점 미정" : rule.points + "점"}</strong>}</h5>
        <Facts rows={[["진행 단계", stage && (stage.title || (stage.index + 1) + "단계")], ["성취기준", codes?.join(", ")], ["평가 증거", rule.evidence]]} />
        {getRubricScoringMode(rule) !== "levels" ? (
          <p className="assessment-caption" style={{ whiteSpace: "pre-wrap" }}>
            {describeRubricScoring(rule, weighted)}
          </p>
        ) : rule.levels.length ? <ListTable aria-label={name + " 채점기준"}>
          <colgroup><col className="assessment-level"/><col/>{weighted && <col className="assessment-score"/>}</colgroup>
          <thead><tr><th scope="col">수준</th><th scope="col">판단 기준</th>{weighted && <th scope="col">점수</th>}</tr></thead>
          <tbody>{rule.levels.map(level => <tr key={level.id}>
            <th scope="row">{level.label || "—"}</th>
            <td>{level.description || "—"}</td>
            {weighted && <td className="assessment-level-points">{level.points ?? "—"}</td>}
          </tr>)}</tbody>
        </ListTable> : <p className="assessment-caption">등록된 평정수준이 없습니다.</p>}
        {(row.maxMismatch || row.invalidScores > 0 || row.missingScores > 0 || row.missingLevels > 0) &&
          <p className="assessment-caption">{[
            row.maxMismatch && "최고점 확인", row.invalidScores > 0 && "점수 범위 확인",
            row.missingScores > 0 && "점수 미입력 " + row.missingScores + "개",
            row.missingLevels > 0 && "명칭·기준 미입력 " + row.missingLevels + "개",
          ].filter(Boolean).join(" · ")}</p>}
        {rule.note && <p className="assessment-caption">{rule.note}</p>}
      </section>;
    })}
  </section>;
}

function Standards({ context, course, item, units, standards }: ReaderProps) {
  const [tools, setTools] = useState(false);
  const [reference, setReference] = useState(false);
  const { rows, suggestions } = assessmentStandardCoverage(item, units, standards);
  const names = (lessons: TeachingUnit[]) => lessons.map(u => [u.period, u.title].filter(Boolean).join(" · ") || "단원 미입력").join(" / ");
  const levels = item.detail?.standard_levels ?? [];
  const checks = inspectLevelRows(levels, rows.filter(row => row.standard).map(row => row.id));
  const referenceProps = { context, subject: course.subject_name, grade: course.grade };
  return <>
    {rows.length > 0 && <section>
      <h4>관련 성취기준</h4>
      {rows.map(row => <div key={row.id}>
        <p><strong>{row.standard?.code ?? "등록 원본 확인 필요"}</strong> {row.standard?.content}</p>
        {row.standard && <p className="assessment-caption">{[row.standard.curriculum_version, row.standard.school_type,
          row.standard.subject, row.standard.grade_band, row.standard.source].filter(Boolean).join(" · ")}</p>}
        <Facts rows={[
          ["준비 수업", names(row.preparation)], ["실시 수업", names(row.implementation)],
          ["피드백", names(row.feedback)], ["채점 요소", row.criteria.map(r => r.element || "요소명 미입력").join(" / ")],
        ]} />
      </div>)}
    </section>}
    {levels.length > 0 && <section>
      <h4>성취기준별 성취수준</h4>
      {levels.map((level, i) => {
        const origin = level.origin;
        const check = checks[i];
        const code = level.standard_id && rows.find(row => row.id === level.standard_id)?.standard?.code;
        return <div key={i}>
          <p><strong>{[code, level.label].filter(Boolean).join(" · ")}</strong> {level.description}</p>
          <p className="assessment-caption">{[
            !origin && "출처 미기록", origin?.kind === "teacher" && "직접 작성", check.unresolved && "성취기준 연결 확인",
            check.missingLabel && "수준명 미입력", check.missingDescription && "진술문 미입력", check.overlap && "수준명 중복",
          ].filter(Boolean).join(" · ")}</p>
          {origin?.kind === "extracted" && <Disclosure compact label={levelOriginStatus(level) === "adapted" ? "가져온 원문과 다른 내용 · 출처 보기" : "가져온 원문과 출처"}>
            <p>{origin.title} · PDF {origin.pdf_pages.join(", ")}쪽 · {origin.code}</p>
            <p>{origin.original_label} · {origin.original_description}</p>
            <p className="assessment-caption">자료 SHA-256 {origin.source_sha256}</p>
          </Disclosure>}
        </div>;
      })}
    </section>}
    <Disclosure compact className="assessment-references" label="성취기준·성취수준 참고 자료"
      onToggle={event => { if (event.currentTarget.open) setTools(true); }}>
      {suggestions.length > 0 && <section>
        <h5>준비·실시 수업의 다른 성취기준</h5>
        {suggestions.map(s => <div key={s.id}>
          <p><strong>{s.standard.code}</strong> {s.standard.content}</p>
          <p className="assessment-caption">{[s.standard.curriculum_version, s.standard.school_type, s.standard.subject, s.standard.grade_band, names(s.units)].join(" · ")}</p>
        </div>)}
      </section>}
      {tools && <StandardPicker {...referenceProps} value={item.standard_ids} label="학교 성취기준 검색" disabled onChange={() => {}} />}
      <Button type="button" size="sm" variant="outline" aria-expanded={reference} onClick={() => setReference(!reference)}>
        {reference ? "성취수준 자료 닫기" : "성취수준 자료 보기"}
      </Button>
      {reference && <NationalReferenceBrowser {...referenceProps} mode="levels" editable={false}
        selectedStandards={standards.filter(s => item.standard_ids.includes(s.id))} levelRows={levels} />}
    </Disclosure>
  </>;
}

function Lessons({ item, units, calendar, lessonLinkSource, onOpenLesson, onOpenLessonPlan }: ReaderProps) {
  const linked = linkedLessons(units, item.id);
  const [showWeeks, setShowWeeks] = useState(false);
  const weeks = showWeeks ? assessmentWeekOptions(calendar.weeks, units, item, "실시", null) : [];
  const tableOwnsLinks = lessonLinkSource === "table";
  return <section>
    <h4>수업 연계</h4>
    {linked.length > 0 && <ul className="assessment-lesson-links">{linked.map(({ unit, index, link }, i) => {
      const stage = item.stages?.find(s => s.id === link.stage_id);
      return <li key={i}>
        <span>{link.phase}</span>
        <button type="button" className="text-link" onClick={() => onOpenLesson(unit.id)}>
          {[unit.period || unit.day || (index + 1) + "번 수업", unit.title || "단원명 미입력", stage?.title].filter(Boolean).join(" · ")}
        </button>
      </li>;
    })}</ul>}
    {tableOwnsLinks && <Button type="button" variant="outline" size="sm" onClick={onOpenLessonPlan}>교수학습계획 열기</Button>}
    {!tableOwnsLinks && !linked.length && <LessonLinkMessage source={lessonLinkSource} />}
    {calendar.weeks.length > 0 && <Disclosure compact label="학사일정과 평가 예정 월 비교"
      onToggle={event => setShowWeeks(event.currentTarget.open)}>
      {weeks.map(({ week, unit, dateHint, conflict, already, full }) => <div key={week.anchor}>
        <p>{[week.period, week.day, unit?.title].filter(Boolean).join(" · ")}</p>
        <p className="assessment-caption">{[dateHint, conflict ? "수업 범위 확인 필요" : already ? "실시 연결됨" : full ? "연결 상한 도달" : "",
          ...week.calendarNotes].filter(Boolean).join(" · ")}</p>
      </div>)}
    </Disclosure>}
  </section>;
}

export function AssessmentReaderDetail(props: ReaderProps) {
  const { item, schoolFields } = props;
  const { detail, count, start, end } = item;
  const dates = start && end ? (start === end ? start : start + " ~ " + end) : start ? start + "부터" : end ? end + "까지" : "";
  const extraDates = dates !== assessmentPeriodLabel(item) ? dates : "";
  const timing = [extraDates, count != null && count + "회", detail?.lessons != null && detail.lessons + "차시"].filter(Boolean).join(" · ");
  const tasks: Field[] = [["수행 과제", item.task], ["결과물·기록", item.evidence]];
  const fields: Field[] = [
    [extraDates ? "평가 일정" : "횟수·차시", timing], ["평가 요소", item.element], ["평가 방법", item.method],
    ["단원·내용", detail?.unit_content], ["유형 상세", detail?.methods], ["교과 역량", detail?.competencies],
  ];
  return <div className="assessment-reader-detail">
    <Facts rows={fields} />
    {(tasks.some(([, value]) => value?.trim()) || !!item.stages?.length) && <section>
      <h4>과제 설계</h4>
      <Facts rows={tasks} />
      {!!item.stages?.length && <ol className="assessment-stages">{item.stages.map((stage, i) => <li key={stage.id}>
        <strong>{stage.title || (i + 1) + "단계"}</strong>
        <span className="assessment-caption"> · 채점 요소 {item.rubric.filter(r => r.stage_id === stage.id).length}개</span>
        {stage.description && <p>{stage.description}</p>}
      </li>)}</ol>}
    </section>}
    <Criteria {...props} />
    <Scoring {...props} />
    {!!schoolFields?.length && <section>
      <h4>학교 추가 항목</h4>
      <Facts rows={schoolFields.map(field => [field.name, item.school_values?.[field.id]?.trim() || "미입력"])} />
    </section>}
    <Lessons {...props} />
    <Standards {...props} />
  </div>;
}
