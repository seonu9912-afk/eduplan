"use client";
import {useEffect,useRef,useState,type ChangeEvent} from "react";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { SummaryMetrics } from "@/components/ui/workspace-content";
import {Button} from "@/components/ui/button";
import {confirmDialog} from "@/components/ui/feedback-dialog";
import {Drawer} from "@/components/ui/drawer";
import {Notice} from "@/components/common";
import type {Context} from "@/lib/models";
import {readSchoolEducationOperation,saveSchoolEducationOperation} from "@/app/school-education-operation-actions";
import {readSchoolEducationRequirements} from "@/app/school-education-requirements-actions";
import {parseRequirementDraft,ruleSummary,requirementStrengthLabels,requirementUnitLabels,requirementPeriodLabels} from "@/lib/education-requirements-editor";
import {activeRules,emptyOperationPlan,newAssignment,operationChoices,operationMethodLabels,validateAssignment,validateOperationBundle,type EducationAssignment,type OperationBundle} from "@/lib/education-operation-editor";
import "./education-requirements-panel.css";
type Props={context:Context;workspace:string;yearId:string;year:number;onDirtyChange:(v:boolean)=>void;onSavingChange:(v:boolean)=>void};
const uid=()=>crypto.randomUUID();
export function EducationOperationPanel({context,workspace,yearId,year,onDirtyChange,onSavingChange}:Props){
 const [bundle,setBundle]=useState<OperationBundle|null>(null),[baseline,setBaseline]=useState("");
 const [sharedVersion,setSharedVersion]=useState<number|null>(null),[verifiedCatalog,setVerifiedCatalog]=useState(""),[latest,setLatest]=useState<number|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [query,setQuery]=useState(""),[method,setMethod]=useState("all"),[editor,setEditor]=useState<EducationAssignment|null>(null),[editBaseline,setEditBaseline]=useState("");
 const file=useRef<HTMLInputElement>(null),criteriaFile=useRef<HTMLInputElement>(null);
 const choices=operationChoices(context);
 const dirty=!!bundle&&JSON.stringify(bundle)!==baseline;
 const stale=!!bundle&&bundle.plan.requirement_version!==null&&latest!==null&&bundle.plan.requirement_version!==latest;
 const rules=bundle?activeRules(bundle.catalog):[];
 const request=async()=>{
  const shared=await readSchoolEducationOperation(workspace,yearId);
  if(shared.ok&&shared.data.plan&&shared.data.catalog){
   const b=validateOperationBundle({workspace_id:workspace,academic_year_id:yearId,catalog:shared.data.catalog,plan:shared.data.plan},workspace,yearId,year,choices);
   return {bundle:b,version:shared.data.version,latest:shared.data.latest_requirement_version,verified:JSON.stringify(b.catalog),warning:""};
  }
  if(shared.ok&&shared.data.version!==0)throw Error("공동 운영계획을 확인하지 못했습니다.");
  const criteria=await readSchoolEducationRequirements(workspace,yearId);
  if(!criteria.ok)throw Error(criteria.error);
  if(!criteria.data.settings||!criteria.data.version)return {bundle:null,version:shared.ok?0:null,latest:0,verified:"",warning:"저장된 교육 의무 기준이 없습니다."};
  const catalog=parseRequirementDraft(criteria.data.settings,year);
  return {bundle:{workspace_id:workspace,academic_year_id:yearId,catalog,plan:emptyOperationPlan(year,criteria.data.version)},version:shared.ok?0:null,latest:criteria.data.version,verified:JSON.stringify(catalog),warning:shared.ok?"":shared.error};
 };
 const accept=(r:Awaited<ReturnType<typeof request>>)=>{
  setBundle(r.bundle);setBaseline(r.bundle?JSON.stringify(r.bundle):"");setSharedVersion(r.version);setLatest(r.latest);setVerifiedCatalog(r.verified);setError(r.warning);onDirtyChange(false);
 };
 const load=async()=>{setBusy(true);onSavingChange(true);setError("");
  try{accept(await request());setMessage("학교 공동 자료를 불러왔습니다.");}
  catch(e){setError(e instanceof Error?e.message:"기준을 불러오지 못했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 useEffect(()=>{let active=true;
  void request().then(r=>{if(active)accept(r);}).catch(e=>{if(active)setError(e instanceof Error?e.message:"기준을 불러오지 못했습니다.");}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 // The parent remounts this panel when the school/year changes.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[workspace,yearId,year]);
 const sharedReady=!!bundle&&sharedVersion!==null&&latest!==null&&bundle.plan.requirement_version===latest&&latest>0&&JSON.stringify(bundle.catalog)===verifiedCatalog;
 const saveShared=async()=>{if(!bundle||!sharedReady||sharedVersion===null||busy)return;setBusy(true);onSavingChange(true);setError("");
  try{const checked=validateOperationBundle(bundle,workspace,yearId,year,choices);const result=await saveSchoolEducationOperation(workspace,yearId,sharedVersion,checked.plan);
   if(!result.ok){setError(result.error);return;}setSharedVersion(result.data);setBaseline(JSON.stringify(bundle));onDirtyChange(false);setMessage("학교 운영계획을 공동 저장했습니다. v"+result.data);
  }catch(e){setError(e instanceof Error?e.message:"저장에 실패했습니다.");}finally{setBusy(false);onSavingChange(false);}
 };
 const change=(next:OperationBundle)=>{setBundle(next);onDirtyChange(JSON.stringify(next)!==baseline);setError("");setMessage("");};
 const open=(a:EducationAssignment)=>{setEditor(structuredClone(a));setEditBaseline(JSON.stringify(a));setError("");};
 const edit=(a:EducationAssignment)=>{setEditor(a);onDirtyChange(dirty||JSON.stringify(a)!==editBaseline);};
 const close=async()=>{if(editor&&JSON.stringify(editor)!==editBaseline&&!(await confirmDialog({title:"배정 편집 내용을 취소할까요?",description:"저장하지 않은 배정 변경 내용은 사라집니다.",confirmLabel:"취소하기",tone:"destructive"})))return;setEditor(null);onDirtyChange(dirty);};
 const apply=()=>{if(!editor||!bundle)return;try{
  const a=validateAssignment(editor,bundle.catalog,choices);
  const assignments=bundle.plan.assignments.some(x=>x.id===a.id)?bundle.plan.assignments.map(x=>x.id===a.id?a:x):[...bundle.plan.assignments,a];
  const next=validateOperationBundle({...bundle,plan:{...bundle.plan,assignments}},workspace,yearId,year,choices);change(next);setEditor(null);
 }catch(e){setError(e instanceof Error?e.message:"배정 내용을 확인하세요.");}};
 const remove=async(id:string)=>{if(bundle&&await confirmDialog({title:"이 학교 운영계획 배정을 제거할까요?",description:"교육 의무 기준은 유지됩니다.",confirmLabel:"제거",tone:"destructive"}))change({...bundle,plan:{...bundle.plan,assignments:bundle.plan.assignments.filter(a=>a.id!==id)}});};
 const canReplace=async()=>!bundle||(!dirty&&!bundle.plan.assignments.length)||await confirmDialog({title:"현재 운영계획 작성본을 교체할까요?",description:"필요한 자료는 먼저 내보내세요.",confirmLabel:"교체",tone:"destructive"});
 const importFile=async(e:ChangeEvent<HTMLInputElement>,kind:"criteria"|"bundle")=>{
  const f=e.target.files?.[0];e.target.value="";if(!f||!(await canReplace()))return;
  setBusy(true);onSavingChange(true);setError("");
  try{if(f.size>10000000)throw Error("10MB 이하의 작성본 파일을 선택하세요.");
   const data=JSON.parse(await f.text());
   if(kind==="criteria"){const catalog=parseRequirementDraft(data,year);const next={workspace_id:workspace,academic_year_id:yearId,catalog,plan:emptyOperationPlan(year,null)};change(next);setMessage("파일 기준을 가져왔습니다. 공동 저장 버전과는 연결되지 않습니다.");}
   else{const next=validateOperationBundle(data,workspace,yearId,year,choices);change(next);setMessage("운영계획 작성본을 불러왔습니다. 공동 저장은 검증된 기준과 일치할 때만 가능합니다.");}
  }catch(e){setError(e instanceof Error?e.message:"파일을 확인하세요.");}finally{setBusy(false);onSavingChange(false);}
 };
 const exportFile=()=>{if(!bundle)return;try{
  const data=validateOperationBundle(bundle,workspace,yearId,year,choices);
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download=year+"-학교의무교육-운영계획.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  setMessage("운영계획 작성본 파일을 내보냈습니다. 공동 저장 여부는 변경되지 않습니다.");
 }catch(e){setError(e instanceof Error?e.message:"작성본을 확인하세요.");}};
 const assignments=bundle?.plan.assignments??[];
 const assigned=new Set(assignments.map(a=>a.rule_id));
 const visible=rules.filter(({name,rule})=>(name+" "+rule.title+" "+ruleSummary(rule)).includes(query.trim())&&(method==="all"||assignments.some(a=>a.rule_id===rule.id&&a.method===method)));
 const currentRule=rules.find(r=>r.rule.id===editor?.rule_id);
 const scopedGrades=currentRule?.rule.scope.grades??[];
 const grades=choices.grades.filter(g=>!scopedGrades.length||scopedGrades.includes(g));
 const amount=(a:EducationAssignment)=>a.planned_metric?.kind==="quantity"?a.planned_metric.amount+requirementUnitLabels[a.planned_metric.unit]:a.planned_metric?.description||"미정";
 const target=(a:EducationAssignment)=>a.class_id?(choices.classes.find(c=>c.id===a.class_id)?a.grade+"학년 "+choices.classes.find(c=>c.id===a.class_id)?.class_number+"반":"학급 확인 필요"):a.grade===null?"기준 대상 전체":a.grade+"학년";
 return <section className="education-requirements-panel">
  <div className="section-title"><div><h2>학교 의무교육 운영계획</h2><p className="muted-small">{year}학년도 · {bundle?.plan.requirement_version?"기준 v"+bundle.plan.requirement_version:bundle?"파일 기준 · 미등록":"기준 미선택"} · {sharedVersion===null?"파일 작성본":"공동 운영계획 v"+sharedVersion}</p></div><Button type="button" variant="outline" disabled={loading||busy} onClick={async()=>{if(await canReplace())void load();}}>학교 기준 불러오기</Button></div>
  <p className="muted-small">교육 의무별 운영 방법과 교과·부서 배정을 작성합니다. 배정 수는 실시 실적이나 법령 충족 판정이 아니며 시간·차시·횟수를 자동 환산하지 않습니다.</p>
  {stale&&<Notice message="이 작성본은 이전 기준 버전입니다. 최신 기준과 비교하기 전에는 새 배정을 추가하지 마세요." error/>}
  <fieldset className="er-editor-controls" disabled={loading||busy}>
   <div className="er-actions"><Button type="button" variant="outline" onClick={()=>criteriaFile.current?.click()}>기준 파일 가져오기</Button><input ref={criteriaFile} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e,"criteria")}/><Button type="button" variant="outline" onClick={()=>file.current?.click()}>운영계획 불러오기</Button><input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e,"bundle")}/><span className="er-spacer"/><span className="muted-small">{dirty?"공동 저장하지 않은 변경 있음":""}</span><Button type="button" variant="outline" disabled={!bundle} onClick={exportFile}>파일 내보내기</Button><Button type="button" disabled={!sharedReady||!dirty} onClick={()=>void saveShared()}>학교 공동 저장</Button></div>
   {bundle&&<>
    <PageToolbar slots={{
    search:<SearchField aria-label="운영 기준 검색" placeholder="교육 영역·기준 검색" value={query} onValueChange={setQuery}/>,
    actions:<ToolbarGroup>
      <select aria-label="운영 방법 필터" value={method} onChange={e=>setMethod(e.target.value)}><option value="all">전체 운영 방법</option>{Object.entries(operationMethodLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    </ToolbarGroup>,
   }}/>
   <SummaryMetrics label="학교 운영계획 요약" layout="inline" items={[
      {label:"운영 기준",value:rules.length},
      {label:"배정 등록",value:assignments.length},
      {label:"배정 미등록 기준",value:rules.filter(r=>!assigned.has(r.rule.id)).length}
   ]}/>
   <div className="er-table-wrap"><table className="er-operation-table"><thead><tr><th>교육 영역 / 기준</th><th>반영 방법</th><th>담당 부서</th><th>교과 / 대상</th><th>배정량 / 시기</th><th>비고</th><th>관리</th></tr></thead><tbody>
    {visible.map(({name,rule})=>{const all=assignments.filter(a=>a.rule_id===rule.id),rows=all.filter(a=>method==="all"||a.method===method);
     const displayed=rows.length?rows:[null];
     return displayed.map((a,i)=><tr key={a?.id??rule.id}>
      {i===0&&<td rowSpan={displayed.length}><strong>{name}</strong><div className="muted-small">{rule.title} · {requirementStrengthLabels[rule.strength]}</div><div className="muted-small">{ruleSummary(rule)}</div></td>}
      <td>{a?operationMethodLabels[a.method]:"미배정"}</td><td>{a?.department_name||"—"}</td>
      <td>{a?<>{a.subject_id?(choices.subjects.find(s=>s.id===a.subject_id)?.name||"교과 확인 필요")+" · ":""}{target(a)}{a.audience&&<small>{a.audience}</small>}</>:"—"}</td>
      <td>{a?<>{amount(a)}<small>{a.semester?a.semester+"학기 · ":""}{a.period.description||requirementPeriodLabels[a.period.kind]}</small></>:"—"}</td><td>{a?.note||"—"}</td>
      <td><div className="er-operation-actions">{a&&<><Button type="button" size="sm" variant="ghost" disabled={stale} onClick={()=>open(a)}>편집</Button><Button type="button" size="sm" variant="ghost" disabled={stale} onClick={()=>remove(a.id)}>제거</Button></>}{i===displayed.length-1&&<Button type="button" size="sm" variant="outline" disabled={stale||assignments.length>=10000} onClick={()=>open(newAssignment(rule,uid))}>＋ 배정</Button>}</div></td>
     </tr>);
    })}{!visible.length&&<tr><td colSpan={7}>조건에 맞는 운영 기준이 없습니다.</td></tr>}</tbody></table></div>
    <label>학교 운영 유의사항<textarea rows={3} maxLength={3000} value={bundle.plan.note} onChange={e=>change({...bundle,plan:{...bundle.plan,note:e.target.value}})}/></label>
   </>}
  </fieldset>
  {!bundle&&!loading&&<p className="muted-small">학교 기준이 저장되지 않은 경우 교육 의무 관리 화면에서 내보낸 기준 JSON 파일을 가져오면 작성할 수 있습니다.</p>}
  <p className="muted-small">{sharedReady?"검증된 학교 기준에 연결된 운영계획만 공동 저장할 수 있습니다.":"공동 저장 미설치 또는 기준 미확인 상태입니다. 파일로 보존하세요."}</p>
  {!editor&&<><Notice message={error} error/><Notice message={message}/></>}
  <Drawer
   open={!!editor}
   onOpenChange={v=>{if(!v)close();}}
   size="lg"
   title={`${currentRule?.name??"교육 의무"} · 운영 배정`}
   description={`${currentRule?.rule.title??""}${currentRule?" — "+ruleSummary(currentRule.rule):""}`}
   footer={
    <>
     <Button type="button" variant="outline" onClick={close}>취소</Button>
     <Button type="button" onClick={apply}>배정 반영</Button>
    </>
   }
  >
   {editor&&<div className="er-dialog-body">
    <div className="er-pair"><label>반영 방법<select value={editor.method} onChange={e=>edit({...editor,method:e.target.value as EducationAssignment["method"],subject_id:null})}>{Object.entries(operationMethodLabels).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label><label>담당 부서<select value={editor.department_name??""} onChange={e=>edit({...editor,department_id:null,department_name:e.target.value})}><option value="">미정</option>{choices.departments.map(d=><option key={d} value={d}>{d}</option>)}</select></label></div>
    {editor.method==="subject"&&<label>교과<select value={editor.subject_id??""} onChange={e=>edit({...editor,subject_id:e.target.value||null})}><option value="">교과 선택</option>{choices.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    <div className="er-pair"><label>대상 학년<select value={editor.grade??""} onChange={e=>edit({...editor,grade:e.target.value?Number(e.target.value):null,class_id:null})}><option value="">기준 대상 전체</option>{grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></label><label>대상 학급<select disabled={editor.grade===null} value={editor.class_id??""} onChange={e=>edit({...editor,class_id:e.target.value||null})}><option value="">해당 학년 전체</option>{choices.classes.filter(c=>c.grade===editor.grade).map(c=><option key={c.id} value={c.id}>{c.class_number}반</option>)}</select></label></div>
    <label>대상 학기<select value={editor.semester??""} onChange={e=>edit({...editor,semester:e.target.value?Number(e.target.value) as 1|2:null})}><option value="">학기 미지정 (연간)</option><option value="1">1학기</option><option value="2">2학기</option></select></label>
    <label>대상 설명<input maxLength={500} value={editor.audience} onChange={e=>edit({...editor,audience:e.target.value})}/></label>
    <div className="er-pair"><label>배정량<input type="number" min={0.01} max={100000} step="any" value={editor.planned_metric?.kind==="quantity"&&Number.isFinite(editor.planned_metric.amount)?editor.planned_metric.amount:""} onChange={e=>{if(e.target.value==="")edit({...editor,planned_metric:null});else if(Number.isFinite(e.target.valueAsNumber)&&e.target.valueAsNumber>0)edit({...editor,planned_metric:{kind:"quantity",comparison:"exact",unit:editor.planned_metric?.kind==="quantity"?editor.planned_metric.unit:"lesson",amount:e.target.valueAsNumber}});}}/></label><label>단위<select value={editor.planned_metric?.kind==="quantity"?editor.planned_metric.unit:"lesson"} disabled={editor.planned_metric?.kind!=="quantity"} onChange={e=>{if(editor.planned_metric?.kind==="quantity")edit({...editor,planned_metric:{...editor.planned_metric,unit:e.target.value as keyof typeof requirementUnitLabels}});}}>{Object.entries(requirementUnitLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
    <div className="er-pair"><label>실시 주기<select value={editor.period.kind} onChange={e=>edit({...editor,period:{...editor.period,kind:e.target.value as EducationAssignment["period"]["kind"]}})}>{Object.entries(requirementPeriodLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>시기 설명<input value={editor.period.description} maxLength={500} placeholder="예: 2학기, 10월" onChange={e=>edit({...editor,period:{...editor.period,description:e.target.value}})}/></label></div>
    {editor.period.kind==="specific_window"&&<div className="er-pair"><label>시작일<input type="date" value={editor.period.start??""} onChange={e=>edit({...editor,period:{...editor.period,start:e.target.value||null}})}/></label><label>종료일<input type="date" value={editor.period.end??""} onChange={e=>edit({...editor,period:{...editor.period,end:e.target.value||null}})}/></label></div>}
    <label>교육내용 및 운영 방법<textarea rows={3} maxLength={3000} value={editor.note} onChange={e=>edit({...editor,note:e.target.value})}/></label>
    <Notice message={error} error/>
   </div>}
  </Drawer>
 </section>;
}
