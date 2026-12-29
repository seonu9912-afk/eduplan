"use client";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {FinalSubmissionExport} from "./final-submission-export";
import {Disclosure} from "@/components/ui/disclosure";
import type {Context} from "@/lib/models";
import {currentCoverageCourses} from "@/lib/class-submission-coverage";
import {finalSubmissionCandidates,eligibleSubmissionIds} from "@/lib/final-submissions";
import {submissionScopeLabel,type TeachingSubmission} from "@/lib/teaching-submissions";
import type {TeachingTarget} from "@/lib/teaching-targets";
export function FinalSubmissionLibrary({context:c,targets,submissions,term,grade,onReview}:{context:Context;targets:TeachingTarget[];submissions:TeachingSubmission[];term:number;grade:string;onReview:(id:string)=>void}){
 const [filter,setFilter]=useState("eligible"),[scope,setScope]=useState("all"),[query,setQuery]=useState("");
 const result=useMemo(()=>finalSubmissionCandidates(targets,c.classes,currentCoverageCourses(c),submissions,term),[c,targets,submissions,term]);
 const scoped=result.filter(r=>(grade==="all"||String(r.record.grade)===grade)&&(scope==="all"||r.record.scope===scope));
 const eligible=eligibleSubmissionIds(scoped);
 const [subject,setSubject]=useState("");
 const [excluded,setExcluded]=useState<string[]>([]);
 const subjects=[...new Set(scoped.map(r=>r.record.subject_name))].sort((a,b)=>a.localeCompare(b,"ko"));
 const activeSubject=subjects.includes(subject)?subject:"";
 const picked=scoped.filter(r=>r.eligible&&r.record.subject_name===activeSubject&&!excluded.includes(r.record.id)).map(r=>({id:r.record.id,version:r.record.version}));
 const visible=scoped.filter(r=>(!activeSubject||r.record.subject_name===activeSubject)&&(filter==="all"||filter==="eligible"&&r.eligible||filter==="hold"&&!r.eligible&&!r.historical||filter==="history"&&r.historical)&&(!query.trim()||[r.record.subject_name,r.record.teacher_name,r.record.grade+"학년"].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
 const date=(s:string|null)=>s?new Date(s).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}):"기록 없음";
 return <Disclosure compact label={"최종 검토 완료 자료 · 출력 후보 "+eligible.length+"건"}>
 <p className="muted-small">가장 최근 제출본의 검토 완료 상태, 현재 저장 버전, 교과·계획 적용 범위 및 공유 범위를 모두 확인한 자료만 후보로 표시합니다. 이전 완료 이력은 삭제하지 않습니다. 출력 후보는 문서 단위이며 학급별 제출 범위와 별개입니다.</p>
 <p className="muted-small">학년 공통 계획은 교육과정 편성 교과를 기준으로, 기존·별도 계획은 학급과 시간표를 기준으로 확인합니다. 연간 계획은 두 학기를 모두 확인합니다. 학교 공통 기준 변경, 제출 원본의 세부 형식과 출력 가능 여부는 통합 출력 단계에서 다시 확인해야 합니다. 최종 승인 상태를 새로 부여하는 기능이 아닙니다.</p>
 <div className="submission-filters">
 <select aria-label="최종 자료 상태" value={filter} onChange={e=>setFilter(e.target.value)}><option value="eligible">출력 후보</option><option value="hold">확인 필요</option><option value="history">이전 완료 이력</option><option value="all">전체 검토 완료 이력</option></select>
 <select aria-label="최종 자료 범위" value={scope} onChange={e=>setScope(e.target.value)}><option value="all">전체 범위</option><option value="lesson">교수학습계획</option><option value={"assessment_"+term}>평가계획</option></select>
 <select aria-label="교과별 취합" value={activeSubject} onChange={e=>{setSubject(e.target.value);setExcluded([]);setFilter("eligible");setQuery("");}}>
  <option value="">전체 교과</option>{subjects.map(name=><option key={name} value={name}>{name}</option>)}
 </select>
 <input aria-label="최종 자료 검색" placeholder="교과·담당 교사 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
 </div>
 {activeSubject&&<p>{activeSubject} · 검토 완료본 {picked.length}건 선택 · 학년별로 교수학습계획과 평가계획을 이어서 취합합니다. 목록 검색과 관계없이 체크한 문서가 포함됩니다.</p>}
 <p className="muted-small">출력 후보 {eligible.length}건 · 확인 필요 {scoped.filter(r=>!r.eligible&&!r.historical).length}건 · 이전 완료 이력 {scoped.filter(r=>r.historical).length}건</p>
 <div className="table-scroll submission-table"><table className="plan-table"><thead><tr><th>교과·범위</th><th>제출 적용 범위</th><th>검토 완료본</th><th>선별 상태</th></tr></thead><tbody>
 {visible.map(r=><tr key={r.record.id}><th>{activeSubject&&r.eligible&&<input type="checkbox" aria-label={r.record.grade+"학년 "+activeSubject+" "+r.record.teacher_name+" "+submissionScopeLabel(r.record.scope)+" 취합"} checked={!excluded.includes(r.record.id)}
   onChange={e=>setExcluded(e.target.checked?excluded.filter(id=>id!==r.record.id):[...excluded,r.record.id])}/>} {r.record.grade}학년 {r.record.subject_name}<small>{r.record.teacher_name} · {submissionScopeLabel(r.record.scope)}{r.record.scope==="lesson"&&r.record.semester===0?" · 연간":""}</small></th><td>{r.record.submitted_plan_scope==="grade"?"학년 공통":r.record.submitted_classes?.map(x=>x.grade+"-"+x.class_number).join(", ")||"확인 불가"}</td><td><Button type="button" variant="outline" size="sm" onClick={()=>onReview(r.record.id)}>v{r.record.version} 원본</Button><small>{date(r.record.reviewed_at)}</small></td><td><strong>{r.eligible?"출력 후보":r.historical?"이전 완료 이력":"확인 필요"}</strong>{r.reasons.map(reason=><small key={reason}>{reason}</small>)}</td></tr>)}
 {!visible.length&&<tr><td colSpan={4}>조건에 해당하는 검토 완료 자료가 없습니다.</td></tr>}
 </tbody></table></div>
 {c.year&&<FinalSubmissionExport key={c.workspace.id+":"+c.year.id+":"+term+":"+grade+":"+scope+":"+activeSubject+":"+JSON.stringify(picked)} selection={activeSubject?{subject:activeSubject,entries:picked}:undefined} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} term={term} grade={grade} scope={scope}/>}
 </Disclosure>;
}
