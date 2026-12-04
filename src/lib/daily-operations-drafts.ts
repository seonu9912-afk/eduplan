import {editSchema,applyDailyEdit} from "./daily-lesson-changes";
import { z } from "zod";
import { absentRequiredTeachers, dailyCaseSchema, type DailyCaseInput } from "./daily-operations-cases";
import { proposeDatedCover } from "./daily-operations-candidates";
import type { Context } from "./models";
import { createLessonResolver } from "./school-operations";
import { publicationAt, publishedSchoolContext } from "./school-publications";
import { officialTimetableDayRules, type TimetableDocument } from "./timetable-bridge";
import { operationContext, operationDayDiff, operationVersionAt } from "./timetable-operations";
import { proposeDatedRotation } from "./timetable-touch-editing";
import { timetableAt } from "./timetable-view";

const lessonPointer = z.object({ id: z.string().min(1).max(160), date: z.iso.date(), period: z.number().int().min(1).max(12) });
const draftStepSchema = z.discriminatedUnion("kind", [
  editSchema,
  z.object({ kind: z.literal("cover"), source: lessonPointer, teacherId: z.string().min(1).max(120), replacesTeacherId:z.string().min(1).max(120).optional() }),
  z.object({kind:z.literal("cycle"),source:lessonPointer,target:lessonPointer,third:lessonPointer}),
  z.object({ kind: z.literal("swap"), source: lessonPointer, target: lessonPointer }),
]);
export const dailyDraftSchema = z.object({
  sourceDate: z.iso.date(),
  sourceStamp: z.string().min(1).max(1024),
  work: dailyCaseSchema,
  steps: z.array(draftStepSchema).max(60),
  cursor: z.number().int().min(0).max(60),
}).refine(draft => draft.cursor <= draft.steps.length);
export const savedDailyDraftSchema = z.object({
  id: z.uuid(), version: z.number().int().positive(), payload: dailyDraftSchema, updated_at: z.string(),
});
export type SavedDailyDraft = z.infer<typeof savedDailyDraftSchema>;
export type DraftStep = z.infer<typeof draftStepSchema>;
export type DailyDraft = z.infer<typeof dailyDraftSchema>;

/** An isolated fixture key only. Actual work uses the server operation stamp. */
function fixtureStamp(document: TimetableDocument, annual: unknown) {
  let hash = 2166136261;
  for (const char of JSON.stringify([document, annual])) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return "fixture:" + (hash >>> 0).toString(16);
}

export function dailyDraftBase(context: Context, date: string) {
  const selected = timetableAt(context, date).document;
  const effective = context.operations?.effectiveTimetables;
  const version = effective && operationVersionAt(effective,date);
  const publications = context.schoolPublications;
  const calendarId = publications && publicationAt(publications,"calendar",date)?.id;
  const official = selected && publications ? operationContext(context, selected, date) : publishedSchoolContext(context, date);
  if (!selected || (effective && (!version || !version.operation_stamp)) || (publications && !calendarId) || !official.annual) {
    throw Error("같은 확정 시간표와 학사일정이 있는 날짜를 선택하세요.");
  }
  const sourceStamp = version ? JSON.stringify([version.id, version.operation_stamp, calendarId ?? ""]) :
    fixtureStamp(selected, official.annual.document);
  return { document: { ...selected, _published: false, dayRules: officialTimetableDayRules(official) }, official, version, sourceStamp };
}

export function startDailyDraft(context: Context, sourceDate: string, work: DailyDraft["work"]): DailyDraft {
  const base = dailyDraftBase(context, sourceDate);
  return { sourceDate, sourceStamp:base.sourceStamp, work, steps:[], cursor:0 };
}

export function appendDraftStep(draft: DailyDraft, input: DraftStep): DailyDraft {
  const steps = [...draft.steps.slice(0,draft.cursor), draftStepSchema.parse(input)];
  return dailyDraftSchema.parse({ ...draft, steps, cursor:steps.length });
}

export function moveDraftCursor(draft: DailyDraft, delta: -1 | 1): DailyDraft {
  return { ...draft, cursor: Math.max(0,Math.min(draft.steps.length,draft.cursor + delta)) };
}

export function projectDailyDraft(context: Context, input: DailyDraft, registered: DailyCaseInput[] = []) {
  const draft = dailyDraftSchema.parse(input);
  const absences = [draft.work, ...registered];
  const base = dailyDraftBase(context,draft.sourceDate);
  if (base.sourceStamp !== draft.sourceStamp) throw Error("공식 자료가 바뀌었어요. 이전 초안을 덮어쓰지 않고 다시 검토해야 합니다.");
  const stamps = new Map([[draft.sourceDate,base.sourceStamp]]);
  function stampAt(date: string) {
    const cached = stamps.get(date);
    if (cached) return cached;
    const fresh = dailyDraftBase(context,date).sourceStamp;
    stamps.set(date,fresh);
    return fresh;
  }
  let working: TimetableDocument = base.document;
  for (const step of draft.steps.slice(0,draft.cursor)) {
    const checkDates = step.kind==="edit"?step.cells.map(cell=>cell.date):step.kind==="cover" ? [step.source.date] : [step.source.date,step.target.date,...(step.kind==="cycle"?[step.third.date]:[])];
    if (checkDates.some(date => stampAt(date) !== base.sourceStamp)) {
      throw Error("다른 확정 시간표 또는 학사일정을 적용하는 날짜는 한 조정안에서 섞을 수 없어요.");
    }
    if(step.kind==="edit"){working=applyDailyEdit(base.official,working,step,absences);continue;}
    const resolve = createLessonResolver(base.official,working);
    const pick = (pointer: z.infer<typeof lessonPointer>) => resolve(pointer.date).find(item =>
      item.id === pointer.id && item.period === pointer.period && !item.blockedBy.length);
    const first = pick(step.source);
    if (!first) throw Error("이미 조정했거나 운영하지 않는 수업이 조정안에 포함됐어요.");
    if (step.kind === "cover") {
      working = proposeDatedCover(base.official,working,first,step.teacherId,step.replacesTeacherId);
      const placed=working.overrides.at(-1)!;
      if (absentRequiredTeachers(absences,{...placed,teacherId:String(placed.teacherId)},first.date,first.period).length)
        throw Error("등록된 부재의 교원에게 보결을 배정할 수 없어요.");
    } else {
      const pointers=step.kind==="cycle"?[step.source,step.target,step.third]:[step.source,step.target];
      if(first.scope!=="class" || !first.scopeId)throw Error("같은 학급의 수업을 선택하세요.");
      for(const [i,pointer] of pointers.entries()){
        const lesson=pick(pointer),destination=pointers[(i+1)%pointers.length];
        if(!lesson || lesson.scope!=="class" || lesson.scopeId!==first.scopeId)throw Error("같은 학급의 수업을 선택하세요.");
        if(absentRequiredTeachers(absences,lesson,destination.date,destination.period).length)throw Error("교환이 등록된 부재와 겹쳐요.");
      }
      working=proposeDatedRotation(base.official,working,first.scopeId,pointers);
    }
  }
  const operations = context.operations;
  if (!operations) throw Error("운영 자료를 불러오지 못했어요.");
  const projected: Context = { ...context, operations: {
    ...operations,
    effectiveTimetables: operations.effectiveTimetables?.map(version => version.id === base.version?.id ?
      {...version, document: working} : version),
    publication: operations.publication ? { ...operations.publication, document:working } : null,
  } };
  return { context:projected, days:operationDayDiff(base.document,working),before:base.document,after:working,official:base.official };
}
