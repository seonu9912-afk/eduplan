"use client";
import { useEffect, useMemo, useState, type ReactNode, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Clock3, ChevronDown, ChevronRight, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReaderPeriodDialog, ReaderPeriodNavigator } from "./reader-controls";
import "./reader-controls.css";
import { Modal } from "@/components/common";
import { addDays, dateLabel } from "@/lib/domain";
import { timetableAt, timetableDay, readerTimetableEntries, lessonBadgeLabel } from "@/lib/timetable-view";
import { subjectColor } from "@/lib/subject-color";
import {
  dailyOperationSummary, createLessonResolver, currentAndNext, dailyLessonStatus,
  myTeacherIds, publishedTimetable, seoulClock,
} from "@/lib/school-operations";
import type { Context } from "@/lib/models";
import { homeModuleVisibility, homeAgendaEntryVisible } from "@/lib/school-menu-visibility";
import { publicationAt } from "@/lib/school-publications";
import { compactCalendarWeek, publishedScheduleDays, schoolScheduleEntries, type ScheduleEntry } from "@/lib/school-schedule";
import { visibleWeekDate, visibleWeekDates } from "@/lib/schedule-dates";
import { ResourceLinks } from "./resource-links";
import { DepartmentBadge } from "./department-badge";
import { scheduleDepartmentColor } from "@/lib/department-badge";
import { LessonReminderSettings } from "./lesson-reminder-settings";
import { MyTasks } from "./my-tasks";
import { ScheduleDetailDialog, ScheduleDetailTitle, useScheduleDetail } from "./schedule-detail";
import { useWeekendVisibility, WeekendToggle } from "./weekend-visibility";
import { useHomeRefresh } from "./home-auto-refresh";
import { MobileCalendarDates } from "./mobile-calendar-dates";
import "./school-operations.css";
import "./home-dashboard.css";

const dayLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" });
const dayTitle = (date: string) => dayLabel.format(new Date(`${date}T00:00:00+09:00`));
const lessonStatusLabels = { cancelled: "취소", finished: "종료", current: "진행 중", upcoming: "예정", unknown: "시각 확인" };

