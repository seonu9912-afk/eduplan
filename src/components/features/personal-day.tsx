"use client";
import { useEffect, useMemo, useState, type ReactNode, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Clock3, ArrowRight, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReaderPeriodDialog, ReaderPeriodNavigator } from "./reader-controls";
import "./reader-controls.css";
import { Modal } from "@/components/common";
import { addDays, dateLabel } from "@/lib/domain";
import { timetableAt, timetableDay, readerTimetableEntries, lessonBadgeLabel } from "@/lib/timetable-view";
import {
  dailyOperationSummary, createLessonResolver, dailyLessonStatus,
  myTeacherIds, publishedTimetable, seoulClock,
} from "@/lib/school-operations";
import type { Context } from "@/lib/models";
import { homeModuleVisibility } from "@/lib/school-menu-visibility";
import { homeAgendaDays, homeBellRows, homeTimelineRows, homeTimelinePosition } from "@/lib/home-daily-timeline";
import { publicationAt } from "@/lib/school-publications";
import { compactCalendarWeek, type ScheduleEntry } from "@/lib/school-schedule";
import { visibleWeekDate, visibleWeekDates } from "@/lib/schedule-dates";
import { useCompactWorkspace } from "@/lib/mobile-workspace";
import { ResourceLinks } from "./resource-links";
import { DepartmentBadge } from "./department-badge";
import { scheduleDepartmentColor } from "@/lib/department-badge";
import { LessonReminderSettings } from "./lesson-reminder-settings";
import { MyTasks } from "./my-tasks";
import { PersonalWorkspaceCard } from "./personal-workspace-card";
import { ScheduleDetailDialog, ScheduleDetailTitle, useScheduleDetail } from "./schedule-detail";
import { useHomeRefresh } from "./home-auto-refresh";
import { MobileCalendarDates } from "./mobile-calendar-dates";
import "./school-operations.css";
import "./home-dashboard.css";

const dayLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" });
const dayTitle = (date: string) => dayLabel.format(new Date(`${date}T00:00:00+09:00`));
const lessonStatusLabels = { cancelled: "취소", finished: "종료", current: "진행 중", upcoming: "예정", unknown: "시각 확인" };

