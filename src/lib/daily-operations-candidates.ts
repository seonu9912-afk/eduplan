import { annualSchema } from "./academic";
import { lessonParticipants, occupiedTeachers } from "../../legacy/workspace/lib/lesson-domain.js";
import { absentRequiredTeachers, teacherIsAbsent, type DailyCaseInput } from "./daily-operations-cases";
import { addDays } from "./domain";
import type { Context } from "./models";
import { clockMinutes, createLessonResolver, seoulClock, timetableIssues, type DatedLesson } from "./school-operations";
import { publicationAt, publishedSchoolContext } from "./school-publications";
import { operationContext } from "./timetable-operations";
import { proposeDatedRotation, proposeDatedSwap } from "./timetable-touch-editing";
import { datedLessonFields, officialTimetableDayRules, type TimetableDocument } from "./timetable-bridge";
import { timetableAt } from "./timetable-view";

type CandidateReason = { label: string; reason: string };
export type DailySwap = { target: DatedLesson };
export type DailyCover = { teacherId: string; replacesTeacherId?: string; label: string };
export type DailyCandidates = { swaps: DailySwap[]; covers: DailyCover[]; blockedSwaps: CandidateReason[]; blockedCovers: CandidateReason[]; limited: boolean; warning?: string };

const reasonText = (error: unknown) => error instanceof Error ? error.message : "시간표 충돌을 확인하세요.";
const missingCalendar = (context: Context, date: string) => {
  const published = publishedSchoolContext(context, date);
  return !annualSchema.safeParse(published.annual?.document).success || (!!context.schoolPublications && !published.hasOfficialCalendar);
};
const slotMatches = (a: DatedLesson, b: DatedLesson) => a.id === b.id && a.date === b.date && a.period === b.period;
export function proposeDatedCover(c: Context, doc: TimetableDocument, lesson: DatedLesson, teacherId: string, replacesTeacherId = lesson.teacherId) {
  const original = doc.weekly.find(item => item.id === lesson.id);
  if (!original || doc.overrides.some(entry => entry.date === lesson.date && entry.period === lesson.period &&
    entry.scope === original.scope && entry.scopeId === original.scopeId)) throw Error("이미 변경됐거나 원본이 불명확한 수업입니다.");
  if (lessonParticipants(lesson).some(person=>person.teacherId===teacherId) || !lessonParticipants(lesson).some(person=>person.teacherId===replacesTeacherId) || !doc.teachers.some(teacher => teacher.id === teacherId)) throw Error("다른 등록 교원을 선택하세요.");
  const current = createLessonResolver(c, { ...doc, _published: false })(lesson.date).find(item => slotMatches(item, lesson));
  if (!current || current.blockedBy.length) throw Error("조정 대상 수업의 운영 여부를 확인하세요.");
  const id = crypto.randomUUID();
  const next: TimetableDocument = { ...doc, _published: false, overrides: [...doc.overrides, {
    id, date: lesson.date, period: lesson.period, scope: original.scope, scopeId: original.scopeId, action: "replace",
    ...datedLessonFields(original), subjectId: original.subjectId, room: original.room, note: "보결",
    teacherId: replacesTeacherId === original.teacherId ? teacherId : original.teacherId,
    additionalTeachers: original.additionalTeachers?.map(person=>person.teacherId===replacesTeacherId?{...person,teacherId}:person),
  }] };
  const checked = createLessonResolver(c, next)(lesson.date).find(item => item.id === id);
  if (!checked || checked.blockedBy.length) throw Error(checked?.blockedBy.join(" · ") || "보결 후 수업을 확인할 수 없습니다.");
  const beforeIssues = new Set(timetableIssues(doc));
  const newIssues = timetableIssues(next).filter(issue => !beforeIssues.has(issue));
  if (newIssues.length) throw Error(newIssues.join(" · "));
  return next;
}

