"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  Clock3,
  Plus,
  RefreshCw,
  School,
  Sparkles,
  Utensils,
} from "lucide-react";
import { MiniCalendar } from "@/components/ui/mini-calendar";
import { HomeMealWidgetContext } from "./meal-selector";
import { PersonalWorkspaceCard } from "./personal-workspace-card";
import { SharedTaskRow } from "./task-row";
import type { Context } from "@/lib/models";
import { addDays, dateLabel, monthRange } from "@/lib/domain";
import {
  academicDays,
  annualSchema,
  effectiveAcademicTerms,
  isTeachingDay,
} from "@/lib/academic";
import {
  currentAndNext,
  dailyLessonStatus,
  dailyOperationSummary,
  type DatedLesson,
} from "@/lib/school-operations";
import {
  homeAgendaDays,
  homeTimelinePosition,
  type HomeTimelineRow,
} from "@/lib/home-daily-timeline";
import { publishedSchoolContext } from "@/lib/school-publications";
import { scheduleDepartmentColor } from "@/lib/department-badge";
import { scheduleDates } from "@/lib/schedule-dates";
import {
  lessonBadgeLabel,
  timetableDay,
  type TimetableCell,
} from "@/lib/timetable-view";
import {
  isWithinCompletedRetention,
  resolveSchoolTask,
  sortCustomTaskLists,
  taskPlanSources,
  urgentTask,
} from "@/lib/school-tasks";
import {
  toggleSharedTaskComplete,
  useSharedTaskStore,
  type TaskScope,
} from "@/lib/task-client-store";
import type { HomeWidgetInstance, HomeWidgetSettings } from "@/lib/home-widgets";
import type { ScheduleEntry } from "@/lib/school-schedule";
import type { TeacherDirectory } from "@/lib/staffing";

export type TimetableReaderBadge = NonNullable<TimetableCell["badges"]>[number];

export interface HomeWidgetRenderContext {
  context: Context;
  today: string;
  clockDate: string;
  clockTime: string;
  clockMinutes: number;
  hasLiveNow: boolean;
  previewMode: boolean;
  base: string;
  suffix: string;
  teacher?: TeacherDirectory;
  hasPublishedTimetable: boolean;
  hasCalendar: boolean;
  schoolDayTeaching: boolean;
  timeline: HomeTimelineRow[];
  lessons: DatedLesson[];
  readerBadges: Map<string, TimetableReaderBadge | undefined>;
  todayAgenda: { entries: ScheduleEntry[]; available: boolean };
  onOpenLessonPeriod: (period: number) => void;
  onOpenScheduleEntry: (entry: ScheduleEntry, trigger: HTMLElement) => void;
  weeklyAgendaNode: ReactNode;
  mealData?: ReactNode;
  mealDateChanged: boolean;
}

function parseMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm || !/^\d{2}:\d{2}/.test(hhmm)) return null;
  return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function formatDDay(diff: number): string {
  if (diff === 0) return "D-Day";
  return diff > 0 ? `D-${diff}` : `D+${Math.abs(diff)}`;
}

function resolveDDayTarget(
  c: Context,
  clockDate: string,
  settings?: HomeWidgetSettings,
): { title: string; date: string; diff: number } | null {
  const mode = settings?.ddayMode ?? "auto";
  if (mode === "custom" && settings?.customDate && settings?.customTitle?.trim()) {
    return {
      title: settings.customTitle.trim(),
      date: settings.customDate,
      diff: daysBetween(clockDate, settings.customDate),
    };
  }
  const official = publishedSchoolContext(c, clockDate);
  const events = official.events ?? [];

  if (mode === "event" && settings?.targetEventId) {
    const matched = events.find((e) => e.id === settings.targetEventId);
    if (matched) {
      return {
        title: matched.title,
        date: matched.start_date,
        diff: daysBetween(clockDate, matched.start_date),
      };
    }
  }

  // Auto: pick nearest upcoming academic event (>= today), or semester end.
  const upcoming = [...events]
    .filter((e) => e.start_date >= clockDate)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  if (upcoming) {
    return {
      title: upcoming.title,
      date: upcoming.start_date,
      diff: daysBetween(clockDate, upcoming.start_date),
    };
  }

  const nextTermEnd = c.semesters
    .filter((s) => s.end_date >= clockDate)
    .sort((a, b) => a.end_date.localeCompare(b.end_date))[0];
  if (nextTermEnd) {
    return {
      title: `${nextTermEnd.number}학기 종료`,
      date: nextTermEnd.end_date,
      diff: daysBetween(clockDate, nextTermEnd.end_date),
    };
  }
  return null;
}