export function PersonalDay({ context: c, today, previewNow, headerWeather, mealData, shortcuts }: {
  context: Context;
  today: string;
  previewNow?: string;
  headerWeather?: ReactNode;
  mealData?: ReactNode;
  shortcuts?: ReactNode;
}) {
  const [now, setNow] = useState(() => previewNow ? new Date(previewNow) : null);
  const compact = useCompactWorkspace();
  const isMobile = compact === true;
  const visibility = homeModuleVisibility(c.workspace.hidden_menus);
  const doc = useMemo(() => visibility.lessons ? publishedTimetable(c) : null, [c, visibility.lessons]);
  const resolver = useMemo(() => doc ? createLessonResolver(c, doc) : null, [c, doc]);
  const ids = useMemo(() => myTeacherIds(c), [c]);
  const clock = seoulClock(now ?? new Date(`${today}T00:00:00+09:00`));
  useHomeRefresh(today, (!!headerWeather || !!mealData) && !previewNow);
  const mealDateChanged = !!mealData && !previewNow && clock.date !== today;
  const allLessons = useMemo(() => resolver?.(clock.date).filter((lesson) => ids.has(lesson.teacherId)) ?? [], [resolver, clock.date, ids]);
  const schoolDay = useMemo(() => timetableDay(c, clock.date).weekdays[0], [c, clock.date]);
  const readerCells = useMemo(() => visibility.lessons && doc ? schoolDay.cells.filter(cell => ids.has(cell.teacherId)) : [], [schoolDay, ids, visibility.lessons, doc]);
  const readerEntries = useMemo(() => readerTimetableEntries(readerCells), [readerCells]);
  const hiddenIds = new Set(readerEntries.flatMap(entry => entry.history.map(cell => cell.id)));
  const lessons = allLessons.filter(lesson => !hiddenIds.has(lesson.id));
  const readerBadges = new Map(readerCells.map(cell => [cell.id, cell.badges?.[0]]));
  const operation = dailyOperationSummary(c, clock.date, lessons);
  const effective = timetableAt(c, clock.date).document;
  const timeline = homeTimelineRows(schoolDay, homeBellRows(c, effective, clock.date), lessons);
  const marker = schoolDay.teaching ? homeTimelinePosition(timeline, now ? clock.minutes : null) : null;
  const [lessonPeriod, setLessonPeriod] = useState<number | null>(null);
  const scheduleDetail = useScheduleDetail();
  const periodTimeChange = lessonPeriod !== null ? operation.changes.find((row) => row.period === lessonPeriod) : undefined;
  const teacher = c.operations?.directory.find((item) => item.user_id === c.userId && item.active);
  const todayAgenda = useMemo(
    () => visibility.agenda
      ? (homeAgendaDays(c, [clock.date], teacher?.department).get(clock.date) ?? { entries: [], available: false })
      : { entries: [], available: false },
    [c, clock.date, teacher?.department, visibility.agenda],
  );
  const hasCalendar = c.schoolPublications ? !!publicationAt(c.schoolPublications, "calendar", clock.date) : !!c.annual;
  const base = `/app/${c.workspace.id}`;
  const suffix = c.year ? `?year=${c.year.year}` : "";
  useEffect(() => {
    const tick = () => setNow(new Date(previewNow ?? Date.now()));
    const first = window.setTimeout(tick, 0);
    const timer = previewNow ? undefined : window.setInterval(tick, 10000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [previewNow]);

  const showDay = visibility.lessons || visibility.agenda;

  return <section className="operations-module personal-day" aria-label="나의 학교 생활">
    <div className="home-live-clock">
      <div className="home-clock-date"><time dateTime={clock.date}>{liveDateFormat.format(new Date(`${clock.date}T00:00:00+09:00`))}</time></div>
      <div className="home-clock-right">
        {headerWeather}
        <HomeLiveClockTime previewNow={previewNow} />
      </div>
    </div>

    <div className="home-week-and-tasks" data-single={!showDay ? "" : undefined}>
      {showDay && <div className="home-today-grid">
        {visibility.lessons && <section className="personal-widget home-lessons-widget" aria-label="오늘 수업">
          <header className="personal-day-heading">
            <h2><Clock3 aria-hidden="true" />오늘 수업</h2>
          </header>
          {!doc ? <p className="personal-widget-note">시간표가 확정되면 담당 수업이 표시됩니다.</p>
            : !teacher ? <p className="personal-widget-note">교원 명부에 연결되지 않았습니다. 관리자에게 계정 연결을 요청하세요.</p>
            : <>
              {!schoolDay.teaching && <p className="personal-widget-note">{hasCalendar ? "오늘 운영되는 수업이 없습니다." : "적용 중인 공개 학사일정이 없습니다."}</p>}
              {timeline.length > 0 && <div className="home-period-timeline" role="group" aria-label="수업 현황">
                <ol className="home-period-grid" aria-label="오늘 교시별 수업">
                  {timeline.map((row, index) => {
                    const assigned = lessons.filter(lesson => lesson.period === row.period);
                    const lesson = assigned.find(item => !item.blockedBy.length) ?? assigned[0];
                    const status = lesson ? dailyLessonStatus(lesson, now ? clock.minutes : null) : undefined;
                    const operationBadge = lesson ? readerBadges.get(lesson.id) : undefined;
                    const badge = operationBadge ? lessonBadgeLabel(operationBadge) : lesson?.blockedBy.length ? "확인" : lesson?.changed ? "변경" : undefined;
                    const classLabel = lesson?.classes.replace(/(\d+)학년\s*(\d+)반/g, "$1-$2");
                    const current = !!(marker && now && row.start && row.end && clock.time.slice(0, 5) >= row.start && clock.time.slice(0, 5) < row.end);
                    const nearTimeLabel = marker && marker.gaps === index && marker.rows > index + .15 && marker.rows < index + .85;
                    const isLunch = row.label === "점심시간";
                    return <li key={row.key} data-period={row.period} data-current={current ? "" : undefined} data-marker-near={nearTimeLabel ? "" : undefined}>
                      <span className="home-period-time" title={row.start && row.end ? `${row.start}–${row.end}` : "시각 미설정"}>{row.start ?? "—"}</span>
                      <span className="home-period-number" title={row.label}>
                        {isLunch ? (
                          <>
                            <span className="home-period-label-full">점심시간</span>
                            <span className="home-period-label-short" aria-hidden="true">점심</span>
                          </>
                        ) : row.label}
                      </span>
                      {lesson && <button type="button" className="home-period-card" data-operation-badge={badge ? "" : undefined} data-operation-kind={badge} data-status={status} onClick={() => setLessonPeriod(lesson.period)} aria-haspopup="dialog" title={`${lesson.classes} ${lesson.subject}`} aria-label={row.label + " " + assigned.map(item => item.classes + " " + item.subject + " " + lessonStatusLabels[dailyLessonStatus(item, now ? clock.minutes : null)]).join(", ") + (badge ? " " + badge : "") + " 상세 보기"}>
                        <strong>{classLabel ? `${classLabel} ${lesson.subject}` : lesson.subject}</strong>
                        {(badge || assigned.length > 1) && <span className="home-period-badge">{badge}{assigned.length > 1 ? " +" + (assigned.length - 1) : ""}</span>}
                      </button>}
                    </li>;
                  })}
                </ol>
                {marker && <div className="home-current-time" data-edge={marker.edge ?? undefined} style={{ "--timeline-rows": marker.rows, "--timeline-gaps": marker.gaps } as CSSProperties}>
                  <time aria-label="현재 시각 (한국 표준시)" dateTime={clock.time.slice(0, 5)}>{clock.time.slice(0, 5)}</time>
                </div>}
              </div>}
              {schoolDay.teaching && !lessons.length && <p className="personal-widget-note">오늘 배정된 수업이 없습니다.</p>}
              {schoolDay.teaching && timeline.length > 0 && !timeline.some(row => row.start) && <p className="personal-widget-note">일과 시각이 설정되지 않았습니다.</p>}
              {lessons.length > 0 && <ul className="home-lesson-print">{lessons.map((lesson, index) => <li key={lesson.id + ":" + index}>{lesson.period}교시 · {lesson.classes} {lesson.subject} · {lesson.start && lesson.end ? lesson.start + "–" + lesson.end : "시각 미설정"} · {lessonStatusLabels[dailyLessonStatus(lesson, now ? clock.minutes : null)]}{lesson.room && " · " + lesson.room}{lesson.blockedBy.length > 0 && " · " + lesson.blockedBy.join(" · ")}</li>)}</ul>}
              <div className="home-lesson-actions"><Link href={previewNow ? "/recovery-preview/operations" : `${base}/timetable${suffix}`} className="widget-link">시간표 보기 <ArrowUpRight aria-hidden="true" /></Link></div>
            </>}
        </section>}

        {visibility.agenda && <section className="personal-widget home-mobile-today-agenda" aria-label="오늘 일정">
          <header className="personal-day-heading home-detail-heading">
            <h2><CalendarDays aria-hidden="true" />오늘 일정</h2>
            <span className="home-detail-count">{todayAgenda.entries.length}건</span>
          </header>
          {todayAgenda.entries.length ? (
            <HomeScheduleDetailList
              entries={todayAgenda.entries}
              today={clock.date}
              onOpen={scheduleDetail.show}
              className="home-mobile-today-agenda-list"
              compactDepartmentDot
            />
          ) : (
            <p className="personal-widget-note">{todayAgenda.available ? "등록된 일정이 없습니다." : "오늘 공개된 일정이 없습니다."}</p>
          )}
        </section>}

        {visibility.agenda && !isMobile && (
          <HomeWeeklyAgenda
            context={c}
            today={clock.date}
            department={teacher?.department}
            onOpenDetail={scheduleDetail.show}
            agendaHref={previewNow ? "/recovery-preview/operations" : `${base}/${visibility.plans ? "plans" : "calendar"}${suffix}`}
          />
        )}
      </div>}

      <div className="home-dashboard-side" aria-label="개인 업무 및 학교 정보">
        <PersonalWorkspaceCard context={c} previewMode={!!previewNow} />
        {visibility.tasks && !isMobile && <MyTasks key={c.taskFocus?.id ?? c.taskFocus?.source} context={c} today={clock.date} dashboard />}
        {shortcuts && <div className="home-shortcuts">{shortcuts}</div>}
        {mealData && (
          <div className="home-meal-slot">
            {mealDateChanged ? (
              <section className="personal-widget school-public-widget home-meal-widget" data-kind="meal" aria-busy="true">
                <header className="personal-day-heading home-meal-card-heading">
                  <h2><Utensils aria-hidden="true" />오늘의 급식</h2>
                </header>
                <p className="personal-widget-note" role="status">새 날짜의 급식 정보를 확인하는 중…</p>
              </section>
            ) : mealData}
          </div>
        )}
      </div>
    </div>

    <Modal open={visibility.lessons && lessonPeriod !== null} onOpenChange={open => { if (!open) setLessonPeriod(null); }} presentation="sheet" title={`${lessonPeriod ?? ""}교시 수업`} description={dayTitle(clock.date)}>
      <ul className="home-period-detail-list">{allLessons.filter(lesson => lesson.period === lessonPeriod).map((lesson, index) => <li key={lesson.id + ":" + index}>
        {hiddenIds.has(lesson.id) && <small>기존 수업 · 변경 이력</small>}
        <strong>{lesson.classes} · {lesson.subject}</strong>
        <p>{lesson.start && lesson.end ? lesson.start + "–" + lesson.end : "시각 미설정"} · {lessonStatusLabels[dailyLessonStatus(lesson, now ? clock.minutes : null)]}</p>
        {periodTimeChange && <p>시각 변경 · {periodTimeChange.before} → {periodTimeChange.after}</p>}
        {lesson.room && <p>{lesson.room}</p>}{lesson.changed && <p>변경·교환·보결 수업</p>}{lesson.blockedBy.map(reason => <p key={reason}>{reason}</p>)}
      </li>)}</ul>
    </Modal>
    <ScheduleDetailDialog context={c} entry={scheduleDetail.entry} onClose={scheduleDetail.close} onCloseAutoFocus={scheduleDetail.restoreFocus} />
    {previewNow && <LessonReminderSettings workspaceId={c.workspace.id} userId={c.userId} />}
  </section>;
}


const liveClockFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const liveDateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "long",
});

