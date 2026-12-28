"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useEffect,useRef,useState,useImperativeHandle,type Ref} from "react";
import {OperatingPlan,type PlanFlow} from "./operating-plan";
import {emptyAssessment} from "@/lib/teaching";
import {reconcilePlanTable,projectOperatingPlan,updateEvaluation,type PlanTable} from "@/lib/operating-plan";
import {createPortal} from "react-dom";
import {PageToolbar} from "@/components/ui/page-toolbar";
import {Button} from "@/components/ui/button";
import {Notice} from "@/components/common";
import {TableDataPanel} from "@/components/ui/dynamic-table-data-panel";
import {Link2,RefreshCw,CalendarRange} from "lucide-react";
import {DynamicTableEditor} from "@/components/ui/dynamic-table";
import {CourseEducationAssignments} from "./course-education-assignments";
import {StandardPicker} from "./standards-picker";
import {readDynamicTeachingDraft,saveDynamicLessonRelease} from "@/app/dynamic-teaching-draft-actions";
import {readTeachingTemplateCatalog} from "@/app/teaching-template-catalog-actions";
import {assignedDraft,personalWeeklyDraft,replacePersonalWeeks,dynamicDraftPayloadSchema,type DraftPayload,type DraftSnapshot} from "@/lib/dynamic-teaching-draft";
import {type DynamicTable,type TableRow,isReference,tableIssues} from "@/lib/dynamic-table";
import {linkedTeachingCalendar} from "@/lib/teaching-calendar-context";
import {calendarChoices,appendCalendarNotes} from "@/lib/teaching-calendar-choices";
import {importLegacyLesson, projectLessonTable, unitTerm, type LessonTables} from "@/lib/dynamic-lesson-bridge";
import type {Context,Row} from "@/lib/models";
import type {TeachingDocument} from "@/lib/teaching";
import type {AssessmentItem} from "@/lib/teaching";
const liveRelease={read:readDynamicTeachingDraft,save:saveDynamicLessonRelease};
export type LessonMenuHost = {element: HTMLElement; close: () => void};
export type LessonActions = {replaceTable:(next:PlanTable)=>void;save:()=>Promise<void>;openImport:()=>void};
type Props={feedbackHost?:HTMLElement|null;actions?:Ref<LessonActions>;recoveryTable?:PlanTable;onRecovered?:(lesson:undefined)=>void;flow?:PlanFlow;onLiveTable?:(t:PlanTable|null)=>void;controlsHost?:HTMLElement|null;menuHost?:LessonMenuHost|null;active?:boolean;release?:typeof liveRelease;context:Context;course:Row<"teaching_courses">;semester:1|2;document:TeachingDocument;editable:boolean;tables:LessonTables;onSaved:(version:number,doc:TeachingDocument,tables:LessonTables)=>void;onDirtyChange:(dirty:boolean)=>void;onSavingChange:(saving:boolean)=>void};
export function DynamicLessonAuthor({feedbackHost,actions,active=true,flow,onLiveTable,recoveryTable,onRecovered,controlsHost,menuHost,context:c,course,semester,document:doc,editable,tables,onSaved,onDirtyChange,onSavingChange,release=liveRelease}:Props){
 const [snapshot,setSnapshot]=useState<DraftSnapshot|null>(null),[draft,setDraft]=useState<DraftPayload|null>(null),[seed,setSeed]=useState<DraftPayload|null>(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[reload,setReload]=useState(0);
 const [autoBaseline,setAutoBaseline]=useState<string|null>(null);
 const [externalEdit,setExternalEdit]=useState<{before:DynamicTable}|null>(null);
 const dirty=!!draft&&JSON.stringify(draft)!==(snapshot?.payload?JSON.stringify(snapshot.payload):autoBaseline??"null");
 const needsInitialSave=!!draft&&(!snapshot?.payload||!tables.some(t=>t.semester===semester));
 const changed=dirty||needsInitialSave||!!flow?.dirty;
 useEffect(()=>{
  if(!recoveryTable||!draft||loading||!editable)return;
  let active=true;
  queueMicrotask(()=>{
   if(!active)return;
   setExternalEdit({before:draft.table});setDraft({...draft,table:recoveryTable});onRecovered?.(undefined);
  });
  return()=>{active=false;};
 },[draft,recoveryTable,loading,editable,onRecovered]);
 const yearId=c.year?.id;
 useEffect(()=>{onLiveTable?.(draft?.table??null);},[draft,onLiveTable]);
 const assessment=doc.evaluations.find(e=>e.semester===semester);
 const input = useRef({doc, tables, semesters:c.semesters, calendar:c});
 useEffect(()=>{input.current={doc,tables,semesters:c.semesters,calendar:c};},[doc,tables,c]);
 const items=doc.evaluations.find(e=>e.semester===semester)?.items??[];
 const [resolvedStandards,setResolvedStandards]=useState<Row<"achievement_standards">[]>([]);
 const standards=[...(c.teaching?.standards??[]),...resolvedStandards.filter(s=>!c.teaching?.standards.some(t=>t.id===s.id))];
 const standardContext=c.teaching?{...c,teaching:{...c.teaching,standards}}:c;
 const referenceOptions={standards:standards.map(s=>({id:s.id,label:"["+s.code+"] "+s.content})),assessment:items.map(i=>({id:i.id,label:i.name+" · "+(i.period||"시기 미정")}))};
 useEffect(()=>{onDirtyChange(dirty||!!recoveryTable);},[dirty,recoveryTable,onDirtyChange]);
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
   try{
    const initial=seed??personalWeeklyDraft(linkedTeachingCalendar(input.current.calendar,semester,course.grade).weeks,()=>crypto.randomUUID());
    setAutoBaseline(JSON.stringify(initial));
    setDraft(current=>current??initial);
   }catch(e){setError(e instanceof Error?e.message:"주차 양식을 생성하지 못했습니다.");}
  });
  return()=>{cancelled=true;};
 },[active,loading,snapshot,draft,error,editable,seed,semester,course.grade]);
 const change=(table:DynamicTable)=>{if(draft){setDraft({...draft,table:table as DraftPayload["table"]});setMessage("");setError("");}};
 async function save(){
  if(!draft||!snapshot||saving||!editable||recoveryTable)return;
  const parsed=dynamicDraftPayloadSchema.safeParse(flow?.dirty&&assessment?{...draft,table:reconcilePlanTable(draft.table,assessment)}:draft);if(!parsed.success){setError(parsed.error.issues[0]?.message??"입력값을 확인하세요.");return;}
  setSaving(true);setError("");setMessage("");
  try{
   const termIds=new Set(tables.find(x=>x.semester===semester)?.table.rows.map(row=>row.id)??[]);
   const otherIds=new Set(tables.filter(x=>x.semester!==semester).flatMap(x=>x.table.rows.map(row=>row.id)));
   const inThisTerm=(u:TeachingDocument["units"][number])=>termIds.has(u.id)||(!otherIds.has(u.id)&&unitTerm(u,course.semester,c.semesters)===semester);
   const units=[...doc.units.filter(u=>!inThisTerm(u)),...projectLessonTable(parsed.data.table,doc.units.filter(inThisTerm))];
   const plan=flow?.dirty?projectOperatingPlan(doc,parsed.data.table,tables,semester,course.semester,c.semesters):undefined;
   const result=await release.save(course.id,semester,course.version,snapshot.version,parsed.data,plan?undefined:units,plan);
   if(!result.ok){setError(result.error);return;}
   setSnapshot(result.data.draft);setDraft(result.data.draft.payload);
   onSaved(result.data.course_version,result.data.document,result.data.tables);
   setMessage(plan?"주차표와 평가계획을 함께 저장했습니다.":"교수학습계획을 저장했습니다. 저장한 내용으로 제출·출력할 수 있습니다.");
  }catch{setError("저장 결과를 확인하지 못했습니다.");}finally{setSaving(false);}
 }
 const [importOpen,setImportOpen]=useState(false);
 const replaceTable=(next:PlanTable)=>{
   if(!draft||!editable||saving)return;
   setExternalEdit({before:draft.table});
   change(next);
 };
 useImperativeHandle(actions,()=>({replaceTable,save,openImport:()=>setImportOpen(true)}));
 const reset=async ()=>{if(dirty&&flow?.dirty){setError("평가계획과 함께 편집 중입니다. 문서 저장 후 다시 불러오세요.");return;}if(dirty&&!(await confirmDialog("저장되지 않은 입력 또는 연결 작성본을 버릴까요?")))return;setExternalEdit(null);setSnapshot(null);setDraft(null);setSeed(null);setAutoBaseline(null);setError("");setMessage("");setLoading(true);setReload(n=>n+1);};
 if(loading)return <p role="status">교수학습계획을 불러오는 중…</p>;
 if(!snapshot)return <div><Notice message={error} error/><Button type="button" variant="outline" onClick={reset}>다시 불러오기</Button></div>;
 const mode=editable&&!saving?"write":"read";
 const calendar=linkedTeachingCalendar(c,semester,course.grade);
 const clearWrittenContent=async ()=>{
  if(!draft||!editable||saving||!draft.table.rows.length)return;
  if(!(await confirmDialog(semester+"학기 교수학습계획의 입력 내용을 비울까요? 열·행·월·주차·날짜·표 서식은 유지합니다. 평가 연결 및 현재 행의 교육 의무 연결도 해제합니다. 보관된 행과 기존 제출본은 유지됩니다. 저장하기 전에는 실행 취소할 수 있습니다.")))return;
  try{
   const table=draft.table;
   const timing=new Set(table.columns.filter(c=>["month","week","date","range"].includes(c.type)||["base:period","base:dayText"].includes(c.id)).map(c=>c.id));
   // Fresh row identities prevent legacy hidden unit fields from being projected
   // back into a cleared table. Preserve the row layout and cell formatting.
   const ids=new Map(table.rows.map(row=>[row.id,crypto.randomUUID()]));
   const next={...table,rows:table.rows.map(row=>({id:ids.get(row.id)!,cells:Object.fromEntries(Object.entries(row.cells).filter(([id])=>timing.has(id)))})),
    ...(table.presentation?{presentation:{merges:table.presentation.merges.map(merge=>({...merge,rowIds:merge.rowIds.map(id=>ids.get(id)??id)})),styles:table.presentation.styles.map(style=>({...style,rowId:ids.get(style.rowId)??style.rowId}))}}:{}),
    ...(table.educationLinks?{educationLinks:{...table.educationLinks,links:table.educationLinks.links.filter(link=>!ids.has(link.row_id))}}:{})};
   const parsed=dynamicDraftPayloadSchema.parse({...draft,table:next});
   setExternalEdit({before:table});change(parsed.table);
   setMessage("작성 내용을 비웠습니다. 양식과 주차는 유지됩니다. 저장하면 반영됩니다.");
  }catch(e){setError(e instanceof Error?e.message:"작성 내용을 비우지 못했습니다.");}
 };
 const rebuildWeeks=async ()=>{
  if(!draft||draft.source||!editable||saving||!calendar.weeks.length)return;
  if(!(await confirmDialog("현재 "+draft.table.rows.length+"개 행을 보관함으로 옮기고, 학사일정 기준 "+calendar.weeks.length+"개 주차 행으로 다시 작성할까요? 기존 수업 내용·평가 연결·시수를 새 주차에 자동 복제하지 않습니다. 저장하기 전에는 기존 저장 문서에 반영되지 않습니다.")))return;
  try{const next=replacePersonalWeeks(draft.table,calendar.weeks,()=>crypto.randomUUID());setExternalEdit({before:draft.table});change(next);setMessage("주차별 행을 생성했습니다. 이전 행은 표의 보관함에서 복원할 수 있습니다.");}catch(e){setError(e instanceof Error?e.message:"주차 양식을 생성하지 못했습니다.");}
 };
 const sheet=draft&&<>
    <DynamicTableEditor rowDecorations={Object.fromEntries(doc.units.map(unit=>[unit.id,(unit.cross_curricular??[]).map(topic=>topic.topic_name).filter(Boolean)]))} table={draft.table} mode={mode} rowAnchorPrefix="lesson-" frameless shortcutRowAdd inlineReferenceTypes={["standards","assessment","calendar"]} allowColumnSettings={editable&&!saving&&!draft.source} academicYear={c.year?.year} semester={semester} historyKey={snapshot.version} externalEdit={externalEdit} allowRows={editable&&!saving} references={referenceOptions} onChange={change}
      renderReference={flow?(column,id,label)=>column.type==="assessment"?
        <button type="button" className="op-linked" onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();flow.onAssessment(id);}}>★ {label} →</button>:undefined:undefined}
      renderCell={({column,row,value,change:write})=>{
      const v=isReference(value)?value:{ids:[],note:""};
      if(column.type==="standards")return <StandardPicker sidePanel context={standardContext} value={v.ids} onChange={ids=>write({...v,ids})} subject={course.subject_name} grade={course.grade} label={column.name+" 선택"} onResolvedStandard={s=>setResolvedStandards(prev=>prev.some(t=>t.id===s.id)?prev:[...prev,s])} disabled={!editable||saving}/>;
      if(column.type==="assessment")return <AssessmentCell items={items} onOpen={flow?.onAssessment} onCreate={flow&&assessment&&items.length<200?name=>{
        const item={...emptyAssessment(),name};
        flow.onChange(updateEvaluation(doc,{...assessment,items:[...items,item]}));
        return item.id;
      }:undefined} value={v} change={write} disabled={!editable||saving} label={column.name}/>;
      if(column.type==="calendar")return <CalendarCell events={c.events} row={row} table={draft.table} grade={course.grade} yearId={yearId} workspaceId={c.workspace.id} value={v} change={write} disabled={!editable||saving} label={column.name}/>;
      return undefined;
    }}/>
    <div className="dt-lesson-statusbar">
    <div className="dt-lesson-meta"><h3 className="dt-lesson-accessible-title">{semester}학기 교수학습계획</h3><span>{draft?.source?"학교 배부 양식 v"+draft.source.sourceVersion:draft?"개인 양식":seed?"배부된 양식 있음":"배부된 양식 없음"} · {snapshot.version?"저장 v"+snapshot.version:"미저장"}{dirty&&" · 저장 필요"}</span></div>
    <div className="dt-lesson-assignment-strip"><CourseEducationAssignments key={course.id+":"+semester+":"+reload} context={c} course={course} semester={semester} table={draft?.table} editable={editable&&!saving} onLinkChange={links=>{if(draft&&editable&&!saving){setExternalEdit({before:draft.table});change({...draft.table,educationLinks:links});}}}/></div>
    <details className="dt-lesson-help"><summary>작성 안내 및 점검 · 확인 필요 {tableIssues(draft.table).length}건</summary><p>저장한 표가 제출·검토·출력에 사용됩니다. 주차 행은 학사일정 변경과 독립적으로 관리합니다. 필수 항목은 초안 저장을 제한하지 않습니다. 열 제목은 선택, 화살표는 열 메뉴, 데이터 연결 버튼은 오른쪽 패널을 엽니다. 학교 배부 양식은 구성 변경이 제한됩니다. 헤더 경계를 끌어 조절하는 보기 너비는 출력물에 반영되지 않습니다.</p></details>
    </div>
 </>;
 return <section className="dynamic-lesson-author">
  {controlsHost?createPortal(!(flow&&active)&&draft&&editable&&<>{error&&<Notice message={error} error/>}<Button type="button" size="sm" disabled={!changed||saving} onClick={()=>void save()}>{saving?"저장 중…":"저장"}</Button></>,controlsHost):null}
  {active&&menuHost?createPortal(<>
      {draft&&editable&&<Button type="button" variant="ghost" disabled={saving} onClick={()=>{menuHost.close();setImportOpen(true);}}>HWPX 가져오기</Button>}
      {draft&&!draft.source&&editable&&<Button type="button" variant="ghost" disabled={saving||!calendar.weeks.length} onClick={()=>{menuHost.close();rebuildWeeks();}}>주차별 행 구성</Button>}
      {draft&&editable&&<Button type="button" variant="ghost" disabled={saving||!draft.table.rows.length} onClick={()=>{menuHost.close();clearWrittenContent();}}>교수학습 작성 내용 초기화</Button>}
      <Button type="button" variant="ghost" disabled={saving} onClick={()=>{menuHost.close();reset();}}>최신 불러오기</Button>
    </>,menuHost.element):null}
  {controlsHost===undefined&&<div className="dt-lesson-heading">
    <div className="dt-lesson-actions">
      {draft&&!draft.source&&editable&&<Button type="button" size="sm" variant="outline" disabled={saving||!calendar.weeks.length} onClick={rebuildWeeks}><CalendarRange aria-hidden="true"/> 주차 구성</Button>}
      {draft&&editable&&<Button type="button" size="sm" variant="outline" disabled={saving||!draft.table.rows.length} onClick={clearWrittenContent}>작성 내용 초기화</Button>}
      <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={reset} aria-label="최신 불러오기" title="최신 불러오기"><RefreshCw aria-hidden="true"/></Button>
      {draft&&editable&&<Button type="button" size="sm" disabled={!changed||saving} onClick={()=>void save()}>{saving?"저장 중…":"저장"}</Button>}
    </div>
  </div>}
  {active&&!draft&&editable&&!error&&<PageToolbar className="dt-toolbar">{seed?<Button type="button" onClick={()=>setDraft(seed)}>배부 양식으로 작성 시작</Button>:<Button type="button" onClick={()=>{try{setDraft(personalWeeklyDraft(calendar.weeks,()=>crypto.randomUUID()));}catch(e){setError(e instanceof Error?e.message:"주차 양식을 생성하지 못했습니다.");}}}>개인 양식으로 작성 시작</Button>}</PageToolbar>}
  {!draft&&!editable&&<p className="muted-small">저장된 작성본이 없습니다.</p>}
  {draft&&<>
    {flow?<OperatingPlan calendar={calendar.weeks} context={standardContext} course={course} semester={semester} doc={doc} flow={flow} table={draft.table}
       onTable={replaceTable}
       disabled={!editable||saving} error={error}
       importOpen={importOpen}
       onImportOpenChange={setImportOpen}
       canImport={course.visibility==="private"&&!draft.source&&!snapshot.payload&&!dirty&&!flow.dirty&&!doc.units.length&&!doc.report&&
         !tables.length&&!assessment?.items.length&&!assessment?.detail&&!assessment?.notes&&!assessment?.school_fields?.length&&assessment?.mode==="weighted"&&
         doc.lesson_status==="작성 중"&&assessment.status==="작성 중"&&!c.teaching?.submissions?.some(r=>r.course_id===course.id)}
       onImport={plan=>{
         setExternalEdit(null);change(plan.draft.table);
         flow.onChange(updateEvaluation({...doc,report:plan.document.report},plan.document.evaluations[0]));
       }}>
       {sheet}
     </OperatingPlan>:sheet}
  </>}
  {feedbackHost?createPortal(<><Notice message={error} error/><Notice message={message}/></>,feedbackHost):
    <>{(!flow||!draft)&&<Notice message={error} error/>}<Notice message={message}/></>}
 </section>;
}
function AssessmentCell({items,value,change,disabled,label,onOpen,onCreate}:{onOpen?:(id:string)=>void;onCreate?:(name:string)=>string;items:AssessmentItem[];value:{ids:string[];note:string};change:(v:{ids:string[];note:string})=>void;disabled:boolean;label:string}){
 const [open,setOpen]=useState(false);
 const [selected,setSelected]=useState<string[]>([]);
 const [search,setSearch]=useState("");
 const visible=items.filter(i=>(i.name+" "+(i.period??"")).includes(search.trim()));
 const setPicker=(next:boolean)=>{if(next){setSelected([...value.ids]);setSearch("");}setOpen(next);};
 const toggle=(id:string)=>setSelected(ids=>ids.includes(id)?ids.filter(v=>v!==id):[...ids,id]);
 return <div className="dt-hybrid-reference">
  <textarea data-dt-primary aria-label={label+" 설명"} placeholder="평가방법을 작성하세요." disabled={disabled} value={value.note} rows={1} onChange={e=>change({...value,note:e.target.value})}/>
  {value.ids.map(id=><small key={id} className="dt-inline-reference-label">{onOpen?<button className="op-linked" type="button" onClick={()=>onOpen(id)}>★ {items.find(i=>i.id===id)?.name||"연결 확인"} →</button>:items.find(i=>i.id===id)?.name??"연결 확인"}</small>)}
  <Button data-dt-reference-action type="button" size="sm" variant="ghost" disabled={disabled} className="dt-reference-action" onClick={()=>setPicker(!open)}><Link2 aria-hidden="true"/> {value.ids.length?"평가 연계 수정":"평가계획 연결"}</Button>
  <TableDataPanel open={open} onClose={()=>setPicker(false)} title="평가계획 연결" description="해당 학기의 평가 영역을 선택하세요. 직접 작성한 내용은 그대로 유지됩니다.">
      <input autoComplete="off" aria-label="평가 영역 검색" placeholder="평가 영역명 또는 시기 검색" value={search} onChange={e=>setSearch(e.target.value)}/>
      {onCreate&&<Button type="button" variant="outline" disabled={disabled||!search.trim()||search.trim().length>200||selected.length>=100} onClick={()=>{
        const id=onCreate(search.trim());change({...value,ids:[...selected,id]});setPicker(false);
      }}>입력한 이름으로 과제 만들고 연결</Button>}
      <div className="dt-reference-picker-list">
        {visible.map(i=><label key={i.id} className="dt-reference-choice"><input type="checkbox" checked={selected.includes(i.id)} disabled={disabled} onChange={()=>toggle(i.id)}/><span>{i.name||"이름 없음"}<small>{i.period||"시기 미정"}</small></span></label>)}
        {!visible.length&&<p className="muted-small">{items.length?"검색 결과가 없습니다.":onCreate?"검색란에 새 과제명을 입력하세요.":"등록된 평가 영역이 없습니다. 평가계획을 먼저 저장하세요."}</p>}
        {selected.filter(id=>!items.some(i=>i.id===id)).map(id=><label key={id} className="dt-reference-choice"><input type="checkbox" checked disabled={disabled} onChange={()=>toggle(id)}/><span>기존 연결 정보 확인<small>해제하면 이 연결만 제거됩니다.</small></span></label>)}
      </div>
      <div className="dt-column-dialog-actions"><Button type="button" variant="outline" onClick={()=>setPicker(false)}>취소</Button><Button type="button" disabled={disabled} onClick={()=>{change({...value,ids:selected});setPicker(false);}}>적용 ({selected.length})</Button></div>
  </TableDataPanel>
 </div>;
}

