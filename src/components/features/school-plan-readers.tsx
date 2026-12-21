"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SharedWorkDialog, blankWork, type WorkPanel } from "./shared-work-dialog";
import { canChangeWork, defaultWorkDepartment, workDepartmentOptions } from "@/lib/shared-work";
import { useWorkspaceMedia } from "@/lib/mobile-workspace";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Printer, PanelLeftClose, PanelLeftOpen, Plus, List, Link2 } from "lucide-react";
import { PageToolbar, ToolbarIconGroup, ToolbarIconButton } from "@/components/ui/page-toolbar";
import { Button } from "@/components/ui/button";
import { WorkspaceSidebar } from "@/components/ui/workspace-content";
import { Empty, Modal } from "@/components/common";
import { addDays, dateLabel, monthRange, seoulToday } from "@/lib/domain";
import type { Context } from "@/lib/models";
import { publishedSchoolContext, calendarPublicationInfo, formatCalendarModified } from "@/lib/school-publications";
import { weeklyCalendarSections, compactCalendarWeek, monthlyCalendarLaneCount, publishedScheduleDays, schoolScheduleEntries, weeklyOperationGroups, operationPersonGroups, type ScheduleEntry } from "@/lib/school-schedule";
import { calendarWeekRange, scheduleDates, shiftScheduleDate, visibleWeekDate, visibleWeekDates, weekDateLabel } from "@/lib/schedule-dates";
import { Disclosure } from "@/components/ui/disclosure";
import { MobileCalendarDates } from "./mobile-calendar-dates";
import { ResourceLinks } from "./resource-links";
import { DepartmentBadge } from "./department-badge";
import { scheduleDepartmentColor, scheduleDepartmentMatches } from "@/lib/department-badge";
import { AnnualScheduleReader } from "./annual-schedule-reader";
import { buildAnnualSchedule } from "@/lib/annual-schedule-reader";
import { ScheduleDetailDialog, ScheduleDetailTitle, useScheduleDetail } from "./schedule-detail";
import { useWeekendVisibility, WeekendToggle } from "./weekend-visibility";
import { ScheduleSearch } from "./schedule-search";
import type { ScheduleSearchResult } from "@/lib/schedule-search";
import { compareWorkScheduleEntries, type WorkScheduleSort } from "@/lib/schedule-list-view";
import { ScheduleListView, useScheduleListView } from "./schedule-list-view";
import { CalendarFeedSettings } from "./calendar-feed-settings";
import "./school-plan-readers.css";
import "./schedule-surfaces.css";
import "./curriculum-display.css";
import { ReaderPeriodDialog, ReaderPeriodNavigator, ReaderViewSegment, ReaderMoreButton, useReaderMore } from "./reader-controls";
import "./reader-controls.css";
import "./calendar-reader-layout.css";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const dayName = (date: string) => weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()];
const tones = { event: "학사일정", work: "업무계획", break: "휴업·방학" };
type ScheduleView = "month" | "week" | "year";