export function PersonalDay({ context: c, today, previewNow, publicData, shortcuts }: {
  context: Context;
  today: string;
  previewNow?: string;
  publicData?: ReactNode;
  shortcuts?: ReactNode;
}) {
  const [now, setNow] = useState(() => previewNow ? new Date(previewNow) : null);
  const visibility=homeModuleVisibility(c.workspace.hidden_menus);
  const doc = useMemo(() => visibility.lessons ? publishedTimetable(c) : null, [c, visibility.lessons]);
  const resolver = useMemo(() => doc ? createLessonResolver(c, doc) : null, [c, doc]);
  const ids = useMemo(() => myTeacherIds(c), [c]);
  const clock = seoulClock(now ?? new Date(`${today}T00:00:00+09:00`));
  useHomeRefresh(today, !!publicData && !previewNow);
  const publicDataDateChanged = !!publicData && !previewNow && clock.date !== today;
  const allLessons = useMemo(() => resolver?.(clock.date).filter((lesson) => ids.has(lesson.teacherId)) ?? [], [resolver, clock.date, ids]);
  const readerCells = useMemo(() => visibility.lessons && doc ? timetableDay(c, clock.date).weekdays[0].cells.filter(cell => ids.has(cell.teacherId)) : [], [c, clock.date, ids, visibility.lessons, doc]);
  const readerEntries = useMemo(() => readerTimetableEntries(readerCells), [readerCells]);
  const hiddenIds = new Set(readerEntries.flatMap(entry => entry.history.map(cell => cell.id)));
  const lessons = allLessons.filter(lesson => !hiddenIds.has(lesson.id));
  const readerBadges = new Map(readerCells.map(cell => [cell.id, cell.badges?.[0]]));
  const operation = dailyOperationSummary(c, clock.date, lessons);
  const effective = timetableAt(c, clock.date).document;
  const periodCount = Math.max(0, ...Object.values(effective?.timetableConfig?.periods ?? {}), ...(effective?.weekly ?? []).map(slot => slot.period), ...lessons.map(lesson => lesson.period));
  const [lessonPeriod, setLessonPeriod] = useState<number | null>(null);
  const hasOperationNotice = operation.notices.length > 0 || operation.changed > 0 || operation.cancelled > 0;
  const assignedPeriods=new Set(lessons.filter(lesson=>!lesson.blockedBy.length).map(lesson=>lesson.period)).size;
  const noticeSummary=operation.warning?"일과 확인 필요":operation.notices.some(n=>n.startsWith("특별 시정표:"))?"특별 시정표 적용":operation.notices[0]??"수업 변경";
  const { current, next, remaining } = currentAndNext(lessons, clock.minutes);
  const statuses = lessons.map((lesson) => dailyLessonStatus(lesson, now ? clock.minutes : null));
  const allFinished = statuses.includes("finished") && statuses.every((status) => status === "finished" || status === "cancelled");
  const allCancelled = statuses.length > 0 && statuses.every((status) => status === "cancelled");
  const teacher = c.operations?.directory.find((item) => item.user_id === c.userId && item.active);
  const hasCalendar = c.schoolPublications ? !!publicationAt(c.schoolPublications, "calendar", clock.date) : !!c.annual;
  const base = `/app/${c.workspace.id}`;
  const suffix = c.year ? `?year=${c.year.year}` : "";
  useEffect(() => {
    const tick = () => setNow(new Date(previewNow ?? Date.now()));
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 10000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [previewNow]);

  const showDay = visibility.lessons || visibility.agenda;
  const showSide = visibility.tasks || !!shortcuts || !!publicData;

  return <section className="operations-module personal-day" aria-label="나의 학교 생활">
    <HomeLiveClock today={clock.date} previewNow={previewNow} />
    {(showDay || showSide) && <div className="home-week-and-tasks" data-single={!showDay || !showSide ? "" : undefined}>
      {showDay && <div className="home-today-grid">
        {visibility.lessons && <section className="personal-widget home-lessons-widget">
          <header className="personal-day-heading">
            <h2><Clock3 aria-hidden="true" />오늘 수업</h2>
            <span className="daily-clock">배정 {assignedPeriods}교시</span>
          </header>
          {hasOperationNotice && <details className="home-operation-notice" data-warning={operation.warning||operation.cancelled>0 ? "" : undefined}>
            <summary><Clock3 aria-hidden="true" size={15}/><span className="home-operation-title">{noticeSummary}{operation.changed>0&&" · 변경 "+operation.changed+"건"}{operation.cancelled>0&&" · 확인 필요 "+operation.cancelled+"건"}</span><ChevronDown size={16} aria-hidden="true"/></summary>
            <div className="home-operation-detail">
              {operation.notices.map((notice,index)=><p key={index}>{notice}</p>)}
              {(operation.changed>0||operation.cancelled>0)&&<p>나의 수업 · {[operation.changed>0?`변경 ${operation.changed}건`:"",operation.cancelled>0?`미운영·확인 필요 ${operation.cancelled}건`:""].filter(Boolean).join(" · ")}</p>}
              {operation.changes.length>0&&<><strong>교시별 시각 변경 {operation.changes.length}건</strong><ul>{operation.changes.map(row=><li key={row.period}><b>{row.period}교시</b><span>{row.before} → {row.after}</span></li>)}</ul></>}
            </div>
          </details>}
          {!doc ? <p className="personal-widget-note">시간표가 확정되면 담당 수업이 표시됩니다.</p>
            : !teacher ? <p className="personal-widget-note">교원 명부에 연결되지 않았습니다. 관리자에게 계정 연결을 요청하세요.</p>
            : <>
              {now && (hasCalendar || lessons.length > 0) && <div className="next-lesson" data-lesson-summary={current.length ? "current" : next ? "upcoming" : "idle"} role="group" aria-label="수업 현황" aria-live="polite">
                {current.length > 0 ? <>
                  <div className="home-lesson-current">
                    <span className="next-lesson-label">진행 중인 수업</span>
                    <strong>{current.map((item) => `${item.period}교시 · ${item.classes} ${item.subject}`).join(" / ")}</strong>
                    <small>{current.map((item) => `${item.end} 종료 예정`).join(" · ")}</small>
                  </div>
                  {next && <div className="lesson-summary-next"><span className="next-lesson-label">다음 · {next.start}</span><strong>{next.period}교시 · {next.classes} {next.subject}</strong></div>}
                </> : next ? <button className="home-next-action" type="button" aria-haspopup="dialog"
                  onClick={() => setLessonPeriod(next.period)}>
                  <span className="home-next-time">
                    <time dateTime={next.start ?? undefined}>{next.start}</time>
                    {remaining !== null && <small>{remaining >= 60 ? `${Math.floor(remaining / 60)}시간${remaining % 60 ? ` ${remaining % 60}분` : ""}` : `${remaining}분`} 후</small>}
                  </span>
                  <span className="home-next-class">
                    <span>다음 수업 · {next.period}교시</span>
                    <strong>{next.classes} {next.subject}</strong>
                    {next.room && next.room !== next.classes && <small>{next.room}</small>}
                  </span>
                  <ChevronRight aria-hidden="true" size={18}/>
                </button> : <p>{allFinished ? "오늘 예정된 수업 시간이 모두 지났습니다." : allCancelled ? "오늘 운영되는 수업이 없습니다." : lessons.length ? "다음 수업 시각을 확인할 수 없습니다." : "오늘 배정된 수업이 없습니다."}</p>}
              </div>}
              {periodCount > 0 && (hasCalendar || lessons.length > 0) && <div className="home-period-desktop">
                <ol className="home-period-grid" style={{"--home-period-columns": Math.min(7, periodCount)} as CSSProperties} aria-label="오늘 교시별 수업">
                  {Array.from({length:periodCount},(_,index)=>{
                    const period=index+1;
                    const assigned=lessons.filter(lesson=>lesson.period===period);
                    const lesson=assigned.find(item=>!item.blockedBy.length) ?? assigned[0];
                    const status=lesson ? dailyLessonStatus(lesson, now ? clock.minutes : null) : undefined;
                    const operationBadge=lesson ? readerBadges.get(lesson.id) : undefined;
                    const badge=operationBadge ? lessonBadgeLabel(operationBadge) : lesson?.blockedBy.length ? "확인" : lesson?.changed ? "변경" : undefined;
                    const classLabel=lesson?.classes.replace(/(\d+)학년\s*(\d+)반/g,"$1-$2");
                    const grades=[...new Set(lesson?.classIds.map(id=>c.classes.find(cls=>cls.id===id)?.grade).filter(Boolean)??[])];
                    return <li key={period} data-highlight={now && (status === "current" || (!current.length && next?.period === period)) ? "" : undefined}>
                      <span className="home-period-number">{period}교시</span>{lesson ? <button type="button" className="home-period-card" data-subject-color={subjectColor(lesson.subject)} data-operation-badge={badge?"":undefined} data-operation-kind={badge} data-grade={grades.length===1?grades[0]:undefined} data-status={status} onClick={()=>setLessonPeriod(period)} aria-label={period+"교시 "+assigned.map(item=>item.classes+" "+item.subject+" "+lessonStatusLabels[dailyLessonStatus(item,now?clock.minutes:null)]).join(", ")+(badge?" "+badge:"")+" 상세 보기"}>
                      {(badge||status==="current"||assigned.length>1)&&<span className="home-period-badge">{badge??(status==="current"?"진행 중":"")}{assigned.length>1?" +"+(assigned.length-1):""}</span>}
                      <strong>{classLabel||lesson.subject}</strong><small>{lesson.subject}</small>
                    </button> : <div className="home-period-card home-period-empty" aria-label={period+"교시 배정 수업 없음"}>—</div>}</li>;
                  })}
                </ol>
              </div>}
              <div className="home-lesson-actions">{lessons.length > 0 && <details className="home-lesson-list-details"><summary>수업 상세 <span>{lessons.length}건</span></summary><ol className="personal-lesson-list">
                {lessons.map((lesson, index) => <li key={`${lesson.id}:${index}`} data-lesson-status={statuses[index]} className={`daily-lesson${lesson.blockedBy.length ? " cancelled" : ""}`}>
                  <div>
                    <b>{lesson.period}교시</b>
                    <small className="daily-lesson-time">{lesson.start && lesson.end ? `${lesson.start}–${lesson.end}` : "시각 미설정"}</small>
                  </div>
                  <div>
                    <div className="daily-lesson-subject"><strong>{lesson.subject}</strong><span className="daily-lesson-status">{statuses[index] === "upcoming" && lesson === next && now ? "다음" : lessonStatusLabels[statuses[index]]}</span></div>
                    <small>{[lesson.classes, lesson.room].filter(Boolean).join(" · ")}</small>
                    {lesson.changed && !lesson.blockedBy.length && <small>{readerBadges.get(lesson.id) === "보결" ? "보결 수업" : "변경 수업"}</small>}
                    {!!lesson.blockedBy.length && <small>{lesson.blockedBy.join(" · ")}</small>}
                  </div>
                </li>)}
              </ol></details>}<Link href={previewNow?"/recovery-preview/operations":`${base}/timetable${suffix}`} className="widget-link">시간표 보기 <ArrowUpRight aria-hidden="true"/></Link></div>
            </>}
        </section>}
        {visibility.agenda && <HomeWeeklyAgenda context={c} today={clock.date} department={teacher?.department} agendaHref={previewNow ? "/recovery-preview/operations" : `${base}/${visibility.plans?"plans":"calendar"}${suffix}`} />}
      </div>}
      {showSide && <aside className="home-dashboard-side" aria-label="개인 업무 및 학교 정보">
        {visibility.tasks && <MyTasks key={c.taskFocus?.id ?? c.taskFocus?.source} context={c} today={clock.date} dashboard />}
        {shortcuts && <div className="home-shortcuts">{shortcuts}</div>}
        {publicData && <div className="home-public-group" role="group" aria-label="학교 날씨 및 급식">{publicDataDateChanged ? <>
          <section className="personal-widget school-public-widget" aria-busy="true"><header className="personal-day-heading"><h2>날씨</h2></header><p className="personal-widget-note" role="status">새 날짜의 날씨를 확인하는 중…</p></section>
          <section className="personal-widget school-public-widget" aria-busy="true"><header className="personal-day-heading"><h2>오늘의 급식</h2></header><p className="personal-widget-note" role="status">새 날짜의 급식 정보를 확인하는 중…</p></section>
        </> : publicData}</div>}
      </aside>}
    </div>}
    <Modal open={visibility.lessons && lessonPeriod!==null} onOpenChange={open=>{if(!open)setLessonPeriod(null)}} presentation="sheet" title={`${lessonPeriod??""}교시 수업`} description={dayTitle(clock.date)}>
      <ul className="home-period-detail-list">{allLessons.filter(lesson=>lesson.period===lessonPeriod).map((lesson,index)=><li key={lesson.id+":"+index}>
        {hiddenIds.has(lesson.id) && <small>기존 수업 · 변경 이력</small>}
        <strong>{lesson.classes} · {lesson.subject}</strong>
        <p>{lesson.start&&lesson.end?lesson.start+"–"+lesson.end:"시각 미설정"} · {lessonStatusLabels[dailyLessonStatus(lesson, now?clock.minutes:null)]}</p>
        {lesson.room&&<p>{lesson.room}</p>}{lesson.changed&&<p>변경·교환·보결 수업</p>}{lesson.blockedBy.map(reason=><p key={reason}>{reason}</p>)}
      </li>)}</ul>
    </Modal>
    {previewNow && <LessonReminderSettings workspaceId={c.workspace.id} userId={c.userId} />}
  </section>;
}


const liveClockFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const liveDateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "long",
});

