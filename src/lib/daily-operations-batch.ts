import {lessonParticipants,occupiedTeachers} from '../../legacy/workspace/lib/lesson-domain.js';
import { dailyCandidates, dailyCycleCandidates } from "./daily-operations-candidates";
import { analyzeDailyCase, type DailyCaseInput } from "./daily-operations-cases";
import { appendDraftStep, projectDailyDraft, startDailyDraft, type DailyDraft, type DraftStep as AnyDraftStep } from "./daily-operations-drafts";
import type { Context } from "./models";
import { createLessonResolver, publishedTimetable, type DatedLesson } from "./school-operations";

const limits = { sources: 20, eachKind: 6, attempts: 110 };
type DraftStep=Exclude<AnyDraftStep,{kind:"edit"}>;
export const dailyGoals = {
  preserve: { label:"교과 시수 유지형", explanation:"기존 담당 교사가 수업하는 양방향 교환을 우선해요. 바뀌는 교시가 늘 수 있어요." },
  minimal: { label:"변경 최소화형", explanation:"바뀌는 교시와 교원을 줄여요. 교환보다 보결이 많아질 수 있어요." },
  balanced: { label:"교원 부담 분산형", explanation:"특정 교원의 하루 수업 및 보결 집중을 줄여요. 기존 복무나 과거 보결 이력은 알 수 없어요." },
  sameDay: { label:"당일 해결형", explanation:"다른 날짜의 변경을 줄여요. 해당 날짜의 보결이 많아질 수 있어요." },
} as const;
export type DailyGoal = keyof typeof dailyGoals;
type BatchMetrics = { dates:string[]; changes:number; teachers:number; classes:number; peakCover:number; peakDay:number; crossDate:number; plannedSubjectDifference:number };
export type DailyAlternative = { goals:DailyGoal[]; result:DailyBatch; metrics:BatchMetrics };
const workloads = (draft: DailyDraft) => draft.steps.slice(0,draft.cursor).filter(step => step.kind==="cover").length;
type Unresolved = { lesson: DatedLesson; reason: string };
export type DailyBatch = { draft: DailyDraft | null; total: number; solved: number; swaps: number; covers: number; unresolved: Unresolved[]; attempts: number; limited: boolean; missing: { date:string; reason:string }[] };

const key = (l: { date:string; id:string }) => JSON.stringify([l.date,l.id]);
const pointer = (l: DatedLesson) => ({ date:l.date, id:l.id, period:l.period });

/** Explore verified choices across all absent staff in one work item. This is bounded, not an optimality claim. */
export function planDailyBatch(context: Context,work: DailyCaseInput,registered: DailyCaseInput[],now = new Date()): DailyBatch {
  return analyzeBatches(context,work,registered,["preserve"],now).primary;
}

export function planDailyAlternatives(context: Context,work: DailyCaseInput,registered: DailyCaseInput[],preferred: DailyGoal,now = new Date()) {
  const goals = [preferred,...(Object.keys(dailyGoals) as DailyGoal[]).filter(goal => goal!==preferred)];
  return analyzeBatches(context,work,registered,goals,now);
}

