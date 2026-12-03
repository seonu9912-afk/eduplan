"use client";

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readTeachingDocumentHeader } from "@/app/teaching-actions";
import { defaultTeachingHeader, headerValuesSchema, visibleTeachingHeader, type TeachingHeaderLayout, type TeachingHeaderValues } from "@/lib/teaching-document-metadata";
import type { Context, Row } from "@/lib/models";

export function TeachingDocumentHeader({context:c,course,editable,blocked,pending,onEditing,onSave,compact=false,load=readTeachingDocumentHeader}:{
  context:Context;course:Row<"teaching_courses">;editable:boolean;blocked:boolean;pending:boolean;compact?:boolean;
  onEditing:(value:boolean)=>void;onSave:(values:TeachingHeaderValues,done:()=>void)=>void;load?:typeof readTeachingDocumentHeader;
}){
  const [editing,setEditing]=useState(false);
  const [inputs,setInputs]=useState<TeachingHeaderValues>({});
  const [notice,setNotice]=useState("");
  const [loaded,setLoaded]=useState<{key:string;data?:{layout:TeachingHeaderLayout;values:TeachingHeaderValues}}>({key:""});
  const key=course.id+":"+course.version;
  useEffect(()=>{
    let live=true;
    load(course.id).then(r=>{
      if(live)setLoaded({key,data:r.ok?r.data:undefined});
    }).catch(()=>{if(live)setLoaded({key});});
    return()=>{live=false;};
  },[course.id,key,load]);
  const header=loaded.key===key?loaded.data:undefined;
  const hours=course.expected_hours??course.manual_hours;
  const defaults={school:c.workspace.name,grade:course.grade+"학년",subject:course.subject_name,
    hours:hours===null?"":String(hours),teachers:course.teacher_name};
  const fields=visibleTeachingHeader(header?.layout??defaultTeachingHeader(),header?.values??{},defaults);
  const close=()=>{setEditing(false);setInputs({});setNotice("");onEditing(false);};

  return <section className="teaching-document-header" data-compact-header data-inline-header={compact&&!editing?"":undefined} aria-label="문서 기본 정보">
    <h2 className={compact&&!editing?"sr-only":undefined}>{c.year?.year}학년도 {course.semester===0?"연간":course.semester+"학기"} 교수학습 및 평가계획</h2>
    <form onSubmit={event=>{
      event.preventDefault();
      if(!editing||blocked||pending||!header)return;
      const parsed=headerValuesSchema.safeParse(inputs);
      if(!parsed.success){setNotice(parsed.error.issues[0]?.message??"기본 정보를 확인하세요.");return;}
      onSave(parsed.data,close);
    }}>
      {!editing?<dl className="teaching-document-summary">{fields.map(field=><div key={field.id}><dt>{field.label}</dt><dd>{field.value?(field.id==="hours"?field.value+"시간":field.value):"미입력"}</dd></div>)}</dl>:<div className="teaching-document-meta-scroll"><table className="teaching-document-meta"><tbody><tr>
        {fields.map(field=><HeaderCells key={field.id} field={field} editable={editing&&field.id!=="school"}
          value={inputs[field.id]??field.value} onChange={value=>{setNotice("");setInputs(prev=>({...prev,[field.id]:value}));}}/>)}
      </tr></tbody></table></div>}
      {notice&&<p role="alert">{notice}</p>}
      {!!editable&&loaded.key===key&&!header&&<p role="status" className="muted-small">저장된 기본 정보를 불러오지 못했습니다. 기본 표시만 제공됩니다.</p>}
      {editable&&header&&<div className="teaching-document-meta-actions">
        {editing?<><span>문서에 표시할 정보만 바뀌어요. 편성·공동작성 권한과 기존 계획은 그대로 유지됩니다.</span>
          <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={close}>취소</Button>
          <Button size="sm" disabled={blocked||pending||!Object.keys(inputs).length}>{pending?"저장 중…":"기본 정보 저장"}</Button>
        </>:<Button type="button" size="sm" variant="ghost" disabled={blocked||pending||fields.every(f=>f.id==="school")} aria-label="기본 정보 수정" title="기본 정보 수정" onClick={()=>{setEditing(true);onEditing(true);}}>{compact?<Pencil size={14} aria-hidden="true"/>:"기본 정보 수정"}</Button>}
      </div>}
    </form>
  </section>;
}

function HeaderCells({field,editable,value,onChange}:{
  field:{id:string;label:string;width:number};editable:boolean;value:string;onChange:(value:string)=>void;
}){
  return <><th scope="row">{field.label}</th><td style={{minWidth:field.width}}>
    {editable?<input aria-label={field.label} type={field.id==="hours"?"number":"text"} inputMode={field.id==="hours"?"decimal":undefined}
      min={field.id==="hours"?0:undefined} max={field.id==="hours"?10000:undefined} step={field.id==="hours"?"0.01":undefined}
      maxLength={200} value={value} onChange={e=>onChange(e.target.value)} placeholder="미입력"/>:value?(field.id==="hours"?value+"시간":value):"미입력"}
  </td></>;
}
