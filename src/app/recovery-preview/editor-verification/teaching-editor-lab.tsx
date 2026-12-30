"use client";

import Link from "next/link";
import { useState,useEffect,useRef } from "react";
import {flushSync} from "react-dom";
import {jumpToPlan} from "@/components/features/teaching/operating-plan";
import type {LessonActions} from "@/components/features/teaching/dynamic-lesson-author";
import type {PlanTable} from "@/lib/operating-plan";
import { TeachingReportView } from "@/components/features/teaching/teaching-print";
import { CollectionTargetEditor } from "@/components/features/teaching/collection-target-editor";
import { teachingCollectionTargets,type CollectionTargetSnapshot } from "@/lib/teaching-collection-targets";
import { ReceivedWritingRequests } from "@/components/features/teaching/writing-request-panel";
import type { TeachingWritingRequest } from "@/lib/teaching-writing-request";
import { AssessmentPlan } from "@/components/features/teaching/assessment-plan";
import { WeekDistributionPanel } from "@/components/features/teaching/week-distribution-panel";
import { emptyCatalog } from "@/lib/teaching-template-catalog";
import { DocumentHeaderLayoutEditor } from "@/components/features/teaching/document-header-layout";
import { TeachingDocumentHeader } from "@/components/features/teaching/document-header";
import { defaultTeachingHeader, headerLayoutSchema, headerValuesSchema, visibleTeachingHeader, type TeachingHeaderLayout, type TeachingHeaderValues } from "@/lib/teaching-document-metadata";
import { DynamicLessonAuthor } from "@/components/features/teaching/dynamic-lesson-author";
import "@/components/features/teaching/teaching-display.css";
import { draftSnapshotSchema,dynamicDraftPayloadSchema,personalDraft,type DraftSnapshot } from "@/lib/dynamic-teaching-draft";
import { projectLessonTable, type LessonTables } from "@/lib/dynamic-lesson-bridge";
import { buildTeachingReport, type TeachingReport } from "@/lib/teaching-report";
import { teachingPrintHtml } from "@/lib/teaching-print-html";
import { saveDownload } from "@/components/features/teaching/report-format-editor";
import { emptyAssessment,emptyTeachingDocument,emptyUnit,teachingDocumentSchema,unitSchema,type TeachingDocument } from "@/lib/teaching";
import { z } from "zod";
import { recoveryPreviewContext } from "../fixture";

