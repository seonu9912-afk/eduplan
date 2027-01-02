import { lessonParticipants } from "../../legacy/workspace/lib/lesson-domain.js";
import { academicDays, annualSchema, isTeachingDay, operatingPeriodRange } from "./academic";
import { addDays, weekRange } from "./domain";
import type { Context } from "./models";
import { publicationAt, publishedSchoolContext } from "./school-publications";
import { createLessonResolver, dailyOperationSummary, publishedTimetable } from "./school-operations";
import { timetableDocumentSchema, type TimetableDocument } from "./timetable-bridge";
import { periodChangeBadge, type LessonBadge } from "./timetable-display";

export type TimetableAudience = "mine" | "teacher" | "class";
export type TimetableMode = "basic" | "weekly";
export type TimetableCell = {
  id: string;
  period: number;
  subject: string;
  kind: string;
  teacher: string;
  teacherId: string;
  teacherIds?: string[];
  roomId?: string;
  classes: string;
  classIds: string[];
  changed?: boolean;
  badges?: LessonBadge[];
  blocked?: string;
  start?: string | null;
  end?: string | null;
  room?: string;
};
export function visibleTimetableCell(cell: TimetableCell, audience: TimetableAudience): boolean {
  return audience !== "class" || !cell.badges?.includes("미실시") || cell.badges.includes("확인 필요");
}

/** Collapse superseded assignments only when a single visible replacement exists.
 * Independent cancellations and unresolved conflicts remain visible. */
export function readerTimetableEntries(cells: TimetableCell[]) {
  const active = cells.filter(cell => !cell.blocked && (cell.changed || cell.badges?.some(badge => ["변경","보결","교환","추가"].includes(badge))));
  const historyById = new Map<string, TimetableCell[]>();
  const hidden = new Set<TimetableCell>();
  for (const cell of cells) {
    if (!cell.badges?.includes("미실시") || cell.badges.includes("확인 필요")) continue;
    if (cell.blocked !== "수업 취소·교환 또는 보결 변경" && !cell.id.startsWith("original:")) continue;
    const replacements = active.filter(candidate => candidate.period === cell.period);
    if (replacements.length !== 1) continue;
    const replacement = replacements[0];
    hidden.add(cell);
    historyById.set(replacement.id, [...(historyById.get(replacement.id) ?? []), cell]);
  }
  return cells.filter(cell => !hidden.has(cell)).map(cell => ({ cell, history: historyById.get(cell.id) ?? [] }));
}
export function lessonBadgeLabel(badge: LessonBadge) {
  return badge === "미실시" ? "취소" : badge === "확인 필요" ? "확인" : badge;
}

type TimetableColumn = {
  date: string;
  periodCount: number;
  firstPeriod: number;
  operatingRanges: { grade: number; start: number; end: number }[];
  teaching: boolean;
  notice: string;
  noticeLabel?: string;
  referenceOnly?: boolean;
  cells: TimetableCell[];
};

export function timetableModeForWeek(c: Context, date: string): TimetableMode {
  if (!c.schoolPublications) return annualSchema.safeParse(c.annual?.document).success ? "weekly" : "basic";
  const friday = addDays(weekRange(date).start, 4);
  return publicationAt(c.schoolPublications, "calendar", friday) ? "weekly" : "basic";
}

export function timetableAt(c: Context, date: string) {
  const versions = c.operations?.effectiveTimetables;
  if (!versions)
    return { document: publishedTimetable(c), startsOn: "", endsOn: "", publishedAt: c.operations?.publication?.published_at };
  const dates = [...versions].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const idx = dates.findLastIndex((entry) => entry.starts_on <= date);
  if (idx < 0) return { document: null, startsOn: "", endsOn: "", publishedAt: undefined };
  const entry = dates[idx];
  const parsed = timetableDocumentSchema.safeParse(entry.document);
  return {
    document: parsed.success ? parsed.data : null,
    startsOn: entry.starts_on,
    endsOn: dates[idx + 1] ? addDays(dates[idx + 1].starts_on, -1) : addDays(`${parsed.success ? parsed.data.year + 1 : Number(date.slice(0, 4)) + 1}-03-01`, -1),
    publishedAt: entry.published_at,
  };
}

