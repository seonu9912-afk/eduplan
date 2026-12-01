"use client";
import {useState} from "react";
import { Button } from "@/components/ui/button";
import { addDays } from "@/lib/domain";
import { seoulClock } from "@/lib/school-operations";
import { operationalTimetableAt } from "@/lib/timetable-operations";
import { previewAdjustments, type AdjustmentPreview } from "@/lib/timetable-swap-candidates";
import type {Context} from "@/lib/models";
export function BatchLessonAdjustment({context:c,initialDate}:{context:Context;initialDate?:string}){
 const today=seoulClock(new Date()).date,year=c.year?.year??Number(today.slice(0,4)),min=year+"-03-01",max=addDays((year+1)+"-03-01",-1);
 const initial=initialDate&&initialDate>=min&&initialDate<=max?initialDate:today>=min&&today<=max?today:min;
 const [from,setFrom]=useState(initial),[to,setTo]=useState(initial),[selected,setSelected]=useState<string[]>([]),[periods,setPeriods]=useState(Array.from({length:12},(_,i)=>i+1)),[range,setRange]=useState(7),[search,setSearch]=useState(""),[result,setResult]=useState<AdjustmentPreview|null>(null),[error,setError]=useState("");
 const versions=c.operations?.effectiveTimetables??[];
 const effective=operationalTimetableAt(c,versions,from);
 const teachers=effective?.document.teachers??[];
 const teacherName=(id:string)=>teachers.find(x=>x.id===id)?.label??"교원 미지정";
 const reset=()=>{setResult(null);setError("");};
 const valid=from>=min&&to<=max&&from<=to&&to<=addDays(from,6)&&selected.length>0&&periods.length>0;
 function generate(){
   reset();
   try{
     if(!valid||!effective?.ready)throw Error("부재 기간(최대 7일), 교원, 교시와 확정 시간표를 확인하세요.");
     if(selected.some(id=>!teachers.some(t=>t.id===id)))throw Error("해당 기간에 등록된 교원을 다시 선택하세요.");
     const dates=Array.from({length:7},(_,i)=>addDays(from,i)).filter(d=>d<=to);
     const compatible=(d:string)=>{const x=operationalTimetableAt(c,versions,d);return !!x?.ready&&x.version.id===effective.version.id&&x.calendarId===effective.calendarId;};
     if(dates.some(d=>!compatible(d)))throw Error("부재 기간에 서로 다른 확정 시간표 또는 학사일정이 적용됩니다. 기간을 나눠 분석하세요.");
     const searchDates=Array.from({length:7+range},(_,i)=>addDays(from,i)).filter(d=>d<=addDays(to,range)&&d<=max&&d>=today&&compatible(d));
     setResult(previewAdjustments(effective.context,effective.document,dates,selected.map(teacherId=>({teacherId,from,to,periods})),searchDates));
   }catch(e){setError(e instanceof Error?e.message:"조정안을 생성하지 못했습니다.");}
 }
 const solved=result?.adjustments.filter(x=>x.target).length??0;
 return <section className="tt-batch-adjustment">
  <div><h3>교원 부재 일괄 조정</h3><p className="tt-caption">복수 교원·교시를 선택하면 같은 학급의 직접 교환 조정안을 탐색합니다. 현재는 검토용이며 시간표를 변경하지 않습니다.</p></div>
  <div className="tt-auto-hours-dates"><label>부재 시작일<input type="date" min={min} max={max} value={from} onChange={e=>{setFrom(e.target.value);if(e.target.value>to)setTo(e.target.value);reset();}}/></label><label>부재 종료일<input type="date" min={from||min} max={max} value={to} onChange={e=>{setTo(e.target.value);reset();}}/></label></div>
  <label>수업 불가 교시</label><div className="tt-batch-periods">{Array.from({length:12},(_,i)=>i+1).map(p=><button key={p} type="button" aria-pressed={periods.includes(p)} onClick={()=>{setPeriods(old=>old.includes(p)?old.filter(x=>x!==p):[...old,p]);reset();}}>{p}</button>)}</div>
  <div className="tt-batch-teachers"><strong>대상 교원 · {selected.length}명</strong><input aria-label="교원 검색" placeholder="교원 검색" value={search} onChange={e=>setSearch(e.target.value)}/><div>{teachers.filter(t=>t.label.includes(search)).map(t=><label key={t.id}><input type="checkbox" checked={selected.includes(t.id)} onChange={e=>{setSelected(old=>e.target.checked?[...old,t.id]:old.filter(id=>id!==t.id));reset();}}/>{t.label}</label>)}</div></div>
  <label>교환 탐색 범위<select value={range} onChange={e=>{setRange(Number(e.target.value));reset();}}><option value={0}>부재 기간 내</option><option value={7}>부재 종료 후 7일까지</option><option value={14}>부재 종료 후 14일까지</option></select></label>
  <Button disabled={!valid||!effective?.ready} onClick={generate}>조정안 탐색</Button>
  {!effective?.ready&&<p className="tt-caption">선택한 날짜에 확정 시간표가 없습니다.</p>}
  {error&&<p role="alert" className="tt-server-error">{error}</p>}
  {result&&<section className="tt-ledger-section"><h3>조정안 · {solved}/{result.adjustments.length}수업 해결</h3><p className="tt-caption">직접 교환 가능 {solved}건 · 미해결 {result.adjustments.length-solved}건. {result.limited?"제한된 탐색 결과이며 더 나은 조합이 있을 수 있습니다.":""} 이미 변경된 수업, 합반·연쇄 교환과 보결 추천은 포함하지 않습니다.</p><div className="tt-swap-candidates">{result.adjustments.map(({source,target})=><div className="tt-batch-result" key={source.date+":"+source.id}><b>{source.date} · {source.period}교시 · {source.classes}</b><small>{source.subject} · {teacherName(source.teacherId)}</small>{target?<span>↔ {target.date} · {target.period}교시 · {target.lesson.subject} · {teacherName(target.lesson.teacherId)}</span>:<span className="tt-caption">직접 교환 미해결 · 보결 또는 추가 조정 검토</span>}</div>)}</div><p className="tt-caption">검토 전용 조정안입니다. 실제 반영은 수업 변경에서 진행하세요. 일괄 저장·복원은 아직 지원하지 않습니다.</p></section>}
 </section>;
}
