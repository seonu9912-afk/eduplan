"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { PropertyRow } from "@/components/ui/workspace-content";
import { shortSchoolDate, parseSchoolDate, type BasicScheduleKey } from "@/lib/basic-school-schedule";

export type BasicDatePicker=(date:string)=>void;
export function BasicDateRow({field,label,icon,value,savedValue,year,disabled,error,onChange,onPickerChange}:{field:BasicScheduleKey;label:string;icon:ReactNode;value:string[];savedValue:string[];year:number;disabled:boolean;error?:string;onChange:(field:BasicScheduleKey,values:string[])=>void;onPickerChange:(picker:BasicDatePicker|null)=>void}) {
  const inputs=useRef<(HTMLInputElement|null)[]>([]);
  const latest=useRef(value);
  useLayoutEffect(()=>{latest.current=value;},[value]);
  const change=(next:string[])=>{latest.current=next;onChange(field,next);};
  const normalize=(index:number)=>{
    const date=parseSchoolDate(latest.current[index],year);
    if(date)change(latest.current.map((old,i)=>i===index?shortSchoolDate(date):old));
  };
  return <div onBlur={event=>{
    if(event.currentTarget.contains(event.relatedTarget as Node|null))return;
    onPickerChange(null);
  }}>
    <PropertyRow label={label} icon={icon}>
      {value.map((v,index)=><span key={index} style={{display:"contents"}}>
        {index>0&&<span aria-hidden="true">~</span>}
        <span className="ar-date-with-weekday"><input ref={node=>{inputs.current[index]=node;}} data-slot="compact-date-input"
          aria-label={label+(value.length===2?(index===0?" 시작일":" 종료일"):"")}
          type="text" inputMode="text" autoComplete="off" placeholder="MM.DD" value={v}
          disabled={disabled} aria-invalid={!!error} maxLength={10}
          onFocus={()=>{onPickerChange(iso=>{
            change(latest.current.map((old,i)=>i===index?shortSchoolDate(iso):old));
            if(index===0&&value.length===2)inputs.current[1]?.focus();
          });}}
          onBlur={()=>normalize(index)}
          onChange={event=>change(latest.current.map((old,i)=>i===index?event.target.value:old))}
          onKeyDown={event=>{
            if(event.key==="Enter"){event.preventDefault();if(index===0&&value.length===2)inputs.current[1]?.focus();else event.currentTarget.blur();}
            if(event.key==="Escape"){event.preventDefault();change(savedValue);event.currentTarget.blur();}
          }}/>{parseSchoolDate(v,year)&&<span className="ar-date-weekday" aria-hidden="true">({"일월화수목금토"[new Date(parseSchoolDate(v,year)+"T12:00:00Z").getUTCDay()]})</span>}</span>
      </span>)}
    </PropertyRow>
    {error&&<div role="alert" className="ep-sidebar-field-error">{error}</div>}
  </div>;
}
