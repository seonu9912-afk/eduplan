"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { readTeachingDocumentHeader } from "@/app/teaching-actions";
import { defaultTeachingHeader, headerValuesSchema, visibleTeachingHeader, type TeachingHeaderLayout, type TeachingHeaderValues } from "@/lib/teaching-document-metadata";
import type { Context, Row } from "@/lib/models";

export function TeachingDocumentHeader({context:c,course,editable,blocked,pending,onEditing,onSave,onManageEditors,compact=false,load=readTeachingDocumentHeader}:{
  context:Context;course:Row<"teaching_courses">;editable:boolean;blocked:boolean;pending:boolean;compact?:boolean;
  onManageEditors?:(ids?:string[])=>void;onEditing:(value:boolean)=>void;onSave:(values:TeachingHeaderValues,done:()=>void)=>void;load?:typeof readTeachingDocumentHeader;
}){
  const [editing,setEditing]=useState(false);
  const [inputs,setInputs]=useState<TeachingHeaderValues>({});
  const [notice,setNotice]=useState("");
  const [fieldId,setFieldId]=useState<string|null>(null),[candidate,setCandidate]=useState(""),[grant,setGrant]=useState(false),[grantIds,setGrantIds]=useState<string[]>([]);
  const [loaded,setLoaded]=useState<{key:string;data?:{layout:TeachingHeaderLayout;values:TeachingHeaderValues}}>({key:""});
  const key=course.id+":"+course.version;
  useEffect(()=>{
    let live=true;
    load(course.id).then(r=>{
      if(live)setLoaded({key,data:r.ok?r.data:undefined});
    }).catch(()=>{if(live)setLoaded({key});});
    return()=>{live=false;};
  },[course.id,key,load]);
  useEffect(()=>()=>{onEditing(false);},[onEditing]);
  const header=loaded.key===key?loaded.data:undefined;
  const hours=course.expected_hours??course.manual_hours;
  const defaults={school:c.workspace.name,grade:course.grade+"학년",subject:course.subject_name,
    hours:hours===null?"":String(hours),teachers:course.teacher_name};
  const baseLayout=defaultTeachingHeader();
  const fields=visibleTeachingHeader(header?.layout??baseLayout,header?.values??{},defaults);
  const close=()=>{setEditing(false);setInputs({});setNotice("");setFieldId(null);setCandidate("");setGrant(false);setGrantIds([]);onEditing(false);};

  if(compact){
    // The workspace and document titles already show these defaults. Keep school-specific labels and overrides.
    const summary=fields.filter(field=>{
      if(field.id!=="school"&&field.id!=="grade"&&field.id!=="subject")return true;
      return field.value!==defaults[field.id]||field.label!==baseLayout.find(base=>base.id===field.id)?.label;
    });
    const selected=fields.find(f=>f.id===fieldId);
    const start=(id:string)=>{if(!editable||blocked||pending||!header)return;setFieldId(id);setInputs({});setCandidate("");setGrant(false);setGrantIds([]);setNotice("");setEditing(true);onEditing(true);};
    const names=(value:string)=>value.split(/[,、，\\n]/).map(n=>n.trim()).filter(Boolean);
    const current=selected?(inputs[selected.id]??selected.value):"";
    const apply=()=>{
      if(!selected||blocked||pending||!header)return;
      const parsed=headerValuesSchema.safeParse(inputs);
      if(!parsed.success){setNotice(parsed.error.issues[0]?.message??"기본 정보를 확인하세요.");return;}
      const grants=grantIds.filter(id=>c.members.some(m=>m.user_id===id&&names(current).includes(m.display_name)));
      const done=()=>{close();if(grants.length)onManageEditors?.(grants);};
      if(!Object.keys(inputs).length){done();return;}
      onSave(parsed.data,done);
    };
    return <section className="teaching-document-header teaching-inline-fields" data-compact-header data-inline-header aria-label="문서 기본 정보">
      <h2 className="sr-only">{c.year?.year}학년도 {course.semester===0?"연간":course.semester+"학기"} 교수학습 및 평가계획</h2>
      <dl className="teaching-document-summary">
        {(summary.length?summary:fields).map(field=><div key={field.id} className={field.id==="teachers"?"teaching-inline-teachers":undefined}><dt>{field.label}</dt><dd>
          {field.id==="teachers"&&editable?<span className="teaching-teacher-names">{names(field.value).length?names(field.value).map((name,i)=><button key={i} type="button" className="teaching-teacher-chip" disabled={blocked||pending||!header} onClick={()=>start(field.id)}>{name}</button>):"미입력"}
          <Button type="button" variant="ghost" size="sm" aria-label="지도교사 추가 및 수정" title="지도교사 추가 및 수정" disabled={blocked||pending||!header} onClick={()=>start(field.id)}><Plus size={14} aria-hidden="true"/></Button></span>:
          !["school","grade","subject","hours"].includes(field.id)&&editable?<button type="button" className="teaching-inline-value" disabled={blocked||pending||!header} onClick={()=>start(field.id)}>{field.value||"미입력"}</button>:field.value?(field.id==="hours"?field.value+"시간":field.value):"미입력"}
        </dd></div>)}
      </dl>
      {!!editable&&loaded.key===key&&!header&&<p role="status" className="muted-small">기본 정보 조회 실패</p>}
      <Drawer
        open={editing&&!!selected}
        onOpenChange={open=>{if(!open&&!pending)close();}}
        size="sm"
        closeBlocked={pending}
        title={selected?.id==="teachers"?"지도교사 관리":(selected?.label??"문서 정보")+" 수정"}
        footer={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={close}>취소</Button>
            <Button type="button" disabled={blocked||pending||!Object.keys(inputs).length} onClick={apply}>{pending?"저장 중…":"적용"}</Button>
          </>
        }
      >
        {selected&&<div className="form-stack">
          <label>{selected.label}<input value={current} maxLength={200} disabled={pending} onChange={e=>setInputs(prev=>({...prev,[selected.id]:e.target.value}))}/></label>
          {selected.id==="teachers"&&<>
            <label>학교 구성원에서 추가<select value={candidate} disabled={pending} onChange={e=>{setCandidate(e.target.value);setGrant(false);}}><option value="">구성원 선택</option>{c.members.map(m=><option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select></label>
            {onManageEditors&&candidate&&candidate!==course.owner_id&&<label><input type="checkbox" checked={grant} onChange={e=>setGrant(e.target.checked)}/> 추가 후 공동작성 권한 설정</label>}
            <Button type="button" variant="outline" disabled={!candidate||pending} onClick={()=>{const member=c.members.find(m=>m.user_id===candidate);if(!member)return;const next=[...new Set([...names(current),member.display_name])].join(", ");if(next.length>200){setNotice("지도교사 이름은 200자 이내로 입력하세요.");return;}setInputs(prev=>({...prev,teachers:next}));if(grant&&onManageEditors&&candidate!==course.owner_id)setGrantIds(old=>[...new Set([...old,candidate])]);setCandidate("");setGrant(false);setNotice("");}}>지도교사 추가</Button>
            <p className="muted-small">지도교사 명단은 출력 문서에 표시됩니다. 공동작성 권한은 별도 확인 후 부여하며, 이름만 추가해도 권한이 자동 변경되지는 않습니다.</p>
            {grantIds.length>0&&<p className="muted-small">저장 후 공동작성 권한 확인 화면을 엽니다.</p>}
            {onManageEditors&&<Button type="button" variant="ghost" disabled={pending||Object.keys(inputs).length>0} onClick={()=>{close();onManageEditors();}}>기존 공동작성 권한 관리</Button>}
          </>}
          {notice&&<p role="alert">{notice}</p>}
        </div>}
      </Drawer>
    </section>;
  }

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
