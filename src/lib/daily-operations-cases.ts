import { lessonParticipants } from "../../legacy/workspace/lib/lesson-domain.js";
import { z } from "zod";
import { annualSchema } from "./academic";
import { addDays } from "./domain";
import type { Context } from "./models";
import { publicationAt, publishedSchoolContext } from "./school-publications";
import { createLessonResolver, publishedTimetable, type DatedLesson } from "./school-operations";
import { timetableAt } from "./timetable-view";

export const absenceReasons = ["출장", "연가", "병가", "조퇴", "기타"] as const;
const maxDays = 31;
const windowFields = { from: z.iso.date(), to: z.iso.date() };
export const dailyCaseSchema = z.discriminatedUnion("kind", [
  z.object({kind:z.literal("schedule"),...windowFields}),
  z.object({ kind: z.literal("absence"), ...windowFields, teacherIds: z.array(z.string().min(1)).min(1), periods: z.array(z.number().int().min(1).max(12)), reason: z.enum(absenceReasons) }),
  z.object({ kind: z.literal("event"), ...windowFields, eventId: z.string().min(1) }),
]);
export type DailyCaseInput = z.infer<typeof dailyCaseSchema>;
export const registeredCasesSchema = z.array(z.object({
  id: z.number().int().positive().max(999999999999), input: dailyCaseSchema,
  title: z.string().min(1).max(180), status: z.enum(["미처리", "조정 중"]),
})).max(1000);
export const caseRegistrySchema = z.object({version: z.number().int().nonnegative(), cases: registeredCasesSchema});
export type RegisteredCase = z.infer<typeof registeredCasesSchema>[number];
export function teacherIsAbsent(cases: DailyCaseInput[], teacherId: string, date: string, period: number) {
  return cases.some(work => work.kind === "absence" && work.from <= date && date <= work.to &&
    work.teacherIds.includes(teacherId) && (!work.periods.length || work.periods.includes(period)));
}
export function absentRequiredTeachers(cases: DailyCaseInput[], lesson: Pick<DatedLesson,"teacherId"|"additionalTeachers"|"leadPolicy">, date: string, period: number) {
  return lessonParticipants(lesson).filter(person => person.absence === "replace" && teacherIsAbsent(cases, person.teacherId, date, period));
}
export type DailyCaseLesson = { lesson: DatedLesson; status: "조정 대상" | "기존 변경" | "운영 제외" | "행사 연계" | "확인 필요" | "부재 중 운영 가능" };

export function dailyCaseDates(context: Context, from: string, to: string) {
  const year = context.year?.year;
  if (!year || !z.iso.date().safeParse(from).success || !z.iso.date().safeParse(to).success ||
    from < `${year}-03-01` || to >= `${year + 1}-03-01` || from > to ||
    to > addDays(from, maxDays - 1)) {
    throw Error("같은 학년도 안에서 1~31일의 기간을 선택하세요.");
  }
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

export function dailyCaseOptions(context: Context, from: string, to: string) {
  const dates = dailyCaseDates(context, from, to);
  const teachers = new Map<string, string>();
  const events = new Map<string, string>();
  for (const date of dates) {
    for (const teacher of timetableAt(context, date).document?.teachers ?? []) teachers.set(teacher.id, teacher.label);
    if (context.schoolPublications && !publicationAt(context.schoolPublications, "calendar", date)) continue;
    const calendar = annualSchema.safeParse(publishedSchoolContext(context, date).annual?.document);
    if (calendar.success) {
      for (const allocation of calendar.data.allocations) {
        if (allocation.date === date && allocation.eventId) events.set(allocation.eventId, allocation.title || "이름 없는 행사");
      }
    }
  }
  return { teachers, events };
}

export function analyzeDailyCase(context: Context, request: DailyCaseInput) {
  const input = dailyCaseSchema.parse(request);
  const dates = dailyCaseDates(context, input.from, input.to);
  const options = dailyCaseOptions(context, input.from, input.to);
  if (input.kind === "absence" && input.teacherIds.some(id => !options.teachers.has(id))) throw Error("적용 시간표에 등록된 교원만 선택하세요.");
  if (input.kind === "event" && !options.events.has(input.eventId)) throw Error("선택 기간의 공개 학사일정에 교시가 배정된 행사를 선택하세요.");

  const anchor = publishedTimetable(context);
  const resolve = anchor ? createLessonResolver(context, anchor) : null;
  const affected: DailyCaseLesson[] = [];
  const missing: { date: string; reason: string }[] = [];
  const absenceIds = new Set(input.kind === "absence" ? input.teacherIds : []);
  const absencePeriods = new Set(input.kind === "absence" ? input.periods : []);
  for (const date of dates) {
    const official = publishedSchoolContext(context, date);
    const calendar = annualSchema.safeParse(official.annual?.document);
    if (!resolve || !timetableAt(context, date).document) {
      missing.push({ date, reason: "적용 시간표 없음" });
      continue;
    }
    if (!calendar.success || (context.schoolPublications && !official.hasOfficialCalendar)) {
      missing.push({ date, reason: "공개 학사일정 없음" });
      continue;
    }
    for (const lesson of resolve(date)) {
      const previous = lesson.blockedBy.includes("수업 취소·교환 또는 보결 변경");
      if (input.kind === "absence") {
        if (!lessonParticipants(lesson).some(person => absenceIds.has(person.teacherId)) || (absencePeriods.size && !absencePeriods.has(lesson.period))) continue;
      } else if(input.kind==="event") {
        if (previous || !lesson.relatedEventIds?.includes(input.eventId)) continue;
      }
      const uncertain = lesson.blockedBy.some(message => /충돌|중복|상충|확인/.test(message));
      const status = previous ? "기존 변경" : uncertain ? "확인 필요" :
        lesson.blockedBy.length ? "운영 제외" : input.kind === "event" ? "행사 연계" : input.kind==="schedule"?"조정 대상":
        absentRequiredTeachers([input],lesson,date,lesson.period).length ? "조정 대상" : "부재 중 운영 가능";
      affected.push({ lesson, status });
    }
  }
  affected.sort((a,b) => a.lesson.date.localeCompare(b.lesson.date) || a.lesson.period - b.lesson.period ||
    a.lesson.classes.localeCompare(b.lesson.classes) || a.lesson.id.localeCompare(b.lesson.id));
  return { affected, missing, classes: new Set(affected.flatMap(({lesson}) => lesson.classIds)).size };
}
