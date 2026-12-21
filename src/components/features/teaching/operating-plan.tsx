"use client";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import type { Context, Row } from "@/lib/models";
import type { TeachingDocument } from "@/lib/teaching";
import { effectiveReportFormat, type ReportFormatInput } from "@/lib/teaching-report";
import { defaultReportFormat } from "@/lib/teaching-format";
import type { TeachingWeek } from "@/lib/teaching-calendar-grid";
import { calendarDifferences, applyCalendarDifferences, weekLinks, type PlanTable } from "@/lib/operating-plan";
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
  target.scrollIntoView({ block: id.startsWith("lesson-") ? "center" : "start", inline: "nearest" });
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
  onImport: (value: ImportedPlan) => void;
  disabled: boolean;
  changed: boolean;
  save: () => void;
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
  onImport,
  disabled,
  changed,
  save,
  children,
  error,
}: Props) {
  const [calendarRows, selectRows] = useState<string[] | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const lastCell = useRef<HTMLElement | null>(null);
  const format = effectiveReportFormat(doc, flow.format);
  const weeks = weekLinks(table);
  const differences = calendarDifferences(table, calendar);
  const showWeeks = () => {
    if (lastCell.current?.isConnected) {
      lastCell.current.focus({ preventScroll: true });
      lastCell.current.scrollIntoView({ block: "center", inline: "nearest" });
    } else jumpToPlan("op-weeks");
  };
  return (
    <div className="operating-plan">
      <div className="op-bar">
        <nav aria-label="교수학습계획 목차" className="ep-page-tabs op-toc">
          <button type="button" onClick={showWeeks}>
            주차표
          </button>
          <button type="button" onClick={flow.onReview}>
            제출·출력
          </button>
        </nav>
        <span className="op-state">{changed ? "저장 필요" : "저장 v" + course.version}</span>
        <Button type="button" size="sm" disabled={disabled || !changed} onClick={save}>
          문서 저장
        </Button>
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      <div className="op-title">
        <div>
          <p>
            {c.year?.year}학년도　{semester}학기　{course.grade}학년　
          </p>
          <h2>
            {course.subject_name}{" "}
            {format.lesson_title === defaultReportFormat().lesson_title ? "교수학습계획" : format.lesson_title}
          </h2>
        </div>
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
        {!!differences.length && (
          <Button type="button" variant="outline" disabled={disabled} onClick={() => selectRows([])}>
            학사일정 비교 ({differences.length})
          </Button>
        )}
        <Button type="button" variant="outline" disabled={disabled} onClick={() => setImportOpen(true)}>
          HWPX 가져오기
        </Button>
      </div>
      <section
        id="op-weeks"
        tabIndex={-1}
        className="op-weeks"
        onFocusCapture={(e) => {
          if (e.target.closest(".dt-grid")) lastCell.current = e.target;
        }}
      >
        <h3>
          주차별 수업 계획 <small>{weeks.length}행</small>
        </h3>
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
                    selectRows(e.target.checked ? [...calendarRows, id] : calendarRows.filter((r) => r !== id))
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
          onClose={() => setImportOpen(false)}
          onApply={(plan) => {
            onImport(plan);
            setImportOpen(false);
          }}
        />
      )}
    </div>
  );
}
