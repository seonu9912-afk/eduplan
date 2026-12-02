"use client";

import { Disclosure } from "@/components/ui/disclosure";
import { useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Undo2, Redo2 } from "lucide-react";
import "./weekly-plan-grid.css";
import { Modal } from "@/components/common";
import { Button } from "@/components/ui/button";
import { emptyUnit, type TeachingUnit } from "@/lib/teaching";
import type { Context, Row } from "@/lib/models";
import {
  bindTeachingCalendarGrid,
  type TeachingWeek,
} from "@/lib/teaching-calendar-grid";
import type { LinkedCalendar } from "@/lib/teaching-calendar-context";
import type { AssessmentChoice } from "@/lib/teaching-authoring";
import { StandardPicker } from "./standards-picker";
import { LessonLinks } from "./assessment-links";
import { choicesForTeachingWeek } from "@/lib/assessment-week-linkage";
import { LessonEditor } from "./lesson-editor";
import { WeeklyContentReuse } from "./weekly-content-reuse";
import { WeeklyAssessmentReference } from "./weekly-assessment-reference";
import { WeeklyWritingProgress } from "./weekly-writing-progress";
import { CrossCurricularEditor } from "./cross-curricular-editor";
import { addMissingTeachingWeeks, missingTeachingWeeks, teachingWeekInTerm } from "@/lib/teaching-authoring-weeks";
import { weeklyWritingProgress } from "@/lib/weekly-writing-progress";
import { applyWeeklyAssessmentReference } from "@/lib/weekly-assessment-reference";
import type { ReportFormat } from "@/lib/teaching-format";
import { authoringLessonColumns } from "@/lib/school-teaching-format";

const fields = {
  title: { label: "단원명", max: 200 },
  content: { label: "평가요소", max: 5000 },
  method: { label: "수업방법(재구성)", max: 1000 },
  assessment_method: { label: "평가방법", max: 2000 },
  alignment: { label: "수업·평가 연계 주안점", max: 2000 },
  note: { label: "직접 작성 비고", max: 2000 },
} as const;
type Field = keyof typeof fields;
type Props = {
  context: Context;
  course: Row<"teaching_courses">;
  units: TeachingUnit[];
  calendar: LinkedCalendar;
  referenceWeeks?: TeachingWeek[];
  viewSemester?: number;
  schoolFormat?: ReportFormat|null;
  showAllFields?: boolean;
  choices: AssessmentChoice[];
  onOpenAssessment: (id: string, semester: number) => void;
  onChange: (units: TeachingUnit[]) => void;
  editable: boolean;
};

function moveCell(event: KeyboardEvent<HTMLTextAreaElement>) {
  // Plain arrows retain the caret behavior needed to edit multiline content.
  if (
    !event.altKey ||
    !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
  )
    return;
  const cell = event.currentTarget;
  const row = Number(cell.dataset.row);
  const column = Number(cell.dataset.column);
  const targetRow =
    row + (event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0);
  const targetColumn =
    column +
    (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0);
  const next = cell
    .closest("table")
    ?.querySelector<HTMLTextAreaElement>(
      `textarea[data-row="${targetRow}"][data-column="${targetColumn}"]`,
    );
  if (next) {
    event.preventDefault();
    next.focus();
  }
}

