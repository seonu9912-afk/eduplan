"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {assessmentWeekOptions,addAssessmentWeeks} from "@/lib/assessment-week-linkage";
import {learningPhases} from "@/lib/teaching-authoring";
import type {AssessmentItem,TeachingUnit} from "@/lib/teaching";
import type {LinkedCalendar} from "@/lib/teaching-calendar-context";
import "./assessment-week-linkage.css";
type Phase=NonNullable<TeachingUnit["assessment_links"]>[number]["phase"];
export function AssessmentWeekLinkage({item,units,calendar,editable,onChange}:{item:AssessmentItem;units:TeachingUnit[];calendar:LinkedCalendar;editable:boolean;onChange:(units:TeachingUnit[])=>void}){
 const [phase,setPhase]=useState<Phase>("실시");
 const [stageId,setStageId]=useState("");
 const [selected,setSelected]=useState<string[]>([]);
 const stage=item.stages?.some(s=>s.id===stageId)?stageId:null;
 const rows=assessmentWeekOptions(calendar.weeks,units,item,phase,stage);
 const chosen=rows.filter(r=>r.eligible&&selected.includes(r.week.anchor));
 const newCount=chosen.filter(r=>!r.unit).length;
 const exceeds=units.length+newCount>500;
 return <section className="assessment-week-linkage" aria-label="주차별 평가 배치"><h4>학사일정에서 평가 주차 선택</h4>
 <p className="muted-small">수업일이 있는 해당 학기 주차에 연결합니다. 빈 주차는 연결만 있는 수업 계획을 생성하며, 단원명·성취기준·수업방법은 직접 작성합니다. 실제 수업 가능 시수와 평가 날짜는 별도로 확인하세요.</p>
 {calendar.issue&&<p role="status">{calendar.issue}</p>}
 <p>평가 시기: {item.start?[item.start,item.end].filter(Boolean).join(" ~ "):item.period||"미설정"}</p>
 {editable&&<div className="report-field-grid"><label>수업 역할<select value={phase} onChange={e=>{setPhase(e.target.value as Phase);setSelected([]);}}>{learningPhases.map(p=><option key={p}>{p}</option>)}</select></label><label>진행 단계<select value={stage??""} onChange={e=>{setStageId(e.target.value);setSelected([]);}}><option value="">과제 전체</option>{item.stages?.map(s=><option key={s.id} value={s.id}>{s.title||"단계명 미입력"}</option>)}</select></label></div>}
 <div className="assessment-week-options">{rows.map(r=><label key={r.week.anchor} className="assessment-week-option"><input type="checkbox" disabled={!editable||!r.eligible} checked={r.already||r.eligible&&selected.includes(r.week.anchor)} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,r.week.anchor])]:prev.filter(id=>id!==r.week.anchor))}/><span><strong>{r.week.period} · {r.week.day}</strong><small>{r.unit?.title||"단원명 미입력"} · {r.dateHint}{r.conflict?" · 기존 수업 범위 확인 필요":r.already?" · 연결됨":r.full?" · 연결 상한 도달":""}</small>{r.week.calendarNotes.length>0&&<small>{r.week.calendarNotes.join(" / ")}</small>}</span></label>)}</div>
 {editable&&<div className="teaching-actions"><Button type="button" size="sm" variant="outline" disabled={!item.start||!rows.some(r=>r.eligible&&r.dateHint==="평가 기간 겹침")} onClick={()=>setSelected(rows.filter(r=>r.eligible&&r.dateHint==="평가 기간 겹침").map(r=>r.week.anchor))}>평가 날짜와 겹치는 주차 선택</Button><Button type="button" size="sm" disabled={!chosen.length||exceeds} onClick={()=>{if(window.confirm(chosen.length+"개 주차에 "+phase+" 연결을 추가할까요? 기존 수업 내용은 유지됩니다.")){onChange(addAssessmentWeeks(units,calendar.weeks,item,phase,stage,chosen.map(r=>r.week.anchor)));setSelected([]);}}}>{chosen.length}개 주차 연결</Button></div>}
 {exceeds&&<p role="alert">수업 계획은 최대 500개입니다.</p>}
 </section>;
}