function computeAcademicProgress(c: Context, clockDate: string) {
  const official = publishedSchoolContext(c, clockDate);
  const parsed = annualSchema.safeParse(official.annual?.document);
  const plan = parsed.success ? parsed.data : null;
  const schoolYear = c.year?.year ?? Number(clockDate.slice(0, 4));
  const terms = plan
    ? effectiveAcademicTerms(schoolYear, plan, c.semesters)
    : c.semesters;
  const currentTerm =
    terms.find((t) => clockDate >= t.start_date && clockDate <= t.end_date) ??
    terms.find((t) => clockDate < t.start_date) ??
    terms[terms.length - 1];

  let weekNumber = 0;
  let completedDays = 0;
  let totalDays = 0;

  if (plan && c.year) {
    const allDays = academicDays(c.year.year, plan, c.semesters);
    const termDays = currentTerm
      ? allDays.filter((d) => d.date >= currentTerm.start_date && d.date <= currentTerm.end_date)
      : allDays;
    const teaching = termDays.filter((d) => isTeachingDay(d));
    totalDays = teaching.length;
    completedDays = teaching.filter((d) => d.date <= clockDate).length;
  }

  if (currentTerm) {
    const elapsed = Math.max(0, daysBetween(currentTerm.start_date, clockDate));
    weekNumber = Math.max(1, Math.floor(elapsed / 7) + 1);
  }

  const percent = totalDays > 0 ? Math.min(100, Math.round((completedDays / totalDays) * 100)) : 0;
  return {
    termLabel: currentTerm ? `${currentTerm.number}학기` : "학년도",
    weekNumber,
    completedDays,
    totalDays,
    percent,
  };
}

/** Overflow footer link — never scrolls inside widget cards. */
function WidgetMoreLink({
  href,
  count,
  label,
}: {
  href: string;
  count: number;
  label?: string;
}) {
  if (count <= 0) return null;
  return (
    <Link href={href} className="hw-more-link">
      {label ?? `외 ${count}건 더보기`}
      <ArrowRight size={13} aria-hidden="true" />
    </Link>
  );
}

/* ============================================================================
 * Individual Widget Implementations (14 types / 22 sizes)
 * ============================================================================ */

