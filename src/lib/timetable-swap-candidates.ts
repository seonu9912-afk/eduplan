import type { Context } from "./models";
import type { TimetableDocument } from "./timetable-bridge";
import { createLessonResolver, clockMinutes, seoulClock, type DatedLesson } from "./school-operations";
import { proposeDatedSwap } from "./timetable-touch-editing";
export type Absence={teacherId:string;from:string;to:string;periods:number[]};
export function unavailable(absences:Absence[],teacherId:string,date:string,period:number){
 return absences.some(a=>a.teacherId===teacherId&&a.from<=date&&date<=a.to&&(!a.periods.length||a.periods.includes(period)));
}
export type SwapCandidate={date:string;period:number;lesson:DatedLesson};
export function swapCandidates(c:Context,doc:TimetableDocument,source:DatedLesson,classId:string,dates:string[],absences:Absence[],limit=20):SwapCandidate[]{
 const resolve=createLessonResolver(c,doc),result:SwapCandidate[]=[];
 const first=resolve(source.date),clock=seoulClock(new Date());
 for(const date of dates){
  const rows=date===source.date?first:resolve(date);
  for(const target of rows){
   if(date<clock.date||date===clock.date&&(clockMinutes(target.start)??0)<=clock.minutes)continue;
   if(target.blockedBy.length||target.classIds.length!==1||target.classIds[0]!==classId||target.teacherId===source.teacherId||date===source.date&&target.period===source.period)continue;
   if(unavailable(absences,target.teacherId,source.date,source.period)||unavailable(absences,source.teacherId,date,target.period))continue;
   if(first.some(l=>!l.blockedBy.length&&l.teacherId===target.teacherId&&l.period===source.period)||rows.some(l=>!l.blockedBy.length&&l.teacherId===source.teacherId&&l.period===target.period))continue;
   try{proposeDatedSwap(c,doc,classId,source.date,source.period,date,target.period);result.push({date,period:target.period,lesson:target});}catch{continue;}
   if(result.length>=limit)return result;
  }
 }
 return result;
}

export type Adjustment={source:DatedLesson;target:SwapCandidate|null};
export type AdjustmentPreview={adjustments:Adjustment[];attempts:number;limited:boolean};
/** Bounded search of compatible two-way swaps. No mutation and no persistence. */
export function previewAdjustments(c:Context,doc:TimetableDocument,dates:string[],absences:Absence[],searchDates:string[]):AdjustmentPreview{
 const resolve=createLessonResolver(c,doc);
 const sources=dates.flatMap(date=>resolve(date).filter(l=>!l.blockedBy.length&&unavailable(absences,l.teacherId,date,l.period)));
 if(sources.length>30)throw Error("조정 대상이 30수업을 초과합니다. 부재 기간이나 교원을 나눠 분석해 주세요.");
 const ranked=sources.map(source=>({source,candidates:source.classIds.length===1?swapCandidates(c,doc,source,source.classIds[0],searchDates,absences,12).filter(x=>!unavailable(absences,x.lesson.teacherId,x.date,x.period)):[]}))
   .sort((a,b)=>a.candidates.length-b.candidates.length||a.source.date.localeCompare(b.source.date)||a.source.period-b.source.period);
 let best:Adjustment[]=ranked.map(x=>({source:x.source,target:null})),bestCount=0,attempts=0,limited=false;
 const cap=180;
 const dfs=(i:number,working:TimetableDocument,chosen:Adjustment[],count:number)=>{
   if(count>bestCount){bestCount=count;best=[...chosen,...ranked.slice(i).map(x=>({source:x.source,target:null}))];}
   if(i===ranked.length||bestCount===ranked.length||count+ranked.length-i<=bestCount)return;
   if(attempts>=cap){limited=true;return;}
   const {source,candidates}=ranked[i];
   for(const target of candidates){
     if(attempts++>=cap){limited=true;break;}
     try{
       const next=proposeDatedSwap(c,working,source.classIds[0],source.date,source.period,target.date,target.period);
       dfs(i+1,next,[...chosen,{source,target}],count+1);
       if(bestCount===ranked.length)return;
     }catch{/* The candidate can conflict with an earlier chosen swap. */}
   }
   dfs(i+1,working,[...chosen,{source,target:null}],count);
 };
 dfs(0,doc,[],0);
 return {adjustments:best.sort((a,b)=>a.source.date.localeCompare(b.source.date)||a.source.period-b.source.period),attempts,limited:limited||ranked.some(x=>x.candidates.length===12)};
}
