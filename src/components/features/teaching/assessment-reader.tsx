"use client";
import { Disclosure } from "@/components/ui/disclosure";
import { AssessmentReadingList } from "./assessment-reading-list";
import { AssessmentTypeTotals } from "./assessment-composition";
import { assessmentComposition } from "@/lib/assessment-composition";
import type { LessonLinkSource } from "./assessment-links";
import type { TeachingUnit } from "@/lib/teaching";
import type { LinkedCalendar } from "@/lib/teaching-calendar-context";
import type { Context, Row } from "@/lib/models";
import type { ReportPolicy } from "@/lib/teaching-report";
import type { ReportFormat } from "@/lib/teaching-format";
import type { Evaluation } from "@/lib/operating-plan";
import { authoringSectionEnabled } from "@/lib/school-teaching-format";
import { EvaluationFields } from "./report-fields";
import { SchoolAssessmentRulesReference } from "./school-assessment-rules-reference";
import "./assessment-workspace.css";

export function AssessmentReader({
  context: c,
  policyInput,
  onRefreshPolicy,
  schoolFormat,
  showAllFields,
  course,
  value,
  units,
  calendar,
  onOpenLesson,
  lessonLinkSource,
  onOpenLessonPlan,
  timingIssues = [],
  selectedId,
  onSelect,
}: {
  context: Context;
  policyInput?: ReportPolicy;
  schoolFormat?: ReportFormat | null;
  showAllFields?: boolean;
  onRefreshPolicy?: () => void;
  course: Row<"teaching_courses">;
  value: Evaluation;
  units: TeachingUnit[];
  calendar: LinkedCalendar;
  onOpenLesson: (id: string) => void;
  lessonLinkSource: LessonLinkSource;
  onOpenLessonPlan: () => void;
  timingIssues?: string[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const composition = assessmentComposition(value);
  const { weighted } = composition;
  const standards = c.teaching!.standards;
  const references = (
    <>
      {c.year && (
        <SchoolAssessmentRulesReference
          key={c.workspace.id + ":" + c.year.id}
          workspace={c.workspace.id}
          yearId={c.year.id}
          year={c.year.year}
          evaluation={value}
          editable={false}
          onApplyBands={() => {}}
        />
      )}
      <EvaluationFields
        reading
        schoolFormat={schoolFormat}
        showAllFields={showAllFields}
        policyInput={policyInput}
        onRefreshPolicy={onRefreshPolicy}
        context={c}
        subject={course.subject_name}
        grade={course.grade}
        value={value.detail}
        onChange={() => {}}
        editable={false}
        weighted={weighted}
      />
    </>
  );
  const timing = timingIssues.length > 0 && (
    <Disclosure compact className="assessment-timing" label={`수업 연계 확인 ${timingIssues.length}건`}>
      {timingIssues.map((issue, i) => (
        <p key={i} className="reference-warning">
          {issue}
        </p>
      ))}
    </Disclosure>
  );
  const showNotes = authoringSectionEnabled(schoolFormat, "additional", showAllFields);
  return (
    <section className="teaching-section assessment-workspace assessment-reader">
      <AssessmentReadingList
        value={value}
        composition={composition}
        selectedId={selectedId}
        onSelect={onSelect}
        context={c}
        course={course}
        units={units}
        calendar={calendar}
        standards={standards}
        lessonLinkSource={lessonLinkSource}
        onOpenLesson={onOpenLesson}
        onOpenLessonPlan={onOpenLessonPlan}
      />
      {showNotes && value.notes.trim() && (
        <section className="assessment-reader-notes">
          <h3>공통 유의사항</h3>
          <p>{value.notes}</p>
        </section>
      )}
      <Disclosure compact label="학교 평가 기준과 학기 운영 방침">
        {!!value.items.length && <AssessmentTypeTotals result={composition} />}
        {references}
      </Disclosure>
      {timing}
    </section>
  );
}
