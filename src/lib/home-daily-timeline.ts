import { z } from "zod";
import type { Context } from "./models";
import { emptyResources, resourcesSchema } from "./planning-resources";
import { homeAgendaEntryVisible, homeModuleVisibility } from "./school-menu-visibility";
import { clockMinutes, type DatedLesson } from "./school-operations";
import { publicationAt } from "./school-publications";
import { publishedScheduleDays, schoolScheduleEntries, type ScheduleEntry } from "./school-schedule";
import type { TimetableDocument } from "./timetable-bridge";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const bell = z.array(z.object({
  type: z.string(), label: z.string().optional(), period: z.number().int().nullable().optional(),
  start: clock, end: clock,
}));

export type HomeTimelineRow = {
  key: string; label: string; period?: number; start: string | null; end: string | null;
};

/** Use the date-effective published document and its published resources, not the draft.
 * A conflicting or missing special schedule must not imply a current period. */
export function homeBellRows(c: Context, document: TimetableDocument | null, date: string) {
  if (!document) return [];
  const parsed = resourcesSchema.safeParse(document.publishedResources);
  const resources = parsed.success ? parsed.data : c.schoolPublications ? emptyResources() : c.operations?.resources;
  const applications = (resources?.applications ?? []).filter(a => a.starts_on <= date && a.ends_on >= date);
  if (applications.length > 1) return [];
  const special = applications.length === 1 ? resources?.bells.find(b => b.id === applications[0].schedule_id) : undefined;
  if (applications.length && !special) return [];
  const result = bell.safeParse(special?.rows ?? document.timetableConfig?.bell);
  return result.success ? result.data : [];
}

type Day = {
  teaching: boolean; periodCount: number; firstPeriod: number;
  operatingRanges: { start: number; end: number }[];
};

/** A row represents one school period or named non-break activity. The gaps
 * represent passing time; neither a lesson's duration nor a lunch's duration
 * determines its display height. Keep exceptional personal lessons accessible. */
export function homeTimelineRows(day: Day, bells: ReturnType<typeof homeBellRows>, lessons: DatedLesson[]): HomeTimelineRow[] {
  const periods = new Set(lessons.map(lesson => lesson.period));
  if (!day.teaching && !day.periodCount) {
    for (const bell of bells) if (bell.type === "lesson" && bell.period) periods.add(bell.period);
  } else {
    const ranges = day.operatingRanges.length ? day.operatingRanges : [{ start: day.firstPeriod, end: day.periodCount }];
    for (const range of ranges) for (let period = range.start; period <= range.end; period++) periods.add(period);
  }
  const rows: HomeTimelineRow[] = [...periods].sort((a, b) => a - b).map(period => {
    const matches = bells.filter(row => row.type === "lesson" && row.period === period);
    const time = matches.length === 1 && matches[0].end > matches[0].start ? matches[0] : undefined;
    return { key: `period:${period}`, label: `${period}교시`, period, start: time?.start ?? null, end: time?.end ?? null };
  });
  if (!rows.length) return rows;
  const first = rows[0].period!, last = rows.at(-1)!.period!;
  const before = bells.filter(b => b.type === "lesson" && (b.period ?? 0) < first).map(b => b.end).sort().at(-1);
  const after = bells.filter(b => b.type === "lesson" && (b.period ?? 0) > last).map(b => b.start).sort()[0];
  bells.forEach((b, index) => {
    if (b.type === "lesson" || b.type === "break" || b.end <= b.start || (before && b.start < before) || (after && b.start >= after)) return;
    const row: HomeTimelineRow = { key: `bell:${index}`, label: b.label || (b.type === "lunch" ? "점심시간" : "기타 일과"), start: b.start, end: b.end };
    const next = rows.findIndex(r => r.start !== null && r.start > b.start);
    rows.splice(next < 0 ? rows.length : next, 0, row);
  });
  return rows;
}

/** Map actual clock minutes to equal-height rows and equal-height passing gaps.
 * Keep the two progress values separate so CSS owns the responsive geometry. */
export function homeTimelinePosition(rows: HomeTimelineRow[], minutes: number | null) {
  if (minutes === null || !Number.isFinite(minutes)) return null;
  const timed = rows.flatMap((row, index) => {
    const start = clockMinutes(row.start), end = clockMinutes(row.end);
    return start !== null && end !== null && end > start ? [{ index, start, end }] : [];
  });
  if (!timed.length || timed.some((row, i) => i > 0 && (row.start < timed[i - 1].end || row.index !== timed[i - 1].index + 1))) return null;
  const first = timed[0], last = timed.at(-1)!;
  if (minutes < first.start) return { rows: first.index, gaps: first.index, edge: "before" as const };
  if (minutes >= last.end) return { rows: last.index + 1, gaps: last.index, edge: "after" as const };
  for (const [i, row] of timed.entries()) {
    if (minutes >= row.start && minutes < row.end) return { rows: row.index + (minutes - row.start) / (row.end - row.start), gaps: row.index, edge: null };
    const next = timed[i + 1];
    if (next && minutes >= row.end && minutes < next.start) return { rows: row.index + 1, gaps: row.index + (minutes - row.end) / (next.start - row.end), edge: null };
  }
  return null;
}

/** Resolve visible home schedule entries for explicit dates using the same published
 * calendar/work rules so actual-today cards stay independent of weekly date selection. */
export function homeAgendaDays(context: Context, dates: string[], department?: string) {
  const { calendar, plans } = homeModuleVisibility(context.workspace.hidden_menus);
  if (!dates.length) return new Map<string, { entries: ScheduleEntry[]; available: boolean }>();
  const first = dates[0], last = dates[dates.length - 1];
  const entries = context.schoolPublications ? [] : schoolScheduleEntries(context, first, last, plans);
  const published = context.schoolPublications ? publishedScheduleDays(context, dates, plans) : null;
  return new Map(dates.map((day) => {
    const source = published?.get(day)?.entries ?? entries.filter((entry) => entry.date <= day && entry.end >= day);
    const visible = source.filter((entry) =>
      homeAgendaEntryVisible(entry.tone, { calendar, plans }) &&
      (!!context.sharedWork || entry.tone !== "work" || !entry.department || entry.department === department || context.role !== "viewer"),
    );
    const available = context.schoolPublications
      ? Boolean((calendar && publicationAt(context.schoolPublications, "calendar", day)) || (plans && (context.sharedWork || publicationAt(context.schoolPublications, "plans", day))))
      : true;
    return [day, { entries: visible, available }] as const;
  }));
}

