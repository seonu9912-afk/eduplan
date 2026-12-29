'use client';
import {useState} from 'react';
import {transferAllocations} from '../lib/teacher-hours-grid.js';
export default function AllocationTransfer({plan,lessons,onApply,disabled,notify}){
  const [source,setSource]=useState(''),[teacher,setTeacher]=useState(''),[other,setOther]=useState('');
  const selected=lessons.find(row=>row.id===source);
  const label=row=>[plan.subjects.find(s=>s.id===row.subjectId)?.label,
    (row.scope==='group'?plan.groups:plan.classes).find(t=>t.id===row.scopeId)?.label,
    plan.teachers.find(t=>t.id===row.teacherId)?.label??'미지정',row.hours+'교시'].join(' · ');
  return <details className="tt-preview-details"><summary>수업 이관·담당 학급 교환</summary><fieldset disabled={disabled} className="tt-input-row">
    <label>이관할 배당<select value={source} onChange={e=>{setSource(e.target.value);setTeacher('');setOther('');}}>
      <option value="">배당 선택</option>{lessons.map(row=><option key={row.id} value={row.id}>{label(row)}</option>)}</select></label>
    <label>새 담당 교원<select value={teacher} onChange={e=>{setTeacher(e.target.value);setOther('');}}>
      <option value="">교원 선택</option>{plan.teachers.filter(t=>t.id!==selected?.teacherId).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
    <label>교환할 배당<select value={other} onChange={e=>setOther(e.target.value)}><option value="">이관만</option>
      {lessons.filter(row=>teacher&&row.teacherId===teacher&&row.subjectId===selected?.subjectId).map(row=><option key={row.id} value={row.id}>{label(row)}</option>)}</select></label>
    <button className="tt-btn" type="button" disabled={!selected||!teacher} onClick={()=>{
      try{onApply(transferAllocations(lessons,source,teacher,other));setSource('');setTeacher('');setOther('');}
      catch(error){notify(error.message);}
    }}>배당표에 적용</button></fieldset></details>;
}
