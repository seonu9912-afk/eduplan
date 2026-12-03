"use client";

import {useState} from "react";
import {Button} from "@/components/ui/button";
import {assessmentMonthRangeText,exactAssessmentMonthRange} from "@/lib/assessment-plan-timing";

const months=Array.from({length:12},(_,i)=>i+1);
export function AssessmentPeriodField({label,value,editable,onChange}:{
  label:string;value:string;editable:boolean;onChange:(value:string)=>void;
}){
  const [open,setOpen]=useState(false);
  const [first,setFirst]=useState("");
  const [last,setLast]=useState("");
  const proposal=first?assessmentMonthRangeText({first:Number(first),last:last?Number(last):null}):null;
  return <div className="assessment-period-field">
    <label>평가 예정 시기
      <input aria-label={label} value={value} maxLength={100} disabled={!editable}
        placeholder="예: 9월, 9~10월, 학기 중, 수시" onChange={e=>onChange(e.target.value)}/>
    </label>
    {editable&&<Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={()=>{
      if(!open){
        const range=exactAssessmentMonthRange(value);
        setFirst(range?String(range.first):"");
        setLast(range?.last?String(range.last):"");
      }
      setOpen(v=>!v);
    }}>월 선택</Button>}
    {editable&&open&&<fieldset className="assessment-period-months">
      <legend>월 또는 월 범위</legend>
      <label>시작 월<select aria-label="평가 시작 월" value={first} onChange={e=>setFirst(e.target.value)}>
        <option value="">선택</option>{months.map(month=><option key={month} value={month}>{month}월</option>)}
      </select></label>
      <label>종료 월 (선택)<select aria-label="평가 종료 월" value={last} onChange={e=>setLast(e.target.value)}>
        <option value="">한 달만</option>{months.map(month=><option key={month} value={month}>{month}월</option>)}
      </select></label>
      <Button type="button" size="sm" disabled={!proposal} onClick={()=>{if(proposal){onChange(proposal);setOpen(false);}}}>
        {proposal?proposal+" 입력":"월 선택 적용"}
      </Button>
      <small>월 선택은 예정 시기만 바꿔요. 저장된 날짜는 건드리지 않아요.</small>
    </fieldset>}
  </div>;
}
