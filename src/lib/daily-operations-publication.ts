import type { DailyCaseInput } from "./daily-operations-cases";
import { z } from "zod";
import { dailyDraftBase, projectDailyDraft, type DailyDraft } from "./daily-operations-drafts";
import type { Context } from "./models";
import { clockMinutes, createLessonResolver, seoulClock } from "./school-operations";
import { assertLinkedSwapChanges, operationDayDiff, type OperationDay } from "./timetable-operations";
import { timetableAt } from "./timetable-view";

export const dailyBatchHistorySchema=z.object({id:z.uuid(),dates:z.array(z.iso.date()),confirmed_at:z.string(),restored_at:z.string().nullable()});
export type DailyBatchHistory=z.infer<typeof dailyBatchHistorySchema>;

const sortValue = (value: unknown): string => JSON.stringify(value,(_k,v) =>
  v && typeof v==="object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))) : v);
const dayOverrides = (rows:OperationDay["overrides"]) => rows.map(sortValue).sort().join("\n");

/** Preflight only. Confirmation still needs an atomic authenticated writer that rechecks the current stamp. */
export function dailyPublicationReview(context: Context, draft: DailyDraft, now = new Date(), registered: DailyCaseInput[] = []) {
  const base = dailyDraftBase(context,draft.sourceDate);
  const result = projectDailyDraft(context,draft,registered);
  const revised = timetableAt(result.context,draft.sourceDate).document;
  if (!revised || !result.days.length) throw Error("확정할 변경이 없어요.");
  if (result.days.length > 31) throw Error("한 조정안에는 31일 이내의 변경을 담아 주세요.");
  assertLinkedSwapChanges(base.document,revised);
  const clock = seoulClock(now);
  const original = createLessonResolver(base.official,base.document);
  const projected = createLessonResolver(base.official,{...revised,_published:false});
  const before = operationDayDiff(revised,base.document);
  const people = new Set<string>();
  for(const item of result.days) {
    if(item.date<clock.date) throw Error("이미 지나간 날짜의 수업은 이 조정안에서 확정할 수 없어요.");
    const old = before.find(day=>day.date===item.date)?.overrides ?? [];
    const saved = new Set(old.map(sortValue));
    for(const entry of item.overrides.filter(row=>!saved.has(sortValue(row)))) {
      const next = entry.action==="cancel" ? original(item.date).find(row=>row.scope===entry.scope && row.scopeId===entry.scopeId && row.period===entry.period):
        projected(item.date).find(row=>row.id===entry.id&&!row.blockedBy.length);
      if(!next) throw Error("확정할 수업의 최신 운영 조건을 확인하세요.");
      if(item.date===clock.date&&(clockMinutes(next.start)??-1)<=clock.minutes) throw Error("이미 시작한 수업은 확정할 수 없어요.");
      const prior = base.document.weekly.find(row=>row.scope===entry.scope&&row.scopeId===entry.scopeId&&row.period===entry.period&&
        original(item.date).some(lesson=>lesson.id===row.id&&!lesson.blockedBy.length));
      if(prior?.teacherId) people.add(prior.teacherId);
      if(next.teacherId) people.add(next.teacherId);
    }
  }
  return {
    publicationId:base.version?.id ?? context.operations?.publication?.id ?? null,
    before,after:result.days,affectedTeachers:[...people].sort(),sourceStamp:base.sourceStamp,
    changes:result.days.reduce((sum,day)=>sum+day.overrides.filter(row=>!
      before.find(x=>x.date===day.date)?.overrides.some(old=>sortValue(old)===sortValue(row))).length,0),
  };
}

/** Refuse to restore over a newer change on any affected date. An atomic writer must repeat this under lock. */
export function dailyPublicationCanRestore(current:OperationDay[],confirmed:OperationDay[]) {
  return confirmed.every(day=>dayOverrides(current.find(info=>info.date===day.date)?.overrides ?? [])===dayOverrides(day.overrides));
}
