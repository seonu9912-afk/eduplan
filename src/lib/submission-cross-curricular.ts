import type {SubmissionDetail} from "./teaching-submissions";
import type {SchoolCrossCurricular} from "./school-cross-curricular";
import {annualTarget} from "./school-cross-curricular";
import {unitSchema} from "./teaching";
import {z} from "zod";
type Snapshot=Pick<SubmissionDetail,"scope"|"cross_curricular_version"|"cross_curricular_snapshot"|"content"|"course">;
export function submissionCrossCurricular(detail:Snapshot){
 const version=detail.cross_curricular_version,settings=detail.cross_curricular_snapshot;
 if(detail.scope!=="lesson")return {kind:"not_applicable" as const};
 const parsed=z.array(unitSchema).max(500).safeParse(detail.content);
 if(!parsed.success)return {kind:"error" as const};
 if(version==null&&settings!=null||version===0&&settings!=null||version!=null&&version>0&&!settings)return {kind:"error" as const};
 const entries=parsed.data.flatMap(u=>(u.cross_curricular??[]).map((a,i)=>{
  const topic=settings?.topics.find(t=>t.id.toLowerCase()===a.topic_id.toLowerCase());
  return {key:u.id+":"+i,unitTitle:u.title,period:u.period,start:u.start,end:u.end,allocation:a,topicName:topic?.name??a.topic_name,active:topic?.active??null,target:topic?annualTarget(topic,detail.course.grade):null,sourceNote:topic?.source_note??""};
 }));
 return {kind:"ready" as const,version:version??null,settings:settings??null,entries,classes:detail.course.classes??[]};
}
export function crossCurricularChanges(previous:SchoolCrossCurricular|null,current:SchoolCrossCurricular|null,ids:readonly string[],grade:number){
 return [...new Set(ids.map(id=>id.toLowerCase()))].flatMap(id=>{
  const before=previous?.topics.find(t=>t.id.toLowerCase()===id.toLowerCase()),after=current?.topics.find(t=>t.id.toLowerCase()===id.toLowerCase());
  const changes:string[]=[];
  if(!before&&after)changes.push("현재 기준에 등록");
  if(before&&!after)changes.push("현재 기준에서 확인 불가");
  if(before&&after){
   if(before.name!==after.name)changes.push("주제명 변경");
   if(before.active!==after.active)changes.push(after.active?"사용 재개":"사용 중지");
   if(annualTarget(before,grade)!==annualTarget(after,grade))changes.push("학년별 연간 목표 변경");
   if(before.source_note!==after.source_note)changes.push("근거 변경");
  }
  return changes.length?[{id,name:before?.name??after?.name??id,changes}]:[];
 });
}