/** Read-only evaluation. Candidates are feasible against the supplied timetable and registered absences, not guarantees of availability. */
export function dailyCandidates(context: Context, source: DatedLesson, cases: DailyCaseInput[], now = new Date(), budget?: { covers: number; swaps: number }, searchDates?: readonly string[]): DailyCandidates {
  const result: DailyCandidates = { swaps: [], covers: [], blockedSwaps: [], blockedCovers: [], limited: false };
  const origin = timetableAt(context, source.date);
  const clock = seoulClock(now);
  const inPast = (lesson: DatedLesson) => lesson.date < clock.date ||
    (lesson.date === clock.date && (clockMinutes(lesson.start) ?? -1) <= clock.minutes);
  if (!origin.document || missingCalendar(context, source.date) || inPast(source)) {
    result.warning = "공식 시간표와 학사일정을 확인하세요. 이미 시작한 수업은 후보를 분석하지 않습니다.";
    return result;
  }
  const c = context.schoolPublications ? operationContext(context, origin.document, source.date) : publishedSchoolContext(context, source.date);
  const doc: TimetableDocument = { ...origin.document, _published: false, dayRules: officialTimetableDayRules(c) };
  const resolve = createLessonResolver(c, doc);
  const sourceRows = resolve(source.date);
  const selected = sourceRows.find(item => slotMatches(item, source));
  const raw = doc.weekly.find(slot => slot.id === selected?.id);
  if (!selected || selected.blockedBy.length || !raw || doc.overrides.some(o =>
    o.date === source.date && o.period === source.period && o.scope === raw.scope && o.scopeId === raw.scopeId)) {
    result.warning = "운영에서 제외되거나 이미 변경된 수업은 기존 변경 내역부터 확인하세요.";
    return result;
  }
  const occupied = (rows: DatedLesson[], teacherId: string, period: number) =>
    rows.some(row => occupiedTeachers(row).includes(teacherId) && row.period === period &&
      !row.blockedBy.includes("수업 취소·교환 또는 보결 변경"));
  const calendarId = (date: string) => context.schoolPublications && publicationAt(context.schoolPublications, "calendar", date)?.id;
  const inactive = new Set(context.operations?.directory.filter(t => !t.active).map(t => t.id));
  const absentStaff=absentRequiredTeachers(cases,selected,source.date,source.period);
  const replacesTeacherId=absentStaff[0]?.teacherId ?? selected.teacherId;
  for (const teacher of doc.teachers) {
    if (lessonParticipants(selected).some(person=>person.teacherId===teacher.id)) continue;
    if (budget && result.covers.length >= budget.covers) { result.limited=true; break; }
    const label = teacher.label;
    try {
      if (inactive.has(teacher.id)) throw Error("현재 명부에서 운영 교원으로 확인되지 않음");
      if (teacherIsAbsent(cases, teacher.id, source.date, source.period) || absentStaff.length>1) throw Error("등록된 부재");
      if (occupied(sourceRows, teacher.id, source.period)) throw Error("같은 교시 수업 또는 확인 필요 기록이 있음");
      proposeDatedCover(c, doc, selected, teacher.id,replacesTeacherId);
      result.covers.push({ teacherId: teacher.id,...(replacesTeacherId!==selected.teacherId && {replacesTeacherId}), label });
    } catch (error) { result.blockedCovers.push({ label, reason: reasonText(error) }); }
  }

  if (raw.scope !== "class") {
    result.blockedSwaps.push({ label: selected.classes, reason: "활동반·동시 수업은 양방향 학급 교환에 포함하지 않음" });
    return result;
  }
  const evaluationLimit = searchDates ? 240 : 72, candidateLimit = budget?.swaps ?? 12;
  let evaluated = 0;
  const dates = searchDates ? [...new Set(searchDates)].sort() : Array.from({length:8},(_,offset)=>addDays(source.date,offset));
  for (const date of dates) {
    if (timetableAt(context, date).startsOn !== origin.startsOn || calendarId(date) !== calendarId(source.date) || missingCalendar(context, date)) continue;
    const rows = date === source.date ? sourceRows : resolve(date);
    for (const target of rows) {
      if (!target.classIds.includes(raw.scopeId) || slotMatches(target, selected) ||
        target.blockedBy.includes("수업 취소·교환 또는 보결 변경")) continue;
      if (evaluated++ >= evaluationLimit || result.swaps.length >= candidateLimit) {
        result.limited = true;
        return result;
      }
      const label = `${date.slice(5)} ${target.period}교시 ${target.subject}`;
      try {
        if (target.blockedBy.length || inPast(target)) throw Error("운영 가능 시간 확인 필요");
        if (target.teacherId === selected.teacherId) throw Error("같은 교원의 수업");
        if (inactive.has(target.teacherId) || inactive.has(selected.teacherId)) throw Error("현재 교원 명부 확인 필요");
        if (absentRequiredTeachers(cases,target,source.date,source.period).length || absentRequiredTeachers(cases,selected,date,target.period).length) throw Error("교환 후 등록된 부재와 겹침");
        if (occupied(sourceRows, target.teacherId, source.period) || occupied(rows, selected.teacherId, target.period)) throw Error("교환 후 다른 수업과 겹침");
        proposeDatedSwap(c, doc, raw.scopeId, source.date, source.period, target.date, target.period);
        result.swaps.push({ target });
      } catch (error) { result.blockedSwaps.push({ label, reason: reasonText(error) }); }
    }
  }
  return result;
}