function HomeLiveClockTime({ previewNow }: { previewNow?: string }) {
  const [instant, setInstant] = useState<Date | null>(() => previewNow ? new Date(previewNow) : null);

  useEffect(() => {
    if (previewNow) {
      const sync = window.setTimeout(() => setInstant(new Date(previewNow)), 0);
      return () => window.clearTimeout(sync);
    }
    const tick = () => setInstant(new Date());
    const initial = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [previewNow]);

  return (
    <time className="home-clock-time" aria-label="현재 시각 (한국 표준시)" dateTime={instant?.toISOString()}>
      {instant ? liveClockFormat.format(instant) : "--:--:--"}
    </time>
  );
}

const weekdayNames = ["일", "월", "화", "수", "목", "금", "토"];
const agendaTones = { event: "학사일정", work: "업무계획", break: "휴업·방학" };

function HomeScheduleDetailList({ entries, today, onOpen, className, compactDepartmentDot = false }: {
  entries: ScheduleEntry[];
  today: string;
  onOpen: (entry: ScheduleEntry, trigger: HTMLElement) => void;
  className?: string;
  compactDepartmentDot?: boolean;
}) {
  return <ul className={["home-week-detail-list", className].filter(Boolean).join(" ")}>{entries.map((entry, index) =>
    <li key={`${entry.id}:${index}`} data-past={entry.end < today ? "" : undefined} data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}>
      <ScheduleDetailTitle className="home-week-detail-trigger" entry={entry} onOpen={onOpen}>
        <span className="home-week-detail-title">
          {entry.department && (
            <>
              {compactDepartmentDot && <span className="home-agenda-dept-dot" aria-hidden="true" />}
              <DepartmentBadge department={entry.department} />
              {compactDepartmentDot && <span className="sr-only">{entry.department} </span>}
            </>
          )}
          <span>{entry.title}</span>
        </span>
        <small>{[entry.date !== entry.end ? `${dateLabel(entry.date)} – ${dateLabel(entry.end)}` : "", entry.time, entry.location, agendaTones[entry.tone], entry.participants].filter(Boolean).join(" · ")}</small>
      </ScheduleDetailTitle>
      <ResourceLinks value={entry.resources} compact />
    </li>)}</ul>;
}