export function OfficialSchedule({ context: c, today: serverToday, work = false, workManagement = false, actions, activityTools, initialDate, initialWorkItem, initialQuickAdd=false, initialPeriod }: { context: Context; today: string; work?: boolean; workManagement?: boolean; actions?: ReactNode; activityTools?: ReactNode; initialDate?: string; initialWorkItem?: string; initialQuickAdd?: boolean; initialPeriod?: string }) {
  const [today, setToday] = useState(serverToday);
  useEffect(() => {
    const tick = () => setToday(seoulToday());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 10_000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); };
  }, [serverToday]);
  const year = c.year!.year;
  const start = `${year}-03-01`, end = addDays(`${year + 1}-03-01`, -1);
  const clamp = (value: string) => value < start ? start : value > end ? end : value;
  const router = useRouter();
  const [requestedDate, setDate] = useState(clamp(initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate) && !Number.isNaN(Date.parse(initialDate)) ? initialDate : today));
  const [view, setView] = useState<ScheduleView>(initialPeriod === "year" && !work ? "year" : initialPeriod === "week" ? "week" : initialPeriod === "month" ? "month" : initialDate ? "month" : work ? "week" : "month");
  const weekend = useWeekendVisibility(c.workspace.id, c.userId);
  const listView = useScheduleListView(c.workspace.id, c.userId, work);
  const date = view === "week" ? visibleWeekDate(requestedDate, weekend.showWeekends, start, end) : requestedDate;
  const detail = useScheduleDetail(() => work && initialWorkItem
    ? schoolScheduleEntries(publishedSchoolContext(c, clamp(serverToday)), requestedDate, requestedDate, true)
      .find((entry) => entry.tone === "work" && entry.id === initialWorkItem) ?? null
    : null);
  const shared = work ? c.sharedWork : undefined;
  const directory=c.operations?.directory??[];
  const ownDepartment=defaultWorkDepartment(c.userId,directory);
  const [panel,setPanel]=useState<WorkPanel|null>(()=>shared&&initialQuickAdd?{kind:"form",item:blankWork(requestedDate,ownDepartment)}:null);
  const [department,setDepartment]=useState("");
  const [workSort,setWorkSort]=useState<WorkScheduleSort>("time");
  const departmentOptions=shared?workDepartmentOptions([...shared.departments,...shared.entries.filter(e=>!e.deleted).map(e=>e.item.department)],directory):[];
  const [searchRevision, setSearchRevision] = useState(0);
  const {ref:moreRef,open:moreOpen,setOpen:setMoreOpen}=useReaderMore();
  const [secondary, setSecondary] = useState<"activities" | "date" | "agenda" | null>(null);
  const narrowDesktop = useWorkspaceMedia("(min-width: 768px) and (max-width: 1199px)");
  const [sidebarPreference, setSidebarPreference] = useState<boolean | null>(null);
  const sidebarCollapsed = sidebarPreference ?? narrowDesktop ?? false;
  const [searchResult, setSearchResult] = useState<ScheduleSearchResult | null>(null);
  const month = date.slice(0, 7);
  const [miniMonthOverride, setMiniMonthOverride] = useState<string | null>(null);
  const miniMonth = miniMonthOverride ?? month;
  const miniRange = monthRange(miniMonth);
  const miniDates = scheduleDates(`${miniMonth}-01`, "month");
  const workWeek = work && view === "week";
  const range = view === "year" ? { start, end } : view === "week" ? calendarWeekRange(date) : monthRange(month);
  const officialContext=c;
  const live=!!shared;
  const calendarInfo=calendarPublicationInfo(c.schoolPublications);
  const lastModified=formatCalendarModified(calendarInfo.lastModified);
  function openWork(day:string, type="업무") {
    if(!shared || !live)return;
    if (secondary !== "agenda" || !work) setSecondary(null);
    setMoreOpen(false);
    const kind=type==="업무"||type==="출장"||type==="협의사항"||type==="당직"?type:"운영업무";
    setPanel({kind:"form",item:blankWork(clamp(day),ownDepartment,kind,kind==="운영업무"?type:undefined)});
  }
  const detailed = live && detail.entry?.tone==="work" ? shared?.entries.find(e=>!e.deleted && e.item.id===detail.entry?.id):undefined;
  const dates = view === "year" ? [] : view === "week" ? visibleWeekDates(date, weekend.showWeekends, start, end) : scheduleDates(date, view);
  const columns = view === "week" ? dates.length : 7;
  const monthWeeks = view === "month" ? dates.length / 7 : 0;
  const calendarRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [monthRows, setMonthRows] = useState(4);
  useEffect(() => {
    if (!monthWeeks) return;
    const element = calendarRef.current;
    const update = () => setMonthRows(monthlyCalendarLaneCount(window.innerHeight, element ? element.getBoundingClientRect().top + window.scrollY : 0, monthWeeks));
    update();
    window.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (toolbarRef.current) observer?.observe(toolbarRef.current);
    return () => { window.removeEventListener("resize", update); observer?.disconnect(); };
  }, [monthWeeks, sidebarCollapsed, listView.isList]);
  const visibleEnd = view === "week" ? dates[dates.length - 1] : range.end;
  const unfilteredDays = publishedScheduleDays(officialContext, dates.filter((day) => day >= start && day <= end), work);
  const days=live && department ? new Map([...unfilteredDays].map(([d,value])=>[d,{...value,entries:value.entries.filter(e=>scheduleDepartmentMatches(e.department,department,e.tone))}])) : unfilteredDays;
  const notices=live ? shared!.entries.filter(e=>!e.deleted && e.item.kind==="협의사항" && e.item.date>=range.start && e.item.date<=range.end && (!department||e.item.department===department)):[];
  const calendarDays = workWeek ? new Map([...days].map(([day, value]) => [day, { ...value, entries: value.entries.filter((entry) => !entry.operationGroup) }])) : days;
  const operationGroups = workWeek ? weeklyOperationGroups(dates, days) : [];
  const annual = view === "year" ? buildAnnualSchedule(officialContext, year) : null;
  const available = annual ? annual.publishedDays > 0 : [...days.values()].some((day) => day.available);
  const agendaDates = [date];
  // Keep the index in sync with the displayed period, weekend choice and department filter.
  const scheduledDates = dates.filter(day =>
    (view === "week" || day.startsWith(month)) && days.get(day)?.entries.length
  );
  const nextScheduledDate = scheduledDates.find(day => day > date);
  const title = view === "year" ? `${year}학년도` : view === "week"
    ? weekDateLabel(dates[0], visibleEnd) : `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`;
  const shortTitle = view === "week"
    ? [dates[0], visibleEnd].map(day => `${Number(day.slice(5, 7))}.${Number(day.slice(8))}`).join("–")
    : undefined;
  const options: { value: ScheduleView; label: string; shortLabel?: string }[] = [
    { value: "month", label: work ? "월중계획" : "월간", shortLabel: work ? "월중" : undefined },
    { value: "week", label: work ? "주간계획" : "주간", shortLabel: work ? "주간" : undefined },
    ...(!work ? [{ value: "year" as const, label: "연간" }] : []),
  ];
  const canPrevious = view !== "year" && range.start > start;
  const canNext = view !== "year" && range.end < end;
  function navigate(step: number) {
    if (view === "year" || (step < 0 ? !canPrevious : !canNext)) return;
    setMiniMonthOverride(null);
    setDate(clamp(shiftScheduleDate(date, view, step)));
  }
  function selectDate(day: string) {
    setMiniMonthOverride(null);
    setDate(day);
    if (view === "week" && work && listView.isList)
      requestAnimationFrame(() => document.getElementById(`agenda-${day}`)?.scrollIntoView({ block: "nearest" }));
    if (view === "week" && work && !listView.isList)
      requestAnimationFrame(() => document.querySelector(".calendar-reader-mobile-agenda .school-calendar-agenda > section > ul")?.scrollTo({ top: 0 }));
  }
  function selectMobileDay(day: string) {
    selectDate(day);
    if (view === "month" && (!work || !listView.isList)) setSecondary("agenda");
  }
  function selectDesktopDay(day: string) {
    selectDate(day);
    setSecondary("agenda");
  }
  function selectMiniDay(day: string) {
    if (view === "year") setView("month");
    selectDate(day);
    setSecondary(null);
  }
  function showEntry(entry: ScheduleEntry, trigger: HTMLElement) { setSearchResult(null); if (secondary !== "agenda") setSecondary(null); detail.show(entry, trigger); }
  function jumpToResult(result: ScheduleSearchResult) {
    detail.close(); setSearchResult(null); if (!work) setSearchRevision(value => value + 1);
    if (result.entry.tone === "work" && !work) {
      const params = new URLSearchParams({ year: String(year), date: result.from });
      router.push(`/app/${c.workspace.id}/plans?${params}`);
      return;
    }
    setMiniMonthOverride(null); setView("month"); setDate(clamp(result.from));
  }
  const miniCalendar = (<section className="official-work-mini" aria-label="월간 날짜 선택">
            <div className="official-work-mini-heading">
              <button type="button" aria-label="미니 달력 이전 달" disabled={miniRange.start <= start} onClick={() => setMiniMonthOverride(shiftScheduleDate(`${miniMonth}-01`, "month", -1).slice(0, 7))}><ChevronLeft size={16} /></button>
              <h3>{miniMonth.slice(0, 4)}년 {Number(miniMonth.slice(5))}월</h3>
              <button type="button" aria-label="미니 달력 다음 달" disabled={miniRange.end >= end} onClick={() => setMiniMonthOverride(shiftScheduleDate(`${miniMonth}-01`, "month", 1).slice(0, 7))}><ChevronRight size={16} /></button>
            </div>
            <div className="official-work-mini-grid">
              {weekdays.map((day) => <span key={day} className="mini-weekday">{day}</span>)}
              {miniDates.map((day) => <button type="button" key={day} disabled={day < start || day > end}
                data-has-schedule={scheduledDates.includes(day) ? "" : undefined}
                data-in-week={view === "week" && dates.includes(day) ? "" : undefined}
                data-day-kind={days.get(day)?.entries.some(entry=>entry.tone==="break")?"holiday":undefined}
                data-adjacent={!day.startsWith(miniMonth) ? "" : undefined}
                aria-current={day === today ? "date" : undefined} aria-pressed={day === date}
                aria-label={`${day} 날짜 이동`} onClick={() => selectMiniDay(day)}><time dateTime={day}>{Number(day.slice(8))}</time></button>)}
            </div>
          </section>);
  const dayAgenda = (inDialog = false) => (<div className={"school-calendar-agenda calendar-selected-agenda"+(work?" work-date-agenda":"")} aria-label="선택한 날짜의 일정">
            {agendaDates.map((day) => {
              const schedule = days.get(day);
              const rawEntries = (calendarDays.get(day)?.entries ?? []).filter(entry => !work || !entry.operationGroup);
              const mainEntries = work ? [...rawEntries].sort((a,b)=>compareWorkScheduleEntries(a,b,departmentOptions,workSort)) : rawEntries;
              const groupNames = work && schedule?.available ? [...new Set([...(schedule.operationGroups ?? []),...schedule.entries.flatMap(entry=>entry.operationGroup?[entry.operationGroup]:[])])] : [];
              const operationSection = (names:string[]) => names.length ? <div className="weekly-mobile-operations">{names.map(name => <section key={name} className="weekly-mobile-operation" data-operation={name}>
                <h4>{name}</h4>
                {name === "당직" || name === "출장" ? <MobileOperationPeople name={name} entries={schedule?.entries.filter(entry=>entry.operationGroup===name)??[]} onOpen={showEntry} /> : <OperationEntries entries={schedule?.entries.filter(entry=>entry.operationGroup===name)??[]} today={today} onOpen={showEntry} />}
                {live && <button type="button" className="no-print work-operation-add" aria-label={day+" "+name+" 추가"} onClick={()=>openWork(day,name)}>＋</button>}
              </section>)}</div> : null;
              return <section key={day} id={inDialog ? `agenda-${day}` : `mobile-agenda-${day}`} aria-label={dateLabel(day)}>
                <h3>{!inDialog && <time dateTime={day}>{dateLabel(day)} {weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()]}요일</time>}
                  <span>{day === today ? "오늘 · " : ""}{(schedule?.entries ?? mainEntries).length}건</span></h3>
                {operationSection(groupNames.filter(name=>name==="당직"||name==="출장"))}
                {mainEntries.length ? <ul>{mainEntries.map((entry) => {
                  const location = [entry.location].filter(Boolean).join(" · ");
                  const meta=[entry.date !== entry.end ? `${dateLabel(entry.date)} – ${dateLabel(entry.end)}` : "", entry.time, location, work?"":tones[entry.tone]].filter(Boolean).join(" · ");
                  return <li key={entry.id} data-past={entry.end < today ? "" : undefined} data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}>
                    {work || inDialog ? <div className="work-agenda-card" data-no-department={!entry.department?"":undefined}>
                      <div className="work-agenda-badge">{entry.department && <DepartmentBadge department={entry.department} multiple={entry.tone==="event"} />}</div>
                      <div className="work-agenda-info">
                        <div className="schedule-department-title"><ScheduleDetailTitle entry={entry} onOpen={showEntry} />{work&&entry.tone==="event"&&<Link2 size={13} aria-label="학사일정 연동" />}</div>
                        {(meta || !inDialog) && <small className="schedule-agenda-meta" title={meta}>{meta || "\u00a0"}</small>}
                        {!work && <ResourceLinks value={entry.resources} compact />}
                      </div>
                    </div> : <div><div className="schedule-department-title">{entry.department && <DepartmentBadge department={entry.department} multiple={entry.tone==="event"} />}<ScheduleDetailTitle entry={entry} onOpen={showEntry} /></div>
                      {meta && <small className="schedule-agenda-meta">{meta}</small>}
                      <ResourceLinks value={entry.resources} compact />
                    </div>}
                  </li>;
                })}</ul> : <p className="schedule-agenda-empty"><CalendarDays aria-hidden="true" size={18} />
                  {schedule?.available ? (work ? "등록된 일반 일정이 없습니다." : "등록된 일정이 없습니다.") : work?"선택한 날짜에 적용되는 공개 계획이 없습니다.":"아직 학사일정이 공개되지 않았습니다."}
                </p>}
                {operationSection(groupNames.filter(name=>name!=="당직"&&name!=="출장"))}
              </section>;
            })}
          </div>);
  function dayButton(day: string) {
    return <button type="button" className="calendar-desktop-day"
      data-day-kind={days.get(day)?.entries.some(entry => entry.tone === "break") ? "holiday" : undefined}
      aria-label={view === "week" ? `${day} ${dayName(day)}요일 일정 보기` : `${day} 일정 보기`} aria-pressed={day === date}
      disabled={day < start || day > end} onClick={() => selectDesktopDay(day)}>
      {view === "week" && <span>{dayName(day)}</span>}
      <time dateTime={day} aria-current={day === today ? "date" : undefined}>{Number(day.slice(8))}</time>
    </button>;
  }
  const displayMode = <>
          {work && view !== "year" && <ReaderViewSegment label="일정 표시 방식"
            options={[{value:"calendar",label:"달력"},{value:"list",label:"목록"}]}
            value={listView.isList ? "list" : "calendar"} onChange={value => listView.setIsList(value === "list")} />}
  </>;
  const viewExtras = <>{displayMode}{view === "week" && <WeekendToggle {...weekend} />}</>;
  return (
    <section className="school-plan-reader schedule-surface reader-surface calendar-reader-shell" data-calendar-view={view} data-work-plan={work ? "" : undefined} data-sidebar-collapsed={sidebarCollapsed ? "" : undefined}>
      <PageToolbar ref={toolbarRef} className="schedule-reader-toolbar no-print" mobileSearch="toggle" slots={{
        period:<ReaderPeriodNavigator grouped title={title} shortTitle={shortTitle} onTitleClick={() => {setMiniMonthOverride(null);setMoreOpen(false);setSecondary("date");}} previous={canPrevious ? () => navigate(-1) : undefined} next={canNext ? () => navigate(1) : undefined}
          todayDisabled={today < start || today > end} today={() => { setMiniMonthOverride(null); setDate(today); }} />,
        search:<ScheduleSearch key={searchRevision} context={c} start={start} end={end} compact department={department} departments={work&&live?departmentOptions:undefined} onDepartmentChange={setDepartment} onSelect={(result, trigger) => { setSearchResult(result); detail.show(result.entry, trigger); }} onClose={() => setSearchRevision(value => value + 1)} />,
        menu:<ReaderViewSegment options={options} value={view} label="보기 전환" onChange={(value) => { setMiniMonthOverride(null); setMoreOpen(false); setView(value); }} />,
        icons:(view!=="year"||(work&&live))?<ToolbarIconGroup aria-label="일정 도구" className="calendar-reader-actions">
          {work&&live&&<ToolbarIconButton aria-label="일정 등록" onClick={()=>openWork(date)}><Plus aria-hidden="true"/></ToolbarIconButton>}
          {view!=="year"&&<ToolbarIconButton className="calendar-sidebar-toggle" aria-label={sidebarCollapsed?"사이드바 펼치기":"사이드바 접기"} aria-expanded={!sidebarCollapsed} aria-controls="calendar-reader-sidebar" onClick={()=>setSidebarPreference(!sidebarCollapsed)}>{sidebarCollapsed?<PanelLeftOpen/>:<PanelLeftClose/>}</ToolbarIconButton>}
          {work&&view!=="year"&&<ToolbarIconButton aria-label={listView.isList?"달력으로 보기":"목록으로 보기"} onClick={()=>listView.setIsList(!listView.isList)}>{listView.isList?<CalendarDays/>:<List/>}</ToolbarIconButton>}
        </ToolbarIconGroup>:null,
        more:<div className="schedule-view-controls ep-toolbar-more-anchor" ref={moreRef}>
          <ReaderMoreButton className="schedule-more-toggle" label="일정 더보기" controls="schedule-secondary-controls" open={moreOpen} onClick={() => setMoreOpen(open=>!open)} />
          <div data-toolbar-panel="" id="schedule-secondary-controls" className="ep-page-more-menu schedule-secondary-controls" hidden={!moreOpen} data-open={moreOpen}>
          <div className="schedule-view-extra reader-desktop-view-extra" data-open={moreOpen}>{viewExtras}</div>
          {view === "week" && <div className="reader-mobile-weekend-action"><WeekendToggle {...weekend} /></div>}

          <label className="schedule-jump reader-desktop-date"><span>기준일 이동</span>
            <input type="date" aria-label="기준일" value={date} min={start} max={end} onChange={(e) => {
              if (e.target.value) { setMiniMonthOverride(null); setDate(clamp(e.target.value)); setMoreOpen(false); }
            }} />
          </label>
          <Button variant="ghost" title="인쇄·PDF 저장" aria-label="인쇄" onClick={() => window.print()} disabled={!available}><Printer size={16} /> 인쇄·PDF 저장</Button>
          {c.workspace.kind === "school" && c.year && <CalendarFeedSettings workspaceId={c.workspace.id} yearId={c.year.id} year={year} />}
          {live && <>
            <label className="schedule-work-sort">정렬 방식 <select aria-label="일정 정렬 방식" value={workSort} onChange={e=>setWorkSort(e.target.value as WorkScheduleSort)}><option value="time">시간순</option><option value="department">부서별</option></select></label>
            {(["batch",...(workManagement?["previous" as const]:[]),...(workManagement && c.role==="admin"?["settings" as const]:[])] as const).map(kind=>
              <Button key={kind} variant={kind==="previous"?"soft":"ghost"} size="sm" onClick={()=>{setMoreOpen(false);setPanel({kind});}}>
                {kind==="batch"?"일괄 입력":kind==="previous"?"전년도 자료 불러오기":"업무 계획 설정"}</Button>)}
          </>}
          {actions}
          {!work && activityTools && <Button variant="outline" onClick={() => {setMoreOpen(false);setSecondary("activities");}}>교육활동 편성 요청</Button>}
          </div>
        </div>,
      }}/>
      <h2 className="schedule-print-title">{title}</h2>
      <div className="calendar-reader-layout" data-list={work && listView.isList ? "" : undefined}>
        {view !== "year" && <WorkspaceSidebar id="calendar-reader-sidebar" className="calendar-reader-sidebar no-print" aria-label="캘린더 보조 영역">
          <div className="calendar-sidebar-desktop-tools">{live && <Button className="calendar-quick-add" onClick={()=>openWork(date)}><Plus size={18}/>일정 등록</Button>}{actions && <div className="calendar-sidebar-action">{actions}</div>}{miniCalendar}</div>
          {live && <Disclosure compact label={(view==="week"?"주간":"월중")+" 공지·협의사항 ("+notices.length+")"}>
            {notices.map(e=><button type="button" key={e.item.id} onClick={ev=>detail.show({id:e.item.id,title:e.item.text,date:e.item.date,end:e.item.date,tone:"work",...{department:e.item.department,time:e.item.time,location:e.item.location,participants:e.item.participants,resources:e.item.resources}},ev.currentTarget)}>{e.item.date.slice(5)} · {e.item.text}</button>)}
            <Button variant="ghost" size="sm" onClick={()=>openWork(date,"협의사항")}>+ 공지·협의사항 추가</Button>
          </Disclosure>}
          {scheduledDates.length > 0 && !(work && listView.isList) && miniMonth === month &&
            <section className="calendar-date-index" aria-label="일정 있는 날">
              <h3>{view === "week" ? "주간 일정" : `${Number(month.slice(5))}월 일정`}<span>{scheduledDates.length}일</span></h3>
              <div>
                {scheduledDates.map(day => {
                  const entries = days.get(day)!.entries;
                  return <button type="button" key={day} onClick={() => selectDesktopDay(day)}
                    data-selected={day === date ? "" : undefined} aria-haspopup="dialog"
                    aria-label={`${dateLabel(day)} ${dayName(day)}요일 일정 ${entries.length}건 열기, ${entries[0].title}`}>
                    <time dateTime={day}>{Number(day.slice(8))}일 <span>{dayName(day)}</span></time>
                    <span>{entries[0].title}</span>
                    {entries.length > 1 && <small>+{entries.length - 1}</small>}
                  </button>;
                })}
              </div>
            </section>}
        </WorkspaceSidebar>}
        <div className="official-schedule-main">
      {view === "year" ? (
        annual && <AnnualScheduleReader model={annual} year={year} date={date} today={today}
          onSelect={selectDate} onMonthView={(day) => { setDate(day); setMiniMonthOverride(null); setView("month"); }}
          onOpen={showEntry} />
      ) : <>
        {work && listView.isList ? <ScheduleListView dates={dates.filter(day => day >= start && day <= end && (view !== "month" || day.startsWith(month)))} days={days} today={today} selectedDate={date} available={available} onOpen={showEntry} departments={departmentOptions} sort={workSort} /> : <>
        <div className="school-calendar-mobile no-print">
          <MobileCalendarDates date={date} today={today} start={start} end={end} period={view} showWeekends={columns === 7}
            emphasizeToday compactRows spanDays={calendarDays} items={(day) => days.get(day)?.entries ?? []}
            onSelect={selectMobileDay} onNavigate={navigate} />

        </div>
        <div className="school-calendar-desktop">
          {!available ? (
            <Empty
              icon={<CalendarDays />}
              title={work ? "선택한 날짜에 적용되는 공개 계획이 없습니다." : "아직 학사일정이 공개되지 않았습니다."}
              description={work ? "다른 날짜를 선택해 업무계획을 확인해 주세요." : "학교에서 학사일정을 공개하면 선택한 기간의 일정을 확인할 수 있습니다."}
            />
          ) : (
            <div ref={calendarRef} className="table-scroll school-reader-calendar-wrap" role="region" aria-label="공개 일정" tabIndex={0}>
              <table className="school-reader-calendar" data-work-week={workWeek?"":undefined} data-month-grid={view==="month"?"":undefined} data-visible-lanes={view==="month"?monthRows:undefined} data-week-grid={view==="week"?"":undefined} aria-label="공개 일정표">
                <colgroup>{dates.slice(0,columns).map(day=><col key={day}/>)}</colgroup>
                <thead><tr>{dates.slice(0,columns).map(day => <th scope="col" key={day} data-weekday={dayName(day)}>{view === "week" ? dayButton(day) : dayName(day)}</th>)}</tr></thead>
                {Array.from({ length: dates.length / columns }, (_, i) => {
                  const week = dates.slice(i * columns, i * columns + columns);
                  const compact = view === "month" ? compactCalendarWeek(week, calendarDays, monthRows) : null;
                  const weekly = view === "week" ? weeklyCalendarSections(week, calendarDays) : null;
                  const displayLanes = compact ? [...compact.lanes, ...compact.overflowLanes] : weekly?.periodLanes ?? [];
                  const overflow = compact?.hidden ?? [];
                  const outside = (day: string) => day < start || day > end || (view === "month" && !day.startsWith(month)) ? "" : undefined;
                  return <tbody key={week[0]} className="school-calendar-week">
                    {view === "month" && <tr className="school-calendar-date-row">{week.map((day) => (
                      <td key={day} data-weekday={dayName(day)} data-outside={outside(day)}>
                        {dayButton(day)}
                      </td>
                    ))}</tr>}
                    {displayLanes.map((lane, index) => <tr className="school-calendar-event-row" data-calendar-overflow={view==="month" && index>=monthRows ? "" : undefined} data-calendar-padding={lane.length===0 ? "" : undefined} data-week-period={view==="week"?"":undefined} key={index}>
                      
                      {week.map((day, col) => {
                        const span = lane.find((item) => item.start <= col && item.end >= col);
                        if (span && span.start !== col) return null;
                        return <td key={day} colSpan={span ? span.end - span.start + 1 : 1}
                          data-outside={!span ? outside(day) : undefined} className={span ? "school-calendar-span-cell" : undefined}>
                          {span && <DesktopCalendarEvent entry={span.entry} today={today} onOpen={showEntry} month={view==="month"} weeklyPeriod={view==="week"} continuesBefore={span.entry.date<week[span.start]} continuesAfter={span.entry.end>week[span.end]} />}
                        </td>;
                      })}
                    </tr>)}
                    {weekly && <tr className="weekly-daily-row">
                      
                      {week.map(day => <td key={day} data-outside={outside(day)}>
                        <div className="weekly-daily-list" data-date={day}>
                          {(weekly.daily.get(day) ?? []).map(entry => <WeeklyDailyEvent key={entry.id} entry={entry} onOpen={showEntry} />)}
                          {!(weekly.daily.get(day)?.length) && day>=start && day<=end && !days.get(day)?.available && <p className="weekly-daily-empty">미공개</p>}
                        </div>
                      </td>)}
                    </tr>}
                    {view==="month" && <tr className="calendar-desktop-overflow no-print">{week.map((day,col)=><td key={day} data-outside={outside(day)}>{overflow[col]>0&&<button type="button" aria-label={`${day} 추가 일정 ${overflow[col]}건`} onClick={()=>selectDesktopDay(day)}>+{overflow[col]}{view==="month" && <span className="month-overflow-label">개 더보기</span>}</button>}</td>)}</tr>}
                    {view==="month" && <tr className="school-calendar-week-space" aria-hidden="true">{week.map((day) => (
                      <td key={day} data-outside={outside(day)} />
                    ))}</tr>}
                    {workWeek && operationGroups.map((name) => <tr key={name} className="weekly-operation-row">{week.map((day) => {
                      const schedule = days.get(day);
                      const active = schedule?.operationGroups?.includes(name);
                      const entries = schedule?.entries.filter((entry) => entry.operationGroup === name) ?? [];
                      return <td key={day} data-outside={outside(day)}>
                        <div className="weekly-operation-cell">
                          <h4>{name} {live && active && day>=start && day<=end && <button type="button" className="no-print" aria-label={day+" "+name+" 추가"} onClick={()=>openWork(day,name)}>＋</button>}</h4>
                          {entries.length ? <OperationEntries entries={entries} today={today} onOpen={showEntry} /> : !active && day>=start && day<=end ? <span className="weekly-operation-empty">미등록</span> : null}
                        </div>
                      </td>;
                    })}</tr>)}
                  </tbody>;
                })}
              </table>
            </div>
          )}
        </div>
        {view !== "month" && <div className="calendar-reader-mobile-agenda no-print">{dayAgenda()}</div>}
        </>}
      </>}
        {!work && lastModified && <small className="muted calendar-modified">최종 수정 {lastModified}</small>}
        </div>
      </div>
      <Modal open={secondary==="agenda" && !detail.entry && !panel} onOpenChange={open=>{if(!open)setSecondary(null)}} title={dateLabel(date)+" ("+dayName(date)+")"} description="해당 날짜에 등록된 전체 일정을 확인합니다." presentation="sheet" wide>
        <div className={"calendar-reader-agenda-dialog"+(work?" work-agenda-dialog":"")}>
          <div className="work-agenda-dialog-controls">
            <Button variant="ghost" size="icon" aria-label="이전 날짜" disabled={date<=start} onClick={()=>selectDate(clamp(addDays(date,-1)))}><ChevronLeft size={18}/></Button>
            <Button variant="ghost" size="icon" aria-label="다음 날짜" disabled={date>=end} onClick={()=>selectDate(clamp(addDays(date,1)))}><ChevronRight size={18}/></Button>
            {nextScheduledDate && <Button variant="ghost" size="sm" className="calendar-jump-next"
              title={dateLabel(nextScheduledDate)} onClick={() => selectDate(nextScheduledDate)}>다음 일정<ChevronRight /></Button>}
            {work && live && <Button variant="ghost" size="icon" aria-label="선택 날짜 일정 등록" onClick={()=>openWork(date)}><Plus size={20}/></Button>}
          </div>
          {dayAgenda(true)}
        </div>
      </Modal>
      {panel && shared && <SharedWorkDialog context={c} date={date} panel={panel} close={()=>setPanel(null)}/>}
      <ScheduleDetailDialog actions={detailed && <>
        {canChangeWork(c.userId,c.role,detailed,directory) && <>
          <Button variant="soft" onClick={()=>{detail.close();setPanel({kind:"form",item:detailed.item,version:detailed.version});}}>수정</Button>
          <Button variant="destructive" onClick={()=>{detail.close();setPanel({kind:"delete",item:detailed.item,version:detailed.version});}}>삭제</Button>
        </>}
        <Button variant="soft" onClick={()=>{detail.close();setPanel({kind:"form",item:{...detailed.item,id:"",date:clamp(addDays(detailed.item.date,1))}});}}>복제</Button>
      </>} context={c} entry={detail.entry} onClose={detail.close} onCloseAutoFocus={detail.restoreFocus} onJump={searchResult ? () => jumpToResult(searchResult) : undefined} />
      <ReaderPeriodDialog open={secondary==="date"} onOpenChange={open=>{if(!open)setSecondary(null)}} period={view} date={date} start={start} end={end} years={c.years.map(y=>y.year)} showWeekends={weekend.showWeekends} onSelect={day=>{selectDate(clamp(day));setSecondary(null);}} onYearSelect={chosen=>{setSecondary(null);if(chosen!==year)router.push(`/app/${c.workspace.id}/calendar?year=${chosen}&period=year`);}} />
      {!work && activityTools && <Modal open={secondary==="activities"} onOpenChange={open=>{if(!open)setSecondary(null)}} title="교육활동 편성 요청 · 가능한 날짜 분석" wide>{activityTools}</Modal>}
    </section>
  );
}

