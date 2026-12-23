"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Field,InlineNotice,Notice,useMutation} from "@/components/common";
import {listTeachingRequests,publishTeachingRequest,startTeachingRequest} from "@/app/teaching-template-catalog-actions";
import type {TeachingWritingRequest} from "@/lib/teaching-writing-request";
import type {TemplateCatalog} from "@/lib/teaching-template-catalog";
import {existingSharedDocument} from "@/lib/teaching-existing-documents";
import type {Context} from "@/lib/models";

function useRequests(c:Context,load= listTeachingRequests){
 const [revision,setRevision]=useState(0);
 const [loaded,setLoaded]=useState<{key:string;requests:TeachingWritingRequest[];error:string}|null>(null);
 const workspace=c.workspace.id,year=c.year?.id,key=workspace+":"+year+":"+revision;
 useEffect(()=>{
  if(!year)return;
  let live=true;
  load(workspace,year)
   .then(r=>{if(live)setLoaded(r.ok?{key,requests:r.data,error:""}:{key,requests:[],error:r.error});})
   .catch(()=>{if(live)setLoaded({key,requests:[],error:"작성 요청을 불러오지 못했습니다."});});
  return()=>{live=false;};
 },[workspace,year,key,load]);
 const current=loaded?.key===key?loaded:null;
 return {requests:current?.requests??[],error:current?.error??"",loading:!!year&&!current,reload:()=>setRevision(n=>n+1)};
}
export function PublishWritingRequest({context:c,catalog,version,disabled,onSavingChange}:{context:Context;catalog:TemplateCatalog;version:number;disabled:boolean;onSavingChange:(v:boolean)=>void}){
 const [semester,setSemester]=useState<1|2>(1),[templateId,setTemplateId]=useState(""),[title,setTitle]=useState(""),[deadline,setDeadline]=useState(""),[note,setNote]=useState("");
 const m=useMutation();const {requests,error,loading,reload}=useRequests(c);
 const templates=catalog.templates.filter(t=>!t.archived&&!t.scope.grades.length&&!t.scope.subjectNames.length&&(!t.scope.semesters.length||t.scope.semesters.includes(semester)));
 const ready=version>0&&!!catalog.weekPlans.find(p=>p.semester===semester)?.rows.length&&templates.some(t=>t.id===templateId);
 useEffect(()=>{onSavingChange(m.pending);},[m.pending,onSavingChange]);
 return <section className="template-editor teaching-writing-request">
  <h3>전체 교원 작성 요청</h3><p className="muted-small">공통 양식을 한 번 배부합니다. 교사는 필요한 학년·교과의 문서를 직접 만들어 작성합니다.</p>
  <form className="form-stack" onSubmit={async e=>{e.preventDefault();if(!ready||!c.year||disabled)return;if(!(await confirmDialog("전체 교원에게 공통 양식을 배부할까요? 기존 작성본은 변경되지 않습니다.")))return;m.execute(()=>publishTeachingRequest(c.workspace.id,c.year!.id,{semester,templateId,sourceVersion:version,title:title.trim()||c.year!.year+"학년도 "+semester+"학기 교수학습·평가계획",deadline:deadline||null,note}),()=>{setTitle("");setNote("");setDeadline("");reload();},"전체 교원에게 양식을 배부했습니다.");}}>
   <fieldset disabled={disabled||m.pending} className="form-stack">
    <Field label="학기" id="request-term"><select id="request-term" value={semester} onChange={e=>{setSemester(e.target.value==="1"?1:2);setTemplateId("");}}><option value="1">1학기</option><option value="2">2학기</option></select></Field>
    <Field label="공통 양식" id="request-template"><select id="request-template" value={templateId} onChange={e=>setTemplateId(e.target.value)}><option value="">저장된 양식 선택</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name} · v{version}</option>)}</select></Field>
    <Field label="작성 요청 제목 (선택)" id="request-title"><input id="request-title" value={title} maxLength={160} placeholder={c.year?.year+"학년도 "+semester+"학기 교수학습·평가계획"} onChange={e=>setTitle(e.target.value)}/></Field>
    <Field label="제출 기한 (선택)" id="request-deadline"><input id="request-deadline" type="date" value={deadline} onChange={e=>setDeadline(e.target.value)}/></Field>
    <Field label="작성 안내 (선택)" id="request-note"><textarea id="request-note" value={note} rows={3} maxLength={3000} onChange={e=>setNote(e.target.value)}/></Field>
   </fieldset>
   {!ready&&<p className="muted-small">학기별 기본 행과 전체 교원용 양식을 먼저 저장하고 선택하세요.</p>}
   <InlineNotice mutation={m}/><Button disabled={!ready||disabled||m.pending}>{m.pending?"배부 중…":"전체 교원에게 배부"}</Button>
  </form>
  {loading?<p role="status">배부 이력을 불러오는 중…</p>:<>{requests.map(q=><p key={q.id} className="muted-small">{q.title} · 양식 v{q.sourceVersion}{q.deadline?" · 제출 "+q.deadline:""}</p>)}<Notice message={error} error/></>}
 </section>;
}
export function ReceivedWritingRequests({context:c,onOpen,load,start=startTeachingRequest}:{context:Context;onOpen:(id:string)=>void;load?:typeof listTeachingRequests;start?:typeof startTeachingRequest}){
 const {requests,error,loading,reload}=useRequests(c,load);
 const [selected,setSelected]=useState<string|null>(null),[grade,setGrade]=useState(c.grades[0]??1),[subject,setSubject]=useState("");
 const m=useMutation();
 const current=requests.find(q=>q.id===selected);
 const existing=current&&subject&&c.year?existingSharedDocument(c,{yearId:c.year.id,semester:current.semester,grade,subjectId:subject}):null;
 if(loading)return <p className="muted-small" role="status">학교 작성 요청을 불러오는 중…</p>;
 if(error)return <section className="teaching-writing-request"><Notice message={error} error/><Button type="button" variant="ghost" size="sm" onClick={reload}>작성 요청 다시 불러오기</Button></section>;
 if(!requests.length)return null;
 return <section className="teaching-writing-request">
  <h3>학교 작성 요청</h3>
  {requests.map(q=><div className="teaching-request-row" key={q.id}><div><strong>{q.title}</strong><p className="muted-small">{q.semester}학기 · 전체 교원{q.deadline?" · 제출 "+q.deadline:""}</p>{q.note&&<p className="teaching-request-note">{q.note}</p>}</div><Button type="button" size="sm" variant="outline" disabled={m.pending} onClick={()=>{setSelected(q.id);setSubject("");}}>작성 시작</Button></div>)}
  {current&&<form className="form-stack" onSubmit={e=>{e.preventDefault();if(!subject||!c.year)return;if(existing){setSelected(null);onOpen(existing.course.id);return;}m.execute(()=>start(c.workspace.id,c.year!.id,current.id,grade,subject),id=>{setSelected(null);onOpen(id);},"문서를 열었습니다.");}}>
   <p className="muted-small">{current.title} · 필요한 학년·교과마다 문서를 작성하세요.</p>
   <fieldset disabled={m.pending} className="form-stack">
    <Field label="학년" id="received-request-grade"><select id="received-request-grade" value={grade} onChange={e=>setGrade(Number(e.target.value))}>{c.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></Field>
    <Field label="교과" id="received-request-subject"><select id="received-request-subject" value={subject} onChange={e=>setSubject(e.target.value)}><option value="">교과 선택</option>{c.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
   </fieldset>
   {existing&&<p role="status">{existing.writable?"같은 학년·교과의 기존 문서를 이어서 작성합니다.":"같은 학년·교과의 문서가 이미 있습니다. 먼저 열어 보고, 편집이 필요하면 기존 작성자에게 공동작성 권한을 요청하세요."}</p>}
   <InlineNotice mutation={m}/><div className="dt-toolbar"><Button type="button" variant="ghost" disabled={m.pending} onClick={()=>setSelected(null)}>취소</Button><Button disabled={m.pending||!subject}>{m.pending?"여는 중…":existing?"기존 문서 열기":"문서 열기"}</Button></div>
  </form>}
 </section>;
}
