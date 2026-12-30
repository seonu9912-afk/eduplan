"use client";
import { useMemo, useState } from "react";
import { z } from "zod";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Notice } from "@/components/common";
import { fixedSheet, type TableRow, type CellValue } from "@/lib/dynamic-table";
import { staffInputSchema, staffAvailableHours, type StaffAppointment, type TeacherDirectory } from "@/lib/staffing";
import { roles } from "@/lib/domain";
import type { Context, Role } from "@/lib/models";
import { canPlan } from "@/lib/planning-completion";
import type { StaffingActions } from "./staffing";

const statuses = ["재직","휴직","파견","배치 예정","전출","퇴직","계약 종료"];
const employment = ["정규","기간제","시간강사","순회","미정"];
const list = (v:CellValue) => Array.isArray(v) ? v : [];
const derived = {
  capacity: ({cells}:TableRow) => staffAvailableHours({
    status:(list(cells.status)[0]??"재직") as StaffAppointment["status"],
    target_hours:Number(cells.target??18),reduction_hours:Number(cells.reduction??0)
  })
};
const readOnly = ["department","duties","home","account","actual","details","active"];
const invitation="에듀플랜에서 이 이메일로 가입하고 이메일 인증 후 소속 학교를 확인해 주세요.";

function roster(c:Context, people:TeacherDirectory[]) {
  const source=c.operations?.staff??[];
  const emails=c.operations?.rosterEmails??{};
  const admin=c.role==="admin", manager=canPlan(c,"staffing");
  const subjects=new Map<string,string>();
  for(const s of c.subjects){
    const label=c.subjects.some(x=>x!==s&&x.name===s.name)?s.name+" · "+(subjects.size+1):s.name;
    subjects.set(s.id,label);
  }
  for(const p of people)for(const id of p.subject_ids)
    if(!subjects.has(id))subjects.set(id,"보관 과목 "+(subjects.size+1));
  const choices=[...subjects.values()];
  const table=fixedSheet([
    {id:"name",name:"성명",width:112},
    {id:"primary",name:"주 담당 교과",type:"select",options:{choices}},
    {id:"other",name:"그 외 지도 가능",type:"select",options:{choices,multiple:true}},
    ...(manager?[{id:"employment",name:"근무 형태",type:"select",options:{choices:employment}},
      {id:"status",name:"근무 상태",type:"select",options:{choices:statuses}}]:[{id:"active",name:"상태"}]),
    ...(admin?[{id:"email",name:"이메일",width:230}]:[]),
    {id:"account",name:"계정 연결"},{id:"department",name:"부서"},{id:"duties",name:"업무",width:190},{id:"home",name:"담임",width:90},
    ...(manager?[{id:"target",name:"목표 시수",type:"number"},{id:"reduction",name:"경감 시수",type:"number"},
      {id:"capacity",name:"가용 시수",type:"number"},{id:"actual",name:"실제 배정"}]:[]),
    ...(admin?[{id:"details",name:"상세 정보"}]:[])
  ],people.map(p=>{
    const item=manager?source.find(s=>s.id===p.id):undefined;
    const home=c.classes.find(x=>x.id===p.homeroom_class_id);
    const weekly=c.operations?.timetable?.document.weekly;
    const role=admin?roles[c.members.find(m=>m.user_id===p.user_id)?.role as Role]:null;
    return {id:p.id,cells:{
      name:p.display_name,primary:p.primary_subject_id?[subjects.get(p.primary_subject_id)!]:[],
      other:p.subject_ids.filter(id=>id!==p.primary_subject_id).map(id=>subjects.get(id)!),
      department:p.department,duties:p.duties,home:home?home.grade+"-"+home.class_number:p.homeroom_class_id?"확인 필요":"—",
      account:p.user_id?role?"연결됨 · "+role:"연결됨":"미연결",active:p.active?"활성":"비활성",
      ...(admin?{email:emails[p.id]??""}:{}),
      ...(item?{employment:[item.employment],status:[item.status],target:item.target_hours,reduction:item.reduction_hours,
        actual:weekly?weekly.filter(x=>x.teacherId===p.id||!!p.user_id&&x.teacherId===p.user_id).length+"시간":"미편성"}:{})
    }};
  }),manager?derived:undefined);
  return {table,source,emails,subjects};
}

