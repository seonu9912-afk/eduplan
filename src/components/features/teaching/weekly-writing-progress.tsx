"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import type {weeklyWritingProgress,ProgressField} from "@/lib/weekly-writing-progress";
type Summary=ReturnType<typeof weeklyWritingProgress>;
type Filter="all"|"empty"|"partial"|"review"|"filled"|ProgressField;
const labels={empty:"미입력",partial:"일부 입력",review:"확인 필요",filled:"항목 입력 완료"};
export function WeeklyWritingProgress({summary,onJump}:{summary:Summary;onJump:(anchor:string)=>void}){
 const [filter,setFilter]=useState<Filter>("all");
 const field=summary.fields.find(f=>f.key===filter);
 const rows=summary.rows.filter(r=>filter==="all"||r.state===filter||!!field&&r.missing.includes(field.key));
 const percent=summary.totalFields?Math.round(summary.writtenFields/summary.totalFields*100):null;
 return <Disclosure compact className="weekly-writing-progress no-print" label={<span className="teaching-week-progress-summary"><span>항목 입력 완료 <strong>{summary.filled}/{summary.rows.length}주</strong></span>{summary.rows.length>0&&<progress aria-label="항목 입력 완료 주차" value={summary.filled} max={summary.rows.length}/>}</span>}>
  <p className="muted-small">학교 공통 작성 양식의 표시 항목(단원명·성취기준 포함)을 기준으로 입력 여부를 확인합니다. 차시·비고·날짜·평가과제 연결은 집계하지 않습니다. 평가의 타당성이나 공식 확정 여부를 뜻하지 않습니다.</p>
  <div className="weekly-writing-counts">{(["filled","partial","empty","review"] as const).map(k=><button type="button" key={k} aria-pressed={filter===k} onClick={()=>setFilter(filter===k?"all":k)}><span>{labels[k]}</span><strong>{summary[k]}주</strong></button>)}</div>
  <p className="muted-small">일반 주차 입력 항목 {summary.writtenFields}/{summary.totalFields}개{percent===null?"":" · "+percent+"%"} · 주차에 연결되지 않은 기존 계획 {summary.unattached.length}건</p>
  {summary.totalFields>0&&<progress aria-label="일반 주차 입력 항목 비율" value={summary.writtenFields} max={summary.totalFields}/>}
  <div className="weekly-writing-filters"><label>누락 항목별 조회<select value={filter} onChange={e=>setFilter(e.target.value as Filter)}><option value="all">전체 주차</option>{(["filled","partial","empty","review"] as const).map(k=><option key={k} value={k}>{labels[k]} ({summary[k]}주)</option>)}{summary.byField.map(f=><option key={f.key} value={f.key}>{f.label} 미입력 ({f.missing}주)</option>)}</select></label></div>
  <div className="weekly-writing-rows">{rows.map(r=><div key={r.week.anchor} className="weekly-writing-row"><div><strong>{r.week.period} · {r.week.day}</strong><small>{r.unit?.title||"단원명 미입력"} · {labels[r.state as keyof typeof labels]}</small>{r.conflict&&<small>중복 또는 여러 주차에 걸친 계획 확인</small>}{r.changed&&<small>저장 날짜와 현재 학사일정 범위 확인</small>}{r.activity&&<small>수업 외 활동·성찰 행 확인</small>}{r.unresolved.length>0&&<small>성취기준 원본 확인 필요 {r.unresolved.length}개</small>}{r.missing.length>0&&<small>미입력: {summary.fields.filter(f=>r.missing.includes(f.key)).map(f=>f.label).join(" · ")}</small>}</div><Button type="button" size="sm" variant="outline" onClick={()=>onJump(r.week.anchor)}>이동</Button></div>)}</div>
  {!rows.length&&<p className="muted-small">선택한 조건에 해당하는 주차가 없습니다.</p>}
 </Disclosure>;
}
