"use client";
import {useMemo,useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import type {Context} from "@/lib/models";
import type {TeachingSubmission} from "@/lib/teaching-submissions";
import type {TeachingTarget} from "@/lib/teaching-targets";
import {subjectSubmissionCoverage,currentCoverageCourses,type CoverageCell} from "@/lib/class-submission-coverage";
import "./class-submission-coverage.css";

const order=["국어","사회","역사","도덕","수학","과학","기술·가정","정보","체육","음악","미술","영어"];
const subjectOrder=(name:string)=>{const i=order.indexOf(name);return i<0?order.length:i;};
export function ClassSubmissionCoverage({context:c,targets,submissions,term,grade,onReview}:{context:Context;targets:TeachingTarget[];submissions:TeachingSubmission[];term:number;grade:string;onReview:(id:string)=>void}){
 const [filter,setFilter]=useState("all"),[localGrade,setLocalGrade]=useState("all");
 const result=useMemo(()=>subjectSubmissionCoverage(targets,c.classes,currentCoverageCourses(c),submissions,term),[c,targets,submissions,term]);
 const selectedGrade=grade==="all"?localGrade:grade;
 const scoped=result.filter(r=>selectedGrade==="all"||String(r.grade)===selectedGrade);
 const states=scoped.flatMap(r=>[r.lesson.state,r.assessment.state]);
 const options=[...new Set(states)];
 const visible=scoped.filter(r=>filter==="all"||!options.includes(filter)||r.lesson.state===filter||r.assessment.state===filter)
   .sort((a,b)=>a.grade-b.grade||subjectOrder(a.subjectName)-subjectOrder(b.subjectName)||a.subjectName.localeCompare(b.subjectName,"ko")||a.key.localeCompare(b.key));
 const grades=[...new Set(visible.map(r=>r.grade))];
 const cell=(x:CoverageCell)=>{
   const simple=x.state==="미제출"&&!x.record&&!x.note;
   const title=[x.state,x.record?"v"+x.record.version:"",x.note].filter(Boolean).join(" · ");
   return x.record?<button type="button" className="submission-cell coverage-state" data-status={x.record.status} aria-label={title} title={title} onClick={()=>onReview(x.record!.id)}>{x.state}<small>v{x.record.version}{x.note?" · "+x.note:""}</small></button>:<span className="coverage-state" data-empty={simple} aria-label={title} title={title}>{simple?"—":x.state}{x.note&&<small>{x.note}</small>}</span>;
 };
 return <Disclosure open label={"학년·교과별 제출 현황 · "+result.length+"개 계획 범위"}>
   <div className="coverage-overview">
     <div className="coverage-total"><span>계획 범위 <strong>{scoped.length}</strong></span><span>검토 완료 <strong>{states.filter(s=>s==="검토 완료").length}/{states.length}</strong></span></div>
     <label className="coverage-filter"><span className="sr-only">교과별 제출 상태</span><select aria-label="교과별 제출 상태" value={options.includes(filter)?filter:"all"} onChange={e=>setFilter(e.target.value)}><option value="all">전체 상태</option>{options.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
   </div>
   {grade==="all"&&<div className="coverage-grade-tabs" role="group" aria-label="제출 현황 학년">{["all",...new Set(result.map(r=>String(r.grade)))].map(g=><button type="button" key={g} aria-pressed={localGrade===g} onClick={()=>{setLocalGrade(g);setFilter("all");}}>{g==="all"?"전체":g+"학년"}</button>)}</div>}
   <div className="table-scroll submission-table compact-coverage"><table className="plan-table"><thead><tr><th scope="col">교과 · 담당</th><th scope="col">교수학습</th><th scope="col">평가계획</th></tr></thead>
     {grades.map(g=><tbody key={g}><tr className="coverage-grade-heading"><th scope="rowgroup" colSpan={3}>{g}학년 <small>공통 계획 기준</small></th></tr>{visible.filter(r=>r.grade===g).map(r=><tr key={r.key}><th scope="row"><div className="coverage-subject"><strong>{r.subjectName}</strong><small>{r.teacherName||"담당 확인 필요"}</small></div>{r.label!=="학년 공통"&&<small className="coverage-scope">{r.label}</small>}</th><td>{cell(r.lesson)}</td><td>{cell(r.assessment)}</td></tr>)}</tbody>)}
     {!visible.length&&<tbody><tr><td colSpan={3}>확인할 학년·교과별 수합 대상이 없습니다.</td></tr></tbody>}
   </table></div>
   <p className="muted-small coverage-legend">— 미제출 · 별도 범위 및 변경 확인 상태는 구분하여 표시합니다.</p>
 </Disclosure>;
}
