"use client";
import {useMemo,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import type {Context} from "@/lib/models";
import type {TeachingSubmission} from "@/lib/teaching-submissions";
import type {TeachingTarget} from "@/lib/teaching-targets";
import {subjectSubmissionCoverage,currentCoverageCourses,type CoverageCell} from "@/lib/class-submission-coverage";
export function ClassSubmissionCoverage({context:c,targets,submissions,term,grade,onReview}:{context:Context;targets:TeachingTarget[];submissions:TeachingSubmission[];term:number;grade:string;onReview:(id:string)=>void}){
 const [filter,setFilter]=useState("all");
 const result=useMemo(()=>{
  const courses=currentCoverageCourses(c);
  return subjectSubmissionCoverage(targets,c.classes,courses,submissions,term);
 },[c,targets,submissions,term]);
 const scoped=result.filter(r=>grade==="all"||String(r.grade)===grade);
 const states=scoped.flatMap(r=>[r.lesson.state,r.assessment.state]);
 const options=[...new Set(states)];
 const visible=scoped.filter(r=>filter==="all"||!options.includes(filter)||r.lesson.state===filter||r.assessment.state===filter);
 const cell=(x:CoverageCell)=>x.record?<button type="button" className="submission-cell" data-status={x.record.status} onClick={()=>onReview(x.record!.id)}>{x.state}<small>v{x.record.version}{x.note?" · "+x.note:""}</small></button>:<span>{x.state}{x.note&&<small>{x.note}</small>}</span>;
 return <Disclosure open label={"학년·교과별 제출 현황 · "+result.length+"개 계획 범위"}>
 <p className="muted-small">교육과정 편성 교과별로 공통 계획을 한 번만 확인합니다. 기존·별도 계획은 학급 범위 검증을 유지합니다.</p>
 <div className="submission-filters"><select aria-label="교과별 제출 상태" value={options.includes(filter)?filter:"all"} onChange={e=>setFilter(e.target.value)}><option value="all">전체 상태</option>{options.map(s=><option key={s} value={s}>{s}</option>)}</select></div>
 <p className="muted-small">학년·교과 기준 {scoped.length}개 · 두 제출 범위 {states.length}개 · 현재 저장본과 일치하는 검토 완료 {states.filter(s=>s==="검토 완료").length}개</p>
 <div className="table-scroll submission-table"><table className="plan-table"><thead><tr><th>학년·범위</th><th>교과·담당</th><th>교수학습</th><th>평가계획</th></tr></thead><tbody>{visible.map(r=><tr key={r.key}><td>{r.grade}학년<small>{r.label}</small></td><th>{r.subjectName}<small>{r.teacherName||"담당 확인 필요"}</small></th><td>{cell(r.lesson)}</td><td>{cell(r.assessment)}</td></tr>)}{!visible.length&&<tr><td colSpan={4}>확인할 교육과정 교과가 없습니다.</td></tr>}</tbody></table></div>
 </Disclosure>;
}
