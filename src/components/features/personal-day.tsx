"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ReaderPeriodDialog } from "./reader-controls";
import "./reader-controls.css";
import "./department-badge.css";
import { Modal } from "@/components/common";
import { addDays, dateLabel } from "@/lib/domain";
import { timetableAt, timetableDay, readerTimetableEntries } from "@/lib/timetable-view";
import {
  dailyOperationSummary, createLessonResolver, dailyLessonStatus,
  myTeacherIds, publishedTimetable, seoulClock,
} from "@/lib/school-operations";
import type { Context } from "@/lib/models";
import { homeModuleVisibility } from "@/lib/school-menu-visibility";
import { homeAgendaDays, homeBellRows, homeTimelineRows } from "@/lib/home-daily-timeline";
import { publicationAt } from "@/lib/school-publications";
import { compactCalendarWeek, type ScheduleEntry } from "@/lib/school-schedule";
import { visibleWeekDate, visibleWeekDates } from "@/lib/schedule-dates";
import { scheduleDepartmentColor } from "@/lib/department-badge";
import { LessonReminderSettings } from "./lesson-reminder-settings";
import { ScheduleDetailDialog, useScheduleDetail } from "./schedule-detail";
import { useHomeRefresh } from "./home-auto-refresh";
import { HomeWidgetGrid } from "./home-widget-grid";
import { DailyAgenda, type HomeWidgetRenderContext } from "./home-widgets-renderers";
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
  const hiddenIds = useMemo(() => new Set(readerEntries.flatMap(entry => entry.history.map(cell => cell.id))), [readerEntries]);
  const lessons = useMemo(() => allLessons.filter(lesson => !hiddenIds.has(lesson.id)), [allLessons, hiddenIds]);
  const readerBadges = useMemo(() => new Map(readerCells.map(cell => [cell.id, cell.badges?.[0]])), [readerCells]);
  const operation = useMemo(() => dailyOperationSummary(c, clock.date, lessons), [c, clock.date, lessons]);
  const effective = useMemo(() => timetableAt(c, clock.date).document, [c, clock.date]);
  const timeline = useMemo(() => homeTimelineRows(schoolDay, homeBellRows(c, effective, clock.date), lessons), [schoolDay, c, effective, clock.date, lessons]);
  const [lessonPeriod, setLessonPeriod] = useState<number | null>(null);
  const scheduleDetail = useScheduleDetail();
  const periodTimeChange = lessonPeriod !== null ? operation.changes.find((row) => row.period === lessonPeriod) : undefined;
  const teacher = useMemo(() => c.operations?.directory.find((item) => item.user_id === c.userId && item.active), [c.operations?.directory, c.userId]);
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
    const timer = previewNow ? undefined : window.setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [previewNow]);

  const renderWeeklyAgenda = useCallback(
    (combined: boolean) => (
      <HomeWeeklyAgenda
        combined={combined}
        context={c}
        today={clock.date}
        department={teacher?.department}
        onOpenDetail={scheduleDetail.show}
        agendaHref={previewNow ? "/recovery-preview/operations" : `${base}/${visibility.plans ? "plans" : "calendar"}${suffix}`}
      />
    ),
    [c, clock.date, teacher?.department, scheduleDetail.show, previewNow, base, visibility.plans, suffix],
  );

  const widgetCtx: HomeWidgetRenderContext = useMemo(
    () => ({
      context: c,
      today,
      clockDate: clock.date,
      clockTime: clock.time,
      clockMinutes: clock.minutes,
      hasLiveNow: now !== null,
      previewMode: !!previewNow,
      base,
      suffix,
      teacher,
      hasPublishedTimetable: !!doc,
      hasCalendar,
      schoolDayTeaching: schoolDay.teaching,
      timeline,
      lessons,
      readerBadges,
      todayAgenda,
      onOpenLessonPeriod: setLessonPeriod,
      onOpenScheduleEntry: scheduleDetail.show,
      renderWeeklyAgenda,
      mealData,
      mealDateChanged,
    }),
    [
      c,
      today,
      clock.date,
      clock.time,
      clock.minutes,
      now,
      previewNow,
      base,
      suffix,
      teacher,
      doc,
      hasCalendar,
      schoolDay.teaching,
      timeline,
      lessons,
      readerBadges,
      todayAgenda,
      scheduleDetail.show,
      renderWeeklyAgenda,
      mealData,
      mealDateChanged,
    ],
  );

  return <section className="operations-module personal-day" aria-label="나의 학교 생활">
    <div className="home-live-clock">
      <div className="home-clock-date"><time dateTime={clock.date}>{liveDateFormat.format(new Date(`${clock.date}T00:00:00+09:00`))}</time></div>
      <div className="home-clock-right">
        {headerWeather}
        <HomeLiveClockTime previewNow={previewNow} />
      </div>
    </div>

    <HomeWidgetGrid ctx={widgetCtx} />

    {shortcuts && <div className="home-shortcuts">{shortcuts}</div>}

    {lessons.length > 0 && <ul className="home-lesson-print">{lessons.map((lesson, index) => <li key={lesson.id + ":" + index}>{lesson.period}교시 · {lesson.classes} {lesson.subject} · {lesson.start && lesson.end ? lesson.start + "–" + lesson.end : "시각 미설정"} · {lessonStatusLabels[dailyLessonStatus(lesson, now ? clock.minutes : null)]}{lesson.room && " · " + lesson.room}{lesson.blockedBy.length > 0 && " · " + lesson.blockedBy.join(" · ")}</li>)}</ul>}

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

