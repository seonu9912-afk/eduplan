"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Notice,Modal} from "@/components/common";
import {DynamicTableEditor} from "@/components/ui/dynamic-table";
import {StandardPicker} from "./standards-picker";
import {readDynamicTeachingDraft,saveDynamicLessonRelease} from "@/app/dynamic-teaching-draft-actions";
import {readTeachingTemplateCatalog} from "@/app/teaching-template-catalog-actions";
import {assignedDraft,personalDraft,dynamicDraftPayloadSchema,type DraftPayload,type DraftSnapshot} from "@/lib/dynamic-teaching-draft";
import {type DynamicTable,isReference,tableIssues} from "@/lib/dynamic-table";
import {importLegacyLesson, projectLessonTable, unitTerm, type LessonTables} from "@/lib/dynamic-lesson-bridge";
import type {Context,Row} from "@/lib/models";
import type {TeachingDocument} from "@/lib/teaching";
import type {AssessmentItem} from "@/lib/teaching";
const liveRelease={read:readDynamicTeachingDraft,save:saveDynamicLessonRelease};
type Props={active?:boolean;release?:typeof liveRelease;context:Context;course:Row<"teaching_courses">;semester:1|2;document:TeachingDocument;editable:boolean;tables:LessonTables;onSaved:(version:number,doc:TeachingDocument,tables:LessonTables)=>void;onDirtyChange:(dirty:boolean)=>void;onSavingChange:(saving:boolean)=>void};
export function DynamicLessonAuthor({active=true,context:c,course,semester,document:doc,editable,tables,onSaved,onDirtyChange,onSavingChange,release=liveRelease}:Props){
 const [snapshot,setSnapshot]=useState<DraftSnapshot|null>(null),[draft,setDraft]=useState<DraftPayload|null>(null),[seed,setSeed]=useState<DraftPayload|null>(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[reload,setReload]=useState(0),[design,setDesign]=useState(false);
 const [autoBaseline,setAutoBaseline]=useState<string|null>(null);
 const dirty=!!draft&&JSON.stringify(draft)!==(snapshot?.payload?JSON.stringify(snapshot.payload):autoBaseline??"null");
 const needsInitialSave=!!draft&&(!snapshot?.payload||!tables.some(t=>t.semester===semester));
 const yearId=c.year?.id;
 const input = useRef({doc, tables, semesters:c.semesters});
 useEffect(()=>{input.current={doc,tables,semesters:c.semesters};},[doc,tables,c.semesters]);
 const items=doc.evaluations.find(e=>e.semester===semester)?.items??[];
 const [resolvedStandards,setResolvedStandards]=useState<Row<"achievement_standards">[]>([]);
 const standards=[...(c.teaching?.standards??[]),...resolvedStandards.filter(s=>!c.teaching?.standards.some(t=>t.id===s.id))];
 const standardContext=c.teaching?{...c,teaching:{...c.teaching,standards}}:c;
 const referenceOptions={standards:standards.map(s=>({id:s.id,label:"["+s.code+"] "+s.content})),assessment:items.map(i=>({id:i.id,label:i.name+" · "+(i.period||"시기 미정")}))};
 useEffect(()=>{onDirtyChange(dirty);},[dirty,onDirtyChange]);
 useEffect(()=>{onSavingChange(saving);},[saving,onSavingChange]);
 useEffect(()=>{let active=true;async function load(){
  try{
   const result=await release.read(course.id,semester);if(!active)return;
   if(!result.ok){setError(result.error);return;}
   const current=input.current;
   const pinned=current.tables.find(v=>v.semester===semester)?.table;
   const otherIds=new Set(current.tables.filter(v=>v.semester!==semester).flatMap(v=>v.table.rows.map(row=>row.id)));
   const legacy=current.doc.units.filter(u=>!otherIds.has(u.id)&&unitTerm(u,course.semester,current.semesters)===semester);
   const saved=pinned ? {...result.data,payload:{source:result.data.payload?.source??null,table:pinned}} : result.data;
   setSnapshot(saved);
   if(saved.payload) {setDraft(saved.payload);return;}
   if(legacy.length){const imported=importLegacyLesson(legacy,()=>crypto.randomUUID());setSnapshot({...result.data,payload:imported});setDraft(imported);return;}
   if(yearId&&course.visibility==="workspace"){
    const current=await readTeachingTemplateCatalog(c.workspace.id,yearId);if(!active)return;
    if(!current.ok){setError(current.error);return;}
    const assignment=current.data.settings?.distributions.find(d=>d.semester===semester&&d.grade===course.grade&&d.subjectId===course.subject_id);
    if(assignment&&course.visibility==="workspace"){
     const original=await readTeachingTemplateCatalog(c.workspace.id,yearId,assignment.sourceVersion);if(!active)return;
     if(!original.ok||!original.data.settings){setError(original.ok?"배부 원본이 없습니다.":original.error);return;}
     setSeed(assignedDraft(original.data.settings,assignment));
    }
   }
  }catch{if(active)setError("작성본 또는 배부 양식을 불러오지 못했습니다.");}finally{if(active)setLoading(false);}
 }void load();return()=>{active=false;};},[course.id,course.grade,course.subject_id,course.visibility,semester,c.workspace.id,yearId,reload,course.semester,release]);
 useEffect(()=>{
  if(!active||loading||!snapshot||draft||error||!editable)return;
  let cancelled=false;
  queueMicrotask(()=>{
   if(cancelled)return;
   const initial=seed??personalDraft(()=>crypto.randomUUID());
   setAutoBaseline(JSON.stringify(initial));
   setDraft(current=>current??initial);
   setDesign(false);
  });
  return()=>{cancelled=true;};
 },[active,loading,snapshot,draft,error,editable,seed]);
 const change=(table:DynamicTable)=>{if(draft){setDraft({...draft,table:table as DraftPayload["table"]});setMessage("");setError("");}};
 async function save(){
  if(!draft||!snapshot||saving||!editable)return;
  const parsed=dynamicDraftPayloadSchema.safeParse(draft);if(!parsed.success){setError(parsed.error.issues[0]?.message??"입력값을 확인하세요.");return;}
  setSaving(true);setError("");setMessage("");
  try{
   const termIds=new Set(tables.find(x=>x.semester===semester)?.table.rows.map(row=>row.id)??[]);
   const otherIds=new Set(tables.filter(x=>x.semester!==semester).flatMap(x=>x.table.rows.map(row=>row.id)));
   const inThisTerm=(u:TeachingDocument["units"][number])=>termIds.has(u.id)||(!otherIds.has(u.id)&&unitTerm(u,course.semester,c.semesters)===semester);
   const units=[...doc.units.filter(u=>!inThisTerm(u)),...projectLessonTable(parsed.data.table,doc.units.filter(inThisTerm))];
   const result=await release.save(course.id,semester,course.version,snapshot.version,parsed.data,units);
   if(!result.ok){setError(result.error);return;}
   setSnapshot(result.data.draft);setDraft(result.data.draft.payload);
   onSaved(result.data.course_version,result.data.document,result.data.tables);
   setMessage("교수학습계획을 저장했습니다. 저장한 내용으로 제출·출력할 수 있습니다.");
  }catch{setError("저장 결과를 확인하지 못했습니다.");}finally{setSaving(false);}
 }
 const reset=()=>{if(dirty&&!window.confirm("저장되지 않은 입력을 버릴까요?"))return;setSnapshot(null);setDraft(null);setSeed(null);setAutoBaseline(null);setError("");setMessage("");setLoading(true);setReload(n=>n+1);};
 if(loading)return <p role="status">교수학습계획을 불러오는 중…</p>;
 if(!snapshot)return <div><Notice message={error} error/><Button type="button" variant="outline" onClick={reset}>다시 불러오기</Button></div>;
 const mode=editable&&!saving?(draft?.source||!design?"write":"design"):"read";
 return <section className="dynamic-lesson-author">
  <div className="dt-lesson-heading">
    <div className="dt-lesson-meta"><h3>{semester}학기 교수학습계획</h3><span>{draft?.source?"학교 배부 양식 v"+draft.source.sourceVersion:draft?"개인 양식":seed?"배부된 양식 있음":"배부된 양식 없음"} · {snapshot.version?"저장 v"+snapshot.version:"미저장"}{dirty&&" · 저장 필요"}</span></div>
    <div className="dt-lesson-actions">
      {draft&&editable&&!draft.source&&<Button type="button" variant="outline" size="sm" disabled={saving} onClick={()=>setDesign(v=>!v)}>{design?"작성 모드":"열 구성 편집"}</Button>}
      <Button type="button" size="sm" variant="outline" disabled={saving} onClick={reset}>최신 불러오기</Button>
      {draft&&editable&&<Button type="button" size="sm" disabled={(!dirty&&!needsInitialSave)||saving} onClick={()=>void save()}>{saving?"저장 중…":"저장"}</Button>}
    </div>
  </div>
  {active&&!draft&&editable&&!error&&<div className="dt-toolbar">{seed?<Button type="button" onClick={()=>setDraft(seed)}>배부 양식으로 작성 시작</Button>:<Button type="button" onClick={()=>{setDraft(personalDraft(()=>crypto.randomUUID()));setDesign(true);}}>개인 양식으로 작성 시작</Button>}</div>}
  {!draft&&!editable&&<p className="muted-small">저장된 작성본이 없습니다.</p>}
  {draft&&<>
    <DynamicTableEditor rowDecorations={Object.fromEntries(doc.units.map(unit=>[unit.id,(unit.cross_curricular??[]).map(topic=>topic.topic_name).filter(Boolean)]))} table={draft.table} mode={mode} rowAnchorPrefix="lesson-" frameless keyboardNavigation shortcutRowAdd documentCells academicYear={c.year?.year} semester={semester} historyKey={snapshot.version} allowRows={editable&&!saving} references={referenceOptions} onChange={change} renderCell={({column,value,change:write})=>{
      const v=isReference(value)?value:{ids:[],note:""};
      if(column.type==="standards")return <div className="dt-reference"><StandardPicker context={standardContext} value={v.ids} onChange={ids=>write({...v,ids})} subject={course.subject_name} grade={course.grade} label={column.name+" 선택"} onResolvedStandard={s=>setResolvedStandards(prev=>prev.some(t=>t.id===s.id)?prev:[...prev,s])} disabled={!editable||saving}/><textarea data-dt-primary={!standards.length||undefined} aria-label={column.name+" 설명"} placeholder="기준을 연결하지 않아도 직접 입력할 수 있어요." value={v.note} rows={2} onChange={e=>write({...v,note:e.target.value})}/></div>;
      if(column.type==="assessment")return <AssessmentCell items={items} value={v} change={write} disabled={!editable||saving} label={column.name}/>;
      if(column.type==="calendar")return <textarea aria-label={column.name} value={v.note} rows={2} onChange={e=>write({...v,note:e.target.value})}/>;
      return undefined;
    }}/>
    <details className="dt-lesson-help"><summary>작성 안내 및 점검 · 확인 필요 {tableIssues(draft.table).length}건</summary><p>저장한 표가 제출·검토·출력에 사용됩니다. 주차 행은 학사일정 변경과 독립적으로 관리합니다. 필수 항목은 초안 저장을 제한하지 않습니다. 보기 너비 조절은 작성 양식이나 출력물의 너비를 변경하지 않습니다.</p></details>
  </>}
  <Notice message={error} error/><Notice message={message}/>
 </section>;
}
function AssessmentCell({items,value,change,disabled,label}:{items:AssessmentItem[];value:{ids:string[];note:string};change:(v:{ids:string[];note:string})=>void;disabled:boolean;label:string}){
 const [open,setOpen]=useState(false);
 return <div className="dt-reference"><Button type="button" size="sm" variant="outline" onClick={()=>setOpen(true)}>{value.ids.length?value.ids.map(id=>items.find(i=>i.id===id)?.name??"연결 확인").join(", "):"평가 영역 선택"}</Button><textarea data-dt-primary={!items.length||undefined} aria-label={label+" 설명"} placeholder="평가계획을 연결하지 않아도 직접 입력할 수 있어요." disabled={disabled} value={value.note} rows={2} onChange={e=>change({...value,note:e.target.value})}/>
 <Modal open={open} onOpenChange={setOpen} title="평가 영역 선택"><p className="muted-small">해당 학기의 평가계획을 연결합니다. 새 평가 영역은 평가계획을 먼저 저장한 뒤 연결하세요.</p>{items.map(i=><label key={i.id} className="template-check"><input type="checkbox" disabled={disabled} checked={value.ids.includes(i.id)} onChange={e=>change({...value,ids:e.target.checked?[...value.ids,i.id]:value.ids.filter(id=>id!==i.id)})}/>{i.name||"이름 없음"} · {i.period||"시기 미정"}</label>)}{!items.length&&<p>등록된 평가 영역이 없습니다. 설명은 직접 작성하고 나중에 연결할 수 있습니다.</p>}{value.ids.filter(id=>!items.some(i=>i.id===id)).map(id=><Button key={id} type="button" variant="outline" disabled={disabled} onClick={()=>change({...value,ids:value.ids.filter(x=>x!==id)})}>삭제된 평가 연결 해제</Button>)}<Button type="button" onClick={()=>setOpen(false)}>선택 완료</Button></Modal>
 </div>;
}
