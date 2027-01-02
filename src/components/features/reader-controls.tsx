"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { addDays, dateLabel, monthRange, moveMonth, weekRange } from "@/lib/domain";
import { calendarWeekRange, visibleWeekDates } from "@/lib/schedule-dates";
import { Modal } from "@/components/common";
import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import { useToolbarPanel } from "@/components/ui/use-toolbar-panel";
import { Button } from "@/components/ui/button";

export function ReaderPeriodNavigator({ title, subtitle, previous, next, today, previousLabel = "이전 기간", nextLabel = "다음 기간", todayDisabled = false, onTitleClick, grouped = false, trailing }: {
  title: string; subtitle?: string; previous?: () => void; next?: () => void; today?: () => void;
  previousLabel?: string; nextLabel?: string; todayDisabled?: boolean; onTitleClick?: () => void; grouped?: boolean; trailing?: ReactNode;
}) {
  const prevButton = <Button type="button" variant="ghost" size="icon" aria-label={previousLabel} disabled={!previous} onClick={previous}><ChevronLeft /></Button>;
  const nextButton = <Button type="button" variant="ghost" size="icon" aria-label={nextLabel} disabled={!next} onClick={next}><ChevronRight /></Button>;
  const todayButton = today ? <Button type="button" variant="ghost" size="sm" className="reader-today" disabled={todayDisabled} onClick={today}>오늘</Button> : null;
  const heading = <div className="reader-period-title" aria-live="polite">
      <h2>{onTitleClick ? <button type="button" className="reader-period-picker" aria-label={title+" 날짜 선택"} aria-haspopup="dialog" onClick={onTitleClick}>{title}<ChevronDown className="reader-period-chevron" aria-hidden="true" size={14} /></button> : title}</h2>
      {subtitle && <small>{subtitle}</small>}
    </div>;
  return <div className="schedule-period-nav reader-period-nav" data-grouped={grouped?"":undefined}>
    {grouped ? <>{heading}<div className="reader-date-actions" role="group" aria-label="날짜 이동">{prevButton}{nextButton}{todayButton}{trailing}</div></> : <>{prevButton}{heading}{nextButton}{todayButton}{trailing}</>}
  </div>;
}

export function ReaderViewSegment<T extends string>({ options, value, onChange, label, disabled, className = "", variant = "reader" }: {
  options: readonly { value: T; label: string; shortLabel?: string; icon?: ReactNode; disabled?: boolean }[]; value: T; onChange: (value: T) => void; label: string; disabled?: boolean; className?: string; variant?: "reader" | "page";
}) {
  return <div className={`${variant==="page"?"ep-page-tabs":"ep-page-tabs schedule-segments reader-segments"} ${className}`} role="group" data-arrow-axis="horizontal" aria-label={label}>
    {options.map(option => <button type="button" key={option.value} disabled={disabled||option.disabled}
      aria-label={option.shortLabel ? option.label : undefined}
      aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
      {option.icon}
      {option.shortLabel ? <>
        <span className="reader-segment-full">{option.label}</span>
        <span className="reader-segment-short">{option.shortLabel}</span>
      </> : option.label}
    </button>)}
  </div>;
}