const key="eduplan-editor-verification-v1";
const id=(n:number)=>`98de0000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const noop=()=>{};
function setup(independent:boolean,planGrade:number){
  const storageKey=planGrade?key+":plan"+planGrade:key;
  const context=recoveryPreviewContext();
  const course={...context.teaching!.courses[0],grade:1,semester:2};
  if(planGrade){
    course.grade=planGrade;course.subject_name="국어";course.visibility="private";context.year!.year=2026;
  }
  const document=emptyTeachingDocument(2);
  document.evaluations[0].items=[{...emptyAssessment(),id:id(11),name:"작품 비교 발표",period:"9~10월"}];
  context.teaching!.standards=[...["맥락에 비추어 글의 의미를 설명한다.","표현 효과를 근거와 함께 설명한다."].map((content,index)=>({
    id:id(20+index),code:`9국02-0${index+1}`,content,curriculum_version:"2022 개정",subject:"국어",grade_band:"1~3학년",school_type:"중학교",
    workspace_id:context.workspace.id,created_by:context.userId,created_at:"2027-02-01T00:00:00Z",source:"가상 검증 자료",
  }))];
  if(independent){context.teaching!.standards=[];document.evaluations[0].items=[];context.hasOfficialCalendar=false;}
  let serial=40;
  const initial=personalDraft(()=>id(serial++));
  document.units=[{...emptyUnit(),id:initial.table.rows[0].id,cross_curricular:[{
    topic_id:id(50),topic_name:"가상 주제: 민주시민교육",hours:1,note:"토론 규칙 만들기",
  }]}];
  initial.table.columns=initial.table.columns.map(c=>["base:content","base:method","base:assessment_method","base:alignment"].includes(c.id)?
    {...c,options:{...c.options,appearance:{group:"수업-평가 계획",wrap:true,merge:true,print:true,style:{v:"top"}}}}:c);
  const seed:DraftSnapshot={version:0,payload:{...initial,source:{templateId:id(30),sourceVersion:1}},updated_at:null};
  if(planGrade){seed.payload=null;document.evaluations[0].items=[];document.units=[];}
  const readAssessment=()=>teachingDocumentSchema.parse(JSON.parse(localStorage.getItem(storageKey+":assessment")??JSON.stringify(document))).evaluations;
  const saveAssessment=(next:TeachingDocument)=>localStorage.setItem(storageKey+":assessment",JSON.stringify(teachingDocumentSchema.parse(next)));
  const read=()=>draftSnapshotSchema.parse(JSON.parse(localStorage.getItem(storageKey)??JSON.stringify(seed)));
  const release={
    async read(){return {ok:true as const,data:read()};},
    async save(_id:string,_sem:number,version:number,expected:number,input:unknown,units:unknown,plan?:unknown){
      const current=read();
      if(current.version!==expected)return {ok:false as const,error:"가상 작성본의 저장 버전이 달라졌습니다."};
      const table=dynamicDraftPayloadSchema.parse(input);
      const draft={...current,version:current.version+1,payload:table};
      const parsed=plan?teachingDocumentSchema.parse(plan):{...document,evaluations:independent?document.evaluations:readAssessment(),units:z.array(unitSchema).parse(units)};
      if(planGrade)saveAssessment(parsed);
      localStorage.setItem(storageKey,JSON.stringify(draft));
      return {ok:true as const,data:{draft,course_version:version+1,document:parsed,tables:[{semester:2 as const,table:table.table}]}};
    },
  };
  const headerKey=key+":header";
  const headerValues=()=>headerValuesSchema.parse(JSON.parse(localStorage.getItem(headerKey)??"{}"));
  const readLayout=()=>headerLayoutSchema.parse(JSON.parse(localStorage.getItem(headerKey+":layout")??JSON.stringify(defaultTeachingHeader())));
  const loadHeader=async()=>({ok:true as const,data:{layout:readLayout(),values:headerValues()}});
  const saveLayout=(layout:TeachingHeaderLayout)=>localStorage.setItem(headerKey+":layout",JSON.stringify(headerLayoutSchema.parse(layout)));
  const saveHeader=(values:TeachingHeaderValues)=>localStorage.setItem(headerKey,JSON.stringify({...headerValues(),...values}));
  const colleagueContext={...context,teaching:{...context.teaching!,courses:[{...course,subject_id:context.subjects[0].id,
    visibility:"workspace",owner_id:id(190),teacher_id:null}],editors:[]}};
  const requests:TeachingWritingRequest[]=[{id:id(191),semester:2,templateId:id(30),sourceVersion:1,title:"가상 전체 교원 작성 요청",deadline:null,
    note:"",publishedAt:"2027-08-01T00:00:00Z"}];
  const loadRequests=async()=>({ok:true as const,data:requests});
  const noCreate=async()=>({ok:false as const,error:"이 검증에서는 기존 문서만 열 수 있어요."});
  return {readPlan:()=>teachingDocumentSchema.parse(JSON.parse(localStorage.getItem(storageKey+":assessment")??JSON.stringify(document))),context,course,document,read,release,loadHeader,saveHeader,readLayout,saveLayout,readAssessment,saveAssessment,colleagueContext,loadRequests,noCreate,headerValues};
}
export function TeachingEditorLab({independent=false,planGrade=0}:{independent?:boolean;planGrade?:number}){
  const [model]=useState(()=>setup(independent,planGrade));
  const [weekCatalog,setWeekCatalog]=useState(emptyCatalog);
  const [weeksOpen,setWeeksOpen]=useState(false);
  const [requestsOpen,setRequestsOpen]=useState(false);
  const [collectionOpen,setCollectionOpen]=useState(false);
  const [collection,setCollection]=useState<CollectionTargetSnapshot>({version:0,targets:[]});
  const [openedRequest,setOpenedRequest]=useState("");
  const [assessmentOpen,setAssessmentOpen]=useState(false);
  const [lessonDirty,setLessonDirty]=useState(false);
  const [liveTable,setLiveTable]=useState<PlanTable|null>(null);
  const [feedback,setFeedback]=useState<HTMLDivElement|null>(null);
  const actions=useRef<LessonActions>(null);
  const openAssessment=(id:string)=>{
    flushSync(()=>setAssessmentOpen(true));
    const targetId="op-"+id;
    jumpToPlan(targetId);
    requestAnimationFrame(()=>{
      const target=document.getElementById(targetId);
      if(target&&document.activeElement!==target&&(!document.activeElement||document.activeElement===document.body||!document.activeElement.closest(".assessment-doc-layout"))){
        target.focus({preventScroll:true});
      }
    });
  };
  const openLesson=(id:string)=>{flushSync(()=>setAssessmentOpen(false));jumpToPlan("lesson-"+id);};
  const [course,setCourse]=useState(model.course);
  const [layout,setLayout]=useState<TeachingHeaderLayout|null>(null);
  const [doc,setDoc]=useState(model.document);
  const [planDirty,setPlanDirty]=useState(false);
  useEffect(()=>{if(planGrade)queueMicrotask(()=>{setDoc(model.readPlan());setCourse(c=>({...c,version:model.read().version+1}));});},[model,planGrade]);
  const [tables,setTables]=useState<LessonTables>([]);
  const [report,setReport]=useState<TeachingReport|null>(null);
  const [reportError,setReportError]=useState("");
  function openReport(mode:"lesson"|"both"="lesson"){
    const saved=model.read();
    if(!saved.version||!saved.payload){setReportError("먼저 가상 작성본을 저장하세요.");return;}
    const table=saved.payload.table;
    setReportError("");
    const fields=visibleTeachingHeader(model.readLayout(),model.headerValues(),{
      school:model.context.workspace.name,grade:course.grade+"학년",subject:course.subject_name,
      hours:course.expected_hours==null?"":String(course.expected_hours),teachers:course.teacher_name,
    });
    setReport(buildTeachingReport(model.context,course,{...doc,units:projectLessonTable(table,doc.units)},
      mode,false,undefined,undefined,[{semester:2,table}],{kind:"ready",fields}));
  }
  async function download(){
    if(!report)return;
    try{
      setReportError("");
      const {exportTeachingHwpx}=await import("@/lib/teaching-hwpx");
      const bytes=await exportTeachingHwpx(report);
      saveDownload(new Blob([new Uint8Array(bytes)],{type:"application/hwp+zip"}),"가상-국어-교수학습계획.hwpx");
    }catch{setReportError("가상 HWPX 파일을 생성하지 못했습니다.");}
  }
  function openPrint(){
    if(!report)return;
    const popup=window.open("","_blank");
    if(!popup){setReportError("가상 인쇄 창을 열 수 없습니다.");return;}
    popup.opener=null;
    popup.document.open();
    popup.document.write(teachingPrintHtml(report));
    popup.document.close();
    popup.document.getElementById("print-report")?.addEventListener("click",()=>popup.print());
  }
  return <main className="workspace-content"><h1>중학교 1학년 국어 2학기 편집 검증</h1>
    <p>가상 학교 자료 · 이 브라우저에만 저장됩니다. · <Link href="/recovery-preview/sheet-lab" prefetch={false}>시트 편집기 비교</Link></p>
    <TeachingDocumentHeader context={model.context} course={course} editable blocked={false} pending={false}
      load={model.loadHeader} onEditing={noop} onSave={(values,done)=>{model.saveHeader(values);done();setCourse(c=>({...c,version:c.version+1}));}}/>
    <details onToggle={event=>{if(event.currentTarget.open&&!layout)setLayout(model.readLayout());}}>
      <summary>가상 학교 기본 정보 양식</summary>
      {layout&&<><DocumentHeaderLayoutEditor fields={layout} onChange={setLayout} disabled={false}/><button type="button"
        disabled={!headerLayoutSchema.safeParse(layout).success}
        onClick={()=>{model.saveLayout(layout);setCourse(c=>({...c,version:c.version+1}));}}>가상 기본 정보 양식 저장</button></>}
    </details>
    <details onToggle={event=>setWeeksOpen(event.currentTarget.open)}><summary>가상 학기별 기본 행 편집</summary>
      {weeksOpen&&<WeekDistributionPanel context={model.context} catalog={weekCatalog} saved={emptyCatalog()} version={0} dirty={false} disabled={false} onChange={setWeekCatalog}/>}
    </details>
    <details onToggle={event=>setRequestsOpen(event.currentTarget.open)}><summary>가상 공동작성 요청</summary>
      {requestsOpen&&<ReceivedWritingRequests context={model.colleagueContext} load={model.loadRequests} start={model.noCreate} onOpen={setOpenedRequest}/>}
      {openedRequest&&<p role="status">기존 학교 공유 문서를 조회용으로 열었습니다.</p>}
    </details>
    <details onToggle={event=>setCollectionOpen(event.currentTarget.open)}><summary>가상 수합 대상</summary>
      {collectionOpen&&<><CollectionTargetEditor key={collection.version} context={model.colleagueContext} term={2} source={collection}
        curriculum={[]} onSaved={setCollection} save={async(_workspace,_year,version)=>({ok:true,data:version+1})}/>
        <ul aria-label="가상 학년·교과 수합 목록">{teachingCollectionTargets({...model.colleagueContext,plans:[],hours:[],
          teaching:{...model.colleagueContext.teaching,collectionTargets:collection}}).map(row=><li key={row.grade+row.subjectId}>
          {row.grade}학년 {row.subjectName}: {row.exists?"학교 공유 문서 등록":"계획 미등록"}
        </li>)}</ul></>}
    </details>
    {!independent&&<nav aria-label="문서 편집 메뉴" className="ep-page-tabs">
      <button type="button" aria-pressed={!assessmentOpen} onClick={()=>setAssessmentOpen(false)}>교수학습계획</button>
      <button type="button" aria-pressed={assessmentOpen} onClick={()=>{
        if(!planGrade&&!planDirty)setDoc(current=>({...current,evaluations:model.readAssessment()}));
        setAssessmentOpen(true);
      }}>평가계획</button>
    </nav>}
    <div hidden={assessmentOpen}>
      <DynamicLessonAuthor active={!assessmentOpen} actions={actions} feedbackHost={assessmentOpen?feedback:null} onLiveTable={setLiveTable}
        flow={planGrade?{dirty:planDirty,onChange:next=>{setDoc(next);setPlanDirty(true);},onReview:()=>openReport("both"),onAssessment:openAssessment}:undefined}
        context={model.context} course={course} semester={2} document={doc} editable tables={tables} release={model.release}
        onSaved={(version,d,t)=>{setPlanDirty(false);setCourse(c=>({...c,version}));setDoc(d);setTables(t);}} onDirtyChange={setLessonDirty} onSavingChange={noop}/>
    </div>
    {!independent&&<div hidden={!assessmentOpen}>
      <div ref={setFeedback}/>
      <AssessmentPlan active={assessmentOpen} context={model.context} course={course} semester={2} doc={doc} projected={doc} table={liveTable} lessonSource="table"
        onTable={table=>actions.current?.replaceTable(table)} onChange={next=>{setDoc(next);setPlanDirty(true);}} onLesson={openLesson}
        onAssessment={openAssessment} disabled={false}/>
      {(planDirty||lessonDirty)&&<button type="button" onClick={()=>{
        if(planGrade)void actions.current?.save();
        else {model.saveAssessment(doc);setPlanDirty(false);setCourse(current=>({...current,version:current.version+1}));}
      }}>가상 평가계획 저장</button>}
    </div>}
    <button type="button" onClick={()=>openReport()}>가상 검토·출력</button>
    <button type="button" onClick={()=>openReport("both")}>가상 통합 검토·출력</button>
    {reportError&&<p role="alert">{reportError}</p>}
    {report&&<>
      <button type="button" onClick={openPrint}>가상 인쇄 미리보기</button>
      <button type="button" onClick={()=>void download()}>가상 HWPX 다운로드</button>
      <TeachingReportView report={report} preview/>
    </>}
  </main>;
}