export function WeeklyPlanGrid({ calendar, referenceWeeks=calendar.weeks, ...props }: Props) {
  const {
    context,
    course,
    units,
    onChange,
    editable,
    choices,
    onOpenAssessment,
  } = props;
  const columns=authoringLessonColumns(props.schoolFormat,props.showAllFields);
  const hasColumn=(key:ReportFormat["lesson_columns"][number]["key"])=>columns.some(c=>c.key===key);
  const labelFor=(field:Field)=>props.schoolFormat?.lesson_columns.find(c=>c.key===field)?.label??fields[field].label;
  const mobileFields=columns.filter(c=>["content","method","assessment_method","alignment"].includes(c.key)).map(c=>c.key as Field);
  // Bind against the full year, then filter the view. Hidden semester data
  // stays in units, including when editing an older unattached plan.
  const bound = bindTeachingCalendarGrid(calendar.weeks, units);
  const term=course.semester===0?context.semesters.find(t=>t.number===props.viewSemester):undefined;
  const inView=(start:string,end:string)=>teachingWeekInTerm({start,end},term,context.semesters);
  const rows=bound.rows.filter(r=>inView(r.week.start,r.week.end));
  // Date-less or out-of-term legacy units remain reachable in either view.
  const visibleUnit=(u:TeachingUnit)=>inView(u.start,u.end)||!context.semesters.some(t=>t.start_date<=(u.end||u.start)&&t.end_date>=u.start);
  const unattached=bound.unattached.filter(visibleUnit);
  const visibleWeeks=rows.map(r=>r.week);
  const [weekAnchor, setWeekAnchor] = useState("");
  const [wide, setWide] = useState(false);
  const [manual,setManual]=useState(false);
  const referenceInView=referenceWeeks.filter(w=>inView(w.start,w.end));
  const missing=missingTeachingWeeks(referenceInView,units);
  const progress=weeklyWritingProgress(visibleWeeks,units.filter(visibleUnit),props.schoolFormat,context.teaching?.standards??[]);
  const firstIncomplete=progress.rows.find(r=>r.state==="empty"||r.state==="partial");
  const jumpToWeek=(anchor:string)=>{
    setWeekAnchor(anchor);
    window.requestAnimationFrame(()=>{
      const mobile=window.matchMedia("(max-width: 767px)").matches&&!wide;
      const container=mobile?document.getElementById(`teaching-mobile-week-${anchor}`):document.querySelector(`[data-week-anchor="${anchor}"]`);
      container?.scrollIntoView({block:"nearest"});
      container?.querySelector<HTMLTextAreaElement>("textarea")?.focus({preventScroll:true});
    });
  };
  const mobileRow =
    rows.find((row) => row.week.anchor === weekAnchor) ?? rows[0];
  const [expanded, setExpanded] = useState<{
    anchor: string;
    field: Field;
  } | null>(null);
  const [past, setPast] = useState<TeachingUnit[][]>([]);
  const [future, setFuture] = useState<TeachingUnit[][]>([]);
  const [group, setGroup] = useState<string | null>(null);
  const update = (
    week: TeachingWeek,
    unit: TeachingUnit | undefined,
    patch: Partial<TeachingUnit>,
    editField?: Field,
  ) => {
    const row=rows.find(r=>r.week.anchor===week.anchor);
    if(!editable||!row||row.conflict||row.unit?.id!==unit?.id||(!unit&&units.length>=500))return;
    const next = unit
      ? units.map((u) => (u.id === unit.id ? { ...u, ...patch } : u))
      : [
          ...units,
          {
            ...emptyUnit(),
            start: week.start,
            end: week.end,
            month: week.month,
            week: week.week,
            day: week.day,
            period: week.period,
            ...patch,
          },
        ];
    const editKey = editField ? week.anchor + "/" + editField : null;
    if (editKey === null || group !== editKey)
      setPast((h) => [...h.slice(-39), units]);
    setGroup(editKey);
    setFuture([]);
    onChange(next);
  };
  const applyReuse=(next:TeachingUnit[])=>{
    if(!editable||next===units||next.length>500)return;
    setPast(h=>[...h.slice(-39),units]);setFuture([]);setGroup(null);onChange(next);
  };
  const assessmentReference=(week:TeachingWeek,unit:TeachingUnit|undefined)=>unit&&!!unit.assessment_links?.length?<WeeklyAssessmentReference key={unit.id} unit={unit} week={week} choices={choices} terms={context.semesters} standards={context.teaching?.standards??[]} editable={editable} contentLabel={labelFor("content")} methodLabel={labelFor("assessment_method")} onApply={(id,selection)=>applyReuse(applyWeeklyAssessmentReference(units,week,context.semesters,choices,context.teaching?.standards??[],id,selection))}/>:null;
  const crossCurricular=(week:TeachingWeek,unit:TeachingUnit|undefined)=>context.year&&<CrossCurricularEditor key={week.anchor} workspace={context.workspace.id} yearId={context.year.id} grade={course.grade} period={week.period} rows={unit?.cross_curricular??[]} planned={unit?.lessons??null} aligned={!calendar.issue&&referenceWeeks.some(w=>w.start===week.start&&w.end===week.end)&&(!unit||(unit.kind??"lesson")==="lesson")} editable={editable&&(!!unit||units.length<500)} onChange={(cross_curricular,lessons)=>update(week,unit,{cross_curricular,lessons})}/>;
  const undo = () => {
    const last = past.at(-1);
    if (editable && last) {
      setPast(past.slice(0, -1));
      setFuture([...future, units]);
      setGroup(null);
      onChange(last);
    }
  };
  const redo = () => {
    const next = future.at(-1);
    if (editable && next) {
      setFuture(future.slice(0, -1));
      setPast([...past, units]);
      setGroup(null);
      onChange(next);
    }
  };
  const selected =
    expanded && rows.find((row) => row.week.anchor === expanded.anchor);
  const cell = (
    week: TeachingWeek,
    unit: TeachingUnit | undefined,
    field: Field,
    row: number,
    column: number,
  ) => (
    <div className="teaching-week-cell">
      <div className="teaching-cell-fit">
        <div className="teaching-cell-mirror" aria-hidden="true">{unit?.[field] ?? ""}{"\u200b"}</div>
      <textarea
        aria-label={`${week.period} ${labelFor(field)}`}
        data-row={row}
        data-column={column}
        value={unit?.[field] ?? ""}
        rows={3}
        maxLength={fields[field].max}
        readOnly={!editable}
        onKeyDown={moveCell}
        onBlur={() => setGroup(null)}
        onChange={(event) =>
          update(week, unit, { [field]: event.target.value }, field)
        }
      />
      </div>
      {editable && (
        <button
          type="button"
          className="teaching-cell-expand"
          aria-label={`${week.period} ${labelFor(field)} 확장`}
          tabIndex={-1}
          onClick={() => setExpanded({ anchor: week.anchor, field })}
        >
          확장
        </button>
      )}
    </div>
  );
  return (
    <section className="teaching-section teaching-week-section">
      {editable&&<div className="teaching-actions no-print">
        {missing.length>0&&units.length>0&&<Button variant="outline" size="sm" disabled={units.length+missing.length>500} onClick={()=>{if(window.confirm("학사일정의 미등록 주차 "+missing.length+"개를 추가할까요? 기존 계획은 변경하지 않습니다."))applyReuse(addMissingTeachingWeeks(referenceInView,units));}}>빈 주차 추가 ({missing.length})</Button>}
        <Button variant="outline" size="sm" onClick={()=>setManual(!manual)}>{manual?"주차별 작성":"시기·행 편집"}</Button>
      </div>}
      {(manual||rows.length===0)&&<LessonEditor {...props} units={units.filter(visibleUnit)} manualOnly onChange={revised=>{
        const visibleIds=new Set(units.filter(visibleUnit).map(u=>u.id));
        applyReuse([...units.filter(u=>!visibleIds.has(u.id)),...revised]);
      }}/>}
      {!manual&&rows.length===0&&missing.length>0&&editable&&<Button variant="outline" onClick={()=>applyReuse(addMissingTeachingWeeks(referenceInView,units))}>학사일정 주차 양식 가져오기</Button>}
      {!manual&&rows.length > 0 && (
        <>
          <div className="teaching-week-toolbar no-print">
            <div className="teaching-week-toolbar-heading">
              <h2>교수학습계획</h2>
              <div className="teaching-week-toolbar-actions">
                {editable && <Button variant="ghost" size="sm" disabled={!firstIncomplete} onClick={()=>firstIncomplete&&jumpToWeek(firstIncomplete.week.anchor)}>첫 미입력 주차</Button>}
                <div className="mobile-only">
                  <Button variant="ghost" size="sm" onClick={() => setWide(!wide)}>
                    {wide ? "주차별 편집" : "전체 편성표"} <ChevronRight size={14}/>
                  </Button>
                </div>
                <div className={`teaching-actions ${wide ? "" : "desktop-only"}`}>
                  {editable && <>
                    <Button variant="ghost" size="sm" aria-label="입력 취소" title="입력 취소" disabled={!past.length} onClick={undo}><Undo2 size={17}/></Button>
                    <Button variant="ghost" size="sm" aria-label="다시 실행" title="다시 실행" disabled={!future.length} onClick={redo}><Redo2 size={17}/></Button>
                  </>}
                </div>
              </div>
            </div>
            <WeeklyWritingProgress summary={progress} onJump={jumpToWeek}/>
          </div>
          <div className="mobile-only no-print">
            {!wide && mobileRow && (
              <>
                <div className="mobile-view-toolbar teaching-week-navigation">
                  <Button variant="outline" size="sm" aria-label="이전 주차" disabled={rows.indexOf(mobileRow) <= 0} onClick={() => { const previous = rows[rows.indexOf(mobileRow)-1]; if(previous) setWeekAnchor(previous.week.anchor); }}><ChevronLeft size={18}/></Button>
                  <label>
                    <select
                      aria-label={editable ? "작성할 주차" : "조회할 주차"}
                      value={mobileRow.week.anchor}
                      onChange={(e) => setWeekAnchor(e.target.value)}
                    >
                      {rows.map(({ week }) => (
                        <option key={week.anchor} value={week.anchor}>
                          {week.period} · {week.day}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button variant="outline" size="sm" aria-label="다음 주차" disabled={rows.indexOf(mobileRow) >= rows.length-1} onClick={() => { const next = rows[rows.indexOf(mobileRow)+1]; if(next) setWeekAnchor(next.week.anchor); }}><ChevronRight size={18}/></Button>
                </div>
                {(() => {
                  const { week, unit, conflict } = mobileRow;
                  if(conflict)return <article id={`teaching-mobile-week-${week.anchor}`} className="mobile-edit-card"><p role="status">기존 수업 날짜가 겹치거나 여러 주차에 걸쳐 있습니다. 아래 기존 계획 및 학사일정 변경 대응에서 확인하세요.</p></article>;
                  const renderMobileField = (field: Field) => (
                    <label key={field} className="teaching-mobile-field" data-field={field}>
                      <span className="teaching-mobile-field-label">{labelFor(field)}</span>
                      {editable ? (
                        <div className="teaching-mobile-field-fit">
                          <div aria-hidden="true" className="teaching-mobile-field-mirror">{unit?.[field] ?? ""}{"\u200b"}</div>
                          <textarea
                            rows={field === "title" ? 1 : 2}
                            placeholder={`${labelFor(field)} 입력`}
                            maxLength={fields[field].max}
                            value={unit?.[field] ?? ""}
                            onBlur={() => setGroup(null)}
                            onChange={(e) => update(week, unit, { [field]: e.target.value }, field)}
                          />
                        </div>
                      ) : <p className="teaching-read-value">{unit?.[field] || "—"}</p>}
                    </label>
                  );
                  return (
                    <article id={`teaching-mobile-week-${week.anchor}`} className="mobile-edit-card teaching-week-mobile-card">
                      <div className="teaching-mobile-week-meta">
                        {editable && <div className="teaching-actions">
                          <Button variant="ghost" size="sm" aria-label="입력 취소" title="입력 취소" disabled={!past.length} onClick={undo}><Undo2 size={17}/></Button>
                          <Button variant="ghost" size="sm" aria-label="다시 실행" title="다시 실행" disabled={!future.length} onClick={redo}><Redo2 size={17}/></Button>
                        </div>}
                      </div>
                      {unit&&(unit.start!==week.start||(unit.end||unit.start)!==week.end)&&<p role="status" className="muted-small">저장 날짜 {unit.start} ~ {unit.end||unit.start} · 학사일정 변경 대응에서 확인</p>}
                      {week.calendarNotes.length>0&&<Disclosure compact className="teaching-week-calendar-notes" label={<span><CalendarDays size={15} aria-hidden="true"/> 학사일정 참고 · {week.calendarNotes.length}건</span>}>
                        <ul aria-label="학사일정 참고 비고">{week.calendarNotes.map(note=><li key={note}>{note}</li>)}</ul>
                      </Disclosure>}
                      {renderMobileField("title")}
                      {crossCurricular(week,unit)}
                      <div className="teaching-mobile-standard">
                        <span className="teaching-mobile-field-label">성취기준</span>
                      <StandardPicker
                        context={context}
                        value={unit?.standard_ids ?? []}
                        onChange={(standard_ids) =>
                          update(week, unit, { standard_ids })
                        }
                        subject={course.subject_name}
                        grade={course.grade}
                        label="성취기준 선택"
                        disabled={!editable}
                        showDescriptions
                      />

                      </div>
                      {mobileFields.map(renderMobileField)}
                      {hasColumn("lessons")&&<label className="teaching-mobile-field">{props.schoolFormat?.lesson_columns.find(c=>c.key==="lessons")?.label??"차시"}<input type="number" min={0} max={10000} step="any" value={unit?.lessons??""} disabled={!editable} onChange={e=>update(week,unit,{lessons:e.target.value===""?null:e.target.valueAsNumber})}/></label>}
                      <Disclosure key={week.anchor} compact className="teaching-week-extra" label={
                        <span>평가계획 연계 및 비고{unit?.assessment_links?.length ? ` · 연계 ${unit.assessment_links.length}건` : ""}{unit?.note?.trim() ? " · 비고 있음" : ""}</span>
                      }>
                      <LessonLinks
                        unit={
                          unit ?? {
                            ...emptyUnit(),
                            id: week.anchor,
                            period: week.period,
                            start: week.start,
                            end: week.end,
                          }
                        }
                        choices={choicesForTeachingWeek(choices,week,context.semesters,unit?.assessment_links)} newChoices={choicesForTeachingWeek(choices,week,context.semesters)}
                        editable={editable}
                        onChange={(assessment_links) =>
                          update(week, unit, { assessment_links })
                        }
                        onOpen={onOpenAssessment}
                      />

                      {assessmentReference(week,unit)}
                      {hasColumn("note")&&renderMobileField("note")}
                      </Disclosure>
                    </article>
                  );
                })()}
              </>
            )}
          </div>
          <Disclosure compact className="teaching-week-tools no-print" label="작성 도구 · 주차 복사">
                {editable && <WeeklyContentReuse weeks={visibleWeeks} units={units} terms={context.semesters} editable={editable} onChange={applyReuse} fieldLabels={{title:labelFor("title"),content:labelFor("content"),method:labelFor("method"),assessment_method:labelFor("assessment_method"),alignment:labelFor("alignment"),standard_ids:props.schoolFormat?.lesson_columns.find(c=>c.key==="standards")?.label??"성취기준"}}/>}
          </Disclosure>
          <p className={`teaching-grid-hint no-print ${wide ? "" : "desktop-only"}`}>표를 좌우로 움직여 전체 항목을 확인할 수 있습니다. 입력 내용에 맞춰 셀 높이가 늘어납니다.</p>
          <div
            className={`table-scroll teaching-grid-scroll ${wide ? "" : "desktop-only"}`}
            role="region" aria-label="교수학습계획 표 가로 스크롤" tabIndex={0}
          >
            <table
              className="teaching-grid teaching-week-grid" data-school-format={!!props.schoolFormat} style={props.schoolFormat?{minWidth:Math.max(550,columns.reduce((n,c)=>n+(["month","week"].includes(c.key)?30:c.key==="day"?90:c.key==="lessons"?100:160),0))}:undefined}
              aria-label="주차별 교수학습계획"
            >
              <colgroup>{columns.map(col=><col key={col.key} className={`teaching-col-${({day:"date",standards:"standard",assessment_method:"assessment"} as Record<string,string>)[col.key]??col.key}`}/>)}</colgroup>
              <thead><tr>{columns.map(col=><th key={col.key}>{col.label}</th>)}</tr></thead>
              <tbody>
                {rows.map(({week,unit,conflict},index)=>{
                  if(conflict)return <tr key={week.anchor} data-week-anchor={week.anchor}><td colSpan={columns.length}><strong>{week.period} · {week.day}</strong><p className="muted-small">기존 수업 범위 확인 필요 · 아래 연결되지 않은 기존 계획에서 확인하세요.</p></td></tr>;
                  const links=<LessonLinks unit={unit??{...emptyUnit(),id:week.anchor,period:week.period,start:week.start,end:week.end}} choices={choicesForTeachingWeek(choices,week,context.semesters,unit?.assessment_links)} newChoices={choicesForTeachingWeek(choices,week,context.semesters)} editable={editable} onChange={assessment_links=>update(week,unit,{assessment_links})} onOpen={onOpenAssessment}/>;
                  const notes=week.calendarNotes.length>0&&<ul aria-label="학사일정 참고 비고">{week.calendarNotes.map(note=><li key={note}>{note}</li>)}</ul>;
                  return <tr key={week.anchor} id={unit?`lesson-${unit.id}`:undefined} data-week-anchor={week.anchor} tabIndex={-1}>
                    {columns.map((col,column)=>{
                      const key=col.key;
                      if(key==="month"||key==="week")return <td key={key}>{week[key]}</td>;
                      if(key==="day")return <td key={key}><span className="teaching-week-date">{week.day.split("~").map((part,i,parts)=><span key={i}>{part}{i<parts.length-1?"~":""}</span>)}</span>{unit&&(unit.start!==week.start||(unit.end||unit.start)!==week.end)&&<small className="muted-small" style={{display:"block"}}>저장: {unit.start} ~ {unit.end||unit.start} · 확인 필요</small>}{!hasColumn("note")&&notes}</td>;
                      if(key==="standards")return <td key={key}><StandardPicker context={context} value={unit?.standard_ids??[]} onChange={standard_ids=>update(week,unit,{standard_ids})} subject={course.subject_name} grade={course.grade} label={week.period+" 성취기준 선택"} disabled={!editable}/>{!hasColumn("alignment")&&<>{links}{assessmentReference(week,unit)}</>}</td>;
                      if(key==="lessons")return <td key={key}><input type="number" aria-label={week.period+" "+col.label} min={0} max={10000} step="any" value={unit?.lessons??""} disabled={!editable} onChange={e=>update(week,unit,{lessons:e.target.value===""?null:e.target.valueAsNumber})}/></td>;
                      return <td key={key}>{key==="note"&&notes}{cell(week,unit,key,index,column)}{key==="title"&&crossCurricular(week,unit)}{key==="alignment"&&<>{links}{assessmentReference(week,unit)}</>}{key==="alignment"&&unit?.assessment_links?.map(link=>{const item=choices.find(c=>c.item.id===link.assessment_id);return item&&<small key={link.assessment_id+link.phase+link.stage_id}>{link.phase} · {item.item.name}</small>;})}</td>;
                    })}
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!manual&&rows.length > 0 && unattached.length > 0 && (
        <Disclosure
          className="teaching-unlinked"
          compact
          label={
            <>
              기타 기존 계획 {unattached.length}건
            </>
          }
        >
          <p className="muted">방학·휴업일 또는 학사일정 변경으로 연결되지 않은 계획입니다. 기존 내용은 보존되며, 필요한 경우 날짜를 다시 지정해 주세요.</p>
          <LessonEditor
            {...props}
            legacyOnly
            units={unattached}
            onChange={(revised) => {
              const ids = new Set(unattached.map((unit) => unit.id));
              applyReuse([
                ...units.filter((unit) => !ids.has(unit.id)),
                ...revised,
              ]);
            }}
          />
        </Disclosure>
      )}
      {!manual&&expanded && selected && !selected.conflict && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setExpanded(null);
          }}
          title={selected.week.period + " " + labelFor(expanded.field)}
          wide
        >
          <textarea
            rows={14}
            aria-label={labelFor(expanded.field)}
            className="teaching-expanded-cell"
            value={selected.unit?.[expanded.field] ?? ""}
            maxLength={fields[expanded.field].max}
            disabled={!editable}
            onChange={(event) =>
              update(
                selected.week,
                selected.unit,
                { [expanded.field]: event.target.value },
                expanded.field,
              )
            }
          />
          <Button
            onClick={() => {
              setExpanded(null);
              setGroup(null);
            }}
          >
            닫기
          </Button>
        </Modal>
      )}
    </section>
  );
}
