"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Modal } from "@/components/common";
import { MiniCalendar } from "@/components/ui/mini-calendar";
import { HomeMealWidgetContext } from "./meal-selector";
import { PersonalWorkspaceCard } from "./personal-workspace-card";
import { QuickTask } from "./quick-task";
import "./department-badge.css";
import type { Context } from "@/lib/models";
import { addDays, monthRange } from "@/lib/domain";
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
  saveSharedTask,
  toggleSharedTaskComplete,
  useSharedTaskStore,
  type TaskScope,
} from "@/lib/task-client-store";
import { toast } from "@/lib/toast-store";
import {
  parseWidgetSize,
  type HomeLayoutDevice,
  type HomeWidgetInstance,
  type HomeWidgetSettings,
  type HomeWidgetSize,
} from "@/lib/home-widgets";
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
  renderWeeklyAgenda: (combined: boolean) => ReactNode;
  mealData?: ReactNode;
  mealDateChanged: boolean;
}

const fullDateWeekdayFmt = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "long",
  timeZone: "Asia/Seoul",
});

function formatShortDotDate(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}.${d}.`;
}

function formatFullKoreanDate(iso: string): string {
  return fullDateWeekdayFmt.format(new Date(`${iso}T00:00:00+09:00`));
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

function formatDDaySubLabel(title: string, diff: number): string {
  if (diff <= 0) return title;
  return title.endsWith("까지") ? title : `${title}까지`;
}

function formatTaskDue(
  dueDate: string | null | undefined,
  today: string,
): { text: string; urgent: boolean } | null {
  if (!dueDate) return null;
  const diff = daysBetween(today, dueDate);
  if (diff < 0) return { text: `${Math.abs(diff)}일 지연`, urgent: true };
  if (diff === 0) return { text: "오늘", urgent: true };
  if (diff === 1) return { text: "내일", urgent: true };
  return { text: formatShortDotDate(dueDate), urgent: false };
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
    const teaching = allDays.filter((d) => isTeachingDay(d));
    totalDays = teaching.length;
    completedDays = teaching.filter((d) => d.date <= clockDate).length;
  }

  if (currentTerm) {
    const elapsed = Math.max(0, daysBetween(currentTerm.start_date, clockDate));
    weekNumber = Math.max(1, Math.floor(elapsed / 7) + 1);
  }

  const remainingDays = Math.max(0, totalDays - completedDays);
  const percent =
    totalDays > 0 ? Math.min(100, Math.round((completedDays / totalDays) * 100)) : 0;
  return {
    termLabel: currentTerm ? `${currentTerm.number}학기` : "학년도",
    weekNumber,
    completedDays,
    totalDays,
    remainingDays,
    percent,
  };
}

/** Unified widget footer link: shows overflow count when items exceed cap, or quiet full-page link. */
function WidgetFooterLink({
  href,
  overflow,
  defaultLabel,
}: {
  href: string;
  overflow: number;
  defaultLabel: string;
}) {
  return (
    <footer className="hw-foot">
      <Link href={href} className="hw-foot-link" data-overflow={overflow > 0 ? "true" : undefined}>
        <span>{overflow > 0 ? `외 ${overflow}건 더보기` : defaultLabel}</span>
        <ChevronRight size={13} aria-hidden="true" />
      </Link>
    </footer>
  );
}

/* ============================================================================
 * 14 Widgets / 22 Sizes — Aligned to download.svg ~ download_15.svg
 * ============================================================================ */

/** 1. 오늘 수업 — Slim 1-line vertical rows (시작시간 | 교시 뱃지 | 과목 뱃지) & horizontal mode */
function TodayLessonsWidget({
  ctx,
  size,
}: {
  ctx: HomeWidgetRenderContext;
  size: HomeWidgetSize;
}) {
  const { h } = parseWidgetSize(size);
  const horizontal = h <= 2;
  const timetableHref = ctx.previewMode
    ? "/recovery-preview/operations"
    : `${ctx.base}/timetable${ctx.suffix}`;

  const marker =
    ctx.hasLiveNow && ctx.schoolDayTeaching && ctx.timeline.length > 0
      ? homeTimelinePosition(ctx.timeline, ctx.clockMinutes)
      : null;

  const markerRatio =
    marker && ctx.timeline.length > 0
      ? marker.rows / ctx.timeline.length
      : 0;
  const markerEdge = horizontal
    ? marker?.edge === "before" || markerRatio < 0.1
      ? "start"
      : marker?.edge === "after" || markerRatio > 0.9
        ? "end"
        : undefined
    : marker?.edge ?? undefined;

  return (
    <div
      className="hw-body hw-today-lessons"
      data-layout={horizontal ? "horizontal" : "vertical"}
    >
      <header className="hw-head">
        <h2>오늘 수업</h2>
        {ctx.hasPublishedTimetable && ctx.teacher && ctx.schoolDayTeaching && (
          <span className="hw-head-meta">{ctx.lessons.length}시간</span>
        )}
      </header>

      {!ctx.hasPublishedTimetable ? (
        <p className="hw-empty">시간표가 확정되면 담당 수업이 표시됩니다.</p>
      ) : !ctx.teacher ? (
        <p className="hw-empty">교원 명부에 계정을 연결하면 내 수업이 표시됩니다.</p>
      ) : (
        <>
          {!ctx.schoolDayTeaching && (
            <p className="hw-lessons-note">
              {ctx.hasCalendar
                ? "오늘 운영되는 수업이 없습니다."
                : "적용 중인 공개 학사일정이 없습니다."}
            </p>
          )}
          {ctx.timeline.length === 0 ? (
            <p className="hw-empty">일과 정보가 설정되지 않았습니다.</p>
          ) : (
            <div
              className="hw-lessons-track"
              role="group"
              aria-label="수업 현황"
              data-horizontal={horizontal ? "true" : undefined}
              data-has-gutter={ctx.schoolDayTeaching ? "true" : undefined}
              data-has-marker={marker ? "true" : undefined}
            >
              <div
                className="hw-lessons-stage"
                style={{ "--hw-slot-count": ctx.timeline.length } as CSSProperties}
              >
                <ol className="hw-lessons-cells">
                  {ctx.timeline.map((row) => {
                    const assigned = ctx.lessons.filter((l) => l.period === row.period);
                    const lesson =
                      assigned.find((item) => !item.blockedBy.length) ?? assigned[0];
                    const isNonClass =
                      row.period == null || row.period <= 0 || row.label === "점심시간";
                    const status = lesson
                      ? dailyLessonStatus(lesson, ctx.hasLiveNow ? ctx.clockMinutes : null)
                      : undefined;
                    const current = Boolean(
                      ctx.hasLiveNow &&
                        ctx.schoolDayTeaching &&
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
                    const classShort = lesson?.classes
                      .replace(/(\d+)학년\s*(\d+)반/g, "$1-$2")
                      .trim();
                    const timeRange =
                      row.start && row.end
                        ? `${row.start}~${row.end}`
                        : row.start ?? "";
                    const shortLabel = row.label === "점심시간" ? "점심" : row.label;

                    if (horizontal) {
                      return (
                        <li
                          key={row.key}
                          className="hw-lesson-cell"
                          data-current={current ? "true" : undefined}
                          data-has-lesson={!isNonClass && lesson ? "true" : undefined}
                          data-non-class={isNonClass ? "true" : undefined}
                          data-status={status}
                        >
                          <div className="hw-lesson-cell-left">
                            <span className="hw-lesson-cell-label" title={row.label}>
                              {shortLabel}
                            </span>
                            {row.start && (
                              <span className="hw-lesson-cell-time-stack" title={timeRange}>
                                <span>{row.start}</span>
                                {row.end && <span>{row.end}</span>}
                              </span>
                            )}
                          </div>

                          {isNonClass ? (
                            <span className="hw-lesson-dash" aria-hidden="true">
                              —
                            </span>
                          ) : lesson ? (
                            <button
                              type="button"
                              className="hw-lesson-cell-btn"
                              data-status={status}
                              data-operation-badge={badge ? "" : undefined}
                              data-operation-kind={badge}
                              onClick={() => ctx.onOpenLessonPeriod(lesson.period)}
                              title={`${lesson.classes} ${lesson.subject}${timeRange ? ` (${timeRange})` : ""}`}
                            >
                              <span className="hw-lesson-cell-stack">
                                {classShort && (
                                  <strong className="hw-lesson-class">{classShort}</strong>
                                )}
                                <span className="hw-lesson-subject">{lesson.subject}</span>
                              </span>
                              {badge && <span className="hw-lesson-badge">{badge}</span>}
                            </button>
                          ) : (
                            <span className="hw-lesson-dash" aria-label="빈 수업">
                              —
                            </span>
                          )}
                        </li>
                      );
                    }

                    // Slim 1-line vertical row: 시작시간 | 교시 뱃지 | 과목 뱃지
                    return (
                      <li
                        key={row.key}
                        className="hw-lesson-cell"
                        data-current={current ? "true" : undefined}
                        data-has-lesson={!isNonClass && lesson ? "true" : undefined}
                        data-non-class={isNonClass ? "true" : undefined}
                        data-status={status}
                      >
                        <span className="hw-lesson-cell-time" title={timeRange}>
                          {row.start ?? ""}
                        </span>
                        <span className="hw-lesson-cell-label" title={row.label}>
                          {shortLabel}
                        </span>
                        {!isNonClass && lesson ? (
                          <button
                            type="button"
                            className="hw-lesson-cell-btn"
                            data-status={status}
                            data-operation-badge={badge ? "" : undefined}
                            data-operation-kind={badge}
                            onClick={() => ctx.onOpenLessonPeriod(lesson.period)}
                            title={`${lesson.classes} ${lesson.subject}${timeRange ? ` (${timeRange})` : ""}`}
                          >
                            <strong>
                              {classShort
                                ? `${classShort} ${lesson.subject}`
                                : lesson.subject}
                            </strong>
                            {badge && <span className="hw-lesson-badge">{badge}</span>}
                          </button>
                        ) : (
                          <span className="hw-lesson-slot-empty" aria-hidden="true" />
                        )}
                      </li>
                    );
                  })}
                </ol>

                {marker && ctx.timeline.length > 0 && (
                  <div
                    className="hw-time-line"
                    data-horizontal={horizontal ? "true" : undefined}
                    data-edge={markerEdge}
                    style={
                      {
                        "--hw-marker-rows": marker.rows,
                        "--hw-marker-gaps": marker.gaps,
                      } as CSSProperties
                    }
                  >
                    <time dateTime={ctx.clockTime.slice(0, 5)} className="hw-time-badge">
                      {ctx.clockTime.slice(0, 5)}
                    </time>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <WidgetFooterLink href={timetableHref} overflow={0} defaultLabel="전체 시간표" />
    </div>
  );
}

/** 2. 오늘 일정 */
function TodayAgendaWidget({
  ctx,
  size,
}: {
  ctx: HomeWidgetRenderContext;
  size: HomeWidgetSize;
}) {
  const { w, h } = parseWidgetSize(size);
  const columns = w >= 6 || (w >= 4 && h <= 2) ? 2 : 1;
  const agendaHref = ctx.previewMode
    ? "/recovery-preview/operations"
    : `${ctx.base}/plans${ctx.suffix}`;

  return (
    <DailyAgenda
      agenda={ctx.todayAgenda}
      columns={columns}
      href={agendaHref}
      onOpenDetail={ctx.onOpenScheduleEntry}
    />
  );
}

export function DailyAgenda({
  agenda, columns, href, onOpenDetail, dateLabel,
}: {
  agenda: HomeWidgetRenderContext["todayAgenda"];
  columns: 1 | 2;
  href: string;
  onOpenDetail: HomeWidgetRenderContext["onOpenScheduleEntry"];
  dateLabel?: string;
}) {
  const { entries, available } = agenda;
  return (
    <div className="hw-body hw-today-agenda">
      <header className="hw-head" aria-live="polite" aria-atomic="true">
        <h2>{dateLabel ?? "오늘"} 일정</h2>
        <span className="hw-head-meta">{entries.length}건</span>
      </header>

      {entries.length > 0 ? (
        <ul className="hw-agenda-list" data-columns={columns}>
          {entries.map((entry) => {
            const meta = [entry.department, entry.time || "종일"]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={entry.id}
                className="hw-agenda-item"
                data-department-color={scheduleDepartmentColor(
                  entry.department,
                  entry.tone,
                )}
              >
                <button
                  type="button"
                  className="hw-agenda-btn"
                  onClick={(e) => onOpenDetail(entry, e.currentTarget)}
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
          {dateLabel ?? "오늘"} {available ? "등록된" : "공개된"} 일정이 없습니다.
        </p>
      )}

      <WidgetFooterLink
        href={href}
        overflow={0}
        defaultLabel="전체 일정"
      />
    </div>
  );
}

/** 5. 나의 할 일 */
function MyTasksWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: HomeWidgetSize;
  settings?: HomeWidgetSettings;
}) {
  const router = useRouter();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [inlineTitle, setInlineTitle] = useState("");
  const [lastAdded, setLastAdded] = useState("");
  const [inlineFocused, setInlineFocused] = useState(false);
  const [inlinePending, setInlinePending] = useState(false);
  const composingRef = useRef(false);
  const { w, h } = parseWidgetSize(size);
  const columns = w >= 6 ? 2 : 1;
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
  const targetListId = listKey.startsWith("list:") ? listKey.slice(5) : null;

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
        const doneAt =
          task.kind === "personal"
            ? task.completed_at
            : ownReceipts.get(task.id)?.completed_at;
        return {
          task,
          urgent: isUrgent,
          title: detail.title,
          dueDate: detail.dueDate,
          completed: Boolean(doneAt),
        };
      })
      .sort((a, b) => {
        if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
        return (a.dueDate ?? "9999-99-99").localeCompare(b.dueDate ?? "9999-99-99");
      });
  }, [
    data?.tasks,
    data?.flags,
    userId,
    ownReceipts,
    store.completing,
    listKey,
    scope,
    sources,
    ctx.clockDate,
  ]);

  const maxCount = h >= 4 ? 6 : columns === 2 ? 4 : 3;
  const shown = visibleEntries.slice(0, maxCount);
  const overflow = Math.max(0, visibleEntries.length - shown.length);

  const inlineActive = shown.length === 0 || inlineFocused;

  async function submitInlineTask() {
    const trimmed = inlineTitle.trim();
    if (!trimmed || inlinePending) return;
    if (!scope) {
      router.push(taskHref);
      return;
    }
    setInlinePending(true);
    try {
      const result = await saveSharedTask(
        scope,
        {
          workspace: scope.workspace,
          year: scope.year,
          id: crypto.randomUUID(),
          version: 0,
          kind: "personal",
          list_id: targetListId,
          title: trimmed,
          description: "",
          department: "",
          due_date: null,
          due_time: null,
          resources: [],
          submission_url: null,
          source_business_id: null,
          deadline_from_source: false,
        },
        null,
      );
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setLastAdded(trimmed);
      setInlineTitle("");
      toast.success("할 일을 추가했습니다.");
    } catch {
      toast.error("할 일을 추가하지 못했습니다.");
    } finally {
      setInlinePending(false);
    }
  }

  return (
    <div
      className="hw-body hw-my-tasks"
      data-size={size}
      data-empty={shown.length === 0 ? "true" : undefined}
    >
      <header className="hw-head hw-tasks-head">
        <div className="hw-tasks-title-group">
          <h2>{activeListName}</h2>
          {visibleEntries.length > 0 && (
            <span className="hw-tasks-sub">미완료 {visibleEntries.length}건</span>
          )}
        </div>
        {inlineActive ? (
          <Link href={taskHref} className="hw-foot-link">
            <span>전체 보기</span>
            <ChevronRight size={13} aria-hidden="true" />
          </Link>
        ) : scope && !ctx.previewMode ? (
          <button
            type="button"
            className="hw-circle-add-btn"
            aria-label="할 일 추가"
            onClick={() => setQuickAddOpen(true)}
          >
            <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : (
          <Link
            href={taskHref}
            className="hw-circle-add-btn"
            aria-label="할 일 추가"
          >
            <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
          </Link>
        )}
      </header>

      {!inlineActive && scope ? (
        <>
          <ul className="hw-task-list" data-columns={columns === 2 ? "2" : "1"}>
            {shown.map((entry) => {
              const due = formatTaskDue(entry.dueDate, ctx.clockDate);
              const phase = store.completing.get(entry.task.id);
              const checked = entry.completed || Boolean(phase);
              return (
                <li
                  key={entry.task.id}
                  className="hw-task-item"
                  data-completing={phase ?? undefined}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={`${entry.title} 완료`}
                    className="hw-task-check"
                    onClick={() => {
                      void toggleSharedTaskComplete(
                        scope,
                        entry.task.id,
                        !checked,
                        entry.title,
                      );
                    }}
                  >
                    {checked && <Check size={11} strokeWidth={2.8} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className="hw-task-copy"
                    onClick={() => {
                      const sep = taskHref.includes("?") ? "&" : "?";
                      router.push(`${taskHref}${sep}task=${entry.task.id}`);
                    }}
                  >
                    <span className="hw-task-title">{entry.title}</span>
                    {due && (
                      <small
                        className="hw-task-due"
                        data-urgent={due.urgent ? "true" : undefined}
                      >
                        {due.text}
                      </small>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <WidgetFooterLink
            href={taskHref}
            overflow={overflow}
            defaultLabel="전체 할 일"
          />
        </>
      ) : (
        <div className="hw-tasks-empty">
          <p className="hw-tasks-empty-msg">
            {lastAdded && inlineFocused ? `${lastAdded} · 추가됨` : "등록된 할 일이 없습니다."}
          </p>
          <form
            className="hw-task-inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (composingRef.current) return;
              void submitInlineTask();
            }}
          >
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            <input
              type="text"
              className="hw-task-inline-input"
              aria-label="할 일 추가"
              placeholder="할 일 추가"
              maxLength={200}
              value={inlineTitle}
              readOnly={inlinePending}
              onFocus={() => setInlineFocused(true)}
              onBlur={() => {
                setInlineFocused(false);
                setLastAdded("");
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Escape") event.currentTarget.blur();
              }}
              onChange={(e) => setInlineTitle(e.target.value)}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={() => {
                composingRef.current = false;
              }}
            />
          </form>
        </div>
      )}

      {scope && (
        <Modal
          open={quickAddOpen}
          onOpenChange={setQuickAddOpen}
          title="할 일 추가"
          description="새 개인 할 일을 등록합니다."
        >
          <QuickTask scope={scope} listId={targetListId} />
        </Modal>
      )}
    </div>
  );
}

/** 7. 학사 D-day (2×2) — Ref: download_6.svg */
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

  return (
    <div className="hw-body hw-dday">
      <header className="hw-head">
        <h2>학사 D-day</h2>
      </header>
      {target ? (
        <div className="hw-dday-content">
          <span className="hw-dday-title" title={target.title}>
            {formatDDaySubLabel(target.title, target.diff)}
          </span>
          <strong className="hw-dday-number">{formatDDay(target.diff)}</strong>
          <small className="hw-dday-date">{formatFullKoreanDate(target.date)}</small>
        </div>
      ) : (
        <p className="hw-empty">다가오는 학사 일정을 설정해 보세요.</p>
      )}
    </div>
  );
}

/** 8. 학사 현황 */
function AcademicStatusWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: HomeWidgetSize;
  settings?: HomeWidgetSettings;
}) {
  const { w } = parseWidgetSize(size);
  const wide = w >= 4;
  const target = useMemo(
    () => resolveDDayTarget(ctx.context, ctx.clockDate, settings),
    [ctx.context, ctx.clockDate, settings],
  );
  const progress = useMemo(
    () => computeAcademicProgress(ctx.context, ctx.clockDate),
    [ctx.context, ctx.clockDate],
  );

  if (wide) {
    return (
      <div className="hw-body hw-academic-status" data-size={size} data-wide="true">
        <header className="hw-head">
          <h2>학사 현황</h2>
          <span className="hw-head-meta">{progress.termLabel}</span>
        </header>
        <div className="hw-status-wide">
          <div className="hw-status-col">
            <span className="hw-status-sub">
              {target ? formatDDaySubLabel(target.title, target.diff) : "다음 일정"}
            </span>
            <strong className="hw-status-big hw-accent-text">
              {target ? formatDDay(target.diff) : "—"}
            </strong>
            {target && (
              <small className="hw-status-caption">
                {formatShortDotDate(target.date)}
              </small>
            )}
          </div>
          <div className="hw-status-col">
            <span className="hw-status-sub">학기 주차</span>
            <strong className="hw-status-big">
              {progress.weekNumber > 0
                ? `${progress.termLabel} ${progress.weekNumber}주차`
                : "—"}
            </strong>
          </div>
          <div className="hw-status-col">
            <div className="hw-status-days-row">
              <span className="hw-status-sub">연간 수업일수</span>
              <strong className="hw-status-days-val">
                {progress.totalDays > 0
                  ? `${progress.completedDays} / ${progress.totalDays}일`
                  : "—"}
              </strong>
            </div>
            {progress.totalDays > 0 && (
              <>
                <div
                  className="hw-progress-bar"
                  aria-label={`수업일수 진행률 ${progress.percent}%`}
                >
                  <span style={{ width: `${progress.percent}%` }} />
                </div>
                <small className="hw-status-remain">
                  {progress.remainingDays}일 남음
                </small>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hw-body hw-academic-status" data-size={size}>
      <header className="hw-head">
        <h2>학사 현황</h2>
      </header>
      <div className="hw-status-compact">
        <div className="hw-status-top">
          <div className="hw-status-dday-block">
            <span className="hw-status-sub">
              {target ? formatDDaySubLabel(target.title, target.diff) : "다음 일정"}
            </span>
            <strong className="hw-status-big hw-accent-text">
              {target ? formatDDay(target.diff) : "—"}
            </strong>
          </div>
          <span className="hw-status-week">
            {progress.weekNumber > 0
              ? `${progress.termLabel} ${progress.weekNumber}주차`
              : progress.termLabel}
          </span>
        </div>

        <hr className="hw-divider" />

        <div className="hw-status-bottom">
          <div className="hw-status-days-row">
            <span className="hw-status-sub">연간 수업일수</span>
            <strong className="hw-status-days-val">
              {progress.totalDays > 0
                ? `${progress.completedDays} / ${progress.totalDays}일`
                : "—"}
            </strong>
          </div>
          {progress.totalDays > 0 && (
            <>
              <div
                className="hw-progress-bar"
                aria-label={`수업일수 진행률 ${progress.percent}%`}
              >
                <span style={{ width: `${progress.percent}%` }} />
              </div>
              <small className="hw-status-remain">
                {progress.remainingDays}일 남음
              </small>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** 9. 다가오는 일정 */
function UpcomingAgendaWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: HomeWidgetSize;
  settings?: HomeWidgetSettings;
}) {
  const { w, h } = parseWidgetSize(size);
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

  const limit = h >= 4 ? 6 : h >= 3 ? 4 : 3;
  const shown = items.slice(0, limit);
  const overflow = Math.max(0, items.length - shown.length);
  const href = `${ctx.base}/calendar${ctx.suffix}`;

  return (
    <div className="hw-body hw-upcoming" data-size={size}>
      <header className="hw-head">
        <h2>다가오는 일정</h2>
        {(h >= 3 || w >= 3) && <span className="hw-head-meta">{rangeLabel}</span>}
      </header>

      {shown.length > 0 ? (
        <ul className="hw-upcoming-list">
          {shown.map(({ date, entry }) => (
            <li
              key={entry.id}
              className="hw-upcoming-item"
              data-department-color={scheduleDepartmentColor(
                entry.department,
                entry.tone,
              )}
            >
              <button
                type="button"
                className="hw-upcoming-btn"
                onClick={(e) => ctx.onOpenScheduleEntry(entry, e.currentTarget)}
              >
                <time dateTime={date} className="hw-upcoming-date">
                  {formatShortDotDate(date)}
                </time>
                <span className="hw-dept-dot" aria-hidden="true" />
                <span className="hw-upcoming-title">{entry.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hw-empty">예정된 일정이 없습니다.</p>
      )}

      <WidgetFooterLink href={href} overflow={overflow} defaultLabel="전체 일정" />
    </div>
  );
}

/** 10. 수업 변경 현황 (2×2) — Ref: download_9.svg */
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
    const daysCount =
      periodMode === "today" ? 1 : periodMode === "next_week" ? 14 : 7;
    const dates = Array.from({ length: daysCount }, (_, i) =>
      addDays(ctx.clockDate, i),
    );
    const myTeacherId = ctx.teacher?.id;
    const myHomeroomId = ctx.teacher?.homeroom_class_id;
    const found: {
      key: string;
      date: string;
      period: number;
      className: string;
      subject: string;
      badge: string;
      tone: "blue" | "amber" | "rose";
    }[] = [];

    for (const d of dates) {
      const day = timetableDay(ctx.context, d).weekdays[0];
      if (!day) continue;
      for (const cell of day.cells) {
        const badge = cell.badges?.[0] ? lessonBadgeLabel(cell.badges[0]) : "";
        if (!badge) continue;
        if (scopeMode === "mine" && myTeacherId && cell.teacherId !== myTeacherId)
          continue;
        if (
          scopeMode === "homeroom" &&
          myHomeroomId &&
          !cell.classIds.includes(myHomeroomId)
        )
          continue;
        const tone: "blue" | "amber" | "rose" = /취소|미실시|결강/.test(badge)
          ? "rose"
          : /보결|대강/.test(badge)
            ? "amber"
            : "blue";
        found.push({
          key: `${d}:${cell.id}`,
          date: d,
          period: cell.period,
          className: cell.classes.replace(/(\d+)학년\s*(\d+)반/g, "$1-$2"),
          subject: cell.subject,
          badge,
          tone,
        });
      }
    }
    return found;
  }, [ctx.context, ctx.clockDate, ctx.teacher, scopeMode, periodMode]);

  const shown = items.slice(0, 2);
  const overflow = Math.max(0, items.length - shown.length);
  const href = `${ctx.base}/timetable${ctx.suffix}`;

  return (
    <div className="hw-body hw-lesson-changes">
      <header className="hw-head">
        <h2>수업 변경 현황</h2>
        <span className="hw-head-meta">{items.length}건</span>
      </header>

      {shown.length > 0 ? (
        <ul className="hw-change-list">
          {shown.map((item) => (
            <li key={item.key} className="hw-change-item" data-tone={item.tone}>
              <span className="hw-change-dot" aria-hidden="true" />
              <span className="hw-change-main">
                <strong>
                  {item.className} {item.subject}
                </strong>
                <small>
                  {formatShortDotDate(item.date)} · {item.period}교시
                </small>
              </span>
              <span className="hw-change-type">{item.badge}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hw-empty">예정된 수업 변경이 없습니다.</p>
      )}

      <WidgetFooterLink href={href} overflow={overflow} defaultLabel="시간표 확인" />
    </div>
  );
}

/** 11. 미니 달력 (2×2) — Ref: download_10.svg */
function MiniCalendarWidget({ ctx }: { ctx: HomeWidgetRenderContext }) {
  const [month, setMonth] = useState(() => ctx.clockDate.slice(0, 7));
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

/** 12. 다음 수업 (2×2) — Ref: download_11.svg */
function NextLessonWidget({ ctx }: { ctx: HomeWidgetRenderContext }) {
  const nextInfo = useMemo(
    () =>
      currentAndNext(ctx.lessons, ctx.hasLiveNow ? ctx.clockMinutes : 0),
    [ctx.lessons, ctx.hasLiveNow, ctx.clockMinutes],
  );
  const next = nextInfo.next;
  const classShort = next?.classes.replace(/(\d+)학년\s*(\d+)반/g, "$1-$2");

  return (
    <div className="hw-body hw-next-lesson">
      <header className="hw-head">
        <h2>다음 수업</h2>
      </header>
      {next ? (
        <div className="hw-next-content">
          <span className="hw-next-period">{next.period}교시</span>
          <strong className="hw-next-title">
            {classShort ? `${classShort} ${next.subject}` : next.subject}
          </strong>
          <span className="hw-next-time">
            {next.start && next.end ? `${next.start} ~ ${next.end}` : "시각 미설정"}
          </span>
          <hr className="hw-divider" />
          <span className="hw-next-remaining">
            {nextInfo.remaining !== null && nextInfo.remaining >= 0
              ? `${nextInfo.remaining}분 후 시작`
              : "예정된 수업"}
          </span>
        </div>
      ) : (
        <p className="hw-empty">오늘 남은 수업이 없습니다.</p>
      )}
    </div>
  );
}

/** 13. 학교 일과 (2×2) — Ref: download_12.svg */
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
  let remainingToNext = 0;
  if (currentRow && nowMin !== null) {
    const s = parseMinutes(currentRow.start) ?? 0;
    const e = parseMinutes(currentRow.end) ?? s + 1;
    progress = Math.min(
      100,
      Math.max(0, Math.round(((nowMin - s) / Math.max(1, e - s)) * 100)),
    );
    const nextStart = nextRow ? parseMinutes(nextRow.start) : null;
    remainingToNext =
      nextStart !== null ? Math.max(0, nextStart - nowMin) : Math.max(0, e - nowMin);
  } else if (nextRow && nowMin !== null) {
    const s = parseMinutes(nextRow.start) ?? nowMin;
    remainingToNext = Math.max(0, s - nowMin);
  }

  return (
    <div className="hw-body hw-bell-schedule">
      <header className="hw-head">
        <h2>학교 일과</h2>
      </header>
      {currentRow ? (
        <div className="hw-bell-content">
          <span className="hw-bell-sub">현재 일과</span>
          <strong className="hw-bell-current">{currentRow.label}</strong>
          <div className="hw-progress-bar" aria-label={`일과 진행률 ${progress}%`}>
            <span style={{ width: `${progress}%` }} />
          </div>
          <div className="hw-bell-times">
            <span>{currentRow.start}</span>
            <span>{currentRow.end}</span>
          </div>
          {nextRow && (
            <div className="hw-bell-footer">
              <span className="hw-bell-next">다음 · {nextRow.label}</span>
              <strong className="hw-bell-remain">{remainingToNext}분 후</strong>
            </div>
          )}
        </div>
      ) : nextRow ? (
        <div className="hw-bell-content">
          <span className="hw-bell-sub">다음 일과</span>
          <strong className="hw-bell-current">{nextRow.label}</strong>
          <div className="hw-bell-footer">
            <span className="hw-bell-next">{nextRow.start} 시작</span>
            {nowMin !== null && (
              <strong className="hw-bell-remain">{remainingToNext}분 후</strong>
            )}
          </div>
        </div>
      ) : (
        <p className="hw-empty">오늘 진행 중인 일과가 없습니다.</p>
      )}
    </div>
  );
}

/** 14. 오늘의 학급 시간표 */
function ClassTimetableWidget({
  ctx,
  size,
  settings,
}: {
  ctx: HomeWidgetRenderContext;
  size: HomeWidgetSize;
  settings?: HomeWidgetSettings;
}) {
  const { h } = parseWidgetSize(size);
  const compact = h >= 3;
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
      .filter(
        (r): r is typeof r & { period: number } =>
          typeof r.period === "number" && r.period > 0,
      )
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
  }, [
    ctx.context,
    ctx.clockDate,
    ctx.timeline,
    ctx.hasLiveNow,
    ctx.clockTime,
    effectiveClassId,
  ]);

  return (
    <div className="hw-body hw-class-tt" data-size={size}>
      <header className="hw-head">
        <h2>학급 시간표</h2>
        {classes.length > 0 && !settings?.classId ? (
          <label className="hw-class-select-wrap">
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
            <ChevronDown size={13} aria-hidden="true" />
          </label>
        ) : (
          targetClass && (
            <span className="hw-head-meta">
              {targetClass.grade}-{targetClass.class_number}
            </span>
          )
        )}
      </header>

      {!targetClass || periodCells.length === 0 ? (
        <p className="hw-empty">표시할 학급 시간표가 없습니다.</p>
      ) : compact ? (
        <ol className="hw-class-tt-compact">
          {periodCells.slice(0, 8).map((slot) => (
            <li key={slot.period} data-current={slot.current ? "true" : undefined}>
              <span className="hw-class-tt-p">{slot.period}교시</span>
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

/** Master switch rendering all 14 widget types across 4-8-12 grid sizes. */
export function HomeWidgetContent({
  instance,
  ctx,
  device = "pc",
  mealExpanded,
  onMealExpandedChange,
}: {
  instance: HomeWidgetInstance;
  ctx: HomeWidgetRenderContext;
  device?: HomeLayoutDevice;
  mealExpanded?: boolean;
  onMealExpandedChange?: (expanded: boolean) => void;
}) {
  switch (instance.type) {
    case "today-lessons":
      return <TodayLessonsWidget ctx={ctx} size={instance.size} />;
    case "today-agenda":
      return <TodayAgendaWidget ctx={ctx} size={instance.size} />;
    case "weekly-agenda":
      return <div className="hw-weekly-slot">{ctx.renderWeeklyAgenda(device === "pc" && instance.size === "7x6")}</div>;
    case "personal-workspace":
      return (
        <div className="hw-personal-slot" data-size={instance.size} data-device={device}>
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
          size={instance.size}
          settings={instance.settings}
        />
      );
    case "today-meal": {
      const { h } = parseWidgetSize(instance.size);
      const mode: "tabs" | "accordion" = h === 1 ? "accordion" : "tabs";
      const defaultMeal: "lunch" | "dinner" =
        instance.settings?.defaultMeal === "dinner" ? "dinner" : "lunch";
      return (
        <HomeMealWidgetContext.Provider
          value={{
            size: instance.size,
            mode,
            defaultMeal,
            expanded: mealExpanded,
            onExpandedChange: onMealExpandedChange,
          }}
        >
          <div
            className="hw-meal-slot"
            data-size={instance.size}
            data-mode={mode}
            data-default-meal={defaultMeal}
          >
            {ctx.mealDateChanged ? (
              <div className="hw-meal-loading">
                <header className="hw-head">
                  <h2>오늘의 급식</h2>
                </header>
                <p className="hw-empty">새 날짜의 급식 정보를 확인하는 중…</p>
              </div>
            ) : (
              ctx.mealData ?? (
                <div className="hw-meal-loading">
                  <header className="hw-head">
                    <h2>오늘의 급식</h2>
                  </header>
                  <p className="hw-empty">급식 정보가 연결되지 않았습니다.</p>
                </div>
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
          size={instance.size}
          settings={instance.settings}
        />
      );
    case "upcoming-agenda":
      return (
        <UpcomingAgendaWidget
          ctx={ctx}
          size={instance.size}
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
          size={instance.size}
          settings={instance.settings}
        />
      );
  }
}

export { dailyLessonStatus, dailyOperationSummary };
