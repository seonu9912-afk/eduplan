"use client";
import {useMemo,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import type {Context} from "@/lib/models";
import {teachingDocumentSchema} from "@/lib/teaching";
import type {TeachingSubmission} from "@/lib/teaching-submissions";
import type {TeachingTarget} from "@/lib/teaching-targets";
import {classSubmissionCoverage,type CoverageCourse,type CoverageCell} from "@/lib/class-submission-coverage";
export function ClassSubmissionCoverage({context:c,targets,submissions,term,grade,onReview}:{context:Context;targets:TeachingTarget[];submissions:TeachingSubmission[];term:number;grade:string;onReview:(id:string)=>void}){
 const [filter,setFilter]=useState("all"),[classId,setClassId]=useState("all");
 const result=useMemo(()=>{
  const data=c.teaching!;
  const teachers=c.operations?.directory??[];
  const courses:CoverageCourse[]=data.courses.map(p=>{
   const parsed=teachingDocumentSchema.safeParse(data.plans.find(d=>d.course_id===p.id)?.document);
   return {...p,classIds:data.classes.filter(l=>l.course_id===p.id).map(l=>l.class_id),teacherIds:teachers.filter(t=>t.active&&(p.teacher_id===t.id||!!t.user_id&&(p.owner_id===t.user_id||data.editors.some(e=>e.course_id===p.id&&e.user_id===t.user_id)))).map(t=>t.id),document:parsed.success?parsed.data:null};
  });
  return classSubmissionCoverage(targets,c.classes,courses,submissions,term);
 },[c,targets,submissions,term]);
 const scoped=result.rows.filter(r=>(grade==="all"||String(r.grade)===grade)&&(classId==="all"||r.classId===classId));
 const states=scoped.flatMap(r=>[r.lesson.state,r.assessment.state]);
 const options=[...new Set(states)];
 const visible=scoped.filter(r=>filter==="all"||!options.includes(filter)||r.lesson.state===filter||r.assessment.state===filter);
 const cell=(x:CoverageCell)=>x.record?<button type="button" className="submission-cell" data-status={x.record.status} onClick={()=>onReview(x.record!.id)}>{x.state}<small>v{x.record.version}{x.note?" · "+x.note:""}</small></button>:<span>{x.state}{x.note&&<small>{x.note}</small>}</span>;
 return <Disclosure open label={"학급·교과별 제출 범위 · "+result.rows.length+"개 배정"}>
 <p className="muted-small">학기 전체의 확정 시간표에서 확인한 학급·교과 배정만 대상으로 합니다. 공동 계획은 연결 학급에 표시하되 문서 제출 건수와는 별개입니다. 비공개 제출 및 불확실한 선택 과목·그룹·담당 변경은 별도 확인합니다. 저장본 버전 변경은 해당 범위 변경 여부를 확정하는 것이 아닙니다.</p>
 <div className="submission-filters"><select aria-label="학급별 제출 학급" value={classId} onChange={e=>setClassId(e.target.value)}><option value="all">전체 학급</option>{c.classes.map(x=><option key={x.id} value={x.id}>{x.grade}-{x.class_number}</option>)}</select><select aria-label="학급별 제출 상태" value={options.includes(filter)?filter:"all"} onChange={e=>setFilter(e.target.value)}><option value="all">전체 상태</option>{options.map(s=><option key={s} value={s}>{s}</option>)}</select></div>
 <p className="muted-small">학급·교과 기준 {scoped.length}개 · 두 제출 범위 {states.length}개 · 현재 저장본과 일치하는 검토 완료 {states.filter(s=>s==="검토 완료").length}개</p>
 <div className="table-scroll submission-table"><table className="plan-table"><thead><tr><th>학급</th><th>교과·담당</th><th>교수학습</th><th>평가계획</th></tr></thead><tbody>{visible.map(r=><tr key={r.key}><td>{r.grade}-{r.classNumber}</td><th>{r.subjectName}<small>{r.teacherName||"담당 확인 필요"}</small></th><td>{cell(r.lesson)}</td><td>{cell(r.assessment)}</td></tr>)}{!visible.length&&<tr><td colSpan={4}>확인 가능한 학급·교과 배정이 없습니다.</td></tr>}</tbody></table></div>
 {!!result.unresolved.length&&<p className="muted-small">별도 배정 확인 대상 {result.unresolved.length}개 교과 · 아래 교육과정 연결 확인 참고</p>}
 </Disclosure>;
}
