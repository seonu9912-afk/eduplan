"use client";
import { useState, useRef, useId } from "react";
import { Plus, Pencil, Users, Printer } from "lucide-react";
import { Empty, Field, Modal, Notice } from "@/components/common";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { Button } from "@/components/ui/button";
import { staffInputSchema, directoryEntry, type StaffAppointment, type TeacherDirectory } from "@/lib/staffing";
import type { Context } from "@/lib/models";
import type { StaffingActions } from "./staffing";

type Draft = { kind:"organization"|"homeroom"; teacherId:string; department:string; duties:string; isHead?:boolean; classId:string; clear?:boolean; fixedTeacher?:boolean; fixedDepartment?:string };
export function StaffOrganization({context:c,staff,people,mode,save,onRefresh,onOpenChange,onOpenDirectory}:{
 context:Context;staff:StaffAppointment[];people:TeacherDirectory[];mode:"organization"|"homeroom";save:StaffingActions["saveStaff"];onRefresh:()=>void;onOpenChange:(open:boolean)=>void;onOpenDirectory:()=>void;
}){
 const [recent,setRecent]=useState<Record<string,StaffAppointment>>({});
 const [draft,setDraft]=useState<Draft|null>(null),[pending,setPending]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const busy=useRef(false);
 const fieldId=useId();
 const latest=staff.map(x=>recent[x.id]&&recent[x.id].version>x.version?recent[x.id]:x);
 const rows=people.map(p=>{const x=latest.find(x=>x.id===p.id);return x?directoryEntry(x):p;});
 const active=rows.filter(p=>p.active).sort((a,b)=>a.display_name.localeCompare(b.display_name,"ko"));
 const editableIds=new Set(latest.map(person=>person.id));
 const editable=active.filter(p=>editableIds.has(p.id));
 const unassigned=active.filter(p=>!p.department);
 const nonHomeroom=active.filter(p=>!p.homeroom_class_id);
 const available=editable.filter(p=>!p.homeroom_class_id);
 const departments=[...new Set(active.map(p=>p.department).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko"));
 const canEdit=c.role==="admin"&&!!c.year;
 const subject=(p:TeacherDirectory)=>c.subjects.find(s=>s.id===p.primary_subject_id)?.name??"교과 미지정";
 const classes=[...c.classes].sort((a,b)=>a.grade-b.grade||a.class_number-b.class_number);
 const assigned=classes.filter(cls=>active.some(p=>p.homeroom_class_id===cls.id)).length;
 const duplicates=classes.filter(cls=>active.filter(p=>p.homeroom_class_id===cls.id).length>1);
 function open(next:Draft){setError("");setDraft(next);onOpenChange(true);}
 function close(){if(busy.current)return;setDraft(null);onOpenChange(false);}
 function org(p?:TeacherDirectory,department=""){open({kind:"organization",teacherId:p?.id??"",department:p?.department??department,duties:p?.duties??"",isHead:!!p?.is_department_head,classId:"",fixedTeacher:!!p,fixedDepartment:department||undefined});}
 function home(classId:string,p?:TeacherDirectory){open({kind:"homeroom",teacherId:p?.id??"",department:"",duties:"",classId,clear:!!p});}
 async function submit(){
  if(!draft||!canEdit||busy.current)return;
  const person=latest.find(p=>p.id===draft.teacherId);
  if(!person||!directoryEntry(person).active){setError("배정할 활성 교원을 선택하세요.");return;}
  if(draft.kind==="homeroom"&&!draft.clear){
   if(person.homeroom_class_id&&person.homeroom_class_id!==draft.classId){setError("기존 담임 배정을 먼저 해제하세요.");return;}
   if(active.some(p=>p.id!==person.id&&p.homeroom_class_id===draft.classId)){setError("해당 학급의 기존 담임을 먼저 해제하세요.");return;}
  }
  if(draft.kind==="homeroom"&&draft.clear&&person.homeroom_class_id!==draft.classId){setError("담임 배정이 변경되었습니다. 다시 확인하세요.");return;}
  const parsed=staffInputSchema.safeParse(draft.kind==="organization"?{...person,department:draft.department,duties:draft.duties,is_department_head:!!draft.isHead}:{...person,homeroom_class_id:draft.clear?null:draft.classId});
  if(draft.kind==="organization"&&draft.isHead&&active.some(p=>p.id!==person.id&&p.is_department_head&&p.department===draft.department.trim())){setError("기존 부장 지정을 먼저 해제하세요.");return;}
  if(!parsed.success){setError(parsed.error.issues[0].message);return;}
  busy.current=true;setPending(true);setError("");setNotice("");
  try{
   const result=await save({workspaceId:c.workspace.id,yearId:c.year!.id,id:person.id,version:person.version,staff:parsed.data});
   if(!result.ok){setError(result.error);return;}
   setRecent(prev=>({...prev,[person.id]:result.data}));
   setNotice(person.display_name+" 교원의 배정 정보를 저장했습니다.");
   setDraft(null);onOpenChange(false);onRefresh();
  }catch{setError("저장하지 못했습니다. 입력은 유지됩니다.");}finally{busy.current=false;setPending(false);}
 }
 const member=(p:TeacherDirectory)=>(
  <div className="staff-org-member" key={p.id}>
   <div>
    <strong>{p.display_name}{p.is_department_head?" · 부장":""}</strong>
    <small className="muted-small">{subject(p)}{p.duties?" · "+p.duties:""}</small>
   </div>
   {canEdit&&<Button size="sm" variant="ghost" disabled={!editableIds.has(p.id)} onClick={()=>org(p)} aria-label={p.display_name+" 조직·업무 수정"}><Pencil size={14}/> 수정</Button>}
  </div>
 );
 const directoryAction=<Button variant="outline" size="sm" onClick={onOpenDirectory}>교직원 명부 보기</Button>;
 return <div className="staff-org">
   <PageToolbar className="staff-org-toolbar ep-management-workbar">
    <ToolbarGroup>
     <h2 className="ep-page-toolbar-title">{mode==="organization"?"조직·업무 편성":"학급별 담임 배정"}</h2>
     <span className="muted-small">{mode==="organization"?departments.length+"개 부서 · 활성 "+active.length+"명":assigned+"/"+classes.length+"학급 배정"}</span>
    </ToolbarGroup>
    <ToolbarGroup className="heading-actions">
     <Button size="sm" variant="outline" onClick={()=>window.print()}><Printer size={14}/> 인쇄</Button>
     {mode==="organization"&&canEdit&&<Button size="sm" disabled={!editable.length} onClick={()=>org()}><Plus size={15}/> 부서·업무 배정</Button>}
    </ToolbarGroup>
   </PageToolbar>
   <Notice message={notice}/>
   {mode==="organization" ? !active.length ? (
    <Empty icon={<Users/>} title="배정할 교원이 없습니다." description="교직원 명부에서 활성 교원을 확인해 주세요." action={directoryAction}/>
   ) : <>
    {departments.length>0&&<div className="staff-org-grid">{departments.map(department=>{
     const members=active.filter(p=>p.department===department);
     return <section className="staff-org-card ep-page-surface" key={department}>
      <div className="staff-org-card-head">
       <h3>{department}</h3><span className="muted-small">{members.length}명</span>
       {canEdit&&<Button variant="outline" size="sm" disabled={!editable.length} aria-label={department+" 교원 배정"} onClick={()=>org(undefined,department)}><Plus size={14}/> 배정</Button>}
      </div>
      {members.map(member)}
     </section>;
    })}</div>}
    {unassigned.length>0&&<section className="staff-org-card ep-page-surface">
     <div className="staff-org-card-head"><h3>미배정 교원</h3><span className="muted-small">{unassigned.length}명</span></div>
     <div className="staff-org-unassigned">{unassigned.map(member)}</div>
    </section>}
    <p className="muted">새 부서 이름을 입력하고 교원을 배정하면 부서가 표시됩니다. 부장은 배정 화면에서 부서별로 한 명씩 지정할 수 있습니다. 연결된 계정에만 부서 일정 관리 권한이 적용됩니다.</p>
   </> : <>
    {duplicates.length>0&&<Notice error message={"담임 중복 학급 "+duplicates.length+"개가 있습니다. 기존 배정을 확인하고 해제해 주세요."}/>}
    {classes.length ? (
     <div className="staff-org-grid staff-home-grid">{[...new Set(classes.map(x=>x.grade))].map(grade=>{
      const group=classes.filter(x=>x.grade===grade).map(cls=>({cls, homes:active.filter(p=>p.homeroom_class_id===cls.id)}));
      return <section key={grade} className="staff-org-card ep-page-surface">
       <div className="staff-org-card-head">
        <h3>{grade}학년</h3>
        <span className="muted-small">{group.filter(row=>row.homes.length).length}/{group.length}학급 배정</span>
       </div>
       {group.map(({cls,homes})=>{
        const label=grade+"학년 "+cls.class_number+"반";
        return <div className="staff-home-row" key={cls.id}>
         <strong>{cls.class_number}반</strong>
         <div>{homes.length ? homes.map(p=>(
          <div key={p.id} className="staff-home-person">
           <span>{p.display_name}<small className="muted-small">{subject(p)}</small></span>
           {canEdit&&<Button variant="ghost" size="sm" disabled={!editableIds.has(p.id)} aria-label={label+" "+p.display_name+" 담임 해제"} onClick={()=>home(cls.id,p)}>해제</Button>}
          </div>
         )) : (
          <div className="staff-home-person">
           <span className="muted">미배정</span>
           {canEdit&&<Button variant="outline" size="sm" disabled={!available.length} aria-label={label+" 담임 배정"} onClick={()=>home(cls.id)}>배정</Button>}
          </div>
         )}</div>
        </div>;
       })}
      </section>;
     })}</div>
    ) : <Empty icon={<Users/>} title="등록된 학급이 없습니다." description="학교 설정에서 학급을 먼저 등록하세요."/>}
    {nonHomeroom.length>0&&<section className="staff-org-card ep-page-surface">
     <div className="staff-org-card-head"><h3>비담임 교원</h3><span className="muted-small">{nonHomeroom.length}명</span></div>
     <div className="staff-org-chips">{nonHomeroom.map(p=><span key={p.id}>{p.display_name} · {subject(p)}</span>)}</div>
    </section>}
    {active.some(p=>p.homeroom_class_id&&!classes.some(cls=>cls.id===p.homeroom_class_id))&&<Notice error message="현재 학급과 연결되지 않는 담임 정보가 있습니다. 교원 명부에서 확인하세요."/>}
    {canEdit&&assigned<classes.length&&!available.length&&<ToolbarGroup>
     <p className="muted">배정할 수 있는 비담임 교원이 없습니다. 교직원 명부에서 활성 교원을 확인하거나 기존 담임 배정을 해제하세요.</p>
     {directoryAction}
    </ToolbarGroup>}
    {classes.length>0&&(!canEdit||available.length>0||assigned===classes.length)&&<p className="muted">담임을 변경하려면 기존 배정을 먼저 해제하세요. 부담임은 지정할 수 없습니다.</p>}
   </>}
   {!canEdit&&<p className="muted"><Users size={14}/> 조회 전용 · 관리자만 배정 정보를 변경할 수 있습니다.</p>}
   <Modal open={!!draft} onOpenChange={v=>{if(!v)close();}} title={draft?.kind==="organization"?"부서·업무 배정":draft?.clear?"담임 배정 해제":"담임 배정"}>
   {draft&&<form className="form-stack staff-org-form" onSubmit={e=>{e.preventDefault();void submit();}}>
    {draft.kind==="homeroom"&&<p>{classes.find(x=>x.id===draft.classId)?.grade}학년 {classes.find(x=>x.id===draft.classId)?.class_number}반</p>}
    <Field label="교원" id={fieldId+"-teacher"}><select id={fieldId+"-teacher"} required value={draft.teacherId} disabled={pending||draft.clear||draft.fixedTeacher} onChange={e=>{const p=active.find(p=>p.id===e.target.value);setDraft({...draft,teacherId:e.target.value,duties:draft.kind==="organization"?(p?.duties??""):draft.duties,isHead:draft.kind==="organization"&&(!draft.fixedDepartment||draft.fixedDepartment===p?.department)?!!p?.is_department_head:false,department:draft.kind==="organization"?(draft.fixedDepartment??p?.department??""):draft.department});}}><option value="">교원 선택</option>{(draft.kind==="organization"?editable:draft.clear?editable.filter(p=>p.id===draft.teacherId):available).map(p=><option value={p.id} key={p.id}>{p.display_name} · {subject(p)}</option>)}</select></Field>
    {draft.kind==="organization"?<><Field label="소속 부서" id={fieldId+"-department"}><input id={fieldId+"-department"} list="staff-department-options" value={draft.department} maxLength={60} disabled={pending} placeholder="기존 부서 선택 또는 새 부서 입력" onChange={e=>setDraft({...draft,department:e.target.value,isHead:false})}/><datalist id="staff-department-options">{departments.map(d=><option value={d} key={d}/>)}</datalist></Field><label className="staff-head-check ep-choice-field"><input type="checkbox" checked={!!draft.isHead} disabled={pending||!draft.department.trim()} onChange={e=>setDraft({...draft,isHead:e.target.checked})}/> 부장 지정</label><Field label="담당 업무" id={fieldId+"-duties"}><textarea id={fieldId+"-duties"} value={draft.duties} maxLength={300} disabled={pending} placeholder="예: 부장, 교무기획, 학적" onChange={e=>setDraft({...draft,duties:e.target.value})}/></Field></>:draft.clear?<p>해당 교원을 비담임으로 변경합니다. 다른 교원 정보는 유지됩니다.</p>:null}
    <Notice error message={error}/>
    <div className="form-footer"><Button type="submit" disabled={pending||!draft.teacherId}>{pending?"저장 중…":draft.clear?"담임 해제":"배정 저장"}</Button></div>
   </form>}
   </Modal>
 </div>;
}
