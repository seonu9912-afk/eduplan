"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {Notice} from "@/components/common";
import {DynamicTableEditor} from "@/components/ui/dynamic-table";
import {readTeachingTemplateCatalog,listTeachingTemplateVersions,saveTeachingTemplateCatalog} from "@/app/teaching-template-catalog-actions";
import {applyTable,duplicateTemplate,emptyCatalog,newTemplate,scopeSummary,templateCatalogSchema,templateTable,type TeachingTemplate,type TemplateCatalog} from "@/lib/teaching-template-catalog";
import type {ReportFormat} from "@/lib/teaching-format";
import type {DynamicTable} from "@/lib/dynamic-table";
import type {Context} from "@/lib/models";
import {SchoolAssessmentFieldsPanel} from "./school-assessment-fields-panel";
import {WeekDistributionPanel} from "./week-distribution-panel";
import {DocumentDistributionPanel} from "./document-distribution-panel";
import {DocumentHeaderLayoutEditor} from "./document-header-layout";
import {defaultTeachingHeader} from "@/lib/teaching-document-metadata";
import {PublishWritingRequest} from "./writing-request-panel";
import "./teaching-template-catalog.css";
type Snapshot={version:number;settings:TemplateCatalog|null;updated_at:string|null};
type History={version:number;updated_at:string;updated_by:string};
export function TeachingTemplateCatalogPanel({context,workspace,yearId,year,years,format,onDirtyChange,onSavingChange}:{context:Context;workspace:string;yearId:string;year:number;years:{id:string;year:number}[];format:ReportFormat;onDirtyChange:(dirty:boolean)=>void;onSavingChange:(saving:boolean)=>void}){
 const [saved,setSaved]=useState<Snapshot|null>(null),[draft,setDraft]=useState<TemplateCatalog>(emptyCatalog),[history,setHistory]=useState<History[]>([]),[selected,setSelected]=useState(""),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[reload,setReload]=useState(0),[oldYearId,setOldYearId]=useState(""),[pastVersion,setPastVersion]=useState("");
 const [showArchived,setShowArchived]=useState(false);
 const [delivering,setDelivering]=useState(false),[publishing,setPublishing]=useState(false);
 useEffect(()=>{onSavingChange(saving||delivering||publishing);},[saving,delivering,publishing,onSavingChange]);
 const dirty=!!saved&&JSON.stringify(saved.settings??emptyCatalog())!==JSON.stringify(draft);
 const current=draft.templates.find(t=>t.id===selected);
 useEffect(()=>{let active=true;Promise.all([readTeachingTemplateCatalog(workspace,yearId),listTeachingTemplateVersions(workspace,yearId)]).then(([s,h])=>{if(!active)return;if(s.ok){setSaved(s.data);setDraft(s.data.settings??emptyCatalog());setSelected("");}else{setSaved(null);setError(s.error);}if(h.ok)setHistory(h.data);else setError(h.error);setLoading(false);}).catch(()=>{if(active){setLoading(false);setError("양식 목록을 불러오지 못했습니다.");}});return()=>{active=false;};},[workspace,yearId,reload]);
 useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
 const change=(next:TemplateCatalog)=>{setDraft(next);setMessage("");setError("");};
 const edit=(next:TeachingTemplate)=>change({...draft,templates:draft.templates.map(t=>t.id===next.id?next:t)});
 const add=(template:TeachingTemplate)=>{change({...draft,templates:[...draft.templates,template]});setSelected(template.id);};
 const load=async ()=>{if(dirty&&!(await confirmDialog("저장하지 않은 변경을 버릴까요?")))return;setLoading(true);setError("");setMessage("");setReload(n=>n+1);};
 async function save(){
  if(!saved||saving)return;const parsed=templateCatalogSchema.safeParse(draft);if(!parsed.success){setError(parsed.error.issues[0]?.message??"양식을 확인하세요.");return;}
  setSaving(true);onSavingChange(true);setError("");setMessage("");
  try{const result=await saveTeachingTemplateCatalog(workspace,yearId,saved.version,parsed.data);
   if(!result.ok){setError(result.error);return;}
   setSaved({version:result.data,settings:parsed.data,updated_at:null});setDraft(parsed.data);setMessage("동적 양식을 저장했습니다.");
   const h=await listTeachingTemplateVersions(workspace,yearId);if(h.ok)setHistory(h.data);
  }catch{setError("저장 결과를 확인하지 못했습니다. 최신 버전을 다시 불러오세요.");}
  finally{setSaving(false);onSavingChange(false);}
 }
 async function restore(){
  if(!pastVersion||!saved||saving||!(await confirmDialog("이전 버전의 양식 목록을 편집 화면에 불러올까요? 저장 전까지 현재 서버 버전은 유지됩니다.")))return;
  setSaving(true);onSavingChange(true);
  try{const r=await readTeachingTemplateCatalog(workspace,yearId,Number(pastVersion));if(r.ok){change({...r.data.settings??emptyCatalog(),distributions:draft.distributions,assessmentFields:draft.assessmentFields});setSelected("");}else setError(r.error);}
  finally{setSaving(false);onSavingChange(false);}
 }
 async function importYear(){
  if(!oldYearId.trim()||saving||!saved)return;
  setSaving(true);onSavingChange(true);
  try{const r=await readTeachingTemplateCatalog(workspace,oldYearId.trim());if(!r.ok){setError(r.error);return;}
   const templates=(r.data.settings?.templates??[]).filter(t=>!t.archived).map(t=>duplicateTemplate(t,crypto.randomUUID()));
   if(draft.templates.length+templates.length>40){setError("최대 양식 40개를 초과합니다.");return;}
   change({...draft,templates:[...draft.templates,...templates]});setMessage(templates.length+"개 양식을 불러왔습니다. 저장하면 반영됩니다.");
  }finally{setSaving(false);onSavingChange(false);}
 }
 if(loading)return <p role="status">동적 양식을 불러오는 중…</p>;
 if(!saved)return <section className="panel"><Notice message={error} error/><Button type="button" variant="outline" onClick={load}>다시 불러오기</Button></section>;
 return <section className="panel template-catalog">
   <div className="section-title"><div><h3>교수학습계획 작성 양식</h3><p className="muted-small">{year}학년도 · {saved.version?"v"+saved.version:"미설정"}</p></div><Button type="button" size="sm" disabled={saving||delivering||publishing||draft.templates.length>=40} onClick={()=>add(newTemplate(crypto.randomUUID(),undefined,format))}>＋ 양식 추가</Button></div>
   <p className="muted-small">학교별 열 구성과 학기별 기본 행을 저장한 후 전체 교원에게 공통 양식을 배부합니다. 교과별 양식 지정과 개별 문서 배부는 필요할 때만 사용하세요.</p>
   <div className="template-list">
    {draft.templates.filter(t=>showArchived||!t.archived).map(t=><button key={t.id} type="button" aria-pressed={selected===t.id} className="template-list-row" disabled={saving||delivering||publishing} onClick={()=>setSelected(t.id)}><strong>{t.name||"이름 없음"}{t.archived?" · 보관":""}</strong><small>{t.columns.length}개 열 · {scopeSummary(t)}</small></button>)}
    {!draft.templates.some(t=>showArchived||!t.archived)&&<p className="muted-small">저장할 양식을 추가하세요.</p>}
   </div>
   <label className="template-check"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> 보관된 양식 표시</label>
   {current&&<fieldset key={current.id} disabled={saving||delivering||publishing} className="template-detail">
      <div className="template-title"><label>양식 이름<input value={current.name} maxLength={160} onChange={e=>edit({...current,name:e.target.value})}/></label><div className="dt-toolbar"><Button type="button" size="sm" variant="outline" disabled={draft.templates.length>=40} onClick={()=>add(duplicateTemplate(current,crypto.randomUUID()))}>복제</Button><Button type="button" size="sm" variant="outline" onClick={()=>{edit({...current,archived:!current.archived});if(!current.archived&&!showArchived)setSelected("");}}>{current.archived?"복원":"보관"}</Button></div></div>
      <div className="template-scope"><div><strong>학기</strong><small>미선택 시 전체</small>{[1,2].map(n=><label key={n} className="template-check"><input type="checkbox" checked={current.scope.semesters.includes(n)} onChange={e=>edit({...current,scope:{...current.scope,semesters:e.target.checked?[...current.scope.semesters,n].sort():current.scope.semesters.filter(x=>x!==n)}})}/>{n}학기</label>)}</div><div><strong>학년</strong><small>미선택 시 전체</small>{[1,2,3,4,5,6].map(n=><label key={n} className="template-check"><input type="checkbox" checked={current.scope.grades.includes(n)} onChange={e=>edit({...current,scope:{...current.scope,grades:e.target.checked?[...current.scope.grades,n].sort():current.scope.grades.filter(x=>x!==n)}})}/>{n}학년</label>)}</div><label>교과 이름 (쉼표로 구분, 빈칸은 전체)<input key={current.id+":"+current.scope.subjectNames.join(",")} defaultValue={current.scope.subjectNames.join(", ")} onBlur={e=>edit({...current,scope:{...current.scope,subjectNames:[...new Set(e.target.value.split(",").map(s=>s.trim()).filter(Boolean))]}})}/></label></div>
      <TemplateTable key={current.id} template={current} userId={context.userId} onChange={edit}/>
   </fieldset>}
   <Disclosure compact label="문서 기본 정보 항목 편집">
     <DocumentHeaderLayoutEditor fields={draft.headerFields??defaultTeachingHeader()} disabled={saving||delivering||publishing}
       onChange={headerFields=>change({...draft,headerFields})}/>
   </Disclosure>
   <SchoolAssessmentFieldsPanel fields={draft.assessmentFields??[]} disabled={saving||delivering||publishing} onChange={assessmentFields=>change({...draft,assessmentFields})}/>
   <WeekDistributionPanel context={context} catalog={draft} saved={saved.settings??emptyCatalog()} version={saved.version} dirty={dirty} disabled={saving||delivering||publishing} onChange={change}/>
   <PublishWritingRequest key={yearId+":"+saved.version} context={context} catalog={saved.settings??emptyCatalog()} version={saved.version} disabled={saving||dirty||delivering} onSavingChange={setPublishing}/>
   <Disclosure compact label="개별 문서 사전 배정 (선택)"><DocumentDistributionPanel key={yearId+":"+saved.version} context={context} catalog={saved.settings??emptyCatalog()} version={saved.version} disabled={saving||dirty||publishing} onSavingChange={setDelivering}/></Disclosure>
   <Notice message={error} error/><Notice message={message}/>
   <div className="template-save"><small>{dirty?"저장하지 않은 변경 있음":"저장된 양식과 동일"}</small><Button type="button" variant="outline" size="sm" disabled={saving||delivering||publishing} onClick={load}>최신 불러오기</Button><Button type="button" disabled={saving||delivering||publishing||!dirty} onClick={()=>void save()}>{saving?"처리 중…":"양식 저장"}</Button></div>
   <Disclosure compact label="양식 변경 이력"><div className="dt-toolbar"><select aria-label="양식 이전 버전" value={pastVersion} onChange={e=>setPastVersion(e.target.value)}><option value="">버전 선택</option>{history.map(h=><option key={h.version} value={h.version}>v{h.version} · {new Date(h.updated_at).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}</option>)}</select><Button type="button" size="sm" variant="outline" disabled={!pastVersion||saving} onClick={()=>void restore()}>편집 화면에 불러오기</Button></div></Disclosure>
   <Disclosure compact label="다른 학년도 양식 복제"><p className="muted-small">같은 학교의 이전 학년도 양식을 선택해 복제합니다.</p><div className="dt-toolbar"><select aria-label="원본 학년도" value={oldYearId} onChange={e=>setOldYearId(e.target.value)}><option value="">학년도 선택</option>{years.filter(y=>y.id!==yearId).sort((a,b)=>b.year-a.year).map(y=><option key={y.id} value={y.id}>{y.year}학년도</option>)}</select><Button type="button" size="sm" variant="outline" disabled={!oldYearId.trim()||saving} onClick={()=>void importYear()}>복제</Button></div></Disclosure>
 </section>;
}
function TemplateTable({template,userId,onChange}:{template:TeachingTemplate;userId?:string;onChange:(t:TeachingTemplate)=>void}){
 const [mode,setMode]=useState<"design"|"write">("design"),[preview,setPreview]=useState<DynamicTable>(()=>templateTable(template));
 const table={...preview,columns:template.columns,retiredColumns:template.retiredColumns};
 return <div className="template-editor"><p className="muted-small">열 설정만 저장됩니다. 아래 행과 셀은 입력 시험용이며 교사 문서에 반영되지 않습니다. 학기별 기본 행은 아래에서 별도로 설정하세요.</p><DynamicTableEditor columnAppearance userId={userId} table={table} mode={mode} extraToolbar={<><Button type="button" size="sm" variant={mode==="design"?"secondary":"ghost"} aria-pressed={mode==="design"} onClick={()=>setMode("design")}>양식 편집</Button><Button type="button" size="sm" variant={mode==="write"?"secondary":"ghost"} aria-pressed={mode==="write"} onClick={()=>setMode("write")}>교사 화면 미리보기</Button></>} onChange={t=>{setPreview(t);if(mode==="design")onChange(applyTable(template,t));}}/></div>;
}
