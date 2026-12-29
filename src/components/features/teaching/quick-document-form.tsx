"use client";
import { compareTeachingSubjects } from "@/lib/teaching-subject-order";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Field,InlineNotice,useMutation} from "@/components/common";
import {saveTeachingCourse} from "@/app/teaching-actions";
import type {Context} from "@/lib/models";
export function QuickDocumentForm({context:c,initialSemester,onDone}:{context:Context;initialSemester:number;onDone:(id:string)=>void}){
 const [grade,setGrade]=useState(c.grades[0]??1),[semester,setSemester]=useState(initialSemester===1||initialSemester===2?initialSemester:0),[subject,setSubject]=useState("");
 const m=useMutation();
 const mine=(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId);
 const self=mine.length===1?mine[0]:undefined;
 const matching=c.subjects.filter(s=>s.name.trim()===subject.trim());
 return <form className="form-stack" onSubmit={event=>{
  event.preventDefault();if(!subject.trim()||!c.year)return;
  m.execute(()=>saveTeachingCourse({workspace_id:c.workspace.id,academic_year_id:c.year!.id,grade,semester,subject_id:matching.length===1?matching[0].id:null,subject_name:subject.trim(),teacher_id:self?.id??null,teacher_name:self?.display_name||c.profile.display_name||"미입력",visibility:"private",plan_scope:"legacy",class_ids:[],link_reason:"개인 문서 · 필요한 경우 나중에 연결",manual_hours:null}),onDone,"개인 문서를 만들었습니다.");
 }}>
  <fieldset disabled={m.pending} className="form-stack">
   <div className="form-two">
    <Field label="학년" id="quick-doc-grade"><select id="quick-doc-grade" value={grade} onChange={e=>setGrade(Number(e.target.value))}>{c.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></Field>
    <Field label="기간" id="quick-doc-term"><select id="quick-doc-term" value={semester} onChange={e=>setSemester(Number(e.target.value))}><option value={0}>연간</option><option value={1}>1학기</option><option value={2}>2학기</option></select></Field>
   </div>
   <Field label="교과명" id="quick-doc-subject"><input id="quick-doc-subject" value={subject} onChange={e=>setSubject(e.target.value)} list="quick-doc-subject-list" maxLength={120} placeholder="교과명을 입력하거나 선택" required/><datalist id="quick-doc-subject-list">{[...new Set(c.subjects.map(s=>s.name))].sort(compareTeachingSubjects).map(name=><option key={name} value={name}/>)}</datalist></Field>
   <p className="muted-small">개인 문서로 시작합니다. 학급·시간표·교원 명부 연결은 나중에 설정할 수 있습니다.</p>
  </fieldset>
  <InlineNotice mutation={m}/><Button disabled={m.pending||!subject.trim()}>{m.pending?"만드는 중…":"문서 만들기"}</Button>
 </form>;
}