function MobileOperationPeople({ name, entries, onOpen }: { name: string; entries: ScheduleEntry[]; onOpen: (entry: ScheduleEntry, trigger: HTMLElement) => void }) {
  const [selected, setSelected] = useState<{ label: string; entries: ScheduleEntry[] } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const people = operationPersonGroups(entries, name);
  if (!people.length) return <span className="weekly-operation-empty">없음</span>;
  return <>
    <div className="weekly-mobile-people">{people.map((person, index) => <span className="weekly-mobile-person" key={person.label}>
      {index > 0 && <span className="weekly-mobile-person-separator" aria-hidden="true">·</span>}
      <button type="button" className="schedule-detail-trigger" aria-haspopup="dialog" aria-label={`${person.label} ${name} 상세 보기`} onClick={event => {
        if (person.entries.length === 1) onOpen(person.entries[0], event.currentTarget);
        else { trigger.current = event.currentTarget; setSelected(person); }
      }}>{person.label}</button>
    </span>)}</div>
    <Modal open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }} onCloseAutoFocus={event => {
      if (trigger.current?.isConnected) { event.preventDefault(); trigger.current.focus(); }
    }} presentation="sheet" title={`${name} 상세`} description="선택한 사람의 해당 날짜 등록 내역입니다.">
      {selected && <div className="weekly-mobile-person-detail">
        <h3>{selected.label}</h3>
        {selected.entries.map(entry => <section key={entry.id}>
          <h4>{entry.assignmentText || entry.title}</h4>
          <dl>{[
            ["기간", entry.date === entry.end ? dateLabel(entry.date) : `${dateLabel(entry.date)} ~ ${dateLabel(entry.end)}`],
            ["시간", entry.time], ["장소", entry.location], ["담당 부서", entry.department], ["대상·참석자", entry.participants],
          ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <ResourceLinks value={entry.resources} />
        </section>)}
        <Button variant="secondary" onClick={() => setSelected(null)}>닫기</Button>
      </div>}
    </Modal>
  </>;
}

function OperationEntries({ entries, today, onOpen }: { entries: ScheduleEntry[]; today: string; onOpen: (entry: ScheduleEntry, trigger: HTMLElement) => void }) {
  if (!entries.length) return <span className="weekly-operation-empty">없음</span>;
  return <div className="weekly-operation-entries">{entries.map((entry) => <div key={entry.id} className="weekly-operation-entry" data-past={entry.end < today ? "" : undefined}>
    <ScheduleDetailTitle entry={entry} label={entry.participants || entry.assignmentText || entry.title} onOpen={onOpen} />
    {entry.time && <small className="weekly-operation-time">{entry.time}</small>}
    {entry.participants && entry.assignmentText && entry.assignmentText!==entry.participants && <span className="weekly-operation-description">{entry.assignmentText}</span>}
    {entry.location && <small>{entry.location}</small>}
    <ResourceLinks value={entry.resources} compact />
  </div>)}</div>;
}

function WeeklyDailyEvent({entry,onOpen}:{entry:ScheduleEntry;onOpen:(entry:ScheduleEntry,trigger:HTMLElement)=>void}) {
  return <article className="weekly-daily-event" data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department,entry.tone)}>
    <div className="weekly-daily-title">
      {entry.department && <DepartmentBadge department={entry.department} multiple={entry.tone==="event"}/>}
      <ScheduleDetailTitle entry={entry} onOpen={onOpen}/>
    </div>
    {(entry.time || entry.location) && <small>{[entry.time,entry.location].filter(Boolean).join(" · ")}</small>}
    <ResourceLinks value={entry.resources} compact/>
  </article>;
}

