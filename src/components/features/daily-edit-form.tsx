"use client";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import type {Context} from "@/lib/models";
import {createLessonResolver} from "@/lib/school-operations";
import {changeLabels,type DailyEdit,type EditCell} from "@/lib/daily-lesson-changes";
import {dailyDraftBase} from "@/lib/daily-operations-drafts";
import type {DailyDirectCell} from "./daily-operations-grid";

export function DailyEditForm({context,initial,onAdd,onClose}:{context:Context;initial:DailyDirectCell;onAdd:(edit:DailyEdit)=>void;onClose:()=>void}){
  const base=useMemo(()=>dailyDraftBase(context,initial.date),[context,initial.date]);
  const doc=base.document;
  const resolve=useMemo(()=>createLessonResolver(base.official,doc),[base,doc]);
  const initialRow=resolve(initial.date).find(row=>initial.lessonId?row.id===initial.lessonId:row.classIds.includes(initial.classId)&&row.period===initial.period&&!row.blockedBy.length);
  const [type,setType]=useState<DailyEdit["type"]>(initialRow?"substitute":"makeup"),[reason,setReason]=useState("");
  const [date,setDate]=useState(initial.date),[period,setPeriod]=useState(initial.period);
  const [target,setTarget]=useState((initialRow?.scope??"class")+":"+(initialRow?.scopeId??initial.classId));
  const [cells,setCells]=useState<EditCell[]>([]);
  const [action,setAction]=useState<"replace"|"cancel">("replace");
  const [inherit,setInherit]=useState("");
  const [subject,setSubject]=useState(initialRow?.subjectId??doc.subjects[0]?.id??"");
  const [teacher,setTeacher]=useState(initialRow?.teacherId??doc.teachers[0]?.id??"");
  const [room,setRoom]=useState(initialRow?.roomId??"");
  const [people,setPeople]=useState(initialRow?.additionalTeachers??[]);
  const [message,setMessage]=useState("");
  const scope=target.startsWith("group:")?"group":"class",scopeId=target.slice(target.indexOf(":")+1);
  const row=resolve(date).find(item=>item.period===period && item.scope===scope && item.scopeId===scopeId);
  const labels=new Map([...doc.classes,...doc.groups].map(item=>[item.id,item.label]));
  function chooseTarget(dateValue:string,periodValue:number,targetValue:string){
    setDate(dateValue);setPeriod(periodValue);setTarget(targetValue);
    const match=resolve(dateValue).find(item=>item.period===periodValue && item.scope+":"+item.scopeId===targetValue);
    if(match){setSubject(match.subjectId);setTeacher(match.teacherId);setRoom(match.roomId??"");}
    setPeople(match?.additionalTeachers??[]);setInherit("");setMessage("");
  }
  function makeCell():EditCell {
    const replacement=action==="cancel"?null:{subjectId:subject,teacherId:teacher,room,additionalTeachers:people};
    return {date,period,scope,scopeId,beforeId:row?.id??null,replacement,...(inherit!==""&&{inheritFrom:Number(inherit)})};
  }
  function selectOriginal(value:string){
    setInherit(value);
    const original=cells[Number(value)];
    if(value===""||!original?.beforeId)return;
    const item=resolve(original.date).find(entry=>entry.id===original.beforeId);
    if(item){setSubject(item.subjectId);setTeacher(item.teacherId);setRoom(item.roomId??"");setPeople(item.additionalTeachers??[]);}
  }
  function review(){
    const list=cells.length?cells:[makeCell()];
    if(!reason.trim()){setMessage("변경 사유를 입력하세요.");return;}
    try{onAdd({id:crypto.randomUUID(),kind:"edit",type,reason:reason.trim(),cells:list});}
    catch(error){setMessage(error instanceof Error?error.message:"변경 수업을 확인하세요.");}
  }
  return <section className="daily-ops-cases daily-ops-direct-editor" aria-label="수업 조정 작성"><h2>수업 조정 작성</h2>
    <label>변경 종류<select value={type} onChange={e=>{const value=e.target.value as DailyEdit["type"];setType(value);setAction(value==="cancel"||value==="move"?"cancel":"replace");}}>{Object.entries(changeLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
    <label>변경 사유<input maxLength={240} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <label>운영일<input type="date" value={date} onChange={e=>{if(e.target.value)chooseTarget(e.target.value,period,target);}}/></label>
    <label>교시<select value={period} onChange={e=>chooseTarget(date,Number(e.target.value),target)}>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{i+1}교시</option>)}</select></label>
    <label>학급·학생군<select value={target} onChange={e=>chooseTarget(date,period,e.target.value)}>
      {[...doc.classes.map(t=>({...t,value:"class:"+t.id})),...doc.groups.map(t=>({...t,value:"group:"+t.id}))].map(t=><option value={t.value} key={t.value}>{t.label}</option>)}</select></label>
    <p>변경 전 · {row?row.subject+" / "+(doc.teachers.find(t=>t.id===row.teacherId)?.label??"미지정"):"빈 교시"}</p>
    <label>이 칸의 처리<select value={action} onChange={e=>setAction(e.target.value as typeof action)}><option value="replace">수업 배정</option><option value="cancel">수업 취소</option></select></label>
    {action==="replace"&&<>
      {cells.some(item=>item.beforeId)&&<label>이동 원본<select value={inherit} onChange={e=>selectOriginal(e.target.value)}><option value="">이 칸의 수업 또는 새 수업</option>
        {cells.map((item,i)=>item.beforeId&&<option value={i} key={i}>{item.date} {item.period}교시 {labels.get(item.scopeId)}</option>)}</select></label>}
      <label>교과<select value={subject} onChange={e=>setSubject(e.target.value)}>{doc.subjects.map(t=><option value={t.id} key={t.id}>{t.label}</option>)}</select></label>
      <label>주 담당<select value={teacher} onChange={e=>setTeacher(e.target.value)}>{doc.teachers.map(t=><option value={t.id} key={t.id}>{t.label}</option>)}</select></label>
      <label>공간<select value={room} onChange={e=>setRoom(e.target.value)}><option value="">기본 교실</option>{doc.rooms.map(id=><option key={id} value={id}>{doc.roomLabels?.[id]??id}</option>)}</select></label>
      <details><summary>추가 참여 교원 {people.length}명</summary>
        {people.map((person,i)=><fieldset key={i}><label>교원<select value={person.teacherId} onChange={e=>setPeople(list=>list.map((p,n)=>n===i?{...p,teacherId:e.target.value}:p))}>{doc.teachers.map(t=><option value={t.id} key={t.id}>{t.label}</option>)}</select></label>
          <label>역할<select value={person.role} onChange={e=>setPeople(list=>list.map((p,n)=>n===i?{...p,role:e.target.value as typeof p.role}:p))}><option value="co">공동 담당</option><option value="collaborator">협력</option><option value="support">지원</option></select></label>
          <label>인정 시수<input type="number" min={0} max={1} step={.05} value={person.credit} onChange={e=>setPeople(list=>list.map((p,n)=>n===i?{...p,credit:Number(e.target.value)}:p))}/></label>
          <label><input type="checkbox" checked={person.occupies} onChange={e=>setPeople(list=>list.map((p,n)=>n===i?{...p,occupies:e.target.checked}:p))}/>교시 점유</label>
          <label><input type="checkbox" checked={person.absence==="replace"} onChange={e=>setPeople(list=>list.map((p,n)=>n===i?{...p,absence:e.target.checked?"replace":"continue"}:p))}/>부재 시 보결 필요</label>
          <Button type="button" size="xs" variant="ghost" onClick={()=>setPeople(list=>list.filter((_,n)=>n!==i))}>참여 해제</Button></fieldset>)}
        <Button type="button" size="xs" variant="outline" onClick={()=>{const next=doc.teachers.find(t=>t.id!==teacher&&!people.some(p=>p.teacherId===t.id));if(next)setPeople([...people,{teacherId:next.id,role:"co",occupies:true,credit:1,absence:"replace"}]);}}>참여 교원 추가</Button></details>
    </>}
    <Button type="button" size="sm" variant="outline" onClick={()=>{const cell=makeCell();if(cells.some(other=>other.date===date&&other.period===period&&other.scope===scope&&other.scopeId===scopeId)){setMessage("이미 목록에 담은 칸입니다.");return;}setCells([...cells,cell]);setMessage("");}}>연결할 칸 목록에 추가</Button>
    {!!cells.length&&<><small>목록에 담은 칸을 한 번에 적용합니다.</small><ul>{cells.map((item,i)=><li key={i}>{item.date} {item.period}교시 {labels.get(item.scopeId)} · {item.replacement?"배정":"취소"}</li>)}</ul><Button type="button" variant="ghost" size="xs" onClick={()=>{setCells(cells.slice(0,-1));setInherit("");}}>마지막 칸 빼기</Button></>}
    {message&&<p role="alert">{message}</p>}<Button type="button" size="sm" onClick={review}>변경을 임시 조정안에 담기</Button>
    <Button type="button" size="sm" variant="outline" onClick={onClose}>닫기</Button>
  </section>;
}