function HomeWeeklyAgenda({ context, today, department, onOpenDetail, agendaHref }: {
  context: Context; today: string; department?: string; onOpenDetail: (entry: ScheduleEntry, trigger: HTMLElement) => void; agendaHref: string;
}) {
  const { plans } = homeModuleVisibility(context.workspace.hidden_menus);
  const [selection, setSelection] = useState<string | null>(null);
  const [weekPicker, setWeekPicker] = useState(false);
  // Home weekly schedule always displays all 7 days (Sun–Sat) without a weekend-hiding toggle.
  const selected = visibleWeekDate(selection ?? today, true);
  const dates = useMemo(() => visibleWeekDates(selected, true), [selected]);
  const days = useMemo(() => homeAgendaDays(context, dates, department), [context, dates, department]);
  const { lanes: visibleLanes, hidden: overflowByDay } = useMemo(() => compactCalendarWeek(dates, days, 3), [dates, days]);
  const detail = days.get(selected)?.entries ?? [];
  const hasEntries = visibleLanes.some(lane => lane.length > 0);
  const available = days.get(selected)?.available;
  const weekAvailable = [...days.values()].some(day => day.available);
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
        <Link className="widget-link" href={agendaHref}>{plans ? "월중·주간계획" : "학사일정"} <ArrowUpRight aria-hidden="true" /></Link>
      </header>
      <div className="home-week-toolbar reader-surface">
        <ReaderPeriodNavigator grouped title={weekTitle} onTitleClick={() => setWeekPicker(true)}
          previousLabel="이전 주" nextLabel="다음 주"
          previous={() => setSelection(addDays(selected, -7))} next={() => setSelection(addDays(selected, 7))} today={() => setSelection(null)} />
      </div>
      <ReaderPeriodDialog open={weekPicker} onOpenChange={setWeekPicker} period="week" date={selected}
        start={selected < firstDay ? selected : firstDay} end={selected > lastDay ? selected : lastDay}
        showWeekends
        onSelect={day => { setSelection(day); setWeekPicker(false); }} />
      <div className="home-week-mobile-grid">
        <MobileCalendarDates date={selected} today={today} start={dates[0]} end={dates[dates.length - 1]} period="week"
          showWeekends emphasizeToday compactRows gridStyle="open" spanDays={days}
          items={day => days.get(day)?.entries ?? []} onSelect={setSelection} onNavigate={step => setSelection(addDays(selected, step * 7))} />
      </div>
      <div className="home-week-grid" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))`, gridTemplateRows: `var(--home-week-rows, 48px repeat(3, 30px) 24px)` }}>
        {dates.map((day, column) => <div key={day} className="home-week-column"
          style={{ gridColumn: column + 1, gridRow: "1 / -1" }} aria-hidden="true" />)}
        {dates.map((day, column) => <button key={day} type="button" className="home-week-date"
          data-day-kind={days.get(day)?.entries.some(entry => entry.tone === "break") ? "holiday" : undefined}
          data-weekday={weekdayNames[new Date(day + "T00:00:00Z").getUTCDay()]} aria-current={day === today ? "date" : undefined}
          aria-pressed={day === selected} aria-label={dayTitle(day)}
          style={{ gridColumn: column + 1, gridRow: 1 }} onClick={() => setSelection(day)}>
          <span>{weekdayNames[new Date(day + "T00:00:00Z").getUTCDay()]}</span><time dateTime={day}>{Number(day.slice(8))}</time>
        </button>)}
        {visibleLanes.flatMap((lane, row) => lane.map(({ entry, start, end }) =>
          <button type="button" className="home-week-event" data-period={entry.date !== entry.end ? "" : undefined} data-continues-before={entry.date < dates[start] ? "" : undefined} data-continues-after={entry.end > dates[end] ? "" : undefined} data-past={entry.end < today ? "" : undefined} data-tone={entry.tone} data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}
            key={`${entry.id}:${start}:${row}`}
            style={{ gridColumn: `${start + 1} / ${end + 2}`, gridRow: row + 2 }}
            aria-label={`${entry.title}, ${dateLabel(dates[start])}${start !== end ? `부터 ${dateLabel(dates[end])}까지` : ""}`}
            title={entry.title}
            onClick={(event) => { setSelection(dates.includes(selected) && selected >= dates[start] && selected <= dates[end] ? selected : dates[start]); onOpenDetail(entry, event.currentTarget); }}>
            <span className="schedule-department-title">{entry.department && <DepartmentBadge department={entry.department} />}<span>{entry.title}</span></span>
          </button>))}
        {overflowByDay.map((count, column) => count > 0 && <button type="button" className="home-week-overflow" key={dates[column]} style={{ gridColumn: column + 1, gridRow: 5 }} onClick={() => setSelection(dates[column])} aria-label={dayTitle(dates[column]) + " 추가 일정 " + count + "건"}>+{count}</button>)}
        {!hasEntries && <p className="home-week-empty">{weekAvailable ? "이번 주 등록된 일정이 없습니다." : "공개된 학교 일정이 없습니다."}</p>}
      </div>
    </section>
    <section
      className="personal-widget home-week-detail"
      data-tablet-duplicate-today={selected === today ? "" : undefined}
      aria-label="선택 날짜 상세 일정"
      aria-live="polite"
    >
      <header className="personal-day-heading home-detail-heading"><h2>{selected === today ? "오늘의 일정" : "선택한 날짜 일정"}</h2><span className="home-detail-count">{dayTitle(selected)} · {detail.length}건</span></header>
      {detail.length ? <HomeScheduleDetailList entries={detail} today={today} onOpen={onOpenDetail} /> : <div className="home-day-empty">
        <p className="personal-widget-note">{available ? "등록된 일정이 없습니다." : "선택한 날짜에 공개된 일정이 없습니다."}</p>
        {nextDay && <Button className="home-next-event" variant="ghost" size="sm" type="button"
          onClick={() => setSelection(nextDay)}>
          {dayTitle(nextDay)} 일정 보기 <ArrowRight aria-hidden="true" size={15} />
        </Button>}
      </div>}
    </section>
  </div>;
}
