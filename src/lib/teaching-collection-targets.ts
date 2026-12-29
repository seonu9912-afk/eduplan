import {z} from "zod";
import type {Context} from "./models";
import {curriculumTeachingTargets,teachingTargetAssignments,type TeachingTarget} from "./teaching-targets";

export const collectionTargetSchema=z.object({semester:z.union([z.literal(1),z.literal(2)]),grade:z.number().int().min(1).max(6),subjectId:z.uuid()}).strict();
export const collectionTargetsSchema=z.array(collectionTargetSchema).max(600);
export const collectionTargetSnapshotSchema=z.object({version:z.number().int().nonnegative(),targets:collectionTargetsSchema});
export type CollectionTarget=z.infer<typeof collectionTargetSchema>;
export type CollectionTargetSnapshot=z.infer<typeof collectionTargetSnapshotSchema>;
export const collectionKey=(row:{semester:number;grade:number;subjectId:string})=>[row.semester,row.grade,row.subjectId].join(":");

export function teachingCollectionTargets(c:Context,{includeCurriculum=false}:{includeCurriculum?:boolean}={}):TeachingTarget[]{
  const curriculum=curriculumTeachingTargets(c);
  const byCurriculum=new Map(curriculum.map(t=>[collectionKey(t),t]));
  const result=new Map<string,TeachingTarget>();
  if(includeCurriculum)for(const item of curriculum)result.set(collectionKey(item),item);
  const manual=c.teaching?.collectionTargets?.targets??[];
  const registered=(c.teaching?.courses??[]).filter(p=>!p.archived&&p.visibility==="workspace"&&p.workspace_id===c.workspace.id&&p.academic_year_id===c.year?.id);
  const manualAndRegistered=[
    ...manual.map(t=>({...t,source:"manual" as const})),
    ...registered.flatMap(p=>p.subject_id&&(p.semester===0||p.semester===1||p.semester===2)?
      (p.semester===0?[1,2]:[p.semester]).map(semester=>({semester,grade:p.grade,subjectId:p.subject_id!,source:"registered" as const})):[])
  ];
  for(const target of manualAndRegistered){
    const key=collectionKey(target),subject=c.subjects.find(s=>s.id===target.subjectId);
    if(!subject||!c.grades.includes(target.grade)||result.has(key))continue;
    const matches=registered.filter(p=>p.grade===target.grade&&p.subject_id===target.subjectId&&(p.semester===0||p.semester===target.semester));
    const reference=byCurriculum.get(key)??{grade:target.grade,semester:target.semester,subjectId:subject.id,subjectName:subject.name,
      ...teachingTargetAssignments(c,target.grade,target.semester,subject.id),hours:0,unit:"hours",exists:matches.length>0};
    result.set(key,reference);
  }
  return [...result.values()].sort((a,b)=>a.semester-b.semester||a.grade-b.grade||a.subjectName.localeCompare(b.subjectName,"ko"));
}
