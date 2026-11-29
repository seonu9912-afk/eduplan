import type {TeachingDocument,TeachingUnit} from "./teaching";
import {matchTeachingWeek,type TeachingWeek} from "./teaching-calendar-grid";
import {annualTarget,type SchoolCrossCurricular} from "./school-cross-curricular";
import {allocationChecks,type CrossCurricularAllocation} from "./cross-curricular-allocation";
export type AggregateClass={id:string;grade:number;class_number:number};
export type AggregateCourse={id:string;grade:number;semester:number;subject_id:string|null;subject_name:string;visibility:string;archived:boolean;classIds:string[];document:TeachingDocument|null;weeks:TeachingWeek[];calendarIssue:string|null};
type Term={number:number;start_date:string;end_date:string};
const round=(n:number)=>Number(n.toFixed(6));
export type AggregateTarget={grade:number;semester:number;subjectId:string;subjectName:string};
const courseTerms=(c:AggregateCourse)=>c.semester===0?[1,2]:[c.semester];
function termOf(u:TeachingUnit,terms:readonly Term[]){
 const matches=terms.filter(t=>u.start&&u.start<=(u.end||u.start)&&t.start_date<=u.start&&t.end_date>=(u.end||u.start));
 return matches.length===1?matches[0].number:null;
}
export function aggregateCrossCurricular(settings:SchoolCrossCurricular|null,classes:readonly AggregateClass[],courses:readonly AggregateCourse[],terms:readonly Term[],targets:readonly AggregateTarget[]=[]){
 const active=courses.filter(c=>!c.archived&&c.visibility==="workspace");
 const byClass=new Map(classes.map(c=>[c.id,c]));
 const occupancy=new Map<string,Set<string>>();
 const key=(classId:string,subject:string,term:number)=>JSON.stringify([classId,subject,term]);
 for(const c of active)if(c.subject_id)for(const classId of new Set(c.classIds))for(const term of courseTerms(c)){
  const k=key(classId,c.subject_id,term);if(!occupancy.has(k))occupancy.set(k,new Set());occupancy.get(k)!.add(c.id);
 }
 type Entry={courseId:string;grade:number;classId:string|null;subjectId:string|null;subjectName:string;semester:number|null;unitId:string;unitTitle:string;start:string;end:string;allocation:CrossCurricularAllocation;topicId:string;topicName:string;status:"confirmed"|"draft"|"review";problems:string[]};
 const entries:Entry[]=[];
 const invalidPlans=active.filter(c=>!c.document).map(c=>({id:c.id,grade:c.grade,subject:c.subject_name,reason:"저장된 계획 원본 확인 필요"}));
 const unlinkedCourses=active.filter(c=>!c.classIds.length||c.classIds.some(id=>byClass.get(id)?.grade!==c.grade)).map(c=>({id:c.id,grade:c.grade,subject:c.subject_name,reason:"학급 연결 확인 필요"}));
 for(const c of active){
  if(!c.document)continue;
  const units=c.document.units;
  const aligned=new Set(c.calendarIssue?[]:c.weeks.flatMap(w=>{const m=matchTeachingWeek(w,units);return m.unit&&!m.changed&&!m.conflict&&(m.unit.kind??"lesson")==="lesson"?[m.unit.id]:[];}));
  for(const u of units){
   const rows=u.cross_curricular??[];if(!rows.length)continue;
   const term=termOf(u,terms),checks=allocationChecks(rows,settings,c.grade,u.lessons,aligned.has(u.id));
   for(const check of checks.checks){
    const r=check.row;
    for(const classId of c.classIds.length?[...new Set(c.classIds)]:[null]){
     const problems=[...check.problems];
     if(!classId||byClass.get(classId)?.grade!==c.grade)problems.push("학급 연결 확인 필요");
     if(!c.subject_id)problems.push("등록 과목 확인 필요");
     if(term===null||!courseTerms(c).includes(term))problems.push("학기 범위 확인 필요");
     if(classId&&c.subject_id&&term!==null&&(occupancy.get(key(classId,c.subject_id,term))?.size??0)>1)problems.push("동일 학급·과목·학기 계획 중복");
     if(checks.unknownPlanned)problems.push("교과 계획 차시 미입력");
     if(checks.overlap)problems.push("한 주차 여러 주제 · 중복 인정 확인 필요");
     if(checks.overPlanned)problems.push("주제별 차시 합계가 교과 계획 초과");
     entries.push({courseId:c.id,grade:c.grade,classId,subjectId:c.subject_id,subjectName:c.subject_name,semester:term,unitId:u.id,unitTitle:u.title,start:u.start,end:u.end,allocation:r,topicId:check.topic?.id??r.topic_id,topicName:check.topic?.name??r.topic_name,status:problems.length?"review":c.document.lesson_status==="확정"?"confirmed":"draft",problems:[...new Set(problems)]});
    }
   }
  }
 }
 const missingCoverage=targets.flatMap(t=>classes.filter(cls=>cls.grade===t.grade).flatMap(cls=>{const matches=active.filter(c=>c.grade===t.grade&&c.subject_id===t.subjectId&&courseTerms(c).includes(t.semester)&&c.classIds.includes(cls.id));return matches.length===1&&matches[0].document?[]:[{classId:cls.id,grade:cls.grade,semester:t.semester,subjectId:t.subjectId,subjectName:t.subjectName,reason:matches.length>1?"공유 계획 중복":matches.length?"저장 원본 확인 필요":"학급별 공유 계획 미등록"}];}));
 const topicRows=(settings?.topics??[]).filter(t=>t.active).flatMap(topic=>classes.map(cls=>{
  const matched=entries.filter(e=>e.classId===cls.id&&e.grade===cls.grade&&e.topicId===topic.id);
  const sum=(status:Entry["status"])=>round(matched.filter(e=>e.status===status).reduce((n,e)=>n+(e.allocation.hours??0),0));
  const confirmed=sum("confirmed"),draft=sum("draft"),planned=round(confirmed+draft),target=annualTarget(topic,cls.grade);
  const unresolved=entries.some(e=>e.grade===cls.grade&&e.status==="review"&&(!e.classId||byClass.get(e.classId)?.grade!==cls.grade||!settings?.topics.some(t=>t.id===e.topicId&&t.active)));
  const coverageIssues=missingCoverage.filter(e=>e.classId===cls.id).length+invalidPlans.filter(p=>p.grade===cls.grade).length+unlinkedCourses.filter(p=>p.grade===cls.grade).length;
  return {topicId:topic.id,topicName:topic.name,classId:cls.id,grade:cls.grade,classNumber:cls.class_number,target,confirmed,draft,planned,remaining:target===null?null:round(Math.max(0,target-planned)),pendingCount:matched.filter(e=>e.status==="review").length,pendingHours:sum("review"),unresolved,coverageIssues};
 }));
 const grades=[...new Set(classes.map(c=>c.grade))].sort((a,b)=>a-b);
 const gradeRows=(settings?.topics??[]).filter(t=>t.active).flatMap(topic=>grades.map(grade=>{
  const rows=topicRows.filter(r=>r.topicId===topic.id&&r.grade===grade);
  return {topicId:topic.id,topicName:topic.name,grade,target:annualTarget(topic,grade),classCount:rows.length,min:Math.min(...rows.map(r=>r.planned)),max:Math.max(...rows.map(r=>r.planned)),belowTarget:rows.filter(r=>r.target!==null&&r.planned<r.target).length,reviewClasses:rows.filter(r=>r.pendingCount||r.unresolved||r.coverageIssues).length};
 }));
 return {entries,topicRows,gradeRows,invalidPlans,unlinkedCourses,missingCoverage,sharedCourseCount:active.length};
}
