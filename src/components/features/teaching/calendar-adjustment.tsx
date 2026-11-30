"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {calendarAdjustmentRows,calendarAdjustmentTargets,adjustCalendarUnit} from "@/lib/teaching-calendar-adjustment";
import type {TeachingWeek} from "@/lib/teaching-calendar-grid";
import type {TeachingUnit} from "@/lib/teaching";
import type {AssessmentChoice} from "@/lib/teaching-authoring";
type Term={number:number;start_date:string;end_date:string};
const labels={range:"날짜·여러 주차 범위 확인",displaced:"현재 수업 주차 없음",conflict:"기존 계획 중복·겹침",changed:"날짜 범위 변경",aligned:"일치"};
export function CalendarAdjustment({weeks,units,terms,choices,courseSemester,editable,issue,onChange}:{weeks:TeachingWeek[];units:TeachingUnit[];terms:Term[];choices:AssessmentChoice[];courseSemester:number;editable:boolean;issue:string|null;onChange:(units:TeachingUnit[])=>void}){
 const [selected,setSelected]=useState<Record<string,string>>({});
 const rows=calendarAdjustmentRows(weeks,units).filter(r=>r.state!=="aligned");
 if(!units.length || (!rows.length && !issue))return null;
 return <Disclosure compact className="calendar-adjustment no-print" label={"학사일정 변경 대응 · "+rows.length+"건 확인"}>
 <p className="muted-small">저장된 수업 날짜와 현재 학사일정을 비교합니다. 이전 학사일정 전체를 복원하는 기능이 아닙니다. 기존 수업 내용과 평가과제는 자동으로 이동하지 않습니다.</p>
 {issue&&<p role="status">{issue} · 주차 조정은 학사일정 확인 후 진행하세요.</p>}
 {!rows.length&&<p>저장된 수업 날짜 범위가 현재 주차와 일치합니다. 학사일정 비고와 수업 가능 차시는 별도로 확인하세요.</p>}
 {rows.map(({unit,week,state})=>{
 const targets=issue?[]:calendarAdjustmentTargets(weeks,units,unit.id,terms,choices,courseSemester);
 const target=targets.find(w=>w.anchor===selected[unit.id]);
 return <article key={unit.id} className="calendar-adjustment-row"><strong>{unit.title||"단원명 미입력"} · {labels[state as keyof typeof labels]}</strong>
 <p>저장된 날짜: {unit.start||"미입력"}{unit.end&&unit.end!==unit.start?" ~ "+unit.end:""}</p>
 <p>현재 같은 주차: {week?week.start+" ~ "+week.end:"없음"}</p>
 {unit.assessment_links?.length? <small>평가과제 연결 {unit.assessment_links.length}건 · 평가계획 자체의 실시일은 변경하지 않습니다.</small>:null}
 {editable&&targets.length>0&&<><label>조정할 주차<select value={target?.anchor??""} onChange={e=>setSelected(old=>({...old,[unit.id]:e.target.value}))}><option value="">선택</option>{targets.map(w=><option key={w.anchor} value={w.anchor}>{w.period} · {w.start} ~ {w.end}</option>)}</select></label><Button type="button" size="sm" variant="outline" disabled={!target} onClick={()=>{if(target&&window.confirm("저장 날짜를 "+target.start+" ~ "+target.end+"으로 조정할까요? 단원·시수·평가과제 연결은 유지되며 평가 날짜 자체는 변경하지 않습니다.")){onChange(adjustCalendarUnit(weeks,units,unit.id,target.anchor,terms,choices,courseSemester));setSelected(old=>({...old,[unit.id]:""}));}}}>날짜 조정</Button></>}
 {editable&&!targets.length&&<small>자동 조정 대상 없음 · 겹치는 기존 계획, 학기·평가 연결 또는 수업 범위를 직접 확인하세요.</small>}
 </article>;
 })}
 </Disclosure>;
}
