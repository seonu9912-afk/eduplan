"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Printer, Download } from "lucide-react";
import { ReaderPeriodNavigator, ReaderPeriodDialog } from "./reader-controls";
import "./reader-controls.css";
import { addDays } from "@/lib/domain";
import { canPlan } from "@/lib/planning-completion";
import type { Context } from "@/lib/models";
import type { DailyCaseInput } from "@/lib/daily-operations-cases";
import { dailyOperationsGrid, matchesDailyGridRow, relatedDailyLesson, type DailyGridLesson, type DailyGridView } from "@/lib/daily-operations-grid";
import { seoulClock } from "@/lib/school-operations";
import {excludedSlotKey,compactDailySubject,type ExcludedSlot} from "@/lib/daily-sheet-exclusions";
import "./daily-operations-grid.css";

const views: { id: DailyGridView; label: string }[] = [
  { id: "teacher", label: "교원별 주간" }, { id: "class", label: "학급별 주간" }, { id: "date", label: "날짜별 전체" }, {id:"room",label:"특별실별"}, {id:"group",label:"활동반별"},
];
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const dateLabel = (date: string) => `${date.slice(5).replace("-", ".")} (${weekdays[new Date(date + "T00:00:00Z").getUTCDay()]})`;
const validDate = (date: string, year: number) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= `${year}-03-01` && date < `${year + 1}-03-01` && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

export type DailyDirectCell = { date: string; classId: string; period: number; lessonId?: string };
export type SheetControls = {
  selected: ReadonlySet<string>;
  groups?: ReadonlyMap<string, number>;
  activeGroup?: number;
  onGroupSelect?: (group:number)=>void;
  excluded: ReadonlySet<string>;
  pendingSlots?: ReadonlySet<string>;
  canExclude:boolean;
  excludeMode?:boolean;
  onExclude:(slots:ExcludedSlot[],mode:"toggle"|"add")=>void;
  teacherOrder: readonly string[];
  focusTeacher?: string;
  onFocusTeacher: (id:string) => void;
  onLessons: (lessons:DailyGridLesson[], mode:"click"|"toggle"|"range") => void;
  onEmpty: (teacherId:string,date:string,period:number) => void;
  toolbar?: ReactNode;
};
type DailyGridProps = {
  sheet?: SheetControls;
  context: Context; initialDate?: string; initialView?: DailyGridView; initialSelection?: string;
  printLabel?: string;
  markedSwaps?: Set<string>;
  markedCycles?:Set<string>; onCycleSelect?:(key:string)=>void;
  affectedKeys?: Set<string>;
  focusTeachers?: Set<string>;
  relatedTeachers?: Set<string>;
  absences?: DailyCaseInput[];
  onSourceSelect?: (slotKey: string) => void;
  onSourceClear?: () => void;
  onDirectEdit?: (cell: DailyDirectCell) => void;
  onDayChange?: (date: string) => void;
  onWeeksChange?: (weeks:1|2|3) => void;
  onSwapSelect?: (slotKey: string) => void;
  onCoverSelect?: (teacherId: string) => void;
  markedCover?: { date: string; period: number; teachers: Set<string> };
};
export function DailyOperationsGrid(props: DailyGridProps) {
  const { context } = props;
  if (!context.year || !canPlan(context, "timetable")) return null;
  return <DailyOperationsSheet {...props} year={context.year.year} />;
}

