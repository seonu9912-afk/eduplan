"use client";
import {useState} from "react";
import {Disclosure} from "@/components/ui/disclosure";
import {DynamicTableEditor} from "@/components/ui/dynamic-table";
import {emptyTable,addColumn,addRow,defaultColumnRegistry,type DynamicTable} from "@/lib/dynamic-table";
import {saveDownload} from "./report-format-editor";
import type {ReportFormat} from "@/lib/teaching-format";
const typeFor=(key:string)=>(({month:"month",week:"week",day:"range",standards:"standards",alignment:"assessment",note:"calendar",lessons:"hours"} as Record<string,string>)[key]??"text");
function fromFormat(format:ReportFormat):DynamicTable{
  let table=emptyTable();
  for(const col of format.lesson_columns.filter(c=>c.enabled)){
    const type=typeFor(col.key);
    table=addColumn(table,{id:"legacy:"+col.key,name:col.label,type,typeVersion:defaultColumnRegistry.get(type)?.version??1,width:Math.max(85,Math.min(300,col.width*12)),options:{}});
  }
  return addRow(addRow(addRow(table,"preview-1"),"preview-2"),"preview-3");
}
export function TableFoundationPreview({format}:{format:ReportFormat}){
  const [table,setTable]=useState(()=>fromFormat(format));
  const [mode,setMode]=useState<"design"|"write">("design");
  return <Disclosure compact label="새 동적 표 편집기 · 개발 미리보기">
    <p className="muted-small">기존 공통 양식을 바탕으로 새 열 구성과 입력 유형을 시험할 수 있습니다. 이 미리보기는 실제 학교 양식·교과 계획에 저장하거나 배부하지 않습니다. 성취기준·평가·학사일정의 실제 원본 연계는 다음 단계입니다.</p>
    <div className="dt-toolbar"><button type="button" aria-pressed={mode==="design"} onClick={()=>setMode("design")}>양식 편집</button><button type="button" aria-pressed={mode==="write"} onClick={()=>setMode("write")}>교사 작성 미리보기</button><button type="button" onClick={()=>{if(window.confirm("시험 입력을 지우고 현재 공통 양식에서 다시 시작할까요?"))setTable(fromFormat(format));}}>현재 양식 불러오기</button><button type="button" onClick={()=>saveDownload(new Blob([JSON.stringify(table,null,2)],{type:"application/json"}),"동적표-시험양식.json")}>시험 데이터 내보내기</button></div>
    <DynamicTableEditor table={table} onChange={setTable} mode={mode}/>
  </Disclosure>;
}
