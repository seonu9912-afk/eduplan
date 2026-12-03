import { dailyCandidates } from "./daily-operations-candidates";
import { analyzeDailyCase, type DailyCaseInput } from "./daily-operations-cases";
import { appendDraftStep, projectDailyDraft, startDailyDraft, type DailyDraft, type DraftStep } from "./daily-operations-drafts";
import type { Context } from "./models";
import type { DatedLesson } from "./school-operations";

const limits = { sources: 20, eachKind: 4, attempts: 110 };
type Unresolved = { lesson: DatedLesson; reason: string };
export type DailyBatch = { draft: DailyDraft | null; total: number; solved: number; swaps: number; covers: number; unresolved: Unresolved[]; attempts: number; limited: boolean; missing: { date:string; reason:string }[] };

const key = (l: { date:string; id:string }) => JSON.stringify([l.date,l.id]);
const pointer = (l: DatedLesson) => ({ date:l.date, id:l.id, period:l.period });

/** Explore verified choices across all absent staff in one work item. This is bounded, not an optimality claim. */
export function planDailyBatch(context: Context, work: DailyCaseInput, registered: DailyCaseInput[], now = new Date()): DailyBatch {
  const caseResult = analyzeDailyCase(context,work);
  const sources = caseResult.affected.filter(row => row.status === "조정 대상").map(row => row.lesson);
  const review = caseResult.affected.filter(row => row.status === "확인 필요").map(row => ({lesson:row.lesson,reason:row.lesson.blockedBy.join(" · ")}));
  const initial: DailyBatch = { draft:null,total:sources.length+review.length,solved:0,swaps:0,covers:0,unresolved:review,attempts:0,limited:false,missing:caseResult.missing };
  if (!sources.length) return initial;
  const base = startDailyDraft(context,sources[0].date,work);
  const sourceKeys = new Set(sources.map(key));
  const outOfRange = sources.slice(limits.sources).map(lesson => ({lesson,reason:"한 번에 분석하는 수업 한도를 넘었어요."}));
  let limited = !!outOfRange.length;
  const absences = [work,...registered];
  const records = sources.slice(0,limits.sources).map(lesson => {
    const result = dailyCandidates(context,lesson,absences,now,{covers:limits.eachKind + 1, swaps:limits.eachKind * 2});
    const swaps = result.swaps.filter(({target}) => !sourceKeys.has(key(target)));
    if (result.limited || swaps.length > limits.eachKind || result.covers.length > limits.eachKind) limited = true;
    const steps: DraftStep[] = [
      ...swaps.slice(0,limits.eachKind).map(({target}): DraftStep => ({kind:"swap",source:pointer(lesson),target:pointer(target)})),
      ...result.covers.slice(0,limits.eachKind).map(({teacherId}): DraftStep => ({kind:"cover",source:pointer(lesson),teacherId})),
    ];
    return { lesson, steps, reason:result.warning ?? (steps.length ? "" : "등록된 부재·시간표 조건을 충족하는 교환 또는 보결 후보가 없어요.") };
  }).sort((a,b) => a.steps.length-b.steps.length || key(a.lesson).localeCompare(key(b.lesson)));
  const minCoversForFull = records.filter(row => !row.steps.some(step => step.kind === "swap")).length;
  let attempts = 0;
  let best = base;
  let coverCount = 0;
  const failed = new Map<string,string>();
  function search(index: number, current: DailyDraft, covers: number) {
    if (current.cursor > best.cursor || (current.cursor === best.cursor && covers < coverCount)) {
      best=current; coverCount=covers;
    }
    if (best.cursor === records.length && coverCount === minCoversForFull) return;
    const maxSolved = current.cursor + records.length - index;
    if (index >= records.length || maxSolved < best.cursor || (maxSolved === best.cursor && covers >= coverCount)) return;
    if (attempts >= limits.attempts) { limited=true; return; }
    const {lesson,steps} = records[index];
    for (const step of steps) {
      if (attempts >= limits.attempts) { limited=true; break; }
      attempts++;
      try {
        const proposed=appendDraftStep(current,step);
        projectDailyDraft(context,proposed);
        search(index+1,proposed,covers+(step.kind==="cover"?1:0));
        if (best.cursor === records.length && coverCount === minCoversForFull) return;
      } catch (error) { failed.set(key(lesson),error instanceof Error ? error.message : "앞선 조정과 겹쳐요."); }
    }
    search(index+1,current,covers);
  }
  search(0,base,0);
  const solved = new Set(best.steps.slice(0,best.cursor).map(step => key(step.source)));
  return {
    ...initial, attempts, limited, draft:best.cursor ? best : null, solved:best.cursor, covers:coverCount, swaps:best.cursor-coverCount,
    unresolved:[...review,...records.filter(row=>!solved.has(key(row.lesson))).map(row => ({
      lesson:row.lesson, reason:row.reason || (failed.has(key(row.lesson)) ? "이미 고른 교환·보결 또는 적용본과 겹쳐요." : "현재 탐색 범위에서 조합을 찾지 못했어요."),
    })),...outOfRange],
  };
}