/** Common disclosure behavior for read-only planning screens. */
export function useReaderMore() {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useToolbarPanel(ref, open);
  useEffect(() => {
    if (!open) return;
    const inDialog = (target: EventTarget | null) => target instanceof Element && !!target.closest('[role="dialog"],[role="alertdialog"]');
    const outside = (event: PointerEvent | FocusEvent) => {
      if (!inDialog(event.target) && !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const root = ref.current;
    const move = (event: KeyboardEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || event.isComposing || event.defaultPrevented ||
        event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ||
        target.closest("input,select,textarea,[contenteditable]")) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      focusMoreAction(root, event.key === "ArrowDown" ? 1 : -1);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || inDialog(event.target)) return;
      const button = ref.current?.querySelector<HTMLButtonElement>("[data-reader-more]");
      setOpen(false);
      if (ref.current?.contains(document.activeElement)) button?.focus();
    };
    root?.addEventListener("keydown", move);
    document.addEventListener("focusin", outside);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      root?.removeEventListener("keydown", move);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return {ref, open, setOpen};
}

function focusMoreAction(root: HTMLElement | null, direction: 1 | -1) {
  const menu = root?.querySelector("[data-toolbar-panel]");
  if (!menu) return;
  const items = Array.from(menu.querySelectorAll<HTMLElement>("button,a[href],input,select,summary"))
    .filter(item => item.tabIndex >= 0 && !item.matches(":disabled") && item.getClientRects().length > 0);
  const index = items.findIndex(item => item === document.activeElement);
  const next = index < 0 ? (direction === 1 ? 0 : items.length - 1) : index + direction;
  items[(next + items.length) % items.length]?.focus();
}

export function ReaderMoreButton({ open, controls, label, className, onClick }: {
  open: boolean; controls: string; label: string; className: string; onClick: () => void;
}) {
  return <Button type="button" className={className+" reader-action-icon"} variant="ghost" size="icon"
    data-reader-more="" aria-label={label} title={label} aria-expanded={open} aria-controls={controls}
    onKeyDown={event => {
      if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp") || event.altKey || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.nativeEvent.isComposing) return;
      event.preventDefault();
      const trigger = event.currentTarget;
      const direction = event.key === "ArrowDown" ? 1 : -1;
      onClick();
      requestAnimationFrame(() => {
        if (document.activeElement === trigger) focusMoreAction(trigger.parentElement, direction);
      });
    }}
    onClick={onClick}><Ellipsis size={20} aria-hidden="true" /></Button>;
}

/** Shared overflow menu: preserve focus, Escape and outside-click behavior. */
export function ReaderMoreMenu({label="더보기",children,className=""}:{label?:string;children:ReactNode|((close:()=>void)=>ReactNode);className?:string}) {
  const {ref,open,setOpen}=useReaderMore();
  const id=useId();
  const close = useCallback(() => setOpen(false), [setOpen]);
  return <div ref={ref} className={`ep-page-more ${className}`}>
    <ReaderMoreButton className="ep-page-more-trigger" label={label} controls={id} open={open} onClick={()=>setOpen(!open)}/>
    <div id={id} data-toolbar-panel="" className="ep-page-more-menu" hidden={!open}>{typeof children==="function"?children(close):children}</div>
  </div>;
}

/** Year/cohort navigation trigger using the existing period dialog. */
export function ReaderYearPicker({value,years,onChange,onAddYear,disabled=false,cohort=false,label,className="",id}:{value:number;years:number[];onChange:(year:number)=>void;onAddYear?:()=>void;disabled?:boolean;cohort?:boolean;label:string;className?:string;id?:string}) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" id={id} aria-label={label} aria-haspopup="dialog" aria-expanded={open} className={`reader-year-picker ${className}`} disabled={disabled} onClick={()=>setOpen(true)}>{value}학년도{cohort?" 입학생":""}<ChevronDown size={14} aria-hidden="true"/></button>
    <ReaderPeriodDialog onAddYear={onAddYear} open={open&&!disabled} onOpenChange={setOpen} period={cohort?"cohort":"year"} date={value+"-03-01"} start={value+"-03-01"} end={addDays((value+1)+"-03-01",-1)} years={years} onSelect={()=>{}} onYearSelect={year=>{setOpen(false);if(year!==value)onChange(year);}}/>
  </>;
}

export type ReaderPeriod = "week" | "month" | "year" | "day" | "cohort";
const periodLabels = { week: "주간", month: "월간", year: "학년도", day: "날짜", cohort: "입학년도" };
const periodDescriptions = { week: "이동할 주를 선택하세요.", month: "이동할 월을 선택하세요.", year: "조회할 학년도를 선택하세요.", day: "조회할 기준 날짜를 선택하세요.", cohort: "조회할 입학년도를 선택하세요." };

export function ReaderPeriodDialog({ open, onOpenChange, onAddYear, period, date, start, end, years = [], onSelect, onYearSelect, weekStyle = "calendar", showWeekends = true }: {
  open: boolean; onOpenChange: (open: boolean) => void; onAddYear?:()=>void; period: ReaderPeriod; date: string; start: string; end: string;
  years?: number[]; onSelect: (date: string) => void; onYearSelect?: (year: number) => void;
  weekStyle?: "calendar" | "timetable"; showWeekends?: boolean;
}) {
  // These are controlled dialogs with several possible launchers and no Radix trigger.
  const opener = useRef<HTMLElement | null>(null);
  return <Modal open={open} onOpenChange={onOpenChange} title={period==="cohort"?"입학년도 선택":periodLabels[period]+" 이동"} description={periodDescriptions[period]}
    onOpenAutoFocus={event => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      const current = event.currentTarget.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled');
      if (current) {
        event.preventDefault();
        current.focus();
      }
    }}
    onCloseAutoFocus={event => {
      if (!opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus({preventScroll:true});
      opener.current = null;
    }}>
    {onAddYear&&<button type="button" className="reader-year-picker" onClick={()=>{onOpenChange(false);onAddYear();}}>＋ 새 입학년도 선택</button>}
    {open && <ReaderPeriodChoices key={period+date} {...{period,date,start,end,years,onSelect,onYearSelect,weekStyle,showWeekends}} />}
  </Modal>;
}

function ReaderPeriodChoices({ period, date, start, end, years, onSelect, onYearSelect, weekStyle, showWeekends }: {
  period: ReaderPeriod; date: string; start: string; end: string; years: number[]; onSelect: (date: string) => void;
  onYearSelect?: (year: number) => void; weekStyle: "calendar" | "timetable"; showWeekends: boolean;
}) {
  const [month, setMonth] = useState(date.slice(0,7));
  const inRange = (day: string) => day >= start && day <= end;
  const year = Number(start.slice(0,4));
  if(period === "year" || period === "cohort") return <div className="reader-period-choice-grid" data-period="year" data-arrow-columns="2">
    {[...new Set(period==="cohort"?years:[...years,year])].sort((a,b)=>b-a).map(y=><button type="button" key={y} aria-pressed={y===year} onClick={()=>onYearSelect?.(y)}>{y}학년도{period==="cohort"?" 입학생":""}</button>)}
  </div>;
  if(period === "month") return <section className="reader-period-months" aria-label={year+"학년도 월 선택"}>
    <h3>{year}학년도</h3><div className="reader-period-choice-grid" data-period="month" data-arrow-columns="3">
      {Array.from({length:12},(_,i)=>moveMonth(start.slice(0,7),i)).map(m=><button type="button" key={m} aria-label={m.slice(0,4)+"년 "+Number(m.slice(5))+"월"} aria-pressed={m===date.slice(0,7)} onClick={()=>onSelect(m===date.slice(0,7)?date:monthRange(m).start)}><span>{Number(m.slice(5))}월</span>{m.slice(0,4)!==String(year)&&<small>{m.slice(0,4)}년</small>}</button>)}
    </div>
  </section>;
  if(period === "day") {
    const currentToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
    const range=monthRange(month);
    const first=calendarWeekRange(range.start).start;
    const days=Array.from({length:42},(_,i)=>addDays(first,i)).filter((d,i)=>i<7||addDays(first,Math.floor(i/7)*7)<=range.end);
    return <section className="reader-week-picker reader-day-picker" aria-label="날짜 선택">
      <div className="reader-week-picker-heading">
        <Button type="button" variant="ghost" size="icon" aria-label="이전 달" disabled={range.start<=start} onClick={()=>setMonth(moveMonth(month,-1))}><ChevronLeft size={18}/></Button>
        <h3>{month.slice(0,4)}년 {Number(month.slice(5))}월</h3>
        <Button type="button" variant="ghost" size="icon" aria-label="다음 달" disabled={range.end>=end} onClick={()=>setMonth(moveMonth(month,1))}><ChevronRight size={18}/></Button>
      </div>
      <div className="reader-week-picker-days" style={{gridTemplateColumns:"repeat(7,minmax(0,1fr))"}}>{["일","월","화","수","목","금","토"].map(d=><span key={d}>{d}</span>)}</div>
      <div className="reader-day-grid" data-arrow-columns="7">{days.map(d=><button type="button" key={d} disabled={!inRange(d)} aria-label={d+" 날짜 선택"} aria-current={d===currentToday?"date":undefined} aria-pressed={d===date} data-adjacent={!d.startsWith(month)?"" : undefined} onClick={()=>onSelect(d)}><time dateTime={d}>{Number(d.slice(8))}</time></button>)}</div>
      <label className="field reader-date-dialog-field">기준 날짜 직접 입력<input type="date" aria-label="기준 날짜" value={date} min={start} max={end} onChange={e=>{if(e.target.value&&inRange(e.target.value))onSelect(e.target.value);}}/></label>
    </section>;
  }
  const range = monthRange(month);
  const weekFor = weekStyle==="timetable"?weekRange:calendarWeekRange;
  const weekStart = weekFor(range.start).start;
  const selectedWeek = weekFor(date).start;
  const allWeekStarts: string[] = [];
  for(let day=weekStart;day<=range.end;day=addDays(day,7))allWeekStarts.push(day);
  const rows = allWeekStarts.map(first=>{
    const full=Array.from({length:7},(_,i)=>addDays(first,i));
    const visible=weekStyle==="timetable"?full.slice(0,5):visibleWeekDates(first,showWeekends,start,end);
    const valid=visible.filter(inRange);
    return {first,visible,valid};
  }).filter(row=>row.visible.some(d=>d.startsWith(month)) || row.valid.length>0 && row.first===selectedWeek);
  const dayNames=["일","월","화","수","목","금","토"];
  const seven=weekStyle==="calendar"&&(showWeekends||rows.some(row=>row.visible.length===7));
  const headers=seven?dayNames:dayNames.slice(1,6);
  return <section className="reader-week-picker" aria-label="주간 선택">
    <div className="reader-week-picker-heading">
      <Button type="button" variant="ghost" size="icon" aria-label="이전 달" disabled={range.start<=start} onClick={()=>setMonth(moveMonth(month,-1))}><ChevronLeft size={18}/></Button>
      <h3>{month.slice(0,4)}년 {Number(month.slice(5))}월</h3>
      <Button type="button" variant="ghost" size="icon" aria-label="다음 달" disabled={range.end>=end} onClick={()=>setMonth(moveMonth(month,1))}><ChevronRight size={18}/></Button>
    </div>
    <div className="reader-week-picker-days" style={{gridTemplateColumns:"repeat("+headers.length+",minmax(0,1fr))"}}>{headers.map(d=><span key={d}>{d}</span>)}</div>
    <div className="reader-week-picker-rows" data-arrow-columns="1">
      {rows.map(({first,visible,valid})=><button type="button" className="reader-week-choice" key={first} disabled={!valid.length} aria-pressed={first===selectedWeek} aria-label={dateLabel(visible[0])+" – "+dateLabel(visible[visible.length-1])+" 주간 선택"} style={{gridTemplateColumns:"repeat("+headers.length+",minmax(0,1fr))"}} onClick={()=>onSelect(first===selectedWeek&&inRange(date)?date:(valid.find(d=>d.startsWith(month))??valid[0]))}>
        {headers.map((_,i)=>{const day=visible.length===headers.length?visible[i]:visible.length===5&&seven?visible[i-1]:visible[i+1];return <span key={i} data-adjacent={day&&!day.startsWith(month)?"":undefined} data-unavailable={!day||!inRange(day)?"":undefined}>{day?Number(day.slice(8)):""}</span>;})}
      </button>)}
    </div>
  </section>;
}