function DesktopCalendarEvent({ entry, today, onOpen, month = false, weeklyPeriod = false, continuesBefore = false, continuesAfter = false }: { entry: ScheduleEntry; today: string; onOpen: (entry: ScheduleEntry, trigger: HTMLElement) => void; month?: boolean; weeklyPeriod?: boolean; continuesBefore?: boolean; continuesAfter?: boolean }) {
  const detail = entry.tone === "work" ? entry.time : "";
  return <div className="school-reader-event" data-multiday={(month || weeklyPeriod) && entry.date!==entry.end?"":undefined} data-continues-before={(month || weeklyPeriod) && continuesBefore?"":undefined} data-continues-after={(month || weeklyPeriod) && continuesAfter?"":undefined} data-past={entry.end < today ? "" : undefined} data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}>
    <div className="schedule-department-title">{entry.department && <DepartmentBadge department={entry.department} multiple={entry.tone==="event"} />}<ScheduleDetailTitle entry={entry} onOpen={onOpen}>{month && entry.date===entry.end && entry.time && <span className="month-event-time">{entry.time} </span>}{entry.title}</ScheduleDetailTitle></div>{detail && !month && !weeklyPeriod && <small>{detail}</small>}
    <ResourceLinks value={entry.resources} compact />
  </div>;
}

