import {z} from "zod";
import type {SchoolCrossCurricular} from "./school-cross-curricular";
export const crossCurricularAllocationSchema=z.object({topic_id:z.uuid(),topic_name:z.string().min(1).max(160).refine(s=>!!s.trim()),hours:z.number().finite().positive().max(10000).nullable(),note:z.string().max(1000)}).strict();
export const crossCurricularAllocationsSchema=z.array(crossCurricularAllocationSchema).max(100).refine(rows=>new Set(rows.map(r=>r.topic_id.toLowerCase())).size===rows.length,"같은 주제가 중복됩니다.");
export type CrossCurricularAllocation=z.infer<typeof crossCurricularAllocationSchema>;
export function allocationChecks(rows:readonly CrossCurricularAllocation[],settings:SchoolCrossCurricular|null,grade:number,planned:number|null,aligned:boolean){
 const counts=new Map<string,number>();for(const row of rows){const id=row.topic_id.toLowerCase();counts.set(id,(counts.get(id)??0)+1);}
 const checks=rows.map(row=>{
  const topic=settings?.topics.find(t=>t.id.toLowerCase()===row.topic_id.toLowerCase());
  const problems:string[]=[];
  if(!topic)problems.push("현재 학년도 주제 확인 필요");
  else if(!topic.active)problems.push("사용 중지된 주제");
  if((counts.get(row.topic_id.toLowerCase())??0)>1)problems.push("동일 주제 중복");
  if(row.hours===null)problems.push("편성 차시 미입력");
  else if(!Number.isFinite(row.hours)||row.hours<=0||row.hours>10000)problems.push("편성 차시 확인 필요");
  else if(planned!==null&&row.hours>planned)problems.push("주차의 계획 차시 초과");
  if(!aligned)problems.push("수업 주차 확인 필요");
  return {row,topic,gradeTarget:topic?.targets.find(g=>g.grade===grade)?.minimum_hours??null,problems};
 });
 const total=rows.reduce((sum,r)=>sum+(r.hours??0),0);
 return {checks,total,overlap:rows.length>1,overPlanned:planned!==null&&total>planned,unknownPlanned:planned===null};
}
