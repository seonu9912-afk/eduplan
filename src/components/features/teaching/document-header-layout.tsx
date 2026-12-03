"use client";

import { Button } from "@/components/ui/button";
import { defaultTeachingHeader, type TeachingHeaderLayout } from "@/lib/teaching-document-metadata";

export function DocumentHeaderLayoutEditor({fields,onChange,disabled}:{
  fields:TeachingHeaderLayout;onChange:(fields:TeachingHeaderLayout)=>void;disabled:boolean;
}){
  const update=(index:number,patch:Partial<TeachingHeaderLayout[number]>)=>{
    onChange(fields.map((field,i)=>i===index?{...field,...patch}:field));
  };
  const move=(index:number,offset:number)=>{
    const next=[...fields];
    [next[index],next[index+offset]]=[next[index+offset],next[index]];
    onChange(next);
  };
  const availableDefault=defaultTeachingHeader().find(field=>!fields.some(f=>f.id===field.id));
  return <fieldset disabled={disabled} className="template-editor">
    <legend>문서 기본 정보 항목</legend>
    <p className="muted-small">학교 문서의 한 줄 기본 정보 구성입니다. 배부 당시 양식은 유지됩니다.</p>
    <ol>
      {fields.map((field,index)=><li key={field.id} className="dt-toolbar">
        <label>항목명 <input value={field.label} maxLength={30} required onChange={e=>update(index,{label:e.target.value})}/></label>
        <label>너비 <input type="number" min={64} max={480} step={1} value={field.width}
          onChange={e=>{const width=e.target.valueAsNumber;if(Number.isInteger(width))update(index,{width});}}
          aria-label={(field.label||"항목")+" 너비(px)"}/></label>
        <Button type="button" size="sm" variant="ghost" disabled={index===0} aria-label={(field.label||"항목")+" 앞으로"} onClick={()=>move(index,-1)}>←</Button>
        <Button type="button" size="sm" variant="ghost" disabled={index===fields.length-1} aria-label={(field.label||"항목")+" 뒤로"} onClick={()=>move(index,1)}>→</Button>
        <Button type="button" size="sm" variant="ghost" disabled={fields.length===1} onClick={()=>onChange(fields.filter((_,i)=>i!==index))}>항목 제거</Button>
      </li>)}
    </ol>
    <div className="dt-toolbar">
      <Button type="button" size="sm" variant="outline" disabled={fields.length>=20}
        onClick={()=>onChange([...fields,{id:crypto.randomUUID(),label:"새 항목",width:145}])}>항목 추가</Button>
      {availableDefault&&<Button type="button" size="sm" variant="outline" disabled={fields.length>=20}
        onClick={()=>onChange([...fields,availableDefault])}>{availableDefault.label} 복원</Button>}
      <Button type="button" size="sm" variant="ghost" onClick={()=>onChange(defaultTeachingHeader())}>기본 항목으로 되돌리기</Button>
    </div>
  </fieldset>;
}