function CalendarCell({events,row,table,grade,yearId,workspaceId,value,change,disabled,label}:{events:Context["events"];row:TableRow;table:DynamicTable;grade:number;yearId:string|undefined;workspaceId:string;value:{ids:string[];note:string};change:(v:{ids:string[];note:string})=>void;disabled:boolean;label:string}){
 const [open,setOpen]=useState(false);
 const [selected,setSelected]=useState<string[]>([]);
 const [search,setSearch]=useState("");
 const [allDates,setAllDates]=useState(false);
 const choices=calendarChoices(events,table,row,grade,yearId,workspaceId);
 const visible=choices.filter(e=>(allDates||e.inWeek)&&e.label.includes(search.trim()));
 const setPicker=(next:boolean)=>{if(next){setSelected([]);setSearch("");setAllDates(!choices.some(e=>e.inWeek));}setOpen(next);};
 return <div className="dt-hybrid-reference">
  <textarea data-dt-primary aria-label={label} value={value.note} rows={1} onChange={e=>change({...value,note:e.target.value})} disabled={disabled}/>
  <Button data-dt-reference-action type="button" size="sm" variant="ghost" disabled={disabled} className="dt-reference-action" onClick={()=>setPicker(!open)}><Link2 aria-hidden="true"/> 학사일정 가져오기</Button>
  <TableDataPanel open={open} onClose={()=>setPicker(false)} title="학사일정 가져오기" description="선택한 행사명과 날짜를 비고에 추가합니다. 원본 학사일정이 변경되더라도 작성한 계획은 자동으로 바뀌지 않습니다.">
    <input autoComplete="off" aria-label="학사일정 검색" placeholder="행사명 또는 날짜 검색" value={search} onChange={e=>setSearch(e.target.value)}/>
    <label className="dt-option-check"><input type="checkbox" checked={allDates} onChange={e=>setAllDates(e.target.checked)}/> 학년도 전체 일정 보기</label>
    <div className="dt-reference-picker-list">
     {visible.map(e=><label key={e.id} className="dt-reference-choice"><input type="checkbox" checked={selected.includes(e.id)} disabled={disabled} onChange={()=>setSelected(ids=>ids.includes(e.id)?ids.filter(id=>id!==e.id):[...ids,e.id])}/><span>{e.label}{e.inWeek&&<small>이 주차의 일정</small>}</span></label>)}
     {!visible.length&&<p className="muted-small">조건에 맞는 일정이 없습니다. 전체 일정 보기를 선택하거나 날짜 범위를 확인하세요.</p>}
    </div>
    <div className="dt-column-dialog-actions"><Button type="button" variant="outline" onClick={()=>setPicker(false)}>취소</Button><Button type="button" disabled={disabled||!selected.length} onClick={()=>{change({...value,note:appendCalendarNotes(value.note,choices.filter(e=>selected.includes(e.id)).map(e=>e.label))});setPicker(false);}}>삽입 ({selected.length})</Button></div>
  </TableDataPanel>
 </div>;
}
