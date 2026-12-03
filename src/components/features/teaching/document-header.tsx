"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import type {Context,Row} from "@/lib/models";
export type HeaderValues={subjectName:string;teacherName:string;manualHours:number|null};
export function TeachingDocumentHeader({context:c,course,editable,blocked,pending,onEditing,onSave}:{context:Context;course:Row<"teaching_courses">;editable:boolean;blocked:boolean;pending:boolean;onEditing:(value:boolean)=>void;onSave:(values:HeaderValues,done:()=>void)=>void}){
 const [editing,setEditing]=useState(false),[subjectName,setSubjectName]=useState(course.subject_name),[teacherName,setTeacherName]=useState(course.teacher_name),[hours,setHours]=useState(course.manual_hours===null?"":String(course.manual_hours));
 const close=()=>{setEditing(false);onEditing(false);};
 const displayedHours=course.expected_hours??course.manual_hours;
 const canEditHours=!course.subject_id;
 const changeable=!course.subject_id||!course.teacher_id;
 return <section className="teaching-document-header" aria-label="문서 기본 정보">
  <h2>{c.year?.year}학년도 {course.semester===0?"연간":course.semester+"학기"} 교수학습 및 평가계획</h2>
  <form onSubmit={event=>{
   event.preventDefault();if(!editing||blocked||pending||!subjectName.trim()||!teacherName.trim())return;
   const amount=canEditHours?(hours.trim()===""?null:Number(hours)):course.manual_hours;
   if(amount!==null&&(!Number.isFinite(amount)||amount<0||amount>10000))return;
   onSave({subjectName:subjectName.trim(),teacherName:teacherName.trim(),manualHours:amount},close);
  }}>
   <div className="teaching-document-meta-scroll"><table className="teaching-document-meta"><tbody><tr>
    <th scope="row">학교</th><td>{c.workspace.name}</td><th scope="row">학년</th><td>{course.grade}학년</td>
    <th scope="row">교과</th><td>{editing&&!course.subject_id?<input aria-label="문서 교과명" value={subjectName} maxLength={120} required onChange={e=>setSubjectName(e.target.value)}/>:course.subject_name}</td>
    <th scope="row">{course.semester===0?"연간 편성 시수":"편성 시수"}</th><td>{editing&&canEditHours?<input type="number" min={0} max={10000} step="any" aria-label="문서 편성 시수" value={hours} onChange={e=>setHours(e.target.value)} placeholder="미입력"/>:displayedHours===null?"미입력":displayedHours+"시간"}</td>
    <th scope="row">지도교사</th><td>{editing&&!course.teacher_id?<input aria-label="문서 지도교사" value={teacherName} maxLength={80} required onChange={e=>setTeacherName(e.target.value)}/>:course.teacher_name}</td>
   </tr></tbody></table></div>
   {editable&&changeable&&<div className="teaching-document-meta-actions">{editing?<><span>연결된 교과·교원 및 학년·학기는 기존 문서 범위를 유지합니다.</span><Button type="button" size="sm" variant="ghost" disabled={pending} onClick={close}>취소</Button><Button size="sm" disabled={blocked||pending||!subjectName.trim()||!teacherName.trim()}>{pending?"저장 중…":"기본 정보 저장"}</Button></>:<Button type="button" size="sm" variant="ghost" disabled={blocked||pending} onClick={()=>{setSubjectName(course.subject_name);setTeacherName(course.teacher_name);setHours(course.manual_hours===null?"":String(course.manual_hours));setEditing(true);onEditing(true);}}>기본 정보 수정</Button>}</div>}
  </form>
 </section>;
}
