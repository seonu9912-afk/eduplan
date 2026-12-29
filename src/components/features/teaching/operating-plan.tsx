"use client";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import type { Context, Row } from "@/lib/models";
import type { TeachingDocument } from "@/lib/teaching";
import { effectiveReportFormat, type ReportFormatInput } from "@/lib/teaching-report";
import { defaultReportFormat } from "@/lib/teaching-format";
import type { TeachingWeek } from "@/lib/teaching-calendar-grid";
import { calendarDifferences, applyCalendarDifferences, type PlanTable } from "@/lib/operating-plan";
import type { ImportedPlan } from "@/lib/operating-plan-import";
import { DocumentNumber } from "./operating-rubric";
import { PlanImport } from "./operating-plan-import";
import "./operating-plan.css";

export type PlanFlow = {
  dirty: boolean;
  onChange: (doc: TeachingDocument) => void;
  format?: ReportFormatInput;
  onAssessment: (id: string) => void;
  onReview: () => void;
};

export function jumpToPlan(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({
    block: id.startsWith("lesson-") ? "center" : "start",
    inline: "nearest",
    behavior: "smooth",
  });
}

type Props = {
  context: Context;
  course: Row<"teaching_courses">;
  semester: 1 | 2;
  doc: TeachingDocument;
  flow: PlanFlow;
  table: PlanTable;
  onTable: (t: PlanTable) => void;
  calendar: TeachingWeek[];
  canImport: boolean;
  importOpen: boolean;
  onImportOpenChange: (open: boolean) => void;
  onImport: (value: ImportedPlan) => void;
  disabled: boolean;
  children: ReactNode;
  error: string;
};

export function OperatingPlan({
  context: c,
  course,
  semester,
  doc,
  flow,
  table,
  onTable,
  calendar,
  canImport,
  importOpen,
  onImportOpenChange,
  onImport,
  disabled,
  children,
  error,
}: Props) {
  const [calendarRows, selectRows] = useState<string[] | null>(null);
  const lastCell = useRef<HTMLElement | null>(null);
  const format = effectiveReportFormat(doc, flow.format);
  const differences = calendarDifferences(table, calendar);

  // Sum authored lesson hours from the hours-typed columns in the dynamic table.
  const authoredHours = useMemo(() => {
    const hourColIds = table.columns.filter((col) => col.type === "hours").map((col) => col.id);
    if (!hourColIds.length) return null;
    let sum = 0;
    let hasValue = false;
    for (const row of table.rows) {
      for (const colId of hourColIds) {
        const val = row.cells[colId];
        if (typeof val === "number" && Number.isFinite(val)) {
          sum += val;
          hasValue = true;
        }
      }
    }
    return hasValue ? Number(sum.toFixed(2)) : 0;
  }, [table]);

  const plannedHours = course.expected_hours ?? course.manual_hours;
  const lessonTitle =
    format.lesson_title === defaultReportFormat().lesson_title
      ? "교수학습계획"
      : format.lesson_title;

  return (
    <div className="operating-plan operating-plan-lesson">
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <header className="op-lesson-header">
        <div className="op-lesson-title-group">
          <h2>
            {c.year?.year}학년도 {semester}학기 {course.grade}학년 {course.subject_name} {lessonTitle}
          </h2>
          <div className="op-lesson-meta">
            <span>
              지도교사 <strong>{course.teacher_name}</strong>
            </span>
            {plannedHours !== null && (
              <span className="op-hours-compare">
                편성 시수 <strong>{plannedHours}</strong>
                {authoredHours !== null && (
                  <>
                    {" "}
                    · 작성 시수{" "}
                    <strong data-mismatch={authoredHours !== plannedHours ? "true" : undefined}>
                      {authoredHours}
                    </strong>
                  </>
                )}
              </span>
            )}
            {plannedHours === null && authoredHours !== null && (
              <span className="op-hours-compare">
                작성 시수 <strong>{authoredHours}</strong>
              </span>
            )}
            <label className="op-week-hours">
              주당 시수
              <DocumentNumber
                disabled={disabled}
                name="주당 시수"
                value={doc.report?.weekly_hours}
                onChange={(weekly_hours) => {
                  if (!disabled)
                    flow.onChange({
                      ...doc,
                      lesson_status: "작성 중",
                      report: { format: doc.report?.format ?? defaultReportFormat(), weekly_hours },
                    });
                }}
              />
            </label>
          </div>
        </div>
        {!!differences.length && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => selectRows([])}
          >
            학사일정 비교 ({differences.length})
          </Button>
        )}
      </header>
      <section
        id="op-weeks"
        tabIndex={-1}
        className="op-weeks"
        onFocusCapture={(e) => {
          if (e.target.closest(".dt-grid")) lastCell.current = e.target;
        }}
      >
        {children}
      </section>
      {calendarRows && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) selectRows(null);
          }}
          title="학사일정과 다른 주차"
        >
          <div className="form-stack">
            <p>
              선택한 행의 시작일·종료일을 맞추고 새 행사만 비고에 추가합니다. 이전 행사와 직접 쓴 메모는 남습니다.
            </p>
            {differences.map(({ id, from, to, extra }) => (
              <label key={id} className="op-choice">
                <input
                  type="checkbox"
                  checked={calendarRows.includes(id)}
                  onChange={(e) =>
                    selectRows(
                      e.target.checked
                        ? [...calendarRows, id]
                        : calendarRows.filter((r) => r !== id),
                    )
                  }
                />
                {from.start} ~ {from.end}
                {(from.start !== to.start || from.end !== to.end) && " → " + to.start + " ~ " + to.end}{" "}
                {extra && " · 추가 " + extra}
              </label>
            ))}
            <Button
              type="button"
              disabled={disabled || !calendarRows.length}
              onClick={() => {
                onTable(
                  applyCalendarDifferences(
                    table,
                    differences.filter((r) => calendarRows.includes(r.id)),
                  ),
                );
                selectRows(null);
              }}
            >
              선택한 주차 반영
            </Button>
          </div>
        </Modal>
      )}
      {importOpen && (
        <PlanImport
          grade={course.grade}
          year={c.year!.year}
          subject={course.subject_name}
          semester={semester}
          blocked={!canImport || disabled}
          onClose={() => onImportOpenChange(false)}
          onApply={(plan) => {
            onImport(plan);
            onImportOpenChange(false);
          }}
        />
      )}
    </div>
  );
}