export { OfficialCurriculum } from "./official-curriculum";

export function OfficialTeaching({ context: c }: { context: Context }) {
  const [term, setTerm] = useState(0);
  const [grade, setGrade] = useState(0);
  const plans = (c.teachingPublications ?? []).filter((item) =>
    (!term || item.semester === 0 || item.semester === term) && (!grade || item.grade === grade),
  );
  return <section className="school-plan-reader">
    <PageToolbar className="school-reader-toolbar no-print">
      <label>학년 <select value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
        <option value={0}>전체 학년</option>
        {c.grades.map((value) => <option key={value} value={value}>{value}학년</option>)}
      </select></label>
      <label>학기 <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
        <option value={0}>전체 학기</option><option value={1}>1학기</option><option value={2}>2학기</option>
      </select></label>
    </PageToolbar>
    {!plans.length && <p className="panel school-reader-empty">조건에 맞는 공개 수업·평가 계획이 없습니다.</p>}
    {plans.map((plan) => (
      <Disclosure key={plan.course_id} label={`${plan.grade}학년 · ${plan.subject_name} · ${plan.teacher_name}`}>
        <p>{plan.semester ? `${plan.semester}학기` : "연간"} · {plan.starts_on && `${plan.starts_on} 적용 · `}{plan.published_at.slice(0, 10)} 공개</p>
        {plan.change_note && <p>{plan.change_note}</p>}
        {plan.units.length > 0 && <div className="table-scroll">
          <table className="school-reader-list" aria-label="교수학습 계획">
            <thead><tr><th>기간</th><th>단원</th><th>학습 내용</th></tr></thead>
            <tbody>{plan.units.map((unit) => <tr key={unit.id}><td>{unit.period}</td>
              <td>{unit.title}</td><td>{unit.content}</td></tr>)}</tbody>
          </table>
        </div>}
        {plan.evaluations.filter((ev) => !term || term === ev.semester).map((evaluation) => (
          <div className="table-scroll" key={evaluation.semester}>
            <table className="school-reader-list" aria-label={`${evaluation.semester}학기 평가계획`}>
              <thead><tr><th>시기</th><th>평가 영역</th><th>평가 방법</th><th>반영 비율</th></tr></thead>
              <tbody>{evaluation.items.map((item) => <tr key={item.id}><td>{item.period}</td>
                <td>{item.name}</td><td>{item.method}</td><td>{item.ratio === null ? "—" : `${item.ratio}%`}</td></tr>)}</tbody>
            </table>
          </div>
        ))}
      </Disclosure>
    ))}
  </section>;
}
