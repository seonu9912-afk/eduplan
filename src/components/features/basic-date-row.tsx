"use client";
import { useEffect, useRef, useState, type RefObject, type ReactNode } from "react";
import { PropertyRow } from "@/components/ui/workspace-content";
import { shortSchoolDate, parseSchoolDate, type BasicScheduleKey } from "@/lib/basic-school-schedule";

type SaveResult={ok:boolean;error?:string};
export type BasicDatePickerRef=RefObject<((date:string)=>void)|null>;
export function BasicDateRow({field,label,icon,value,year,disabled,onSave,picker}:{field:BasicScheduleKey;label:string;icon:ReactNode;value:string[];year:number;disabled:boolean;onSave:(field:BasicScheduleKey,values:string[])=>Promise<SaveResult>;picker:BasicDatePickerRef}) {
  const savedKey=value.map(shortSchoolDate).join("|");
  const [draft,setDraft]=useState(()=>savedKey.split("|"));
  const [error,setError]=useState("");
  const draftRef=useRef(draft);
  const ownSave=useRef(false);
  const inputs=useRef<(HTMLInputElement|null)[]>([]);
  useEffect(()=>{
    // External refresh must not wipe a focused or unsaved input.
    if(!ownSave.current&&!inputs.current.some(node=>node===document.activeElement)){
      const next=savedKey.split("|");draftRef.current=next;setDraft(next);setError("");
    }
  },[savedKey,year]);
  const change=(next:string[])=>{draftRef.current=next;setDraft(next);setError("");};
  async function save(values:string[]){
    if(disabled||ownSave.current)return;
    const empty=values.every(v=>!v.trim());
    const parsed=values.map(v=>parseSchoolDate(v,year));
    if(empty&&field==="winter"){
      if(savedKey.split("|").every(v=>!v))return;
    }else if(parsed.some(v=>!v)||parsed.length===2&&parsed[0]!>parsed[1]!){
      if(empty&&savedKey.split("|").every(v=>!v))return;
      setError("날짜 또는 기간을 확인해 주세요.");return;
    }
    const normalized=parsed.map(v=>shortSchoolDate(v??""));
    if(normalized.join("|")===savedKey){change(normalized);return;}
    ownSave.current=true;
    try{
      const result=await onSave(field,values);
      if(result.ok){if(draftRef.current.join("|")===values.join("|"))change(normalized);}else setError(result.error??"저장하지 못했습니다. 다시 입력을 확정해 주세요.");
    }finally{ownSave.current=false;}
  }
  return <div onBlur={event=>{
    if(event.currentTarget.contains(event.relatedTarget as Node|null))return;
    picker.current=null;
    void save(draftRef.current);
  }}>
    <PropertyRow label={label} icon={icon}>
      {draft.map((v,index)=><span key={index} style={{display:"contents"}}>
        {index>0&&<span aria-hidden="true">~</span>}
        <input ref={node=>{inputs.current[index]=node;}} data-slot="compact-date-input"
          aria-label={label+(draft.length===2?(index===0?" 시작일":" 종료일"):"")}
          type="text" inputMode="text" autoComplete="off" placeholder="MM.DD" value={v}
          disabled={disabled} aria-invalid={!!error} maxLength={10}
          onFocus={()=>{picker.current=iso=>{
            const next=draftRef.current.map((old,i)=>i===index?shortSchoolDate(iso):old);
            change(next);
            if(index===0&&next.length===2){inputs.current[1]?.focus();}else void save(next);
          };}}
          onChange={event=>change(draftRef.current.map((old,i)=>i===index?event.target.value:old))}
          onKeyDown={event=>{
            if(event.key==="Enter"){event.preventDefault();if(index===0&&draft.length===2)inputs.current[1]?.focus();else event.currentTarget.blur();}
            if(event.key==="Escape"){event.preventDefault();change(savedKey.split("|"));event.currentTarget.blur();}
          }}/>
      </span>)}
    </PropertyRow>
    {error&&<div role="alert" className="ep-sidebar-field-error">{error}</div>}
  </div>;
}
