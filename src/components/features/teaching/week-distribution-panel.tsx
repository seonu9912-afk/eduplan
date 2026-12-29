"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import type {Context} from "@/lib/models";
import {linkedTeachingCalendar} from "@/lib/teaching-calendar-context";
import {curriculumTeachingTargets} from "@/lib/teaching-targets";
import {blankWeek,planCalendarWeekImport,distributionKey,distributionTargets,matchesTemplate,setDistribution,setWeekPlan,type DistributionTarget,type TemplateCatalog,type WeekRow} from "@/lib/teaching-template-catalog";
import {moveItem} from "@/lib/dynamic-table";
export function WeekDistributionPanel({context,catalog,saved,version,dirty,disabled,onChange}:{context:Context;catalog:TemplateCatalog;saved:TemplateCatalog;version:number;dirty:boolean;disabled:boolean;onChange:(c:TemplateCatalog)=>void}){
 const [semester,setSemester]=useState<1|2>(1),[grade,setGrade]=useState(context.grades[0]??1),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [bulkTemplate,setBulkTemplate]=useState("");
 const [manualTargets,setManualTargets]=useState(false);
 const [calendarOpen,setCalendarOpen]=useState(false),[includeNotes,setIncludeNotes]=useState(false);
 const rows=catalog.weekPlans.find(p=>p.semester===semester)?.rows??[];
 const targets=useMemo(()=>curriculumTeachingTargets(context).map(t=>({...t,semester:t.semester===1?1 as const:2 as const})),[context]);
 const visible=(manualTargets?distributionTargets(context.grades,context.subjects,semester):targets).filter(t=>t.semester===semester&&t.grade===grade);
 const savedRows=saved.weekPlans.find(p=>p.semester===semester)?.rows??[];
 const ready=version>0&&savedRows.length>0&&JSON.stringify(savedRows)===JSON.stringify(rows)&&JSON.stringify(saved.templates)===JSON.stringify(catalog.templates);
 const update=(next:WeekRow[])=>{setError("");setNotice("");onChange(setWeekPlan(catalog,semester,next));};
 const edit=(id:string,patch:Partial<WeekRow>)=>update(rows.map(r=>r.id===id?{...r,...patch}:r));
 const calendar=useMemo(()=>calendarOpen?linkedTeachingCalendar(context,semester,grade):null,[calendarOpen,context,semester,grade]);
 const importCalendar=async (mode:"append"|"replace")=>{
   if(!calendar?.weeks.length){setError(calendar?.issue??"학사일정이 없습니다.");return;}
   if(mode==="replace"&&rows.length&&!(await confirmDialog("이 학기의 기본 행만 교체할까요? 기존 배부 버전과 교사 작성본은 바뀌지 않습니다.")))return;
   try{
     const next=planCalendarWeekImport(rows,calendar.weeks,mode,includeNotes,()=>crypto.randomUUID());
     if(!next.added){setError("");setNotice("이미 같은 주차가 모두 들어 있어 기본 행을 바꾸지 않았습니다.");return;}
     update(next.rows);setCalendarOpen(false);
     setNotice(next.added+"개 주차를 복사했습니다."+ (next.skipped?" 겹치는 주차 "+next.skipped+"개는 건너뛰었습니다.":"")+" 확인한 뒤 양식을 저장하세요.");
   }catch(e){setError(e instanceof Error?e.message:"학사일정 가져오기를 확인하세요.");}
 };
 const assign=(target:DistributionTarget,id:string|null)=>{try{setError("");onChange(setDistribution(catalog,target,id,saved,version));}catch(e){setError(e instanceof Error?e.message:"배부 설정을 확인하세요.");}};
 const bulk=async ()=>{
  const t=saved.templates.find(x=>x.id===bulkTemplate);if(!t||!ready)return;
  const eligible=visible.filter(x=>matchesTemplate(t,x));if(!eligible.length){setError("선택한 양식과 일치하는 교과가 없습니다.");return;}
  if(!(await confirmDialog(eligible.length+"개 교과에 저장된 양식 v"+version+"을 지정할까요? 기존 작성본은 변경하지 않습니다.")))return;
  let next=catalog;try{for(const target of eligible)next=setDistribution(next,target,t.id,saved,version);setError("");onChange(next);}catch(e){setError(e instanceof Error?e.message:"배부 설정 오류");}
 };
 return <section className="template-editor">
  <div className="section-title"><h3>학기별 기본 행 및 배부 설정</h3><select aria-label="기본 행 학기" value={semester} disabled={disabled} onChange={e=>{setSemester(e.target.value==="1"?1:2);setBulkTemplate("");setError("");setNotice("");}}><option value="1">1학기</option><option value="2">2학기</option></select></div>
  <p className="muted-small">학사일정에서 주차를 한 번 복사하거나 행을 직접 추가하세요. 16주로 고정하지 않으며, 복사 후 학사일정이 바뀌어도 기본 행은 그대로입니다. 학년은 행사 복사와 배부 대상 조회에만 사용합니다.</p>
  <div className="dt-toolbar"><select aria-label="학년 선택" value={grade} disabled={disabled} onChange={e=>{setGrade(Number(e.target.value));setBulkTemplate("");}}>{context.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select><Button type="button" variant="outline" size="sm" disabled={disabled} aria-expanded={calendarOpen} onClick={()=>{setIncludeNotes(false);setError("");setNotice("");setCalendarOpen(v=>!v);}}>학사일정에서 복사</Button><Button type="button" variant="outline" size="sm" disabled={disabled||rows.length>=80} onClick={()=>update([...rows,blankWeek(crypto.randomUUID())])}>＋ 행 추가</Button><small>{rows.length}개 행</small></div>
  {calendarOpen&&<section className="template-editor" aria-label="복사할 학사일정 미리보기">
    <h4>복사할 학사일정 · {grade}학년</h4>
    {calendar?.weeks.length?<>
      <p className="muted-small">{calendar.weeks.length}개 수업 주차입니다. 날짜만 가져오거나 선택한 학년의 행사 비고도 함께 복사할 수 있어요.</p>
      <ol className="teaching-week-import-list">{calendar.weeks.map(week=><li key={week.anchor}>
        {week.start} ~ {week.end}{includeNotes&&week.calendarNotes.length>0?" · "+week.calendarNotes.join(", "):""}
      </li>)}</ol>
      <label className="template-check"><input type="checkbox" checked={includeNotes} disabled={disabled} onChange={e=>setIncludeNotes(e.target.checked)}/> 선택 학년의 행사 비고 포함</label>
      <div className="dt-toolbar">
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={()=>importCalendar("append")}>{rows.length?"없는 주차만 추가":"기본 행으로 가져오기"}</Button>
        {!!rows.length&&<Button type="button" variant="outline" size="sm" disabled={disabled} onClick={()=>importCalendar("replace")}>현재 기본 행 교체</Button>}
      </div>
    </>:<p role="status">{calendar?.issue??"학사일정이 없습니다. 기본 행은 직접 추가할 수 있어요."}</p>}
  </section>}
  <div className="dt-scroll"><table className="dt-grid"><thead><tr><th>월</th><th>주</th><th>시작일</th><th>종료일</th><th>비고</th><th>행 관리</th></tr></thead><tbody>
   {rows.map((r,i)=><tr key={r.id}><td><input aria-label={i+1+"행 월"} type="number" min={1} max={12} value={r.month??""} disabled={disabled} onChange={e=>{if(e.target.value==="")edit(r.id,{month:null});else if(Number.isFinite(e.target.valueAsNumber)&&e.target.valueAsNumber>=1&&e.target.valueAsNumber<=12)edit(r.id,{month:Math.trunc(e.target.valueAsNumber)});}}/></td><td><input aria-label={i+1+"행 주차"} type="number" min={1} max={53} value={r.week??""} disabled={disabled} onChange={e=>{if(e.target.value==="")edit(r.id,{week:null});else if(Number.isFinite(e.target.valueAsNumber)&&e.target.valueAsNumber>=1&&e.target.valueAsNumber<=53)edit(r.id,{week:Math.trunc(e.target.valueAsNumber)});}}/></td><td><input aria-label={i+1+"행 시작일"} type="date" value={r.start} disabled={disabled} onChange={e=>edit(r.id,{start:e.target.value})}/></td><td><input aria-label={i+1+"행 종료일"} type="date" value={r.end} disabled={disabled} onChange={e=>edit(r.id,{end:e.target.value})}/></td><td><textarea aria-label={i+1+"행 비고"} rows={2} value={r.note} maxLength={3000} disabled={disabled} onChange={e=>edit(r.id,{note:e.target.value})}/></td><td><div className="dt-toolbar"><button type="button" disabled={disabled||i===0} aria-label={i+1+"행 위로"} onClick={()=>update(moveItem(rows,i,i-1))}>↑</button><button type="button" disabled={disabled||i===rows.length-1} aria-label={i+1+"행 아래로"} onClick={()=>update(moveItem(rows,i,i+1))}>↓</button><button type="button" disabled={disabled} aria-label={i+1+"행 삭제"} onClick={()=>update(rows.filter(x=>x.id!==r.id))}>×</button></div></td></tr>)}
   {!rows.length&&<tr><td colSpan={6}>학사일정에서 가져오거나 행을 직접 추가하세요.</td></tr>}
  </tbody></table></div>
  <Disclosure compact label="교과별 배부 버전 지정" open>
   <p className="muted-small">양식과 기본 행을 먼저 저장한 다음, 저장된 버전을 교과별로 지정하고 다시 저장합니다. 교사는 새 교수학습계획을 시작할 때 지정된 양식과 그 버전의 기본 행을 사용합니다. 이미 작성한 계획은 새 배부 설정으로 바뀌지 않습니다.</p>
   {!ready&&<p className="muted-small">현재 양식·기본 행 변경을 먼저 저장해야 배부 버전을 지정할 수 있습니다.</p>}
   <label className="template-check"><input type="checkbox" checked={manualTargets} disabled={disabled} onChange={e=>{setManualTargets(e.target.checked);setBulkTemplate("");}}/>학교 교과 목록에서 직접 대상 선택 (교육과정 미편성 포함)</label>
   <div className="dt-toolbar"><select aria-label="일괄 지정 양식" value={bulkTemplate} disabled={disabled||!ready} onChange={e=>setBulkTemplate(e.target.value)}><option value="">일괄 지정할 양식</option>{saved.templates.filter(t=>visible.some(x=>matchesTemplate(t,x))).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><Button type="button" size="sm" variant="outline" disabled={disabled||!ready||!bulkTemplate} onClick={bulk}>해당 교과 일괄 지정</Button></div>
   <div className="table-scroll"><table className="plan-table"><thead><tr><th>교과</th><th>지정 버전</th><th>배부할 양식</th></tr></thead><tbody>
    {visible.map(t=>{const existing=catalog.distributions.find(d=>distributionKey(d)===distributionKey(t));const matchedTemplates=saved.templates.filter(x=>matchesTemplate(x,t));const selectedTemplateId=existing&&matchedTemplates.some(x=>x.id===existing.templateId)?existing.templateId:"";const existingName=existing?saved.templates.find(x=>x.id===existing.templateId)?.name:undefined;return <tr key={distributionKey(t)}><th>{t.subjectName}</th><td>{existing?`v${existing.sourceVersion}${existingName?` · ${existingName}`:""}`:"미지정"}</td><td><select aria-label={t.subjectName+" 배부 양식"} value={selectedTemplateId} disabled={disabled||!ready} onChange={e=>{if(e.target.value)assign(t,e.target.value);}}><option value="">양식 선택</option>{matchedTemplates.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>{existing&&<Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={async ()=>{if((await confirmDialog("이 교과의 배부 지정을 해제할까요?")))assign(t,null);}}>해제</Button>}</td></tr>;})}
    {!visible.length&&<tr><td colSpan={3}>편성된 교과가 없습니다. 학교 교과 목록에서 직접 대상을 선택할 수 있습니다.</td></tr>}
   </tbody></table></div>
   <small className="muted-small">{catalog.distributions.length}개 교과 지정 · {dirty?"미저장 변경 있음":"저장된 배부 설정"}</small>
  </Disclosure>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status" className="muted-small">{notice}</p>}
 </section>;
}
