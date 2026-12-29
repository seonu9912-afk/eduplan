import {occupiedTeachers} from "../../legacy/workspace/lib/lesson-domain.js";
import {dailyDraftBase} from "./daily-operations-drafts";
import {createLessonResolver,type DatedLesson} from "./school-operations";
import type {DailyCaseInput} from "./daily-operations-cases";
import type {Context} from "./models";

export type ExcludedSlot={teacherId:string;date:string;period:number};
export const excludedSlotKey=(slot:ExcludedSlot)=>JSON.stringify([slot.teacherId,slot.date,slot.period]);
export function exclusionCases(slots:readonly ExcludedSlot[]):DailyCaseInput[]{
  const groups=new Map<string,ExcludedSlot[]>();
  for(const slot of slots){
    const key=JSON.stringify([slot.teacherId,slot.date]);
    groups.set(key,[...(groups.get(key)??[]),slot]);
  }
  return [...groups.values()].map(group=>({kind:"absence",from:group[0].date,to:group[0].date,teacherIds:[group[0].teacherId],periods:[...new Set(group.map(s=>s.period))].sort((a,b)=>a-b),reason:"기타"}));
}
export function excludedAssignments(context:Context,slots:readonly ExcludedSlot[]){
  const keys=new Set(slots.map(excludedSlotKey));
  const lessons=new Map<string,DatedLesson>();
  const occupied=new Set<string>();
  for(const date of new Set(slots.map(s=>s.date))){
    const base=dailyDraftBase(context,date);
    for(const lesson of createLessonResolver(base.official,base.document)(date)){
      if(lesson.blockedBy.length)continue;
      for(const teacherId of occupiedTeachers(lesson)){
        const key=excludedSlotKey({teacherId,date,period:lesson.period});
        if(keys.has(key)){occupied.add(key);lessons.set(JSON.stringify([date,lesson.id]),lesson);}
      }
    }
  }
  return {lessons:[...lessons.values()],occupied};
}
export function assertNoNewExcludedAssignments(before:Context,after:Context,slots:readonly ExcludedSlot[]){
  const previous=excludedAssignments(before,slots).occupied;
  if([...excludedAssignments(after,slots).occupied].some(key=>!previous.has(key)))throw Error("배정 제외 교시에 새 수업을 배정할 수 없습니다.");
}
export function compactDailySubject(subject:string){
  const normalized=subject.replace(/[\s·ㆍ]/g,"");
  if(["자율자치활동","자율활동"].includes(normalized))return "자율";
  if(normalized==="동아리활동")return "동아리";
  if(["학교스포츠클럽","학교스포츠클럽활동","스포츠클럽활동","스포츠클럽"].includes(normalized))return "스포츠";
  if(normalized==="진로활동")return "진로";
  return subject;
}