export function RosterSheet({context:c, people, visible, save, onDirty, onSaved, onEdit, onImport, pending, setPending}:{
  context:Context; people:TeacherDirectory[]; visible:TeacherDirectory[]; save:StaffingActions["editRoster"];
  onDirty:(dirty:boolean)=>void; onSaved:()=>void; onEdit:(row:StaffAppointment)=>void; onImport:()=>void;
  pending:boolean; setPending:(v:boolean)=>void;
}){
  const [draft,setDraft]=useState<ReturnType<typeof roster>>();
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  const data=useMemo(()=>draft??roster(c,people),[draft,c,people]);
  const {table,source,emails,subjects}=data;
  const byId=new Map(source.map(s=>[s.id,s]));
  const ids=new Set(visible.map(p=>p.id));
  const persisted=new Set(people.map(p=>p.id));
  const selected=table.rows.filter(row=>ids.has(row.id)||!persisted.has(row.id));
  const admin=c.role==="admin";
  const editable=admin&&c.operations?.rosterEmails!=null;
  function close(){setDraft(undefined);onDirty(false);setError("");setRevision(x=>x+1);}
  async function submit(){
    if(!editable||!draft||pending)return;
    setError("");
    try{
      const subjectIds=new Map([...subjects].map(([id,name])=>[name,id]));
      const entries=table.rows.flatMap(({id,cells},index)=>{
        const old=byId.get(id), name=String(cells.name??"").trim(),email=String(cells.email??"").trim();
        if(!old&&!name&&!email&&![cells.primary,cells.other,cells.status,cells.employment].some(v=>list(v).length)&&cells.target==null&&cells.reduction==null)return [];
        const primary=list(cells.primary),other=list(cells.other);
        const ids=[...new Set([...primary,...other].map(n=>subjectIds.get(n)))];
        if(!name||(email&&!z.email().safeParse(email).success)||ids.includes(undefined))
          throw Error((index+1)+"행 성명·교과·이메일을 확인하세요.");
        const unchanged=old&&old.subject_ids.length===ids.length&&old.subject_ids.every(id=>ids.includes(id));
        const parsed=staffInputSchema.safeParse({
          ...(old??{user_id:null,department:"",duties:"",homeroom_class_id:null}),
          display_name:name,primary_subject_id:subjectIds.get(primary[0])??null,subject_ids:unchanged?old.subject_ids:ids,
          status:list(cells.status)[0]??old?.status??"재직",employment:list(cells.employment)[0]??old?.employment??"미정",
          target_hours:cells.target??old?.target_hours??18,reduction_hours:cells.reduction??old?.reduction_hours??0
        });
        if(!parsed.success)throw Error((index+1)+"행 "+parsed.error.issues[0].message);
        if(old&&JSON.stringify(staffInputSchema.parse(old))===JSON.stringify(parsed.data)&&(emails[id]??"")===email)return [];
        return [{id:old?.id??null,version:old?.version??0,email,staff:parsed.data}];
      });
      if(!entries.length){close();return;}
      if(!await confirmDialog("명부 "+entries.length+"건을 즉시 적용할까요? 동명이인과 근무 상태를 확인해 주세요. 전출·퇴직·계약 종료 처리 시 연결용 이메일이 삭제됩니다."))return;
      setPending(true);
      const result=await save({workspaceId:c.workspace.id,yearId:c.year!.id,entries});
      if(!result.ok)throw Error(result.error);
      close();onSaved();
    }catch(e){setError(e instanceof Error?e.message:"저장하지 못했습니다. 입력을 유지합니다.");}
    finally{setPending(false);}
  }
  const addresses=selected.filter(r=>!byId.get(r.id)?.user_id&&z.email().safeParse(r.cells.email).success)
    .map(r=>String(r.cells.email));
  return <>
    {admin&&!editable&&<Notice message="명부 연락처를 불러오지 못해 읽기 전용으로 표시합니다. 새로고침해 주세요." error/>}
    {error&&<Notice message={error} error/>}
    {editable&&draft&&<div className="heading-actions">
      <Button loading={pending} onClick={submit}>명부 저장</Button>
      <Button variant="outline" disabled={pending} onClick={async()=>{if(await confirmDialog("명부 편집을 취소할까요?"))close();}}>취소</Button>
    </div>}
    {(selected.length>0||(!people.length&&editable))&&<DynamicTableEditor table={{...table,rows:selected}}
      historyKey={revision+":"+[...ids].join()} tableLabel="학년도별 교원 명부" calculated={canPlan(c,"staffing")?derived:undefined}
      mode={editable&&!pending?"write":"read"} allowRows allowArchive={false} allowFormatting={false} frameless
      derivedIds={readOnly}
      fileActions={editable?[{label:"이전 학년도 명부 가져오기",run:onImport,disabled:pending||!!draft},
        ...(addresses.length?[{label:"초대 메일 작성",run:()=>{window.location.href="mailto:?bcc="+encodeURIComponent([...new Set(addresses)].join(","))+"&subject="+encodeURIComponent("에듀플랜 학교 초대")+"&body="+encodeURIComponent(invitation);}},
          {label:"초대 내용 복사",run:()=>navigator.clipboard.writeText(invitation).catch(()=>setError(invitation))}]:[])]:undefined}
      renderDisplay={({column,row})=>{
        const item=byId.get(row.id);
        if(column.id==="details"&&item)return <Button variant="ghost" size="sm" aria-label={item.display_name+" 교원 상세 정보"} disabled={!!draft||pending} onClick={()=>onEdit(item)}>상세 정보</Button>;
        if(column.id==="actual"&&parseFloat(String(row.cells.actual))>Number(row.cells.capacity))return <span className="operations-warning">{String(row.cells.actual)} · 초과</span>;
      }}
      onDeleteRows={async(rows,remove)=>{
        if(rows.some(row=>byId.has(row.id))){setError("이미 등록된 교원은 근무 상태를 전출·퇴직·계약 종료 등으로 변경해 주세요.");return;}
        if(await confirmDialog("새 행 "+rows.length+"건을 삭제할까요?"))remove();
      }}
      onChange={next=>{
        const current=new Set(selected.map(row=>row.id));
        const hidden=table.rows.filter(row=>!current.has(row.id));
        setDraft({...data,table:{...next,rows:[...next.rows,...hidden]}});
        onDirty(true);setError("");
      }}/>}
  </>;
}