export function planSelectedDailyAlternatives(context:Context,sources:DatedLesson[],registered:DailyCaseInput[],preferred:DailyGoal="preserve",now=new Date()) {
  const dates=sources.map(l=>l.date).sort();
  if(!dates.length)return {primary:{draft:null,total:0,solved:0,swaps:0,covers:0,unresolved:[],attempts:0,limited:false,missing:[]} as DailyBatch,options:[] as DailyAlternative[]};
  const work:DailyCaseInput={kind:"schedule",from:dates[0],to:dates[dates.length-1]};
  const goals=[preferred,...(Object.keys(dailyGoals) as DailyGoal[]).filter(g=>g!==preferred)];
  return analyzeBatches(context,work,registered,goals,now,sources);
}
function analyzeBatches(context: Context, work: DailyCaseInput, registered: DailyCaseInput[], goals: DailyGoal[], now: Date, explicitSources?:DatedLesson[]): { primary:DailyBatch; options:DailyAlternative[] } {
  const caseResult = explicitSources ? {affected:explicitSources.map(lesson=>({lesson,status:lesson.blockedBy.length?"확인 필요":"조정 대상"})),missing:[]} : analyzeDailyCase(context,work);
  const sources = caseResult.affected.filter(row => row.status === "조정 대상").map(row => row.lesson);
  const review = caseResult.affected.filter(row => row.status === "확인 필요").map(row => ({lesson:row.lesson,reason:row.lesson.blockedBy.join(" · ")}));
  const initial: DailyBatch = { draft:null,total:sources.length+review.length,solved:0,swaps:0,covers:0,unresolved:review,attempts:0,limited:false,missing:caseResult.missing };
  if (!sources.length) return { primary:initial,options:[] };
  const base = startDailyDraft(context,sources[0].date,work);
  const sourceKeys = new Set(sources.map(key));
  const outOfRange = sources.slice(limits.sources).map(lesson => ({lesson,reason:"한 번에 분석하는 수업 한도를 넘었어요."}));
  let limited = !!outOfRange.length;
  const absences = [work,...registered];
  const lookup = new Map(sources.map(l => [key(l),l]));
  const publication = publishedTimetable(context);
  const resolveOfficial = publication ? createLessonResolver(context,publication) : null;
  const dayCounts = new Map<string,Map<string,number>>();
  function dailyCount(date:string,teacherId:string) {
    let counts = dayCounts.get(date);
    if (!counts) {
      counts = new Map();
      for (const lesson of resolveOfficial?.(date) ?? []) {
        if (!lesson.blockedBy.length) for(const teacherId of occupiedTeachers(lesson)) counts.set(teacherId,(counts.get(teacherId) ?? 0)+1);
      }
      dayCounts.set(date,counts);
    }
    return counts.get(teacherId) ?? 0;
  }
  const records = sources.slice(0,limits.sources).map(lesson => {
    const result = dailyCandidates(context,lesson,absences,now,{covers:limits.eachKind + 1, swaps:limits.eachKind * 2});
    const swaps = result.swaps.filter(({target}) => !sourceKeys.has(key(target)));
    swaps.forEach(({target})=>lookup.set(key(target),target));
    const cycles=explicitSources && !swaps.length ? dailyCycleCandidates(context,lesson,absences,now).candidates
      .filter(c=>!sourceKeys.has(key(c.target))&&!sourceKeys.has(key(c.third))).slice(0,3) : [];
    cycles.forEach(({target,third})=>{lookup.set(key(target),target);lookup.set(key(third),third);});
    if (result.limited || swaps.length > limits.eachKind || result.covers.length > limits.eachKind) limited = true;
    const steps: DraftStep[] = [
      ...swaps.slice(0,limits.eachKind).map(({target}): DraftStep => ({kind:"swap",source:pointer(lesson),target:pointer(target)})),
      ...cycles.map(({target,third}):DraftStep=>({kind:"cycle",source:pointer(lesson),target:pointer(target),third:pointer(third)})),
      ...result.covers.slice(0,limits.eachKind).map(({teacherId,replacesTeacherId}): DraftStep => ({kind:"cover",source:pointer(lesson),teacherId,replacesTeacherId})),
    ];
    return { lesson, steps, reason:result.warning ?? (steps.length ? "" : "등록된 부재·시간표 조건을 충족하는 교환 또는 보결 후보가 없어요.") };
  }).sort((a,b) => a.steps.length-b.steps.length || key(a.lesson).localeCompare(key(b.lesson)));
  const preLimited = limited;
  function metrics(draft:DailyDraft): BatchMetrics {
    const dates=new Set<string>(), classes=new Set<string>(), teachers=new Set<string>();
    const coverByTeacher=new Map<string,number>(), additions=new Map<string,number>();
    let changes=0,crossDate=0;
    function log(ptr: DraftStep["source"]) {
      dates.add(ptr.date);
      const item = lookup.get(key(ptr));
      if (item) {
        for (const person of lessonParticipants(item)) teachers.add(person.teacherId);
        item.classIds.forEach(id => classes.add(id));
      }
    }
    for (const step of draft.steps.slice(0,draft.cursor)) {
      if(step.kind==="edit")continue;
      changes++;
      log(step.source);
      if (step.kind!=="cover") {
        if(step.kind==="cycle"){changes++;log(step.third);}
        changes++; log(step.target);
        if (step.source.date!==step.target.date) crossDate++;
      } else {
        teachers.add(step.teacherId);
        coverByTeacher.set(step.teacherId,(coverByTeacher.get(step.teacherId) ?? 0)+1);
        const original=lookup.get(key(step.source));
        const replaced=original && lessonParticipants(original).find(person=>person.teacherId===(step.replacesTeacherId ?? original.teacherId));
        if (replaced?.occupies) {
          const slot=JSON.stringify([step.source.date,step.teacherId]);
          additions.set(slot,(additions.get(slot) ?? 0)+1);
        }
      }
    }
    let peakDay=0;
    for (const [slot,count] of additions) {
      const [date,teacherId] = JSON.parse(slot) as [string,string];
      peakDay=Math.max(peakDay,dailyCount(date,teacherId)+count);
    }
    return {dates:[...dates].sort(),changes,teachers:teachers.size,classes:classes.size,peakDay,
      peakCover:Math.max(0,...coverByTeacher.values()),crossDate,plannedSubjectDifference:0};
  }
  function score(draft:DailyDraft,goal:DailyGoal, m:BatchMetrics):number[] {
    const coverCount = workloads(draft);
    const costs = goal==="preserve" ? [coverCount,m.changes,m.crossDate] :
      goal==="minimal" ? [m.changes,m.teachers,m.dates.length,coverCount] :
      goal==="balanced" ? [m.peakCover,m.peakDay,m.teachers,coverCount] :
      [m.crossDate,m.dates.filter(date=>date<work.from||date>work.to).length,m.changes,coverCount];
    return [-draft.cursor,...costs];
  }
  function less(a:number[],b:number[]) {
    for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i];
    return false;
  }
  function search(goal:DailyGoal) {
    const max = goals.length>1 ? 50 : limits.attempts;
    const minCoversForFull = records.filter(row => !row.steps.some(step => step.kind !== "cover")).length;
    let attempts=0, reached=preLimited, best=base, bestMetrics=metrics(base), bestScore=score(base,goal,bestMetrics);
    const rejected=new Set<string>();
    const done=()=>goal==="preserve" && best.cursor===records.length && workloads(best)===minCoversForFull;
    function recurse(index:number,current:DailyDraft) {
      if (current.cursor>=best.cursor) {
        const measure=metrics(current), target=score(current,goal,measure);
        if (less(target,bestScore)) { best=current; bestMetrics=measure; bestScore=target; }
      }
      const maxSolved=current.cursor+records.length-index;
      if (done() || index>=records.length || maxSolved<best.cursor ||
        (goal==="preserve"&&maxSolved===best.cursor&&workloads(current)>=workloads(best))) return;
      if (attempts>=max) { reached=true; return; }
      const {lesson,steps}=records[index];
      const choiceCost=(step:DraftStep):number=>{
        if (goal==="minimal") return step.kind==="cover"?0:1;
        if (goal==="sameDay") return step.kind==="cover" || step.source.date===step.target.date ? 0 :
          (step.target.date<work.from||step.target.date>work.to?2:1);
        if (goal==="balanced"&&step.kind==="cover") {
          const already=current.steps.slice(0,current.cursor).filter(entry=>entry.kind==="cover"&&entry.teacherId===step.teacherId).length;
          return (already+1)*16+dailyCount(step.source.date,step.teacherId);
        }
        return step.kind==="swap"?0:step.kind==="cycle"?1:2;
      };
      for (const step of [...steps].sort((a,b)=>choiceCost(a)-choiceCost(b))) {
        if(attempts>=max){ reached=true; break; }
        attempts++;
        try {
          const proposed=appendDraftStep(current,step);
          projectDailyDraft(context,proposed,registered);
          recurse(index+1,proposed);
          if(done()) return;
        } catch { rejected.add(key(lesson)); }
      }
      recurse(index+1,current);
    }
    recurse(0,base);
    const solved=new Set(best.steps.slice(0,best.cursor).flatMap(step=>step.kind==="edit"?[]:[key(step.source)])),covers=workloads(best);
    const result:DailyBatch={...initial,attempts,limited:reached,draft:best.cursor?best:null,solved:best.cursor,covers,swaps:best.cursor-covers,
      unresolved:[...review,...records.filter(row=>!solved.has(key(row.lesson))).map(row=>({lesson:row.lesson,
        reason:row.reason||(rejected.has(key(row.lesson))?"이미 고른 교환·보결 또는 적용본과 겹쳐요.":"현재 탐색 범위에서 조합을 찾지 못했어요."),
      })),...outOfRange]};
    return {result,metrics:bestMetrics};
  }
  const options:DailyAlternative[]=[];
  let primary:DailyBatch|undefined;
  for (const goal of goals) {
    const entry=search(goal);
    if (!primary) primary=entry.result;
    if (!entry.result.draft) continue;
    const signature=(batch:DailyBatch) => JSON.stringify(batch.draft!.steps.map(step=>JSON.stringify(step)).sort());
    const found=options.find(option=>signature(option.result)===signature(entry.result));
    if (found) found.goals.push(goal);
    else options.push({...entry,goals:[goal]});
  }
  return {primary:primary ?? initial,options};
}