function HomeLiveClock({ today, previewNow }: { today: string; previewNow?: string }) {
  const [instant, setInstant] = useState<Date | null>(() => previewNow ? new Date(previewNow) : null);
  useEffect(() => {
    const tick = () => setInstant(new Date(previewNow ?? Date.now()));
    const first = window.setTimeout(tick, 0);
    const timer = previewNow ? undefined : window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [previewNow]);

  return <div className="home-live-clock">
    <div className="home-clock-date">
      <span>오늘</span>
      <time dateTime={instant?.toISOString() ?? today}>{liveDateFormat.format(instant ?? new Date(`${today}T00:00:00+09:00`))}</time>
    </div>
    <time className="home-clock-time" aria-label="현재 시각 (한국 표준시)" dateTime={instant?.toISOString()}>
      {instant ? liveClockFormat.format(instant) : "--:--:--"}
    </time>
  </div>;
}

const weekdayNames = ["일", "월", "화", "수", "목", "금", "토"];
const agendaTones = { event: "학사일정", work: "업무계획", break: "휴업·방학" };

function HomeWeeklyAgenda({ context, today, department, agendaHref }: {
  context: Context; today: string; department?: string; agendaHref: string;
}) {
  const {calendar,plans}=homeModuleVisibility(context.workspace.hidden_menus);
  const [selection, setSelection] = useState<string | null>(null);
  const [weekPicker, setWeekPicker] = useState(false);
  const scheduleDetail = useScheduleDetail();
  const weekend = useWeekendVisibility(context.workspace.id, context.userId);
  const selected = visibleWeekDate(selection ?? today, weekend.showWeekends);
  const dates = useMemo(() => visibleWeekDates(selected, weekend.showWeekends), [selected, weekend.showWeekends]);
  const days = useMemo(() => {
    const first = dates[0], last = dates[dates.length - 1];
    const entries = context.schoolPublications ? [] : schoolScheduleEntries(context, first, last, plans);
    const published = context.schoolPublications ? publishedScheduleDays(context, dates, plans) : null;
    return new Map(dates.map((day) => {
      const source = published?.get(day)?.entries ?? entries.filter((entry) => entry.date <= day && entry.end >= day);
      const visible = source.filter((entry) =>
        homeAgendaEntryVisible(entry.tone,{calendar,plans}) && (!!context.sharedWork || entry.tone !== "work" || !entry.department || entry.department === department || context.role !== "viewer"));
      const available=context.schoolPublications ? Boolean((calendar && publicationAt(context.schoolPublications,"calendar",day)) || (plans && (context.sharedWork || publicationAt(context.schoolPublications,"plans",day)))) : true;
      return [day, { entries: visible, available }] as const;
    }));
  }, [context, dates, department,calendar,plans]);
  const {lanes: visibleLanes, hidden: overflowByDay} = useMemo(() => compactCalendarWeek(dates, days, 3), [dates, days]);
  const detail = days.get(selected)?.entries ?? [];
  const hasEntries = visibleLanes.some(lane=>lane.length>0);
  const available = days.get(selected)?.available;
  const weekAvailable = [...days.values()].some(day=>day.available);
  const nextDay = dates.find(day => day > selected && days.get(day)?.entries.length);
  const schoolYear = context.year?.year ?? Number(today.slice(0, 4));
  const firstDay = `${schoolYear}-03-01`;
  const lastDay = addDays(`${schoolYear + 1}-03-01`, -1);
  const lastDate = dates[dates.length - 1];
  const sameMonth = dates[0].slice(0, 7) === lastDate.slice(0, 7);
  const weekTitle = sameMonth
    ? `${dateLabel(dates[0])}–${Number(lastDate.slice(-2))}일`
    : `${dateLabel(dates[0])}–${dateLabel(lastDate)}`;

  return <div className="home-calendar-stack">
  <section className="personal-widget home-weekly-agenda" aria-label="주간 일정">
    <header className="personal-day-heading">
      <h2><CalendarDays aria-hidden="true" />주간 일정</h2>
      <Link className="widget-link" href={agendaHref}>{plans?"월중·주간계획":"학사일정"} <ArrowUpRight aria-hidden="true" /></Link>
    </header>
    <div className="home-week-toolbar reader-surface">
      <ReaderPeriodNavigator grouped title={weekTitle} onTitleClick={() => setWeekPicker(true)}
        previousLabel="이전 주" nextLabel="다음 주"
        previous={()=>setSelection(addDays(selected,-7))} next={()=>setSelection(addDays(selected,7))} today={()=>setSelection(null)}
        trailing={<div className="home-week-navigation"><WeekendToggle {...weekend} compact /></div>} />
    </div>
    <ReaderPeriodDialog open={weekPicker} onOpenChange={setWeekPicker} period="week" date={selected}
      start={selected < firstDay ? selected : firstDay} end={selected > lastDay ? selected : lastDay}
      showWeekends={weekend.showWeekends}
      onSelect={day => { setSelection(day); setWeekPicker(false); }} />
    <div className="home-week-mobile-grid" data-weekdays-only={dates.length === 5 ? "" : undefined}>
      <MobileCalendarDates date={selected} today={today} start={dates[0]} end={dates[dates.length-1]} period="week"
        showWeekends={weekend.showWeekends} emphasizeToday compactRows gridStyle="open" spanDays={days}
        items={day => days.get(day)?.entries ?? []} onSelect={setSelection} onNavigate={step => setSelection(addDays(selected,step*7))} />
    </div>
    <div className="home-week-grid" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))`, gridTemplateRows: `var(--home-week-rows, 48px repeat(3, 30px) 24px)` }}>
      {dates.map((day, column) => <div key={day} className="home-week-column"
        data-selected={selected === day ? "" : undefined}
        style={{ gridColumn: column + 1, gridRow: "1 / -1" }} aria-hidden="true" />)}
      {dates.map((day, column) => <button key={day} type="button" className="home-week-date"
        data-day-kind={days.get(day)?.entries.some(entry=>entry.tone==="break")?"holiday":undefined}
        data-weekday={weekdayNames[new Date(day + "T00:00:00Z").getUTCDay()]} aria-current={day === today ? "date" : undefined}
        aria-pressed={day === selected} aria-label={dayTitle(day)}
        style={{ gridColumn: column + 1, gridRow: 1 }} onClick={() => setSelection(day)}>
        <span>{weekdayNames[new Date(day + "T00:00:00Z").getUTCDay()]}</span><time dateTime={day}>{Number(day.slice(8))}</time>
      </button>)}
      {visibleLanes.flatMap((lane, row) => lane.map(({ entry, start, end }) =>
        <button type="button" className="home-week-event" data-period={entry.date!==entry.end?"":undefined} data-continues-before={entry.date<dates[start]?"":undefined} data-continues-after={entry.end>dates[end]?"":undefined} data-past={entry.end < today ? "" : undefined} data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}
          key={`${entry.id}:${start}:${row}`}
          style={{ gridColumn: `${start + 1} / ${end + 2}`, gridRow: row + 2 }}
          aria-label={`${entry.title}, ${dateLabel(dates[start])}${start !== end ? `부터 ${dateLabel(dates[end])}까지` : ""}`}
          title={entry.title}
          onClick={(event) => { setSelection(dates.includes(selected) && selected >= dates[start] && selected <= dates[end] ? selected : dates[start]); scheduleDetail.show(entry, event.currentTarget); }}>
          <span className="schedule-department-title">{entry.department && <DepartmentBadge department={entry.department} />}<span>{entry.title}</span></span>
        </button>))}
      {overflowByDay.map((count,column)=>count>0&&<button type="button" className="home-week-overflow" key={dates[column]} style={{gridColumn:column+1,gridRow:5}} onClick={()=>setSelection(dates[column])} aria-label={dayTitle(dates[column])+" 추가 일정 "+count+"건"}>+{count}</button>)}
      {!hasEntries && <p className="home-week-empty">{weekAvailable?"이번 주 등록된 일정이 없습니다.":"공개된 학교 일정이 없습니다."}</p>}
    </div>
  </section>
    <section className="personal-widget home-week-detail" aria-label="선택 날짜 상세 일정" aria-live="polite">
      <header className="personal-day-heading home-detail-heading"><h2>{selected===today?"오늘의 일정":"선택한 날짜 일정"}</h2><span className="home-detail-count">{dayTitle(selected)} · {detail.length}건</span></header>
      {detail.length ? <ul className="home-week-detail-list">{detail.map((entry: ScheduleEntry, index) =>
        <li key={`${entry.id}:${index}`} data-past={entry.end < today ? "" : undefined} data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}>
          <ScheduleDetailTitle className="home-week-detail-trigger" entry={entry} onOpen={scheduleDetail.show}><span className="home-week-detail-title">{entry.department && <DepartmentBadge department={entry.department} />}<span>{entry.title}</span></span><small>{[entry.date!==entry.end?`${dateLabel(entry.date)} – ${dateLabel(entry.end)}`:"",entry.time, entry.location, agendaTones[entry.tone],entry.participants].filter(Boolean).join(" · ")}</small></ScheduleDetailTitle>
          <ResourceLinks value={entry.resources} compact />
        </li>)}</ul> : <div className="home-day-empty">
        <p className="personal-widget-note">{available?"등록된 일정이 없습니다.":"선택한 날짜에 공개된 일정이 없습니다."}</p>
        {nextDay && <Button className="home-next-event" variant="ghost" size="sm" type="button"
          onClick={() => setSelection(nextDay)}>
          {dayTitle(nextDay)} 일정 보기 <ArrowRight aria-hidden="true" size={15} />
        </Button>}
      </div>}
    </section>
    <ScheduleDetailDialog context={context} entry={scheduleDetail.entry} onClose={scheduleDetail.close} onCloseAutoFocus={scheduleDetail.restoreFocus} />
  </div>;
}
