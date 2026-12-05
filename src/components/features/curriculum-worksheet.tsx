"use client";
import { Fragment, useEffect, useRef } from "react";
import { Plus, MinusCircle } from "lucide-react";
import type { Context } from "@/lib/models";
import {
  type CurriculumDocument,
  type WeekRule,
  weekRule,
} from "@/lib/curriculum-design";
import type {
  CurriculumTableModel,
  WorksheetColumn,
  WorksheetRowModel,
} from "@/lib/curriculum-engine";
import { HourInput, WeekCountInput, formatDesignHours as format } from "./curriculum-enhanced-controls";
import { CurriculumRowSubjectV4 } from "./curriculum-subject-row-v4";

const signedHours = (n: number | null) =>
  n === null ? "—" : (n > 0 ? "+" : "") + format(n);

export type WorksheetEditorState = {
  doc: CurriculumDocument;
  locked: boolean;
  saving: boolean;
};

export function CurriculumWorksheet({
  context: c,
  model,
  view,
  cohort,
  currentYear,
  displayGrades,
  credits,
  paired,
  readOnly,
  editable,
  catalogEditable,
  pendingEdit,
  wideMobile,
  states,
  issueCellKeys,
  onChangeValue,
  onPaste,
  onDraftChange,
  onTermWeeksChange,
  onOpenAdjust,
  onSubjectSaved,
  onAddGroup,
  onExcludeSubject,
  canExcludeSubject,
}: {
  context: Context;
  model: CurriculumTableModel;
  view: "cohort" | "operating";
  cohort: number;
  currentYear: number;
  displayGrades: readonly number[];
  credits: boolean;
  paired: boolean;
  readOnly: boolean;
  editable: boolean;
  catalogEditable: boolean;
  pendingEdit: boolean;
  wideMobile: boolean;
  states: Record<string, WorksheetEditorState | undefined>;
  issueCellKeys: ReadonlyMap<string, "error" | "review">;
  onChangeValue: (subjectId: string, col: WorksheetColumn, value: number) => void | boolean;
  onPaste: (
    text: string,
    rowIndex: number,
    colIndex: number,
    rows: readonly WorksheetRowModel[],
    columns: readonly WorksheetColumn[],
  ) => boolean;
  onDraftChange: (cellId: string, dirty: boolean) => void;
  onTermWeeksChange: (
    planId: string,
    year: number,
    semester: 1 | 2,
    rule: WeekRule,
  ) => void;
  onOpenAdjust: (detail: {
    planId: string;
    subjectId: string;
    grade: number;
    semester: number;
  }) => void;
  onSubjectSaved: () => void;
  onAddGroup?: (groupId: string) => void;
  onExcludeSubject?: (subjectId: string) => void;
  canExcludeSubject?: (subjectId: string) => boolean;
}) {
  const { columns, sections, allRows, showReference, grandTotal, studentTotal, subjectCounts } =
    model;
  // Keep the underlying sections stable for exports; the worksheet combines
  // autonomy into the subject area without summing it twice.
  const subjectSection = sections.find(s => s.area === "subject");
  const autonomySection = sections.find(s => s.area === "autonomy");
  const displaySections = subjectSection && autonomySection ? sections.filter(s=>s.area!=="autonomy").map(s=>{
    if (s.area !== "subject") return s;
    const normalTotal=s.subtotal.normalTotal+autonomySection.subtotal.normalTotal;
    const freeTotal=s.subtotal.freeTotal+autonomySection.subtotal.freeTotal;
    const standardHours=s.subtotal.standardHours;
    return {...s, groups:[...s.groups,...autonomySection.groups], rowCount:s.rowCount+autonomySection.rowCount,
      subtotal:{...s.subtotal,label:"교과 시수 합계",normalTotal,freeTotal,
        normalDiff:standardHours===null?null:normalTotal-standardHours,
        freeDiff:standardHours===null?null:freeTotal-standardHours,
        columnTotals:s.subtotal.columnTotals.map((n,i)=>n+autonomySection.subtotal.columnTotals[i])}};
  }) : sections.map(s=>s.area==="autonomy"?{...s,shortLabel:"교과"}:s);
  const duration = c.grades.length + "개년";
  const unit = credits ? "학점" : "시간";
  const tableRef = useRef<HTMLTableElement>(null);
  useEffect(() => {
    const table = tableRef.current;
    const area = table?.querySelector<HTMLElement>("thead .cv3-area-head");
    const group = table?.querySelector<HTMLElement>("thead .cv2-group-head");
    if (!table || !area || !group) return;
    const sync = () => {
      table.style.setProperty("--cv3-frozen-area-actual", area.getBoundingClientRect().width + "px");
      table.style.setProperty("--cv3-frozen-group-actual", group.getBoundingClientRect().width + "px");
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(area); observer.observe(group);
    return () => observer.disconnect();
  }, [paired, model, wideMobile]);

  const hourInputLabel = (subjectName: string, col: WorksheetColumn) =>
    `${subjectName} ${col.grade}학년 ${col.semester}학기 ${
      credits
        ? "학점"
        : col.field === "weekly"
          ? "주당 시수"
          : col.field === "freeTotal"
            ? "자유학기 총시수"
            : col.field === "freeWeekly"
              ? "자유학기 주당 시수"
              : col.field === "freeAdjustment"
                ? "자유학기 조정 시수"
                : "최종 시수"
    }`;

  // Group paired columns into 2nd-row semester header spans
  const termHeaders: {
    key: string;
    grade: number;
    semester: number;
    plan: WorksheetColumn["plan"];
    isFree: boolean;
    colSpan: number;
    isGradeEnd: boolean;
  }[] = [];
  if (paired) {
    for (const grade of displayGrades) {
      for (const semester of [1, 2] as const) {
        const normalCols = columns.filter(
          (col) => col.grade === grade && col.semester === semester && !col.isFreeColumn,
        );
        const freeCols = columns.filter(
          (col) => col.grade === grade && col.semester === semester && col.isFreeColumn,
        );
        if (normalCols.length) {
          termHeaders.push({
            key: `${grade}-${semester}-normal`,
            grade,
            semester,
            plan: normalCols[0].plan,
            isFree: false,
            colSpan: normalCols.length,
            isGradeEnd: semester === 2 && freeCols.length === 0,
          });
        }
        if (freeCols.length) {
          termHeaders.push({
            key: `${grade}-${semester}-free`,
            grade,
            semester,
            plan: freeCols[0].plan,
            isFree: true,
            colSpan: freeCols.length,
            isGradeEnd: semester === 2,
          });
        }
      }
    }
  }

  return (
    <div
      id="curriculum-weekly-table"
      className={`cv2-table-scroll cv3-unified-scroll ${wideMobile ? "" : "desktop-only"}`}
      role="region"
      tabIndex={0}
      aria-label="교육과정 통합 시수 편성표"
    >
      <p className="sr-only">
        교과, 학교자율시간, 창의적 체험활동, 자유학기 활동이 하나의 표로 연결되어 있습니다.
        방향키로 편집 가능한 셀을 이동하고, Enter는 아래, Shift+Enter는 위로 이동합니다.
        Esc는 입력 취소, Ctrl+Z는 실행 취소입니다.
      </p>
      <table
        ref={tableRef}
        className={"cv2-table cv3-unified-table" + (paired ? " cv2-paired-table" : "")}
        data-input-unit={credits ? "credits" : paired ? "paired" : columns[0]?.field ?? "total"}
        data-readonly={readOnly ? "" : undefined}
      >
        <thead>
          <tr>
            {paired ? (
              <th className="cv3-reference-band" colSpan={showReference ? 8 : 3}>
                기준 및 편성 결과
              </th>
            ) : (
              <>
            <th className="cv3-area-head" rowSpan={paired ? 3 : 2}>
              영역
            </th>
            <th className="cv2-group-head" rowSpan={paired ? 3 : 2}>
              교과(군)
            </th>
            <th className="cv2-subject-head" rowSpan={paired ? 3 : 2}>
              교과목·활동
            </th>
            {showReference && (
              <>
                <th rowSpan={3} className="cv2-reference-head">
                  기준
                  <br />
                  시수
                </th>
                <th colSpan={2} className="cv2-reference-head cv3-ref-group">
                  학기제
                </th>
                <th colSpan={2} className="cv2-reference-head cv3-ref-group">
                  자유학기제
                </th>
              </>
            )}
              </>
            )}
            {displayGrades.map((g) => {
              const span = columns.filter((col) => col.grade === g).length;
              return (
                <th
                  key={g}
                  colSpan={Math.max(1, span)}
                  className={paired ? "cv2-paired-grade" : "cv3-grade-head"}
                  data-grade={g}
                >
                  {g}학년{" "}
                  <small>
                    {view === "cohort" ? cohort + g - 1 : currentYear}학년도
                  </small>
                </th>
              );
            })}
            {!showReference && (
              <th rowSpan={paired ? 3 : 2} className="cv2-total-head">
                {view === "cohort" ? `${duration} 합계` : "연간 합계"}
              </th>
            )}
          </tr>
          {paired && (
            <tr className="cv2-paired-term-row">
            <th className="cv3-area-head" rowSpan={2}>
              영역
            </th>
            <th className="cv2-group-head" rowSpan={2}>
              교과(군)
            </th>
            <th className="cv2-subject-head" rowSpan={2}>
              교과목·활동
            </th>
            {showReference && (
              <>
                <th rowSpan={2} className="cv2-reference-head">
                  기준
                  <br />
                  시수
                </th>
                <th colSpan={2} className="cv2-reference-head cv3-ref-group">
                  학기제
                </th>
                <th colSpan={2} className="cv2-reference-head cv3-ref-group">
                  자유학기제
                </th>
              </>
            )}
              {termHeaders.map((hdr) => {
                const state = hdr.plan ? states[hdr.plan.id] : undefined;
                const rule = state ? weekRule(state.doc, hdr.grade, hdr.semester) : null;
                return (
                  <th
                    colSpan={hdr.colSpan}
                    key={hdr.key}
                    className={
                      (hdr.isGradeEnd ? "cv2-grade-end" : "cv2-term-end") +
                      (hdr.isFree ? " cv2-free-heading" : "")
                    }
                    data-grade={hdr.grade}
                  >
                    <span>
                      {hdr.isFree ? "자유학기 " : ""}
                      {hdr.semester}학기
                    </span>
                    {rule && hdr.plan && !hdr.isFree && !readOnly && editable && state?.locked ? (
                      <WeekCountInput
                        ariaLabel={`${hdr.grade}학년 ${hdr.semester}학기 편성 주수`}
                        title={rule.status === "confirmed" ? "확정 주수" : "잠정 주수"}
                        value={rule.count}
                        disabled={state.saving}
                        onChange={(count) =>
                          onTermWeeksChange(
                            hdr.plan!.id,
                            state.doc.cohortYear + hdr.grade - 1,
                            hdr.semester as 1 | 2,
                            { ...rule, count },
                          )
                        }
                      />
                    ) : (
                      rule && <small>{rule.count}주</small>
                    )}
                  </th>
                );
              })}
            </tr>
          )}
          <tr>
              {paired && showReference &&
                [0, 1].map((i) => (
                  <Fragment key={i}>
                    <th className="cv2-reference-head">
                      편성
                      <br />
                      시수
                    </th>
                    <th className="cv2-reference-head">
                      20%
                      <br />
                      증감
                    </th>
                  </Fragment>
                ))}
            {columns.map((col, i) => (
              <th
                key={i}
                data-grade={col.grade}
                data-hour-kind={paired ? col.field : undefined}
                className={
                  (col.field === "weekly" || col.field === "freeWeekly"
                    ? ""
                    : "cv2-derived-head") +
                  (col.isGradeEnd
                    ? " cv2-grade-end"
                    : col.isTermEnd
                      ? " cv2-term-end"
                      : "")
                }
              >
                {paired ? (
                  col.field === "weekly" || col.field === "freeWeekly" ? (
                    "주당"
                  ) : col.field === "freeAdjustment" ? (
                    "조정"
                  ) : (
                    "총시수"
                  )
                ) : (
                  <>
                    {col.field === "year" ? "연간" : `${col.semester}학기`}
                    <small className="cv2-column-unit">
                      {credits ? "학점" : col.field === "weekly" ? "주당" : "총시수"}
                    </small>
                  </>
                )}
              </th>
            ))}
          </tr>
        </thead>

        {displaySections.map((section) => {
          let areaRendered = false;
          return (
            <tbody
              key={section.area}
              className="cv2-body-group cv3-area-body"
              data-area={section.area}
            >
              {section.groups.map((group) =>
                group.rows.map((row, rowInGroupIdx) => {
                  const activitySection = section.area === "creative" || section.area === "free";
                  const isClub = (name:string) => /동아리|스포츠클럽/.test(name);
                  const clubRows = section.area === "creative" ? group.rows.filter(r=>isClub(r.subject.name)) : [];
                  const contiguousClub = clubRows.length > 1 && clubRows.every((r,i)=>group.rows.indexOf(r)===group.rows.indexOf(clubRows[0])+i);
                  const clubChild = contiguousClub && isClub(row.subject.name);
                  const mergeLabel = activitySection && !clubChild;
                  const showAreaCell = !areaRendered;
                  if (showAreaCell) areaRendered = true;
                  return (
                    <tr
                      key={row.subject.id}
                      className={rowInGroupIdx === 0 ? "cv3-group-start" : undefined}
                    >
                      {showAreaCell && (
                        <td rowSpan={section.rowCount} className="cv3-area-cell">
                          {section.shortLabel}
                        </td>
                      )}
                      {(!activitySection && rowInGroupIdx === 0 || clubChild && row === clubRows[0]) && (
                        <td
                          rowSpan={activitySection ? clubRows.length : group.rows.length}
                          className="cv2-group-cell"
                        >
                          <div className={onAddGroup ? "cv3-row-label-with-action" : undefined}>
                            <span>{clubChild ? "동아리활동" : group.groupName}</span>
                            {onAddGroup && <button type="button" className="cv3-row-action no-print"
                              aria-label={group.groupName + " 과목 추가"} title="과목 추가"
                              onClick={() => onAddGroup(group.groupId)}><Plus size={15}/></button>}
                          </div>
                        </td>
                      )}
                      <th scope="row" colSpan={mergeLabel ? 2 : 1} className={mergeLabel ? "cv2-subject-cell cv3-merged-activity" : "cv2-subject-cell"}>
                        <div className={onExcludeSubject ? "cv3-row-label-with-action" : undefined}>
                         <CurriculumRowSubjectV4
                          context={c}
                          subjectId={row.subject.id}
                          disabled={readOnly || !editable || !catalogEditable || pendingEdit}
                          onSaved={onSubjectSaved}
                        />
                         {onExcludeSubject && <button type="button" className="cv3-row-action cv3-row-exclude no-print"
                           aria-label={row.subject.name + " 편성 제외"}
                           title={canExcludeSubject?.(row.subject.id) ? "편성 제외" : "기존 시수 또는 선택과목군을 먼저 정리해 주세요"}
                           disabled={!canExcludeSubject?.(row.subject.id)}
                           onClick={() => onExcludeSubject(row.subject.id)}><MinusCircle size={15}/></button>}
                         </div>
                         {mergeLabel && onAddGroup && rowInGroupIdx === 0 && <button type="button" className="cv3-row-action no-print"
                           aria-label={section.label + " 활동 추가"} onClick={()=>onAddGroup(group.groupId)}><Plus size={14}/></button>}
                      </th>
                      {showReference && (
                        <>
                          {rowInGroupIdx === 0 && (
                            <td
                              rowSpan={group.rows.length}
                              className="cv2-reference-cell"
                            >
                              {group.standardHours !== null
                                ? group.standardHours.toLocaleString()
                                : "—"}
                            </td>
                          )}
                          <td className="cv2-reference-cell">
                            {row.normalTotal.toLocaleString()}
                          </td>
                          {rowInGroupIdx === 0 && (
                            <td
                              rowSpan={group.rows.length}
                              className="cv2-reference-cell"
                              data-variance={group.normalTone}
                            >
                              {signedHours(group.normalDiff)}
                            </td>
                          )}
                          <td className="cv2-reference-cell">
                            {row.freeTotal.toLocaleString()}
                          </td>
                          {rowInGroupIdx === 0 && (
                            <td
                              rowSpan={group.rows.length}
                              className="cv2-reference-cell"
                              data-variance={group.freeTone}
                            >
                              {signedHours(group.freeDiff)}
                            </td>
                          )}
                        </>
                      )}
                      {columns.map((col, colIdx) => {
                        const cellValue = row.values[colIdx];
                        const state = col.plan ? states[col.plan.id] : undefined;
                        const adjustment = row.otherAdjustments[colIdx];
                        const canEditCell =
                          !readOnly &&
                          editable &&
                          !!state?.locked &&
                          cellValue !== null &&
                          col.field !== "year";
                        const issueLevel = issueCellKeys.get(
                          `${row.subject.id}|${col.grade}|${col.semester}`,
                        );
                        return (
                          <td
                            key={colIdx}
                            data-grade={col.grade}
                            data-hour-kind={paired ? col.field : undefined}
                            data-validation-issue={issueLevel}
                            className={
                              (col.field === "total" || col.field === "freeTotal"
                                ? "cv2-total-cell"
                                : "") +
                              (col.isGradeEnd
                                ? " cv2-grade-end"
                                : col.isTermEnd
                                  ? " cv2-term-end"
                                  : "")
                            }
                          >
                            {cellValue === null ? (
                              "—"
                            ) : readOnly || col.field === "year" ? (
                              <span
                                className={
                                  col.field === "weekly" || col.field === "freeWeekly"
                                    ? "cv3-readonly-weekly"
                                    : col.field === "freeAdjustment"
                                      ? cellValue !== 0
                                        ? "cv3-readonly-adjust"
                                        : "cv3-readonly-muted"
                                      : "cv2-year-sum"
                                }
                              >
                                {col.field === "freeAdjustment"
                                  ? cellValue === 0
                                    ? ""
                                    : signedHours(cellValue)
                                  : cellValue === 0 && readOnly
                                    ? ""
                                    : format(cellValue)}
                              </span>
                            ) : (
                              <HourInput
                                key={`${row.subject.id}-${col.grade}-${col.semester}-${col.field}`}
                                cellKey={`${row.rowIndex}-${colIdx}`}
                                value={cellValue}
                                signed={col.field === "freeAdjustment"}
                                disabled={!canEditCell}
                                ariaLabel={hourInputLabel(row.subject.name, col)}
                                onDraftChange={(dirty) =>
                                  onDraftChange(`${row.rowIndex}-${colIdx}`, dirty)
                                }
                                onChange={(value) =>
                                  onChangeValue(row.subject.id, col, value)
                                }
                                onPaste={(text) =>
                                  onPaste(text, row.rowIndex, colIdx, allRows, columns)
                                }
                              />
                            )}
                            {!credits &&
                              !readOnly &&
                              (!paired || col.field === "total") &&
                              col.field !== "year" &&
                              canEditCell && (
                                <button
                                  type="button"
                                  className={
                                    "cv2-adjust-btn" +
                                    (paired && adjustment !== 0 ? " cv2-adjust-value" : "")
                                  }
                                  aria-label={`${row.subject.name} ${col.grade}학년 ${col.semester}학기 조정 시수 설정`}
                                  title="학기별 조정 시수 설정"
                                  onClick={() =>
                                    onOpenAdjust({
                                      planId: col.plan!.id,
                                      subjectId: row.subject.id,
                                      grade: col.grade,
                                      semester: col.semester,
                                    })
                                  }
                                >
                                  {paired && adjustment !== 0
                                    ? (adjustment > 0 ? "+" : "") + adjustment
                                    : "조정"}
                                </button>
                              )}
                          </td>
                        );
                      })}
                      {!showReference && (
                        <td className="cv2-row-sum">
                          {row.freeTotal.toLocaleString()}
                        </td>
                      )}
                    </tr>
                  );
                }),
              )}

              {section.area === "subject" && autonomySection && (
                <tr className="cv3-subtotal-row" data-area="autonomy">
                  <th colSpan={3} scope="row">학교자율시간 교과 시수 합계</th>
                  {showReference && <><td>—</td><td>{format(autonomySection.subtotal.normalTotal)}</td><td>—</td>
                    <td>{format(autonomySection.subtotal.freeTotal)}</td><td>—</td></>}
                  {columns.map((col,i)=><td key={i} data-grade={col.grade}>{col.field==="freeAdjustment"
                    ?signedHours(autonomySection.subtotal.columnTotals[i]):format(autonomySection.subtotal.columnTotals[i])}</td>)}
                  {!showReference && <td>{format(autonomySection.subtotal.freeTotal)}</td>}
                </tr>
              )}
              {section.area === "subject" && columns.some(col=>col.isFreeColumn) && (
                <tr className="cv3-subtotal-row" data-area="subject">
                  <th colSpan={3} scope="row">자유학기 교과 시수 합계</th>
                  {showReference && <td colSpan={5}>—</td>}
                  {columns.map((col,i)=><td key={i} data-grade={col.grade}>{col.isFreeColumn ?
                    (col.field==="freeAdjustment"?signedHours(section.subtotal.columnTotals[i]):format(section.subtotal.columnTotals[i])):""}</td>)}
                  {!showReference && <td/>}
                </tr>
              )}
              {/* Area subtotal row */}
              <tr className="cv3-subtotal-row" data-area={section.area}>
                <th colSpan={3} scope="row">
                  {section.subtotal.label}
                </th>
                {showReference && (
                  <>
                    <td>
                      {section.subtotal.standardHours !== null
                        ? section.subtotal.standardHours.toLocaleString()
                        : "—"}
                    </td>
                    <td>{section.subtotal.normalTotal.toLocaleString()}</td>
                    <td>{signedHours(section.subtotal.normalDiff)}</td>
                    <td>{section.subtotal.freeTotal.toLocaleString()}</td>
                    <td>{signedHours(section.subtotal.freeDiff)}</td>
                  </>
                )}
                {columns.map((col, colIdx) => (
                  <td
                    key={colIdx}
                    data-grade={col.grade}
                    data-hour-kind={paired ? col.field : undefined}
                    className={
                      (col.isGradeEnd
                        ? "cv2-grade-end"
                        : col.isTermEnd
                          ? "cv2-term-end"
                          : "")
                    }
                  >
                    {col.field === "freeAdjustment"
                      ? signedHours(section.subtotal.columnTotals[colIdx])
                      : format(section.subtotal.columnTotals[colIdx])}
                  </td>
                ))}
                {!showReference && (
                  <td>{section.subtotal.freeTotal.toLocaleString()}</td>
                )}
              </tr>
            </tbody>
          );
        })}

        <tfoot>
          {/* Grand total row */}
          <tr className="cv3-grand-total-row">
            <th colSpan={3} scope="row">
              {grandTotal.label}
            </th>
            {showReference && (
              <>
                <td>
                  {grandTotal.standardHours !== null
                    ? grandTotal.standardHours.toLocaleString()
                    : "—"}
                </td>
                <td>{grandTotal.normalTotal.toLocaleString()}</td>
                <td>{signedHours(grandTotal.normalDiff)}</td>
                <td>{grandTotal.freeTotal.toLocaleString()}</td>
                <td>{signedHours(grandTotal.freeDiff)}</td>
              </>
            )}
            {columns.map((col, colIdx) => (
              <td
                key={colIdx}
                data-grade={col.grade}
                data-hour-kind={paired ? col.field : undefined}
                className={
                  col.isGradeEnd
                    ? "cv2-grade-end"
                    : col.isTermEnd
                      ? "cv2-term-end"
                      : undefined
                }
              >
                {col.field === "freeAdjustment"
                  ? signedHours(grandTotal.columnTotals[colIdx])
                  : format(grandTotal.columnTotals[colIdx])}
              </td>
            ))}
            {!showReference && (
              <td>
                {grandTotal.freeTotal.toLocaleString()}
                <small className="cv3-unit-suffix">{unit}</small>
              </td>
            )}
          </tr>

          {/* Student 1-person actual completion total row (shown whenever choiceSets exist) */}
          {studentTotal && (
            <tr className="cv3-student-total-row">
              <th colSpan={3} scope="row">
                학생 1인 이수 합계
              </th>
              {showReference && (
                <>
                  <td>
                    {grandTotal.standardHours !== null
                      ? grandTotal.standardHours.toLocaleString()
                      : "—"}
                  </td>
                  <td>
                    {studentTotal.normalTotal !== null
                      ? studentTotal.normalTotal.toLocaleString()
                      : "확인 필요"}
                  </td>
                  <td>{signedHours(studentTotal.normalDiff)}</td>
                  <td>
                    {studentTotal.freeTotal !== null
                      ? studentTotal.freeTotal.toLocaleString()
                      : "확인 필요"}
                  </td>
                  <td>{signedHours(studentTotal.freeDiff)}</td>
                </>
              )}
              {columns.map((col, colIdx) => {
                const v = studentTotal.columnTotals[colIdx];
                return (
                  <td
                    key={colIdx}
                    data-grade={col.grade}
                    className={
                      col.isGradeEnd
                        ? "cv2-grade-end"
                        : col.isTermEnd
                          ? "cv2-term-end"
                          : undefined
                    }
                  >
                    {v !== null ? format(v) : ""}
                  </td>
                );
              })}
              {!showReference && (
                <td>
                  {studentTotal.freeTotal !== null
                    ? studentTotal.freeTotal.toLocaleString()
                    : "확인 필요"}
                </td>
              )}
            </tr>
          )}

          {/* Per-semester subject count row (Curriculum 3.0 Spec V-3-아) */}
          <tr className="cv3-subject-count-row">
            <th colSpan={3} scope="row">
              전체 교과목 수
              {subjectCounts.hasChoiceDifference && (
                <small className="cv3-count-note"> (이수/개설)</small>
              )}
            </th>
            {showReference && (
              <td colSpan={5} className="cv3-count-caption">
                교과·학교자율시간 기준 (창체·자유학기 활동 제외)
              </td>
            )}
            {columns.map((col, colIdx) => {
              const entry = subjectCounts.columns[colIdx];
              if (!entry) {
                return (
                  <td
                    key={colIdx}
                    data-grade={col.grade}
                    className={
                      col.isGradeEnd
                        ? "cv2-grade-end"
                        : col.isTermEnd
                          ? "cv2-term-end"
                          : undefined
                    }
                  />
                );
              }
              const showDual =
                entry.student !== null && entry.student !== entry.offered;
              return (
                <td
                  key={colIdx}
                  data-grade={col.grade}
                  className={
                    col.isGradeEnd
                      ? "cv2-grade-end"
                      : col.isTermEnd
                        ? "cv2-term-end"
                        : undefined
                  }
                >
                  {showDual ? `${entry.student}/${entry.offered}` : `${entry.offered}과목`}
                </td>
              );
            })}
            {!showReference && <td />}
          </tr>
          {c.schoolType === "중학교" && !credits && (
            <tr className="cv3-subject-count-row">
              <th colSpan={3} scope="row">제한 적용 이수 교과목 수 (8개 이내)</th>
              {showReference && <td colSpan={5} className="cv3-count-caption">학생별 최대 이수 과목 수 · 체육·예술 등 예외 제외</td>}
              {columns.map((col,colIdx) => {
                const count = subjectCounts.columns[colIdx]?.limited;
                return <td key={colIdx} data-grade={col.grade}
                  data-count-over={typeof count === "number" && count > 8 ? "true" : undefined}>
                  {typeof count === "number" ? `${count} / 8` : count === null ? "확인 필요" : ""}
                </td>;
              })}
              {!showReference && <td/>}
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}
