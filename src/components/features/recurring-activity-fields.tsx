"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {planningAreas as areas,academicPlanningArea,type AcademicDay} from "@/lib/academic";
import {buildRecurringRules,type RecurringRule} from "@/lib/academic-recurring";

const weekdays=[1,2,3,4,5];
const names=["","월","화","수","목","금"];
export function RecurringActivityFields({grades,days,rules,defaultDate,busy,onDirty,onSave,onDelete,onCancel}:{grades:number[];days:AcademicDay[];rules:RecurringRule[];defaultDate:string;busy:boolean;onDirty:()=>void;onSave:(rows:RecurringRule[])=>Promise<boolean>;onDelete:()=>Promise<boolean>;onCancel:()=>void}){
 const initial=rules[0];
 const eligible=days.filter(d=>rules.some(r=>r.semester===d.semester&&!r.exclude.includes(d.date)));
 const first=eligible[0]?.date??defaultDate;
 const last=eligible.at(-1)?.date??days.at(-1)?.date??defaultDate;
 const [name,setName]=useState(initial?.name??"");
 const [area,setArea]=useState<RecurringRule["area"]>(academicPlanningArea(initial?.area??"동아리"));
 const [selected,setSelected]=useState(initial?[...new Set(rules.map(r=>r.grade))]:grades);
 const [from,setFrom]=useState(first),[to,setTo]=useState(last);
 const [schedule,setSchedule]=useState<Record<number,{enabled:boolean;start:number;end:number}>>(()=>Object.fromEntries(weekdays.map(w=>{const r=rules.find(r=>r.weekday===w);return [w,{enabled:!!r||(!initial&&w===1),start:r?.start??1,end:r?.end??1}];})));
 const [exclude,setExclude]=useState(initial?.exclude.filter(d=>d>=first&&d<=last).join(", ")??"");
 const [error,setError]=useState("");
 const [saving,setSaving]=useState(false);
 const locked=busy||saving;
 return <form className="ar ar-recurring-form" onChange={onDirty} onSubmit={async e=>{
   e.preventDefault();if(locked)return;setError("");setSaving(true);
   try{
     const rows=buildRecurringRules({name,area,grades:selected,weekdays:weekdays.filter(w=>schedule[w].enabled).map(weekday=>({weekday,start:schedule[weekday].start,end:schedule[weekday].end})),from,to,exclude:exclude.split(",").map(d=>d.trim()).filter(Boolean)},days,initial?.id.startsWith("series:")?initial.id.split(":").slice(0,2).join(":"):"series:"+crypto.randomUUID());
     if(!await onSave(rows))setError("저장하지 못했습니다. 입력 내용은 유지됩니다.");
   }catch(e){setError((e as Error).message);}finally{setSaving(false);}
 }}>
  <label>활동명<input value={name} onChange={e=>setName(e.target.value)} required maxLength={100} disabled={locked}/></label>
  <div className="ar-fields"><label>시작일<input type="date" value={from} min={days[0]?.date} max={days.at(-1)?.date} required onChange={e=>setFrom(e.target.value)} disabled={locked}/></label><label>종료일<input type="date" value={to} min={from} max={days.at(-1)?.date} required onChange={e=>setTo(e.target.value)} disabled={locked}/></label>
  <label>교육과정 영역<select value={area} onChange={e=>setArea(e.target.value as RecurringRule["area"])} disabled={locked}>{areas.filter(a=>a!=="없음"&&a!=="자율").map(a=><option key={a}>{a}</option>)}</select></label></div>
  <fieldset disabled={locked}><legend>대상 학년</legend><div className="ar-tools">{grades.map(g=><label key={g}><input type="checkbox" checked={selected.includes(g)} onChange={e=>setSelected(old=>e.target.checked?[...old,g]:old.filter(x=>x!==g))}/> {g}학년</label>)}</div></fieldset>
  <fieldset disabled={locked}><legend>반복 요일 및 교시</legend><table className="ar-hours"><thead><tr><th>요일</th><th>시작 교시</th><th>종료 교시</th></tr></thead><tbody>{weekdays.map(w=><tr key={w}><td><label><input type="checkbox" checked={schedule[w].enabled} onChange={e=>setSchedule(old=>({...old,[w]:{...old[w],enabled:e.target.checked}}))}/> {names[w]}요일</label></td>{(["start","end"] as const).map(k=><td key={k}><input type="number" aria-label={names[w]+"요일 "+(k==="start"?"시작":"종료")+" 교시"} min={1} max={12} required={schedule[w].enabled} disabled={!schedule[w].enabled} value={schedule[w][k]} onChange={e=>setSchedule(old=>({...old,[w]:{...old[w],[k]:Number(e.target.value)}}))}/></td>)}</tr>)}</tbody></table></fieldset>
  <label>제외일 (쉼표 구분)<input value={exclude} onChange={e=>setExclude(e.target.value)} placeholder="YYYY-MM-DD" disabled={locked}/></label>
  <p className="ar-muted">수업일에만 반복 편성됩니다. 공휴일·방학·재량휴업일은 자동 제외됩니다.</p>
  {error&&<p role="alert">{error}</p>}
  <div className="ar-tools ar-event-savebar"><Button type="submit" disabled={locked}>{locked?"저장 중…":"정기 활동 저장"}</Button>{initial&&<Button type="button" variant="ghost" disabled={locked} onClick={async()=>{if(!(await confirmDialog("이 정기 활동 전체를 삭제할까요?")))return;setSaving(true);try{if(!await onDelete())setError("삭제하지 못했습니다.");}finally{setSaving(false);}}}>정기 활동 삭제</Button>}<Button type="button" variant="ghost" disabled={locked} onClick={onCancel}>취소</Button></div>
 </form>;
}