function DailyOperationsSheet({ context, initialDate, initialView, initialSelection, printLabel, markedCycles,onCycleSelect,markedSwaps, markedCover, onSwapSelect, onCoverSelect, affectedKeys, focusTeachers, relatedTeachers, absences, onSourceSelect, onSourceClear, onDirectEdit, onDayChange, onWeeksChange, sheet, year }: DailyGridProps & { year: number }) {
  const [date, setDate] = useState(() => {
    const requested = initialDate ?? seoulClock(new Date()).date;
    return validDate(requested, year) ? requested : `${year}-03-01`;
  });
  const [view, setView] = useState<DailyGridView>(initialView ?? "teacher");
  const [query, setQuery] = useState("");
  const [periodOpen,setPeriodOpen]=useState(false);
  const [exportOpen,setExportOpen]=useState(false);
  const [zoom, setZoom] = useState(sheet ? "compact" : "regular");
  const anchor = useRef<{row:string;date:string;period:number}|null>(null);
  const dragStart=useRef<{row:string;date:string;period:number}|null>(null);
  const suppressClick=useRef(false);
  const [selection, setSelection] = useState(initialSelection ?? "");
  const [weeks,setWeeks]=useState<1|2|3>(1);
  const activeOnly=!!sheet;
  const grid = useMemo(() => dailyOperationsGrid(context,date,view,weeks,activeOnly),[context,date,view,weeks,activeOnly]);
  const [relatedOnly, setRelatedOnly] = useState(false);
  const byTeacher=view==="teacher"||view==="date";
  const focused = byTeacher && !!focusTeachers?.size;
  const priority = (id: string) => focusTeachers?.has(id) ? 0 : relatedTeachers?.has(id) ? 1 : 2;
  const rows = grid.rows.filter(row => matchesDailyGridRow(row, query) && (!focused || !relatedOnly || priority(row.id) < 2));
  if (sheet && byTeacher && sheet.teacherOrder.length) {
    const rank = new Map(sheet.teacherOrder.map((id,i)=>[id,i]));
    rows.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
  } else if (focused) rows.sort((a,b) => priority(a.id) - priority(b.id));
  const selected = (initialSelection || selection) ? grid.rows.flatMap(row => row.slots).flatMap(slot => slot.lessons).find(lesson => lesson.key === (initialSelection || selection)) : undefined;
  const byClass = view === "class";
  const step = view === "date" ? 1 : 7;
  const firstDay=grid.days[0]?.date, lastDay=grid.days.at(-1)?.date;

  function rectangle(a:{row:string;date:string;period:number},b:{row:string;date:string;period:number}):ExcludedSlot[]{
    const r1=rows.findIndex(r=>r.id===a.row),r2=rows.findIndex(r=>r.id===b.row);
    const c1=rows[r1]?.slots.findIndex(s=>s.date===a.date&&s.period===a.period)??-1;
    const c2=rows[r2]?.slots.findIndex(s=>s.date===b.date&&s.period===b.period)??-1;
    if(Math.min(r1,r2,c1,c2)<0)return [];
    return rows.slice(Math.min(r1,r2),Math.max(r1,r2)+1).flatMap(r=>r.slots.slice(Math.min(c1,c2),Math.max(c1,c2)+1)
      .filter(s=>s.available).map(s=>({teacherId:r.id,date:s.date,period:s.period})));
  }
  function changeDate(next: string) {
    if (validDate(next, year)) { setDate(next); setSelection(""); onDayChange?.(next); }
  }
  return (
    <section className="daily-ops-grid" aria-label="일과 작업 시간표" data-zoom={zoom} data-digital-sheet={!!sheet || undefined}>
      <PageToolbar className="daily-ops-toolbar reader-surface">
        <ToolbarGroup className="daily-ops-date">
          {sheet?<><ReaderPeriodNavigator grouped title={firstDay?firstDay.replaceAll("-",".")+(lastDay&&lastDay!==firstDay?` ~ ${lastDay.slice(5).replace("-",".")}`:""):date.replaceAll("-",".")} previous={validDate(addDays(date,-step),year)?()=>changeDate(addDays(date,-step)):undefined} next={validDate(addDays(date,step),year)?()=>changeDate(addDays(date,step)):undefined} previousLabel={step===1?"이전 날짜":"이전 주"} nextLabel={step===1?"다음 날짜":"다음 주"} onTitleClick={()=>setPeriodOpen(true)}/><ReaderPeriodDialog open={periodOpen} onOpenChange={setPeriodOpen} period={view==="date"?"day":"week"} date={date} start={`${year}-03-01`} end={addDays(`${year+1}-03-01`,-1)} weekStyle="timetable" showWeekends={false} onSelect={next=>{changeDate(next);setPeriodOpen(false);}}/></>:<><Button size="sm" variant="outline" disabled={!validDate(addDays(date, -step), year)} onClick={() => changeDate(addDays(date, -step))} aria-label={step === 1 ? "이전 날짜" : "이전 주"}>‹</Button>
          {sheet&&firstDay&&<strong className="daily-sheet-date-range">{firstDay.replaceAll("-",".")}{lastDay&&lastDay!==firstDay?` ~ ${lastDay.slice(5).replace("-",".")}`:""}</strong>}
          <input type="date" aria-label="작업 기준 날짜" value={date} min={`${year}-03-01`} max={addDays(`${year + 1}-03-01`, -1)} onChange={event => changeDate(event.target.value)} />
          <Button size="sm" variant="outline" disabled={!validDate(addDays(date, step), year)} onClick={() => changeDate(addDays(date, step))} aria-label={step === 1 ? "다음 날짜" : "다음 주"}>›</Button></>}
        </ToolbarGroup>
        <SearchField className="daily-ops-search" compact aria-label="교원·학급·과목 검색" placeholder="교원·학급·과목 검색" value={query} onChange={event => { setQuery(event.target.value); setSelection(""); }} />
        <ToolbarGroup className="daily-ops-toolbar-actions">
        {!sheet&&<div className="daily-ops-views ep-page-tabs" role="group" aria-label="작업 시간표 보기">
          {views.map(({ id, label }) => <Button key={id} size="sm" variant="ghost" aria-pressed={view === id} onClick={() => { setView(id); setSelection(""); }}>{label}</Button>)}
        </div>}
        {sheet?<label>조회 범위<select aria-label="조회 범위" value={view==="date"?0:weeks} onChange={e=>{const n=Number(e.target.value);setView(n===0?"date":"teacher");if(n!==0){setWeeks(n as 1|2|3);onWeeksChange?.(n as 1|2|3);}else onWeeksChange?.(1);onDayChange?.(date);}}><option value={0}>1일</option>{[1,2,3].map(n=><option key={n} value={n}>{n}주</option>)}</select></label>:view!=="date"&&<label>조회 범위<select value={weeks} onChange={e=>{const next=Number(e.target.value) as 1|2|3;setWeeks(next);onWeeksChange?.(next);}}>
          {[1,2,3].map(n=><option value={n} key={n}>{n}주</option>)}</select></label>}
        {sheet&&<Button size="icon" variant="ghost" aria-label="내보내기" title="내보내기" aria-expanded={exportOpen} onClick={()=>setExportOpen(v=>!v)}><Download size={17}/></Button>}
        {(!sheet||exportOpen)&&<Button size="sm" variant="outline" onClick={()=>{
          const cells=[["대상","날짜","교시","교과","교원","학급","공간","변경"],
            ...rows.flatMap(row=>row.slots.flatMap(slot=>slot.lessons.map(l=>[row.label,slot.date,String(slot.period),l.subject,l.teacher,l.classes,l.room??"",l.badges?.join(" · ")??""])))];
          const csv=cells.map(line=>line.map(value=>'"'+(/^[=+@\-\t\r]/.test(value)?"'":"")+value.replaceAll('"','""')+'"').join(",")).join("\r\n");
          const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
          const link=document.createElement("a");link.href=url;link.download=`EduPlan_${date}_작업표.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        setExportOpen(false);
        }}>CSV</Button>}
        <Button size={sheet?"icon":"sm"} variant={sheet?"ghost":"outline"} aria-label="인쇄·PDF" title="인쇄·PDF" onClick={()=>window.print()}>{sheet?<Printer size={17}/>:"인쇄·PDF"}</Button>
        {!sheet&&<select aria-label="작업 시간표 크기" value={zoom} onChange={event => setZoom(event.target.value)}>
          <option value="compact">작게</option><option value="regular">기본 크기</option><option value="large">크게</option>
        </select>}
        </ToolbarGroup>
      </PageToolbar>
      {!sheet && focused && <div className="daily-ops-hint"><b>부재 교원 → 관련 교원</b><label><input type="checkbox" checked={!relatedOnly} onChange={event=>setRelatedOnly(!event.target.checked)} /> 전체 교원 보기</label><span>붉은 칸: 부재 · 파란 표시: 검증된 교환 후보</span></div>}
      {!sheet && <div className="daily-ops-hint"><span>빈칸은 표시된 수업이 없는 교시입니다. 교원의 배정 가능 여부를 뜻하지 않습니다.</span><span>참고 = 학사일정 미연계</span></div>}
      {sheet?.toolbar}
      {!sheet && selected && <div className="daily-ops-selection" role="status">
        <b>{dateLabel(selected.date)} {selected.period}교시</b> {selected.subject} · {selected.classes} · {selected.teacher}
        {selected.activity && <> · {selected.activity}</>}
        {selected.room && <> · {selected.room}</>}
        {selected.blocked && <> · {selected.blocked}</>}
        {onDirectEdit && selected.classIds[0] && !selected.id.startsWith("original:") && <Button size="sm" variant="outline" onClick={()=>onDirectEdit({date:selected.date,classId:selected.classIds[0],period:selected.period,lessonId:selected.id})}>수업 변경</Button>}
        <Button size="sm" variant="outline" onClick={() => { setSelection(""); onSourceClear?.(); }}>선택 해제</Button>
      </div>}
      <div className="daily-ops-scroll daily-ops-print-target ep-page-surface" tabIndex={0} role="region" aria-label="가로·세로로 스크롤 가능한 작업 시간표">
        <header className="daily-ops-print-title">
          <h1>{printLabel ?? "일과 작업 시간표"}</h1>
          <p>{context.workspace.name} · {view==="date"?date:`${grid.days[0]?.date} ~ ${grid.days.at(-1)?.date}`}{query.trim()?` · 검색: ${query.trim()}`:""}</p>
        </header>
        <table aria-label="일과 작업용 전체 시간표">
          <thead>
            <tr><th rowSpan={2} scope="col" className="daily-ops-lead">{byClass ? "학급" : view==="room"?"특별실":view==="group"?"활동반":"교원 / 기본 주당 시수"}</th>
              {grid.days.map(day => <th key={day.date} scope="colgroup" colSpan={day.periods} title={day.notice || undefined}>{dateLabel(day.date)}{day.notice && !sheet && <small>{day.reference ? "참고" : day.notice}</small>}</th>)}
            </tr>
            <tr>{grid.days.flatMap(day => Array.from({ length: day.periods }, (_, index) => <th key={`${day.date}-${index}`} scope="col" data-day-start={index === 0 || undefined}>{index + 1}교시</th>))}</tr>
          </thead>
          <tbody>{rows.map(row => <tr key={row.id} data-focus-teacher={focused && focusTeachers?.has(row.id) || undefined}>
            <th className="daily-ops-lead" scope="row" aria-label={row.label+(row.hours!==undefined?` ${row.hours}시간`:"")}>{sheet && byTeacher ? <><button type="button" className="daily-sheet-teacher" aria-pressed={sheet.focusTeacher===row.id} onClick={()=>sheet.onFocusTeacher(row.id)}>{row.label}</button><span className="daily-sheet-print-teacher">{row.label}</span></> : row.label}{!sheet && focused && focusTeachers?.has(row.id) && <small>조정 대상 교원</small>}{!byClass && row.hours !== undefined && <small>{row.hours}시간</small>}</th>
            {row.slots.map((slot, index) => <td key={index} data-date={slot.date} data-period={slot.period}
              data-sheet-excluded={sheet&&byTeacher&&sheet.excluded.has(excludedSlotKey({teacherId:row.id,date:slot.date,period:slot.period}))||undefined}
              data-sheet-pending={sheet&&byTeacher&&sheet.pendingSlots?.has(excludedSlotKey({teacherId:row.id,date:slot.date,period:slot.period}))||undefined}
              data-sheet-selected={sheet&&slot.lessons.some(l=>sheet.selected.has(l.key))||undefined}
              data-sheet-group-active={sheet?.activeGroup!==undefined&&slot.lessons.some(l=>sheet.groups?.get(l.key)===sheet.activeGroup)||undefined}
              data-sheet-swap={sheet&&slot.lessons.some(l=>markedSwaps?.has(l.key))||undefined}
              data-sheet-cover={sheet&&byTeacher&&!slot.lessons.length&&markedCover?.date===slot.date&&markedCover.period===slot.period&&markedCover.teachers.has(row.id)||undefined}
              data-sheet-modified={sheet&&slot.lessons.some(l=>!l.blocked&&(l.changed||l.badges?.includes("변경")||l.badges?.includes("보결")))||undefined}
              data-sheet-conflict={sheet&&slot.lessons.some(l=>l.badges?.includes("확인 필요"))||undefined}
              onPointerDown={event=>{suppressClick.current=false;dragStart.current=sheet?.canExclude&&sheet.excludeMode&&byTeacher&&slot.available&&event.button===0&&event.pointerType==="mouse"?{row:row.id,date:slot.date,period:slot.period}:null;}}
              onPointerUp={event=>{const start=dragStart.current;dragStart.current=null;if(!sheet?.canExclude||!byTeacher||!start||event.button!==0)return;const end={row:row.id,date:slot.date,period:slot.period};if(start.row===end.row&&start.date===end.date&&start.period===end.period)return;const chosen=rectangle(start,end);if(chosen.length){suppressClick.current=true;event.preventDefault();sheet.onExclude(chosen,"add");anchor.current=end;}}}
              onPointerCancel={()=>{dragStart.current=null;suppressClick.current=false;}}
              onClickCapture={event=>{if(!sheet?.canExclude||!byTeacher||!slot.available)return;if(suppressClick.current){suppressClick.current=false;event.stopPropagation();return;}if((event.target as HTMLElement).closest(".daily-sheet-group-number")&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey)return;if(!sheet.excludeMode)return;event.preventDefault();event.stopPropagation();const end={row:row.id,date:slot.date,period:slot.period};const previous=anchor.current;anchor.current=end;const chosen=event.shiftKey&&previous?rectangle(previous,end):[];sheet.onExclude(chosen.length?chosen:[{teacherId:row.id,date:slot.date,period:slot.period}],event.shiftKey?"add":"toggle");}} data-day-start={slot.period === 1 || undefined} data-inactive={!slot.available || undefined} data-absence={byTeacher && absences?.some(item=>item.kind==="absence" && item.teacherIds.includes(row.id) && item.from<=slot.date && slot.date<=item.to && (!item.periods.length || item.periods.includes(slot.period))) || undefined} title={!slot.available && !slot.lessons.length ? "운영 교시 밖 또는 운영 근거 없음" : undefined}>
              {slot.lessons.map(lesson => <button key={lesson.key} type="button" aria-pressed={sheet ? sheet.selected.has(lesson.key) : lesson.key === selected?.key}
                data-related={!sheet && !focused && selected && lesson.key !== selected.key && relatedDailyLesson(selected, lesson) || undefined}
                data-affected={affectedKeys?.has(lesson.key) || undefined}
                data-cycle-candidate={markedCycles?.has(lesson.key)||undefined}
                data-swap-candidate={markedSwaps?.has(lesson.key) || undefined}
                data-sheet-changed={sheet&&!lesson.blocked&&!!lesson.changed||undefined}
                data-sheet-review={sheet&&lesson.badges?.includes("확인 필요")||undefined}
                title={sheet&&markedSwaps?.has(lesson.key)?"교환 가능 · 클릭하여 교환":sheet?[lesson.subject,lesson.classes,...(lesson.badges??[])].join(" · "):undefined}
                className="daily-ops-lesson" onClick={event => {
                  if(sheet) {
                    const group=sheet.groups?.get(lesson.key);
                    if(group!==undefined){sheet.onGroupSelect?.(group);return;}
                    const previous=anchor.current;
                    anchor.current={row:row.id,date:slot.date,period:slot.period};
                    if(event.shiftKey && previous) {
                      const a=rows.findIndex(r=>r.id===previous.row), b=rows.findIndex(r=>r.id===row.id);
                      const start=row.slots.findIndex(s=>s.date===previous.date&&s.period===previous.period);
                      if(a>=0&&b>=0&&start>=0) {
                        const unique=new Map<string,DailyGridLesson>();
                        for(const r of rows.slice(Math.min(a,b),Math.max(a,b)+1))
                          for(const s of r.slots.slice(Math.min(start,index),Math.max(start,index)+1))
                            for(const l of s.lessons) if(!l.id.startsWith("original:"))unique.set(l.key,l);
                        sheet.onLessons([...unique.values()],"range");
                        return;
                      }
                    }
                    sheet.onLessons([lesson],event.ctrlKey||event.metaKey?"toggle":"click");
                    return;
                  }
                  if(markedCycles?.has(lesson.key)){onCycleSelect?.(lesson.key);return;} if (markedSwaps?.has(lesson.key)) { onSwapSelect?.(lesson.key); return; } if (affectedKeys?.has(lesson.key) && onSourceSelect) { onSourceSelect(lesson.key); return; } if (!initialSelection) setSelection(lesson.key === selected?.key ? "" : lesson.key); }}>
                {sheet?.groups?.has(lesson.key)&&<span className="daily-sheet-group-number" data-group-color={((sheet.groups.get(lesson.key)!-1)%8)+1} aria-label={`조정 ${sheet.groups.get(lesson.key)}번`}>{sheet.groups.get(lesson.key)}</span>}
                <b title={sheet?lesson.subject:undefined}>{sheet?compactDailySubject(lesson.subject):lesson.subject}</b>
                <span title={sheet&&!byClass?lesson.classes:undefined}>{byClass ? lesson.teacher : sheet ? lesson.compactClasses??lesson.classes : lesson.classes}</span>
                {lesson.activity && <span>{lesson.activity}</span>}
                {!!lesson.badges?.filter(b=>!sheet||b!=="변경"&&b!=="보결").length && <small>{lesson.badges.filter(b=>!sheet||b!=="변경"&&b!=="보결").join(" · ")}</small>}
                {!sheet && markedCycles?.has(lesson.key) && <small>연쇄 교환 후보</small>}
                {!sheet && !!markedSwaps?.has(lesson.key) && <small>교환 후보</small>}
              </button>)}
              {sheet && byTeacher && slot.available && !slot.lessons.length && (sheet.selected.size===1||sheet.canExclude) && <button type="button" className="daily-sheet-empty" data-cover-candidate={markedCover?.date===slot.date&&markedCover.period===slot.period&&markedCover.teachers.has(row.id)||undefined} title={markedCover?.date===slot.date&&markedCover.period===slot.period&&markedCover.teachers.has(row.id)?"보결 가능 · 클릭하여 배정":undefined} aria-label={`${row.label} ${slot.date} ${slot.period}교시 ${markedCover?.date===slot.date&&markedCover.period===slot.period&&markedCover.teachers.has(row.id)?"보결 가능":"빈칸"}`} onClick={()=>sheet.onEmpty(row.id,slot.date,slot.period)} />}
              {!sheet && byClass && onDirectEdit && slot.available && !slot.lessons.length && <button type="button" className="daily-ops-cover-marker" aria-label={`${row.label} ${slot.date} ${slot.period}교시 보강`} onClick={()=>onDirectEdit({date:slot.date,classId:row.id,period:slot.period})}>+ 보강</button>}
              {!sheet && byTeacher && markedCover?.date === slot.date && markedCover.period === slot.period && markedCover.teachers.has(row.id) && <button type="button" className="daily-ops-cover-marker" aria-label={row.label + " 보결 미리보기"} onClick={() => onCoverSelect?.(row.id)}>보결 후보</button>}
            </td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <p role="status">{grid.rows.length ? "검색 조건에 맞는 행이 없습니다." : "이 기간에 적용되는 확정 시간표가 없습니다."}</p>}
    </section>
  );
}
