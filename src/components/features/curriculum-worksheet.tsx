"use client";
import { Fragment, useRef, useState } from "react";
import { Plus, MinusCircle, Combine, Split } from "lucide-react";
import type { Context } from "@/lib/models";
import {
  type CurriculumDocument,
  type WeekRule,
  weekRule,
} from "@/lib/curriculum-design";
import { useCurriculumFrozenColumns, usePageStickyTableHeader } from "./use-page-sticky-table-header";
import { activityGroupCells } from "@/lib/curriculum-activity-groups";
import { curriculumDisplaySections, mergedGroupHours } from "@/lib/curriculum-engine";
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
  tableId = "curriculum-weekly-table",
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
    trigger: HTMLButtonElement;
    planId: string;
    subjectId: string;
    grade: number;
    semester: number;
  }) => void;
  onSubjectSaved: () => void;
  onAddGroup?: (groupId: string) => void;
  onExcludeSubject?: (subjectId: string) => void;
  canExcludeSubject?: (subjectId: string) => boolean;
  tableId?: string;
}) {
  const { columns, sections, allRows, showReference, grandTotal, studentTotal, subjectCounts } =
    model;
  const [mergedGroups,setMergedGroups] = useState<Set<string>>(()=>new Set());
  function toggleGroup(key:string) {
    setMergedGroups(previous=>{
      const next=new Set(previous);
      if(!next.delete(key)) next.add(key);
      return next;
    });
  }
  const autonomySection = sections.find(s=>s.area==="autonomy");
  const displaySections = curriculumDisplaySections(sections);
  const duration = c.grades.length + "개년";
  const unit = credits ? "학점" : "시간";
  const tableRef = useRef<HTMLTableElement>(null);
  usePageStickyTableHeader(tableRef, wideMobile);
  useCurriculumFrozenColumns(tableRef, `${paired}:${wideMobile}:${columns.length}:${sections.length}`);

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
      id={tableId}
      className={`cv2-table-scroll cv3-unified-scroll ep-curriculum-scroll ${wideMobile ? "" : "desktop-only"}`}
      role="region"
      tabIndex={0}
      aria-label="교육과정 통합 시수 편성표"
    >
      <p className="sr-only">
        교과, 학교자율시간, 창의적 체험활동, 자유학기 활동이 하나의 표로 연결되어 있습니다.
        {!readOnly && <>방향키로 편집 가능한 셀을 이동하고, Enter는 아래, Shift+Enter는 위로 이동합니다. Esc는 입력 취소, Ctrl+Z는 실행 취소입니다.</>}
      </p>
      <table
        ref={tableRef}
        className={"ep-curriculum-table cv2-table cv3-unified-table" + (paired ? " cv2-paired-table" : "")}
        data-input-unit={credits ? "credits" : paired ? "paired" : columns[0]?.field ?? "total"}
        data-readonly={readOnly ? "" : undefined}
      >
        <colgroup>
          <col className="ct-area-col cv3-area-col" />
          <col className="ct-group-col cv3-group-col" />
          <col className="ct-subject-col cv3-subject-col" />
        </colgroup>
        <thead>
          <tr>
            {paired ? (
              <th className="ct-band-head cv3-reference-band" colSpan={showReference ? 8 : 3}>
                기준 및 편성 결과
              </th>
            ) : (
              <>
            <th className="ct-band-head ct-area-head cv3-area-head" rowSpan={2}>
              영역
            </th>
            <th className="ct-band-head ct-group-head cv2-group-head" rowSpan={2}>
              교과(군)
            </th>
            <th className="ct-band-head ct-subject-head cv2-subject-head" rowSpan={2}>
              교과목·활동
            </th>
            {showReference && (
              <>
                <th rowSpan={3} className="ct-band-head cv2-reference-head">
                  기준
                  <br />
                  시수
                </th>
                <th colSpan={2} className="ct-band-head cv2-reference-head cv3-ref-group">
                  학기제
                </th>
                <th colSpan={2} className="ct-band-head cv2-reference-head cv3-ref-group">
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
                  className={"ct-grade-head " + (paired ? "cv2-paired-grade" : "cv3-grade-head")}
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
              <th rowSpan={paired ? 3 : 2} className="ct-band-head cv2-total-head">
                {view === "cohort" ? `${duration} 합계` : "연간 합계"}
              </th>
            )}
          </tr>
          {paired && (
            <tr className="ct-sub-header-row cv2-paired-term-row">
            <th className="ct-sub-head ct-area-head cv3-area-head" rowSpan={2}>
              영역
            </th>
            <th className="ct-sub-head ct-group-head cv2-group-head" rowSpan={2}>
              교과(군)
            </th>
            <th className="ct-sub-head ct-subject-head cv2-subject-head" rowSpan={2}>
              교과목·활동
            </th>
            {showReference && (
              <>
                <th rowSpan={2} className="ct-sub-head cv2-reference-head">
                  기준
                  <br />
                  시수
                </th>
                <th colSpan={2} className="ct-sub-head cv2-reference-head cv3-ref-group">
                  학기제
                </th>
                <th colSpan={2} className="ct-sub-head cv2-reference-head cv3-ref-group">
                  자유학기제
                </th>
              </>
            )}
              {termHeaders.map((hdr) => {
                const state = hdr.plan ? states[hdr.plan.id] : undefined;
                const rule = state ? weekRule(state.doc, hdr.grade, hdr.semester) : null;
                const split = hdr.colSpan === 2 && !hdr.isFree;
                const weekCell = (<>{rule && hdr.plan && !hdr.isFree && !readOnly && editable && state?.locked ? (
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
                    )}</>);
                const edge = hdr.isGradeEnd ? "cv2-grade-end" : "cv2-term-end";
                return (
                  <Fragment key={hdr.key}>
                    <th colSpan={split ? 1 : hdr.colSpan} data-grade={hdr.grade}
                      className={"ct-term-head " + (split ? "" : edge) + (hdr.isFree ? " cv2-free-heading" : "")}>
                      <span>{hdr.isFree ? "자유학기 " : ""}{hdr.semester}학기</span>
                      {!split && weekCell}
                    </th>
                    {split && <th className={"ct-term-head "+edge} data-grade={hdr.grade}>{weekCell}</th>}
                  </Fragment>
                );
              })}
            </tr>
          )}
          <tr>
              {paired && showReference &&
                [0, 1].map((i) => (
                  <Fragment key={i}>
                    <th className="ct-sub-head cv2-reference-head">
                      편성
                      <br />
                      시수
                    </th>
                    <th className="ct-sub-head cv2-reference-head">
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
                  "ct-term-head" +
                  (col.field === "weekly" || col.field === "freeWeekly"
                    ? ""
                    : " cv2-derived-head") +
                  (col.isGradeEnd
                    ? " cv2-grade-end"
                    : col.isTermEnd
                      ? " cv2-term-end"
                      : "")
                }
              >
                {paired ? (
                  col.field === "weekly" || col.field === "freeWeekly" ? (
                    "주당 시수"
                  ) : col.field === "freeAdjustment" ? (
                    "조정"
                  ) : (
                    "총시수"
                  )
                ) : (
                  <>
                    {col.field === "year" ? "연간" : `${col.semester}학기`}
                    <small className="ct-column-unit cv2-column-unit">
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
              {section.groups.map((group) => {
                const mergeKey = JSON.stringify([cohort,view,group.area,group.groupId]);
                const canMerge = group.rows.length>1 && group.area==="subject";
                const merged = canMerge && mergedGroups.has(mergeKey) ? mergedGroupHours(group) : null;
                const groupCells = activityGroupCells(group.groupName, group.rows, section.area === "creative");
                return group.rows.map((row, rowInGroupIdx) => {
                  const creative = section.area === "creative";
                  const mergeLabel = section.area === "free";
                  const groupCell = groupCells[rowInGroupIdx];
                  const fixedCreative = creative && /^(자율(?:[·⋅ㆍ]자치)?|동아리|봉사|진로)활동$/.test(row.subject.name.replace(/\s/g, ""));
                  const showExclude = !!onExcludeSubject && !fixedCreative;
                  const addMerged = !!onAddGroup && rowInGroupIdx === 0;
                  const showAreaCell = !areaRendered;
                  if (showAreaCell) areaRendered = true;
                  return (
                    <tr
                      key={row.subject.id}
                      className={groupCell.first ? "ct-group-start cv3-group-start" : undefined}
                    >
                      {showAreaCell && (
                        <td rowSpan={section.rowCount} className="ct-area-cell cv3-area-cell">
                          {section.shortLabel}
                        </td>
                      )}
                      {!mergeLabel && groupCell.first && (
                        <td
                          rowSpan={groupCell.span}
                          className="ct-group-cell cv2-group-cell"
                        >
                          <div className={onAddGroup ? "cv3-row-label-with-action" : undefined}>
                            <span>{groupCell.label}</span>
                            {canMerge && <button type="button" className="cv3-row-action no-print"
                              aria-label={group.groupName+" 시수 "+(merged?"병합 해제":"병합")}
                              title={merged?"병합 해제 후 과목별 편집":"시수 병합 · 과목별 원본 유지"}
                              aria-pressed={!!merged} disabled={pendingEdit}
                              onClick={()=>toggleGroup(mergeKey)}>{merged?<Split size={15}/>:<Combine size={15}/>}</button>}
                            {onAddGroup && <button type="button" className="cv3-row-action no-print"
                              aria-label={creative ? groupCell.label + " 활동 목록 관리" : group.groupName + " 과목 추가"} title={creative ? "등록된 창체 활동 목록 관리" : "과목 추가"}
                              onClick={() => onAddGroup(group.groupId)}><Plus size={15}/></button>}
                          </div>
                        </td>
                      )}
                      <th scope="row" colSpan={mergeLabel ? 2 : 1} className={mergeLabel ? "ct-subject-cell cv2-subject-cell cv3-merged-activity" : "ct-subject-cell cv2-subject-cell"}>
                        <div className={showExclude || (mergeLabel && addMerged) ? "cv3-row-label-with-action" : undefined}>
                         <CurriculumRowSubjectV4
                          context={c}
                          subjectId={row.subject.id}
                          disabled={readOnly || !editable || !catalogEditable || pendingEdit || fixedCreative}
                          onSaved={onSubjectSaved}
                        />
                         {showExclude && onExcludeSubject && <button type="button" className="cv3-row-action cv3-row-exclude no-print"
                           aria-label={row.subject.name + " 편성 제외"}
                           title={canExcludeSubject?.(row.subject.id) ? "편성 제외" : "기존 시수 또는 선택과목군을 먼저 정리해 주세요"}
                           disabled={!canExcludeSubject?.(row.subject.id)}
                           onClick={() => onExcludeSubject(row.subject.id)}><MinusCircle size={15}/></button>}
                         {mergeLabel && addMerged && onAddGroup && <button type="button" className="cv3-row-action no-print"
                           aria-label={section.label + " 활동 추가"} onClick={()=>onAddGroup(group.groupId)}><Plus size={14}/></button>}
                         </div>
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
                          {(!merged || rowInGroupIdx===0) && <td className="cv2-reference-cell" rowSpan={merged?group.rows.length:1}>
                            {merged?format(merged.normal):row.normalTotal.toLocaleString()}
                          </td>}
                          {rowInGroupIdx === 0 && (
                            <td
                              rowSpan={group.rows.length}
                              className="cv2-reference-cell"
                              data-variance={group.normalTone}
                            >
                              {signedHours(group.normalDiff)}
                              {merged && merged.normalPercent!==null && <small> ({format(merged.normalPercent)}%)</small>}
                            </td>
                          )}
                          {(!merged || rowInGroupIdx===0) && <td className="cv2-reference-cell" rowSpan={merged?group.rows.length:1}>
                            {merged?format(merged.free):row.freeTotal.toLocaleString()}
                          </td>}
                          {rowInGroupIdx === 0 && (
                            <td
                              rowSpan={group.rows.length}
                              className="cv2-reference-cell"
                              data-variance={group.freeTone}
                            >
                              {signedHours(group.freeDiff)}
                              {merged && merged.freePercent!==null && <small> ({format(merged.freePercent)}%)</small>}
                            </td>
                          )}
                        </>
                      )}
                      {columns.map((col, colIdx) => {
                        if(merged && rowInGroupIdx!==0) return null;
                        const cellValue = merged ? merged.columns[colIdx] : row.values[colIdx];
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
                            rowSpan={merged?group.rows.length:1}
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
                            ) : merged ? (
                              <span aria-label={hourInputLabel(group.groupName,col)+" 편성 합계"}>{format(cellValue)}</span>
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
                                  aria-haspopup="dialog"
                                  onClick={(event) =>
                                    onOpenAdjust({
                                      trigger: event.currentTarget,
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
                      {!showReference && (!merged || rowInGroupIdx===0) && (
                        <td className="cv2-row-sum" rowSpan={merged?group.rows.length:1}>
                          {merged?format(merged.free):row.freeTotal.toLocaleString()}
                        </td>
                      )}
                    </tr>
                  );
                });
              })}
              {section.area === "subject" && autonomySection && (
                <tr className="ct-subtotal-row cv3-subtotal-row" data-area="autonomy">
                  <th colSpan={3} scope="row">학교자율시간 교과 시수 합계</th>
                  {showReference && <><td>—</td><td>{format(autonomySection.subtotal.normalTotal)}</td><td>—</td>
                    <td>{format(autonomySection.subtotal.freeTotal)}</td><td>—</td></>}
                  {columns.map((col,i)=><td key={i} data-grade={col.grade}>{col.field==="freeAdjustment"
                    ?signedHours(autonomySection.subtotal.columnTotals[i]):format(autonomySection.subtotal.columnTotals[i])}</td>)}
                  {!showReference && <td>{format(autonomySection.subtotal.freeTotal)}</td>}
                </tr>
              )}
              {section.area === "subject" && columns.some(col=>col.isFreeColumn) && (
                <tr className="ct-subtotal-row cv3-subtotal-row" data-area="subject">
                  <th colSpan={3} scope="row">자유학기 교과 시수 합계</th>
                  {showReference && <td colSpan={5}>—</td>}
                  {columns.map((col,i)=><td key={i} data-grade={col.grade}>{col.isFreeColumn ?
                    (col.field==="freeAdjustment"?signedHours(section.subtotal.columnTotals[i]):format(section.subtotal.columnTotals[i])):""}</td>)}
                  {!showReference && <td/>}
                </tr>
              )}
              {/* Area subtotal row */}
              <tr className="ct-subtotal-row cv3-subtotal-row" data-area={section.area}>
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
          <tr className="ct-grand-total-row cv3-grand-total-row">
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
            <tr className="ct-student-total-row cv3-student-total-row">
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
          <tr className="ct-subject-count-row cv3-subject-count-row">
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
            <tr className="ct-subject-count-row cv3-subject-count-row">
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