function basicCells(document: TimetableDocument, weekday: number): TimetableCell[] {
  return document.weekly.filter((slot) => slot.weekday === weekday).map((slot) => {
    const classIds = slot.scope === "class" ? [slot.scopeId] :
      document.groups.find((g) => g.id === slot.scopeId)?.classIds ?? [];
    const subject = document.subjects.find((s) => s.id === slot.subjectId);
    return {
      id: slot.id,
      period: slot.period,
      subject: subject?.label ?? "미등록 과목",
      kind: subject?.kind ?? "subject",
      teacherId: slot.teacherId,
      teacherIds:lessonParticipants(slot).map(p=>p.teacherId), room:document.roomLabels?.[slot.room]??slot.room, roomId:slot.room,
      teacher:lessonParticipants(slot).map(p=>document.teachers.find(t=>t.id===p.teacherId)?.label).filter(Boolean).join(", "),
      classIds,
      classes: classIds.map((id) => document.classes.find((cls) => cls.id === id)?.label ?? "미등록 학급").join(", "),
    };
  });
}

function timetableColumns(c: Context, date: string, mode: TimetableMode, dates: string[], includeClosed: boolean, allowBasicReference: boolean) {
  const schedule = timetableAt(c, date);
  const anchor = publishedTimetable(c);
  const resolve = mode === "weekly" && anchor ? createLessonResolver(c, anchor) : null;
  const weekdays: TimetableColumn[] = dates.map((dayDate) => {
    const weekday = new Date(dayDate + "T00:00:00Z").getUTCDay();
    const applicable = mode === "basic" ? schedule.document : timetableAt(c, dayDate).document;
    let appliedWeekday = weekday;
    let cells: TimetableCell[] = [];
    let notice = "";
    let noticeLabel: string | undefined;
    let referenceOnly = false;
    let operatingRanges: TimetableColumn["operatingRanges"] = [];
    let teaching = mode === "basic" && !!applicable;
    if (applicable && mode === "basic") cells = basicCells(applicable, weekday);
    if (mode === "weekly") {
      const official = publishedSchoolContext(c, dayDate);
      const annual = annualSchema.safeParse(official.annual?.document);
      const schoolDay = annual.success && c.year
        ? academicDays(c.year.year, annual.data, official.semesters).find((day) => day.date === dayDate)
        : undefined;
      appliedWeekday = schoolDay?.weekday ?? weekday;
      if (!applicable) notice = "적용 시간표 없음";
      else if (!annual.success || (c.schoolPublications && !official.hasOfficialCalendar)) {
        notice = "공개 학사일정 없음";
        // A published recurring timetable can be read independently, but cannot
        // establish that a dated lesson takes place. Never use this fallback in
        // operational resolvers, notifications or attendance calculations.
        if (allowBasicReference && c.year && dayDate >= `${c.year.year}-03-01` && dayDate < `${c.year.year+1}-03-01`) {
          referenceOnly = true;
          teaching = true;
          appliedWeekday = weekday;
          cells = basicCells(applicable, weekday);
          notice = "학사일정 미연계 · 기본 시간표 참고";
          noticeLabel = "안내";
        }
      }
      else if (!schoolDay || !isTeachingDay(schoolDay)) {
        notice = schoolDay?.name || "수업일 아님";
        if (includeClosed && schoolDay && schoolDay.semester > 0 && schoolDay.type !== "vacation") {
          cells = basicCells(applicable, weekday).map(cell => ({ ...cell, blocked: notice, badges: ["미실시"] }));
        }
      }
      else {
        if (annual.success) operatingRanges = c.grades.flatMap(grade => {
          const range = operatingPeriodRange(schoolDay, annual.data, grade);
          return range ? [{ grade, start: range.start, end: range.end }] : [];
        });
        const operation = dailyOperationSummary(c, dayDate);
        notice = operation.notices.join(" · ");
        const periodChanges = new Map(operation.changes.map(change => [change.period, change]));
        if (operation.warning) noticeLabel = "확인 필요";
        else if (operation.changes.length) noticeLabel = operation.changes.some(change => periodChangeBadge(change.before, change.after) === "단축") ? "단축" : "변경";
        else if (notice) noticeLabel = "변경";
        const resolved = resolve?.(dayDate) ?? [];
        const originals = applicable.weekly.filter(slot => slot.weekday === appliedWeekday);
        const scopeClasses = (slot: typeof originals[number]) => slot.scope === "class" ? [slot.scopeId] : applicable.groups.find(group => group.id === slot.scopeId)?.classIds ?? [];
        const sameScope = (slot: typeof originals[number], lesson: typeof resolved[number]) => {
          const ids = scopeClasses(slot);
          return ids.length === lesson.classIds.length && ids.every(id => lesson.classIds.includes(id));
        };
        teaching = !!resolve;
        cells = resolved.map((lesson) => {
          const periodChange = periodChanges.get(lesson.period);
          const badges: LessonBadge[] = [];
          if (lesson.blockedBy.length) {
            const missingSpecialPeriod = periodChange?.after === "미설정" && periodChange.before !== "미설정";
            const needsReview = lesson.blockedBy.some(reason => /충돌|확인 필요|확인할 수 없|상충|중복|현재 학년도에 없는|연결 학급/.test(reason) &&
              !(missingSpecialPeriod && reason === "해당 교시의 수업 시각을 확인할 수 없습니다."));
            badges.push(needsReview ? "확인 필요" : "미실시");
          } else {
            if (lesson.changed) {
              const old = originals.find(slot => slot.period === lesson.period && sameScope(slot, lesson));
              const swap=applicable.overrides.some(o=>o.date===dayDate&&o.id===lesson.id&&!!o.swapId);
              badges.push(swap?"교환":!old?"추가":old.subjectId===lesson.subjectId&&old.teacherId!==lesson.teacherId?"보결":"변경");
            }
            if (schoolDay.weekday !== weekday && !badges.includes("변경")) badges.push("변경");
            if (periodChange) {
              const badge = periodChangeBadge(periodChange.before, periodChange.after);
              if (badge && !badges.includes(badge)) badges.push(badge);
            }
          }
          return {
          id: lesson.id,
          period: lesson.period,
          subject: lesson.subject,
          kind: applicable.subjects.find((s) => s.id === lesson.subjectId)?.kind ?? "subject",
          teacherId: lesson.teacherId,
          teacherIds:lessonParticipants(lesson).map(p=>p.teacherId), roomId:lesson.roomId,
          teacher:lessonParticipants(lesson).map(p=>applicable.teachers.find(t=>t.id===p.teacherId)?.label??c.operations?.directory.find(t=>t.id===p.teacherId)?.display_name).filter(Boolean).join(", "),
          classes: lesson.classes,
          classIds: lesson.classIds,
          changed: lesson.changed, badges,
          start: lesson.start, end: lesson.end, room: lesson.room,
          blocked: lesson.blockedBy.join(" · "),
          };
        });
        if (includeClosed && appliedWeekday !== weekday && resolve) {
          for (const original of basicCells(applicable, weekday)) {
            const sameAssignment = cells.some(cell => !cell.blocked && cell.period === original.period && cell.teacherId === original.teacherId &&
              cell.subject === original.subject && cell.classIds.length === original.classIds.length && original.classIds.every(id => cell.classIds.includes(id)));
            if (!sameAssignment) cells.push({ ...original, id: "original:" + original.id, blocked: notice || "요일 시간표 변경", badges: ["미실시"] });
          }
        }
      }
    }
    const periodCount = Math.max(applicable?.timetableConfig?.periods[String(appliedWeekday)] ?? 0,
      ...cells.map((cell) => cell.period));
    const firstPeriod = applicable?.timetableConfig?.starts?.[String(appliedWeekday)] ?? 1;
    return { date: dayDate, periodCount, firstPeriod, operatingRanges, notice, noticeLabel, cells, teaching, referenceOnly };
  });
  return { weekdays, schedule, rows: Math.max(...weekdays.map((column) => column.periodCount)) };
}

export function timetableWeek(c: Context, date: string, mode: TimetableMode, includeClosed = false, allowBasicReference = false) {
  const monday = weekRange(date).start;
  return timetableColumns(c, date, mode, Array.from({ length: 5 }, (_, index) => addDays(monday, index)), includeClosed, allowBasicReference);
}

/** One day also supports Saturdays/Sundays with explicit operation rules. */
export function timetableDay(c: Context, date: string, includeClosed = false, allowBasicReference = false) {
  return timetableColumns(c, date, "weekly", [date], includeClosed, allowBasicReference);
}
