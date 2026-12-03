"use client";

import { useState } from "react";
import { TeachingPrint } from "@/components/features/teaching/teaching-print";
import { DynamicLessonAuthor } from "@/components/features/teaching/dynamic-lesson-author";
import "@/components/features/teaching/teaching-display.css";
import { draftSnapshotSchema,dynamicDraftPayloadSchema,personalDraft,type DraftSnapshot } from "@/lib/dynamic-teaching-draft";
import type { LessonTables } from "@/lib/dynamic-lesson-bridge";
import { emptyAssessment,emptyTeachingDocument,unitSchema } from "@/lib/teaching";
import { z } from "zod";
import { recoveryPreviewContext } from "../fixture";

const key="eduplan-editor-verification-v1";
const id=(n:number)=>`98de0000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const noop=()=>{};
function setup(){
  const context=recoveryPreviewContext();
  const course={...context.teaching!.courses[0],grade:1,semester:2};
  const document=emptyTeachingDocument(2);
  document.evaluations[0].items=[{...emptyAssessment(),id:id(11),name:"작품 비교 발표",period:"9~10월"}];
  context.teaching!.standards=[...["맥락에 비추어 글의 의미를 설명한다.","표현 효과를 근거와 함께 설명한다."].map((content,index)=>({
    id:id(20+index),code:`9국02-0${index+1}`,content,curriculum_version:"2022 개정",subject:"국어",grade_band:"1~3학년",school_type:"중학교",
    workspace_id:context.workspace.id,created_by:context.userId,created_at:"2027-02-01T00:00:00Z",source:"가상 검증 자료",
  }))];
  let serial=40;
  const initial=personalDraft(()=>id(serial++));
  initial.table.columns=initial.table.columns.map(c=>["base:content","base:method","base:assessment_method","base:alignment"].includes(c.id)?
    {...c,options:{...c.options,appearance:{group:"수업-평가 계획",wrap:true,merge:true,print:true,style:{v:"top"}}}}:c);
  const seed:DraftSnapshot={version:0,payload:{...initial,source:{templateId:id(30),sourceVersion:1}},updated_at:null};
  const read=()=>draftSnapshotSchema.parse(JSON.parse(localStorage.getItem(key)??JSON.stringify(seed)));
  const release={
    async read(){return {ok:true as const,data:read()};},
    async save(_id:string,_sem:number,version:number,expected:number,input:unknown,units:unknown){
      const current=read();
      if(current.version!==expected)return {ok:false as const,error:"가상 작성본의 저장 버전이 달라졌습니다."};
      const table=dynamicDraftPayloadSchema.parse(input);
      const draft={...current,version:current.version+1,payload:table};
      const parsed={...document,units:z.array(unitSchema).parse(units)};
      localStorage.setItem(key,JSON.stringify(draft));
      return {ok:true as const,data:{draft,course_version:version+1,document:parsed,tables:[{semester:2 as const,table:table.table}]}};
    },
  };
  return {context,course,document,release};
}
export function TeachingEditorLab(){
  const [model]=useState(setup);
  const [course,setCourse]=useState(model.course);
  const [doc,setDoc]=useState(model.document);
  const [tables,setTables]=useState<LessonTables>([]);
  const [showReport,setShowReport]=useState(false);
  return <main className="workspace-content"><h1>중학교 1학년 국어 2학기 편집 검증</h1>
    <p>가상 학교 자료 · 이 브라우저에만 저장됩니다.</p>
    <DynamicLessonAuthor context={model.context} course={course} semester={2} document={doc} editable tables={tables} release={model.release}
      onSaved={(version,d,t)=>{setCourse(c=>({...c,version}));setDoc(d);setTables(t);}} onDirtyChange={noop} onSavingChange={noop}/>
    {!!tables.length&&<button type="button" onClick={()=>setShowReport(v=>!v)}>가상 검토·출력</button>}
    {showReport&&<TeachingPrint context={model.context} course={course} document={doc} mode="lesson" dirty={false} preview lessonTables={tables}/>}
  </main>;
}
