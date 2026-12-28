import type {TeachingPrintHeaderInput} from "@/lib/teaching-document-metadata";
import {reportCellCss,reportCellText} from "@/lib/teaching-report-table";
import type {LessonTables} from "@/lib/dynamic-lesson-bridge";
import type { Context, Row } from "@/lib/models";
import type { TeachingDocument } from "@/lib/teaching";
import { buildTeachingReport, type ReportMode, type ReportPolicy, type ReportFormatInput, type TeachingReport } from "@/lib/teaching-report";
export function TeachingPrint({
  context,
  course,
  document,
  mode,
  dirty,
  preview = false,
  policyInput,
  formatInput,
  lessonTables,
  headerInput,
}: {
  context: Context;
  course: Pick<Row<"teaching_courses">, "id" | "grade" | "semester" | "subject_name" | "teacher_name" | "plan_scope">;
  document: TeachingDocument;
  mode: ReportMode;
  dirty: boolean;
  preview?: boolean;
  policyInput?: ReportPolicy;
  formatInput?: ReportFormatInput;
  lessonTables?: LessonTables;
  headerInput?: TeachingPrintHeaderInput;
}) {
  const report = buildTeachingReport(context, course, document, mode, dirty, policyInput, formatInput, lessonTables, headerInput);
  return <TeachingReportView report={report} preview={preview} />;
}

// The individual document and the checked school compilation render the same
// report representation; neither rebuilds the submission from live drafts.
export function TeachingReportView({report,preview=false}:{report:TeachingReport;preview?:boolean}) {
  return (
    <div className={preview ? "teaching-report-preview" : "print-only teaching-print"}>
      {report.sections.map((section, i) => (
        <section
          key={i}
          className={`report-page report-${section.orientation}`}
        >
          <header>
            <h1>{section.title}</h1>
          </header>
          {section.blocks.map((block, j) =>
            block.kind === "table" ? (
              <table key={j}>
                <colgroup>
                  {block.widths.map((w, n) => (
                    <col
                      key={n}
                      style={{
                        width: `${(w / block.widths.reduce((a, b) => a + b, 0)) * 100}%`,
                      }}
                    />
                  ))}
                </colgroup>
                <thead>
                  {!!block.layout?.groups.length&&<tr>{block.layout.groups.map(group=><th scope="colgroup" key={group.start} colSpan={group.span}>{group.label}</th>)}</tr>}
                  <tr>
                    {block.headers.map((h, n) => (
                      <th key={n}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, col) => {
                        const format=block.layout?.cells[r]?.[col];
                        return format?.covered?null:<td key={col} rowSpan={format?.span} colSpan={format?.colSpan} style={reportCellCss(format)}>{reportCellText(cell,format?.style)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : block.kind === "heading" ? (
              <h2 key={j}>{block.text}</h2>
            ) : (
              <p key={j}>{block.text}</p>
            ),
          )}
        </section>
      ))}
    </div>
  );
}