function shortDotDate(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}.${d}.`;
}

function HomeWeeklyAgenda({
  combined,
  context,
  today,
  department,
  onOpenDetail,
  agendaHref,
}: {
  context: Context;
  today: string;
  department?: string;
  onOpenDetail: (entry: ScheduleEntry, trigger: HTMLElement) => void;
  agendaHref: string;
  combined: boolean;
}) {
  const [selection, setSelection] = useState<string | null>(null);
  const [weekPicker, setWeekPicker] = useState(false);
  const selected = visibleWeekDate(selection ?? today, true);
  const dates = useMemo(() => visibleWeekDates(selected, true), [selected]);
  const days = useMemo(
    () => homeAgendaDays(context, dates, department),
    [context, dates, department],
  );

  // Separate break/holiday/vacation labels (shown next to date number) from event bars
  // so breaks are never duplicated inside the event lanes (ref: download_3.svg).
  const { breakByDay, barDays } = useMemo(() => {
    const breaks = new Map<string, ScheduleEntry>();
    const filtered = new Map<string, { entries: ScheduleEntry[]; available: boolean }>();
    for (const day of dates) {
      const info = days.get(day) ?? { entries: [], available: false };
      const breakItem = info.entries.find((e) => e.tone === "break");
      if (breakItem) breaks.set(day, breakItem);
      filtered.set(day, {
        available: info.available,
        entries: info.entries.filter((e) => e.tone !== "break"),
      });
    }
    return { breakByDay: breaks, barDays: filtered };
  }, [dates, days]);

  const maxRows = combined ? 5 : 3;
  const { lanes: visibleLanes, hidden: overflowByDay } = useMemo(
    () => compactCalendarWeek(dates, barDays, maxRows),
    [dates, barDays, maxRows],
  );
  const hasEntries = visibleLanes.some((lane) => lane.length > 0);
  const weekAvailable = [...days.values()].some((day) => day.available);
  const schoolYear = context.year?.year ?? Number(today.slice(0, 4));
  const firstDay = `${schoolYear}-03-01`;
  const lastDay = addDays(`${schoolYear + 1}-03-01`, -1);
  const lastDate = dates[dates.length - 1];
  const weekRangeLabel = `${shortDotDate(dates[0])} – ${shortDotDate(lastDate)}`;

  const dayHref = (day: string) => `${agendaHref}${agendaHref.includes("?") ? "&" : "?"}date=${day}`;
  return (
    <div className="hw-body hw-weekly" data-combined={combined || undefined} aria-label="주간 일정">
      <header className="hw-weekly-head">
        <h2><Link href={dayHref(selected)}>{combined ? "일정" : "주간 일정"}</Link></h2>
        <div className="hw-weekly-nav" role="group" aria-label="주간 이동">
          <button
            type="button"
            className="hw-weekly-nav-btn"
            aria-label="이전 주"
            onClick={() => setSelection(addDays(selected, -7))}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="hw-weekly-range-btn"
            onClick={() => setWeekPicker(true)}
            aria-label={`기간 선택 (${weekRangeLabel})`}
          >
            <span aria-hidden="true" className="hw-weekly-measure">12.20. – 12.26.</span>
            <span>{weekRangeLabel}</span>
          </button>
          <button
            type="button"
            className="hw-weekly-nav-btn"
            aria-label="다음 주"
            onClick={() => setSelection(addDays(selected, 7))}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="hw-weekly-today-btn"
          onClick={() => setSelection(null)}
        >
          오늘
        </button>
      </header>

      <ReaderPeriodDialog
        open={weekPicker}
        onOpenChange={setWeekPicker}
        period="week"
        date={selected}
        start={selected < firstDay ? selected : firstDay}
        end={selected > lastDay ? selected : lastDay}
        showWeekends
        onSelect={(day) => {
          setSelection(day);
          setWeekPicker(false);
        }}
      />

      <div className="hw-weekly-grid" role="group" aria-label="주간 일정 달력">
        {dates.map((day, column) => {
          const props = {
            className: "hw-weekly-col-bg",
            "data-today": day === today || undefined,
            style: { gridColumn: column + 1, gridRow: "2 / -1" },
          };
          return combined ? (
            <button
              type="button"
              key={day}
              {...props}
              aria-label={[dayTitle(day), breakByDay.get(day)?.title, "일정 보기"].filter(Boolean).join(" ")}
              aria-pressed={day === selected}
              onClick={() => setSelection(day === today ? null : day)}
            />
          ) : <div key={day} {...props} aria-hidden="true" />;
        })}

        {/* Row 1: Weekday bar */}
        {dates.map((day, column) => {
          const wd = weekdayNames[new Date(`${day}T00:00:00Z`).getUTCDay()];
          return (
            <div
              key={`wd:${day}`}
              className="hw-weekly-wd"
              data-weekday={wd}
              style={{ gridColumn: column + 1, gridRow: 1 }}
            >
              {wd}
            </div>
          );
        })}

        {/* Row 2: Date left + Vacation/Holiday tiny label right */}
        {dates.map((day, column) => {
          const wd = weekdayNames[new Date(`${day}T00:00:00Z`).getUTCDay()];
          const breakItem = breakByDay.get(day);
          const isHoliday = Boolean(
            breakItem && !/방학/.test(breakItem.title),
          );
          return (
            <div
              key={`dt:${day}`}
              className="hw-weekly-date"
              data-today={day === today ? "true" : undefined}
              data-weekday={wd}
              data-holiday={isHoliday ? "true" : undefined}
              style={{ gridColumn: column + 1, gridRow: 2 }}
              aria-label={dayTitle(day)}
            >
              <time dateTime={day}>{Number(day.slice(8))}</time>
              {breakItem && (
                <span
                  className="hw-weekly-break"
                  data-holiday={isHoliday ? "true" : undefined}
                  title={breakItem.title}
                >
                  {breakItem.title}
                </span>
              )}
            </div>
          );
        })}

        {/* Keep continuous events in one lane across their full span. */}
        {visibleLanes.flatMap((lane, row) =>
          lane.map(({ entry, start, end }) => (
            <button
              type="button"
              key={`${entry.id}:${start}:${row}`}
              className="hw-weekly-bar"
              data-period={entry.date !== entry.end ? "true" : undefined}
              data-past={entry.end < today ? "true" : undefined}
              data-department-color={scheduleDepartmentColor(
                entry.department,
                entry.tone,
              )}
              style={{
                gridColumn: `${start + 1} / ${end + 2}`,
                gridRow: row + 3,
              }}
              aria-label={`${entry.title}, ${dateLabel(dates[start])}${start !== end ? `부터 ${dateLabel(dates[end])}까지` : ""}`}
              title={entry.department ? `${entry.department} · ${entry.title}` : entry.title}
              onClick={(event) => onOpenDetail(entry, event.currentTarget)}
            >
              <span>{entry.title}</span>
            </button>
          )),
        )}

        {overflowByDay.map((count, column) => {
          if (!count) return null;
          const day = dates[column];
          const props = {
            className: "hw-weekly-overflow",
            style: { gridColumn: column + 1, gridRow: maxRows + 3 },
            "aria-label": `${dayTitle(day)} 외 ${count}건 더보기`,
          };
          return combined ? (
            <button key={day} type="button" {...props} onClick={() => setSelection(day === today ? null : day)}>+{count}</button>
          ) : (
            <Link key={day} href={dayHref(day)} {...props}>+{count}</Link>
          );
        })}

        {!hasEntries && (
          <p className="hw-weekly-empty">
            {weekAvailable
              ? "이번 주 등록된 일정이 없습니다."
              : "공개된 학교 일정이 없습니다."}
          </p>
        )}
      </div>
      {combined && (
        <DailyAgenda
          key={selected}
          agenda={days.get(selected) ?? { entries: [], available: false }}
          dateLabel={selected === today ? undefined : dayTitle(selected)}
          columns={2}
          href={dayHref(selected)}
          onOpenDetail={onOpenDetail}
        />
      )}
    </div>
  );
}