export type DailyCycle = { target:DatedLesson; third:DatedLesson };
export function dailyCycleCandidates(context:Context,source:DatedLesson,cases:DailyCaseInput[],now=new Date()) {
  const candidates:DailyCycle[]=[];
  const origin=timetableAt(context,source.date);
  if(!origin.document || source.scope!=="class" || !source.scopeId || missingCalendar(context,source.date))return {candidates,limited:false};
  const official=context.schoolPublications?operationContext(context,origin.document,source.date):publishedSchoolContext(context,source.date);
  const doc={...origin.document,_published:false,dayRules:officialTimetableDayRules(official)};
  const resolve=createLessonResolver(official,doc),clock=seoulClock(now);
  const inactive=new Set(context.operations?.directory.filter(t=>!t.active).map(t=>t.id));
  const calendarId=(date:string)=>context.schoolPublications && publicationAt(context.schoolPublications,"calendar",date)?.id;
  const eligible=(row:DatedLesson)=>row.scope==="class" && row.scopeId===source.scopeId && !row.changed && !row.blockedBy.length &&
    lessonParticipants(row).every(p=>!inactive.has(p.teacherId)) && (row.date>clock.date || row.date===clock.date && (clockMinutes(row.start)??-1)>clock.minutes);
  if(!eligible(source))return {candidates,limited:false};
  const pool:DatedLesson[]=[];
  for(let n=0;n<8;n++){
    const date=addDays(source.date,n);
    if(timetableAt(context,date).startsOn!==origin.startsOn || calendarId(date)!==calendarId(source.date) || missingCalendar(context,date))continue;
    pool.push(...resolve(date).filter(row=>eligible(row) && !slotMatches(source,row)));
  }
  let examined=0;
  for(const target of pool){
    if(absentRequiredTeachers(cases,source,target.date,target.period).length)continue;
    for(const third of pool){
      if(target===third || new Set([source.teacherId,target.teacherId,third.teacherId]).size<2 ||
        absentRequiredTeachers(cases,target,third.date,third.period).length || absentRequiredTeachers(cases,third,source.date,source.period).length)continue;
      if(++examined>96 || candidates.length===8)return {candidates,limited:true};
      try {
        proposeDatedRotation(official,doc,source.scopeId,[source,target,third]);
        candidates.push({target,third});
      } catch { /* Each arrangement is verified against the simultaneous final placement. */ }
    }
  }
  return {candidates,limited:false};
}