function TodayLessonsWidget({
  ctx,
  size,
}: {
  ctx: HomeWidgetRenderContext;
  size: "2x6" | "4x2";
}) {
  const marker = ctx.schoolDayTeaching
    ? homeTimelinePosition(ctx.timeline, ctx.hasLiveNow ? ctx.clockMinutes : null)
    : null;
  const horizontal = size === "4x2";
  const markerPercent = marker && ctx.timeline.length
    ? Math.max(0, Math.min(100, (marker.rows / ctx.timeline.length) * 100))
    : 0;
  const timetableHref = ctx.previewMode
    ? "/recovery-preview/operations"
    : `${ctx.base}/timetable${ctx.suffix}`;

  return (
    <div className="hw-body hw-today-lessons" data-layout={horizontal ? "horizontal" : "vertical"}>
      <header className="hw-head">
        <h2>
          <Clock3 size={15} aria-hidden="true" />
          오늘 수업
        </h2>
        <Link href={timetableHref} className="hw-head-link" aria-label="시간표 보기">
          시간표 <ArrowUpRight size={13} aria-hidden="true" />
        </Link>
      </header>
      {!ctx.hasPublishedTimetable ? (
        <p className="hw-empty">시간표가 확정되면 담당 수업이 표시됩니다.</p>
      ) : !ctx.teacher ? (
        <p className="hw-empty">교원 명부에 계정을 연결하면 내 수업이 표시됩니다.</p>
      ) : !ctx.schoolDayTeaching ? (
        <p className="hw-empty">
          {ctx.hasCalendar
            ? "오늘 운영되는 수업이 없습니다."
            : "적용 중인 공개 학사일정이 없습니다."}
        </p>
      ) : ctx.timeline.length === 0 ? (
        <p className="hw-empty">일과 정보가 설정되지 않았습니다.</p>
      ) : (
        <div
          className="hw-lessons-scroll"
          data-horizontal={horizontal ? "true" : undefined}
          style={{ "--hw-slot-count": ctx.timeline.length } as CSSProperties}
        >
          <div className="hw-lessons-track" data-horizontal={horizontal ? "true" : undefined}>
            <ol className="hw-lessons-cells">
              {ctx.timeline.map((row) => {
                const assigned = ctx.lessons.filter((l) => l.period === row.period);
                const lesson =
                  assigned.find((item) => !item.blockedBy.length) ?? assigned[0];
                const isNonClass =
                  row.period == null || row.period <= 0 || row.label === "점심시간";
                const current = Boolean(
                  ctx.hasLiveNow &&
                    row.start &&
                    row.end &&
                    ctx.clockTime.slice(0, 5) >= row.start &&
                    ctx.clockTime.slice(0, 5) < row.end,
                );
                const opBadge = lesson ? ctx.readerBadges.get(lesson.id) : undefined;
                const badge = opBadge
                  ? lessonBadgeLabel(opBadge)
                  : lesson?.blockedBy.length
                    ? "확인"
                    : lesson?.changed
                      ? "변경"
                      : undefined;
                const classShort = lesson?.classes.replace(/(\d+)학년\s*(\d+)반/g, "$1-$2");
                const timeRange =
                  row.start && row.end ? `${row.start}–${row.end}` : row.start ?? "";

                return (
                  <li
                    key={row.key}
                    className="hw-lesson-cell"
                    data-current={current ? "true" : undefined}
                    data-non-class={isNonClass ? "true" : undefined}
                  >
                    <div className="hw-lesson-cell-meta">
                      <span className="hw-lesson-cell-label" title={row.label}>{row.label}</span>
                      {timeRange && (
                        <span className="hw-lesson-cell-time" title={timeRange}>
                          <span>{row.start}</span>
                          {row.start && row.end && <><wbr />–<span>{row.end}</span></>}
                        </span>
                      )}
                    </div>
                    {isNonClass ? null : lesson ? (
                      <button
                        type="button"
                        className="hw-lesson-cell-btn"
                        onClick={() => ctx.onOpenLessonPeriod(lesson.period)}
                        title={`${lesson.classes} ${lesson.subject}`}
                      >
                        <strong>
                          {classShort ? `${classShort} ${lesson.subject}` : lesson.subject}
                        </strong>
                        {badge && <span className="hw-lesson-badge">{badge}</span>}
                      </button>
                    ) : (
                      <span className="hw-lesson-dash" aria-label="빈 수업">
                        —
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {marker && ctx.timeline.length > 0 && (
              <div
                className="hw-time-line"
                data-horizontal={horizontal ? "true" : undefined}
                data-edge={markerPercent < 8 ? "start" : markerPercent > 92 ? "end" : undefined}
                style={{ "--hw-time-pct": `${markerPercent}%` } as CSSProperties}
              >
                <time dateTime={ctx.clockTime.slice(0, 5)} className="hw-time-badge">
                  {ctx.clockTime.slice(0, 5)}
                </time>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TodayAgendaWidget({
  ctx,
  size,
}: {
  ctx: HomeWidgetRenderContext;
  size: "2x6" | "4x2";
}) {
  const maxItems = size === "2x6" ? 8 : 6;
  const entries = ctx.todayAgenda.entries;
  const visible = entries.slice(0, maxItems);
  const overflow = Math.max(0, entries.length - visible.length);
  const agendaHref = ctx.previewMode
    ? "/recovery-preview/operations"
    : `${ctx.base}/plans${ctx.suffix}`;

  return (
    <div className="hw-body hw-today-agenda" data-size={size}>
      <header className="hw-head">
        <h2>
          <CalendarDays size={15} aria-hidden="true" />
          오늘 일정
        </h2>
        <span className="hw-head-count">{entries.length}건</span>
      </header>
      {visible.length ? (
        <ul className="hw-agenda-list" data-columns={size === "4x2" ? "2" : "1"}>
          {visible.map((entry) => {
            const meta = [entry.department, entry.time].filter(Boolean).join(" · ");
            return (
              <li
                key={entry.id}
                className="hw-agenda-item"
                data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}
              >
                <button
                  type="button"
                  className="hw-agenda-btn"
                  onClick={(e) => ctx.onOpenScheduleEntry(entry, e.currentTarget)}
                >
                  <span className="hw-dept-dot" aria-hidden="true" />
                  <span className="hw-agenda-copy">
                    <span className="hw-agenda-title">{entry.title}</span>
                    {meta && <small className="hw-agenda-meta">{meta}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hw-empty">
          {ctx.todayAgenda.available
            ? "오늘 등록된 일정이 없습니다."
            : "오늘 공개된 일정이 없습니다."}
        </p>
      )}
      <WidgetMoreLink href={agendaHref} count={overflow} />
    </div>
  );
}

function MyTasksWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: "2x4" | "4x2";
  settings?: HomeWidgetSettings;
}) {
  const router = useRouter();
  const c = ctx.context;
  const workspaceId = c.workspace.id;
  const yearId = c.year?.id;
  const userId = c.userId;
  const scope: TaskScope | null = useMemo(
    () => (yearId ? { workspace: workspaceId, year: yearId, userId } : null),
    [workspaceId, yearId, userId],
  );
  const store = useSharedTaskStore(scope, c.myTasks);
  const sources = useMemo(
    () =>
      c.year
        ? taskPlanSources(c.schoolPublications ?? [], c.year.year, ctx.today, c.sharedWork)
        : null,
    [c.schoolPublications, c.year, ctx.today, c.sharedWork],
  );
  const taskHref = `${ctx.base}/tasks${ctx.suffix}`;
  const listKey = settings?.listKey ?? "all";

  const data = store.data;
  const customLists = sortCustomTaskLists(data?.lists ?? []);
  const activeListName =
    listKey === "all"
      ? "나의 할 일"
      : listKey === "distributed"
        ? "학교 배포 할 일"
        : listKey === "personal"
          ? "개인 할 일"
          : customLists.find((l) => `list:${l.id}` === listKey)?.name ?? "나의 할 일";

  const ownReceipts = useMemo(
    () =>
      new Map(
        (data?.recipients ?? [])
          .filter((row) => row.user_id === userId && !row.removed_at)
          .map((row) => [row.task_id, row]),
      ),
    [data?.recipients, userId],
  );

  const visibleEntries = useMemo(() => {
    if (!scope || !sources) return [];
    const tasks = data?.tasks ?? [];
    const nowMs = Date.parse(`${ctx.clockDate}T12:00:00+09:00`);
    return tasks
      .filter((task) => {
        if (task.cancelled_at) return false;
        const isMine =
          task.kind === "personal"
            ? task.owner_id === userId
            : ownReceipts.has(task.id);
        if (!isMine) return false;
        const doneAt =
          task.kind === "personal"
            ? task.completed_at
            : ownReceipts.get(task.id)?.completed_at;
        if (doneAt && !store.completing.has(task.id)) return false;
        if (doneAt && !isWithinCompletedRetention(doneAt, nowMs)) return false;
        if (listKey === "distributed" && task.kind !== "distributed") return false;
        if (listKey === "personal" && (task.kind !== "personal" || task.list_id)) return false;
        if (listKey.startsWith("list:") && task.list_id !== listKey.slice(5)) return false;
        return true;
      })
      .map((task) => {
        const detail = resolveSchoolTask(task, sources, scope.year);
        const manual = Boolean(data?.flags?.includes(task.id));
        const isUrgent = urgentTask(detail.dueDate, ctx.clockDate, manual);
        return {
          task,
          urgent: isUrgent,
          row: {
            task,
            title: detail.title,
            dueDate: detail.dueDate,
            dueTime: detail.dueTime,
            completedAt:
              task.kind === "personal"
                ? task.completed_at
                : ownReceipts.get(task.id)?.completed_at,
          },
        };
      })
      .sort((a, b) => {
        if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
        return (a.row.dueDate ?? "9999-99-99").localeCompare(b.row.dueDate ?? "9999-99-99");
      });
  }, [data?.tasks, data?.flags, userId, ownReceipts, store.completing, listKey, scope, sources, ctx.clockDate]);

  const maxCount = 6;
  const shown = visibleEntries.slice(0, maxCount);
  const overflow = Math.max(0, visibleEntries.length - shown.length);

  return (
    <div className="hw-body hw-my-tasks" data-size={size}>
      <header className="hw-head">
        <h2>
          <CheckSquare size={15} aria-hidden="true" />
          {activeListName}
          <span className="hw-head-count">{visibleEntries.length}</span>
        </h2>
        <Link href={taskHref} className="hw-head-link" aria-label="할 일 추가 및 전체 보기">
          <Plus size={14} aria-hidden="true" />
          추가
        </Link>
      </header>
      {shown.length > 0 && scope ? (
        <ul className="hw-task-list" data-columns={size === "4x2" ? "2" : "1"}>
          {shown.map(({ task, row }) => (
            <SharedTaskRow
              key={task.id}
              item={row}
              today={ctx.clockDate}
              clockTime={ctx.clockTime.slice(0, 5)}
              phase={store.completing.get(task.id)}
              onToggleComplete={(targetTask, nextDone, title) => {
                void toggleSharedTaskComplete(scope, targetTask.id, nextDone, title);
              }}
              onOpenDetail={() => {
                const sep = taskHref.includes("?") ? "&" : "?";
                router.push(`${taskHref}${sep}task=${task.id}`);
              }}
            />
          ))}
        </ul>
      ) : (
        <p className="hw-empty">남은 할 일이 없습니다.</p>
      )}
      <WidgetMoreLink href={taskHref} count={overflow} />
    </div>
  );
}

function AcademicDDayWidget({
  ctx,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  settings?: HomeWidgetSettings;
}) {
  const target = useMemo(
    () => resolveDDayTarget(ctx.context, ctx.clockDate, settings),
    [ctx.context, ctx.clockDate, settings],
  );
  const calHref = `${ctx.base}/calendar${ctx.suffix}`;

  return (
    <div className="hw-body hw-dday">
      <header className="hw-head">
        <h2>
          <Sparkles size={15} aria-hidden="true" />
          학사 D-day
        </h2>
        <Link href={calHref} className="hw-head-link" aria-label="학사일정 보기">
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </header>
      {target ? (
        <div className="hw-dday-content">
          <span className="hw-dday-title" title={target.title}>
            {target.title}
          </span>
          <strong className="hw-dday-number">{formatDDay(target.diff)}</strong>
          <small className="hw-dday-date">{dateLabel(target.date)}</small>
        </div>
      ) : (
        <p className="hw-empty">다가오는 학사 일정을 설정해 보세요.</p>
      )}
    </div>
  );
}

function AcademicStatusWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: "2x2" | "4x2";
  settings?: HomeWidgetSettings;
}) {
  const target = useMemo(
    () => resolveDDayTarget(ctx.context, ctx.clockDate, settings),
    [ctx.context, ctx.clockDate, settings],
  );
  const progress = useMemo(
    () => computeAcademicProgress(ctx.context, ctx.clockDate),
    [ctx.context, ctx.clockDate],
  );

  return (
    <div className="hw-body hw-academic-status" data-size={size}>
      <header className="hw-head">
        <h2>
          <School size={15} aria-hidden="true" />
          학사 현황
        </h2>
        <span className="hw-head-count">{progress.termLabel}</span>
      </header>
      <div className="hw-status-metrics" data-columns={size === "4x2" ? "3" : "1"}>
        <div className="hw-status-cell">
          <span className="hw-status-label">{target ? target.title : "다음 일정"}</span>
          <strong className="hw-status-value">
            {target ? formatDDay(target.diff) : "—"}
          </strong>
        </div>
        <div className="hw-status-cell">
          <span className="hw-status-label">학기 주차</span>
          <strong className="hw-status-value">
            {progress.weekNumber > 0 ? `${progress.weekNumber}주차` : "—"}
          </strong>
        </div>
        <div className="hw-status-cell">
          <span className="hw-status-label">수업일수</span>
          <strong className="hw-status-value">
            {progress.totalDays > 0
              ? `${progress.completedDays}/${progress.totalDays}일`
              : "—"}
          </strong>
          {progress.totalDays > 0 && (
            <div className="hw-mini-bar" aria-label={`수업일수 진행률 ${progress.percent}%`}>
              <span style={{ width: `${progress.percent}%` }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function UpcomingAgendaWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: "2x2" | "2x4";
  settings?: HomeWidgetSettings;
}) {
  const rangeMode = settings?.rangeDays ?? "14";
  const rangeLabel =
    rangeMode === "7"
      ? "7일"
      : rangeMode === "30"
        ? "30일"
        : rangeMode === "month"
          ? "이번 달"
          : "14일";

  const items = useMemo(() => {
    const start = addDays(ctx.clockDate, 1);
    let dates: string[];
    if (rangeMode === "month") {
      const m = monthRange(ctx.clockDate.slice(0, 7));
      dates = scheduleDates(`${ctx.clockDate.slice(0, 7)}-01`, "month").filter(
        (d) => d >= ctx.clockDate && d <= m.end,
      );
    } else {
      const n = Number(rangeMode) || 14;
      dates = Array.from({ length: n }, (_, i) => addDays(start, i));
    }
    const dayMap = homeAgendaDays(ctx.context, dates, ctx.teacher?.department);
    const seen = new Set<string>();
    const list: { date: string; entry: ScheduleEntry }[] = [];
    for (const d of dates) {
      for (const entry of dayMap.get(d)?.entries ?? []) {
        if (seen.has(entry.id)) continue;
        seen.add(entry.id);
        list.push({ date: d, entry });
      }
    }
    return list;
  }, [ctx.context, ctx.clockDate, ctx.teacher?.department, rangeMode]);

  const limit = size === "2x4" ? 7 : 3;
  const shown = items.slice(0, limit);
  const overflow = Math.max(0, items.length - shown.length);
  const href = `${ctx.base}/calendar${ctx.suffix}`;

  return (
    <div className="hw-body hw-upcoming">
      <header className="hw-head">
        <h2>
          <CalendarClock size={15} aria-hidden="true" />
          다가오는 일정
        </h2>
        <span className="hw-head-count">{rangeLabel}</span>
      </header>
      {shown.length > 0 ? (
        <ul className="hw-agenda-list" data-columns="1">
          {shown.map(({ date, entry }) => (
            <li
              key={entry.id}
              className="hw-agenda-item"
              data-department-color={scheduleDepartmentColor(entry.department, entry.tone)}
            >
              <button
                type="button"
                className="hw-agenda-btn"
                onClick={(e) => ctx.onOpenScheduleEntry(entry, e.currentTarget)}
              >
                <span className="hw-dept-dot" aria-hidden="true" />
                <span className="hw-agenda-copy">
                  <span className="hw-agenda-title">{entry.title}</span>
                  <small className="hw-agenda-meta">{dateLabel(date)}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hw-empty">예정된 일정이 없습니다.</p>
      )}
      <WidgetMoreLink href={href} count={overflow} />
    </div>
  );
}

function LessonChangesWidget({
  ctx,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  settings?: HomeWidgetSettings;
}) {
  const scopeMode = settings?.changeScope ?? "mine";
  const periodMode = settings?.changePeriod ?? "week";

  const items = useMemo(() => {
    const daysCount = periodMode === "today" ? 1 : periodMode === "next_week" ? 14 : 7;
    const dates = Array.from({ length: daysCount }, (_, i) => addDays(ctx.clockDate, i));
    const myTeacherId = ctx.teacher?.id;
    const myHomeroomId = ctx.teacher?.homeroom_class_id;
    const found: {
      key: string;
      date: string;
      period: number;
      className: string;
      subject: string;
      badge: string;
    }[] = [];

    for (const d of dates) {
      const day = timetableDay(ctx.context, d).weekdays[0];
      if (!day) continue;
      for (const cell of day.cells) {
        const badge = cell.badges?.[0] ? lessonBadgeLabel(cell.badges[0]) : "";
        if (!badge) continue;
        if (scopeMode === "mine" && myTeacherId && cell.teacherId !== myTeacherId) continue;
        if (
          scopeMode === "homeroom" &&
          myHomeroomId &&
          !cell.classIds.includes(myHomeroomId)
        )
          continue;
        found.push({
          key: `${d}:${cell.id}`,
          date: d,
          period: cell.period,
          className: cell.classes.replace(/(\d+)학년\s*(\d+)반/g, "$1-$2"),
          subject: cell.subject,
          badge,
        });
      }
    }
    return found;
  }, [ctx.context, ctx.clockDate, ctx.teacher, scopeMode, periodMode]);

  const shown = items.slice(0, 3);
  const overflow = Math.max(0, items.length - shown.length);
  const href = `${ctx.base}/timetable${ctx.suffix}`;

  return (
    <div className="hw-body hw-lesson-changes">
      <header className="hw-head">
        <h2>
          <RefreshCw size={15} aria-hidden="true" />
          수업 변경 현황
        </h2>
        <span className="hw-head-count">{items.length}건</span>
      </header>
      {shown.length > 0 ? (
        <ul className="hw-change-list">
          {shown.map((item) => (
            <li key={item.key} className="hw-change-item">
              <span className="hw-change-badge">{item.badge}</span>
              <span className="hw-change-main">
                <strong>
                  {item.className} {item.subject}
                </strong>
                <small>
                  {dateLabel(item.date)} · {item.period}교시
                </small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hw-empty">예정된 수업 변경이 없습니다.</p>
      )}
      <WidgetMoreLink href={href} count={overflow} />
    </div>
  );
}

function MiniCalendarWidget({ ctx }: { ctx: HomeWidgetRenderContext }) {
  const [month, setMonth] = useState(() => ctx.clockDate.slice(0, 7));
  // Spec: 기본 달력만 표시. 일정 점이나 방학 배경 없음.
  return (
    <div className="hw-body hw-mini-cal">
      <MiniCalendar
        month={month}
        onMonthChange={setMonth}
        today={ctx.clockDate}
        compact
        ariaLabel="홈 미니 달력"
      />
    </div>
  );
}

function NextLessonWidget({ ctx }: { ctx: HomeWidgetRenderContext }) {
  const nextInfo = useMemo(
    () =>
      currentAndNext(
        ctx.lessons,
        ctx.hasLiveNow ? ctx.clockMinutes : 0,
      ),
    [ctx.lessons, ctx.hasLiveNow, ctx.clockMinutes],
  );
  const next = nextInfo.next;
  const classShort = next?.classes.replace(/(\d+)학년\s*(\d+)반/g, "$1-$2");

  return (
    <div className="hw-body hw-next-lesson">
      <header className="hw-head">
        <h2>
          <Clock3 size={15} aria-hidden="true" />
          다음 수업
        </h2>
        {next && <span className="hw-head-count">{next.period}교시</span>}
      </header>
      {next ? (
        <div className="hw-next-content">
          <strong className="hw-next-title">
            {classShort ? `${classShort} ${next.subject}` : next.subject}
          </strong>
          <span className="hw-next-time">
            {next.start && next.end ? `${next.start}–${next.end}` : "시각 미설정"}
          </span>
          {nextInfo.remaining !== null && nextInfo.remaining >= 0 && (
            <span className="hw-next-remaining">시작까지 {nextInfo.remaining}분</span>
          )}
        </div>
      ) : (
        <p className="hw-empty">오늘 남은 수업이 없습니다.</p>
      )}
    </div>
  );
}

function BellScheduleWidget({ ctx }: { ctx: HomeWidgetRenderContext }) {
  const nowMin = ctx.hasLiveNow ? ctx.clockMinutes : null;
  const timedRows = ctx.timeline.filter((r) => r.start && r.end);
  const currentRow =
    nowMin !== null
      ? timedRows.find((r) => {
          const s = parseMinutes(r.start);
          const e = parseMinutes(r.end);
          return s !== null && e !== null && nowMin >= s && nowMin < e;
        })
      : undefined;
  const nextRow =
    nowMin !== null
      ? timedRows.find((r) => {
          const s = parseMinutes(r.start);
          return s !== null && s > nowMin;
        })
      : timedRows[0];

  let progress = 0;
  let remaining = 0;
  if (currentRow && nowMin !== null) {
    const s = parseMinutes(currentRow.start) ?? 0;
    const e = parseMinutes(currentRow.end) ?? s + 1;
    progress = Math.min(100, Math.max(0, Math.round(((nowMin - s) / Math.max(1, e - s)) * 100)));
    remaining = Math.max(0, e - nowMin);
  } else if (nextRow && nowMin !== null) {
    const s = parseMinutes(nextRow.start) ?? nowMin;
    remaining = Math.max(0, s - nowMin);
  }

  return (
    <div className="hw-body hw-bell-schedule">
      <header className="hw-head">
        <h2>
          <Bell size={15} aria-hidden="true" />
          학교 일과
        </h2>
        {currentRow && <span className="hw-head-count">{progress}%</span>}
      </header>
      {currentRow ? (
        <div className="hw-bell-content">
          <strong className="hw-bell-current">{currentRow.label}</strong>
          <small className="hw-bell-time">
            {currentRow.start}–{currentRow.end} · {remaining}분 남음
          </small>
          <div className="hw-mini-bar">
            <span style={{ width: `${progress}%` }} />
          </div>
          {nextRow && (
            <span className="hw-bell-next">
              다음: {nextRow.label} ({nextRow.start})
            </span>
          )}
        </div>
      ) : nextRow ? (
        <div className="hw-bell-content">
          <span className="hw-bell-sub">다음 일과</span>
          <strong className="hw-bell-current">{nextRow.label}</strong>
          <small className="hw-bell-time">
            {nextRow.start} 시작{nowMin !== null ? ` · ${remaining}분 후` : ""}
          </small>
        </div>
      ) : (
        <p className="hw-empty">오늘 진행 중인 일과가 없습니다.</p>
      )}
    </div>
  );
}

function ClassTimetableWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: "2x2" | "4x2";
  settings?: HomeWidgetSettings;
}) {
  const classes = ctx.context.classes;
  const defaultClassId =
    settings?.classId ||
    ctx.teacher?.homeroom_class_id ||
    classes[0]?.id ||
    "";
  const [selectedClassId, setSelectedClassId] = useState(defaultClassId);
  const effectiveClassId = settings?.classId || selectedClassId || defaultClassId;
  const targetClass = classes.find((cls) => cls.id === effectiveClassId);

  const periodCells = useMemo(() => {
    if (!effectiveClassId) return [];
    const day = timetableDay(ctx.context, ctx.clockDate).weekdays[0];
    if (!day) return [];
    const byPeriod = new Map<number, { subject: string; teacher: string }>();
    for (const cell of day.cells) {
      if (!cell.classIds.includes(effectiveClassId)) continue;
      if (!byPeriod.has(cell.period)) {
        const teacherName =
          ctx.context.operations?.directory.find((t) => t.id === cell.teacherId)
            ?.display_name ?? "";
        byPeriod.set(cell.period, { subject: cell.subject, teacher: teacherName });
      }
    }
    return ctx.timeline
      .filter((r): r is typeof r & { period: number } => typeof r.period === "number" && r.period > 0)
      .map((r) => ({
        period: r.period,
        label: r.label,
        start: r.start,
        end: r.end,
        current: Boolean(
          ctx.hasLiveNow &&
            r.start &&
            r.end &&
            ctx.clockTime.slice(0, 5) >= r.start &&
            ctx.clockTime.slice(0, 5) < r.end,
        ),
        lesson: byPeriod.get(r.period),
      }));
  }, [ctx.context, ctx.clockDate, ctx.timeline, ctx.hasLiveNow, ctx.clockTime, effectiveClassId]);

  return (
    <div className="hw-body hw-class-tt" data-size={size}>
      <header className="hw-head">
        <h2>
          <Clock3 size={15} aria-hidden="true" />
          오늘의 학급 시간표
        </h2>
        {classes.length > 0 && !settings?.classId ? (
          <select
            className="hw-inline-select"
            aria-label="학급 선택"
            value={effectiveClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
          >
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.grade}-{cls.class_number}
              </option>
            ))}
          </select>
        ) : (
          targetClass && (
            <span className="hw-head-count">
              {targetClass.grade}-{targetClass.class_number}
            </span>
          )
        )}
      </header>
      {!targetClass || periodCells.length === 0 ? (
        <p className="hw-empty">표시할 학급 시간표가 없습니다.</p>
      ) : size === "2x2" ? (
        <ol className="hw-class-tt-compact">
          {periodCells.slice(0, 8).map((slot) => (
            <li key={slot.period} data-current={slot.current ? "true" : undefined}>
              <span className="hw-class-tt-p">{slot.period}</span>
              <span className="hw-class-tt-sub">{slot.lesson?.subject ?? "—"}</span>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="hw-class-tt-wide">
          {periodCells.map((slot) => (
            <li key={slot.period} data-current={slot.current ? "true" : undefined}>
              <span className="hw-class-tt-p">{slot.period}교시</span>
              <small>{slot.start ?? ""}</small>
              <strong>{slot.lesson?.subject ?? "—"}</strong>
              <span>{slot.lesson?.teacher ?? ""}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Master switch rendering any of the 14 widget types across all 22 supported sizes. */
export function HomeWidgetContent({
  instance,
  ctx,
}: {
  instance: HomeWidgetInstance;
  ctx: HomeWidgetRenderContext;
}) {
  switch (instance.type) {
    case "today-lessons":
      return (
        <TodayLessonsWidget
          ctx={ctx}
          size={instance.size === "4x2" ? "4x2" : "2x6"}
        />
      );
    case "today-agenda":
      return (
        <TodayAgendaWidget
          ctx={ctx}
          size={instance.size === "4x2" ? "4x2" : "2x6"}
        />
      );
    case "weekly-agenda":
      return <div className="hw-body hw-weekly-slot">{ctx.weeklyAgendaNode}</div>;
    case "personal-workspace":
      return (
        <div className="hw-body hw-personal-slot" data-size={instance.size}>
          <PersonalWorkspaceCard
            context={ctx.context}
            previewMode={ctx.previewMode}
          />
        </div>
      );
    case "my-tasks":
      return (
        <MyTasksWidget
          ctx={ctx}
          size={instance.size === "2x4" ? "2x4" : "4x2"}
          settings={instance.settings}
        />
      );
    case "today-meal": {
      const mealSize: "2x2" | "4x2" = instance.size === "2x2" ? "2x2" : "4x2";
      const defaultMeal: "lunch" | "dinner" =
        instance.settings?.defaultMeal === "dinner" ? "dinner" : "lunch";
      return (
        <HomeMealWidgetContext.Provider value={{ size: mealSize, defaultMeal }}>
          <div
            className="hw-body hw-meal-slot"
            data-size={mealSize}
            data-default-meal={defaultMeal}
          >
            {ctx.mealDateChanged ? (
              <div className="hw-meal-loading">
                <header className="hw-head">
                  <h2>
                    <Utensils size={15} aria-hidden="true" />
                    오늘의 급식
                  </h2>
                </header>
                <p className="hw-empty">새 날짜의 급식 정보를 확인하는 중…</p>
              </div>
            ) : (
              ctx.mealData ?? (
                <>
                  <header className="hw-head">
                    <h2>
                      <Utensils size={15} aria-hidden="true" />
                      오늘의 급식
                    </h2>
                  </header>
                  <p className="hw-empty">급식 정보가 연결되지 않았습니다.</p>
                </>
              )
            )}
          </div>
        </HomeMealWidgetContext.Provider>
      );
    }
    case "academic-dday":
      return <AcademicDDayWidget ctx={ctx} settings={instance.settings} />;
    case "academic-status":
      return (
        <AcademicStatusWidget
          ctx={ctx}
          size={instance.size === "4x2" ? "4x2" : "2x2"}
          settings={instance.settings}
        />
      );
    case "upcoming-agenda":
      return (
        <UpcomingAgendaWidget
          ctx={ctx}
          size={instance.size === "2x4" ? "2x4" : "2x2"}
          settings={instance.settings}
        />
      );
    case "lesson-changes":
      return <LessonChangesWidget ctx={ctx} settings={instance.settings} />;
    case "mini-calendar":
      return <MiniCalendarWidget ctx={ctx} />;
    case "next-lesson":
      return <NextLessonWidget ctx={ctx} />;
    case "bell-schedule":
      return <BellScheduleWidget ctx={ctx} />;
    case "class-timetable":
      return (
        <ClassTimetableWidget
          ctx={ctx}
          size={instance.size === "4x2" ? "4x2" : "2x2"}
          settings={instance.settings}
        />
      );
  }
}

export { dailyLessonStatus, dailyOperationSummary };
