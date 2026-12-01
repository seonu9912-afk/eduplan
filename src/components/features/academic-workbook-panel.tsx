"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InlineNotice, useMutation } from "@/components/common";
import { downloadBlob } from "@/lib/academic-files";
import type { ExportData } from "@/lib/academic-workbook";
import { exportKinds, type ExportKind } from "@/lib/academic-school-report";
import type { AnnualPlan, calculateAcademic } from "@/lib/academic";
import type { AcademicConfirmation } from "@/lib/academic-confirmation";

export function AcademicWorkbookPanel({year,plan,context,schoolName,currentStatus,confirmed,currentReport,currentReportLabel}:{year:number;plan:AnnualPlan;context:ExportData;schoolName:string;currentStatus:string;confirmed:AcademicConfirmation|null;currentReport?:ReturnType<typeof calculateAcademic>;currentReportLabel?:string}){
 const [paper,setPaper]=useState<"A3"|"A4">("A3"),[semester,setSemester]=useState(0),[grade,setGrade]=useState(0),[useConfirmed,setUseConfirmed]=useState(false);
 const [selected,setSelected]=useState<ExportKind[]>(["monthly","weekly","creative","annual"]);
 const mutation=useMutation();
 const snapshot=useConfirmed?confirmed:null,source=snapshot?.source??context;
 const hwpxCount=selected.filter(k=>k==="monthly"||k==="weekly"||k==="creative").length;
 function output(format:"xlsx"|"hwpx"){
  return mutation.execute(async()=>{
   try{
    const options={paper,grade:source.grades.includes(grade)?grade:0,semester,selected};
    const {exportSchoolExcel,exportSchoolHwpx}=await import("@/lib/academic-school-export");
    const fn=format==="xlsx"?exportSchoolExcel:exportSchoolHwpx;
    const buffer=await fn(year,snapshot?.document??plan,source,options,schoolName,snapshot?"확정 "+snapshot.at.slice(0,10):[currentStatus,currentReportLabel].filter(Boolean).join(" · "),snapshot?undefined:currentReport);
    const suffix=semester?semester+"학기":"전체학기";
    downloadBlob(new Uint8Array(buffer),year+"학년도_"+schoolName+"_학사일정_"+suffix+"."+format,format==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"application/hwp+zip");
    return {ok:true,data:undefined};
   }catch(error){return {ok:false,error:error instanceof Error?error.message:"파일을 생성하지 못했습니다."};}
  });
 }
 return <section className="panel annual-section">
  <h2>출력</h2><p>학교 교육계획 및 업무 관리에 필요한 자료를 선택하세요.</p>
  <div className="annual-form-grid">
   <label className="annual-field">출력할 편성안<select value={snapshot?"confirmed":"current"} onChange={e=>{setUseConfirmed(e.target.value==="confirmed");setGrade(0);}}><option value="current">현재 편성안</option>{confirmed&&<option value="confirmed">마지막 확정본</option>}</select></label>
   <label className="annual-field">Excel 인쇄 용지<select value={paper} onChange={e=>setPaper(e.target.value==="A4"?"A4":"A3")}><option value="A3">A3 가로</option><option value="A4">A4 가로</option></select></label>
   <label className="annual-field">대상 학기<select value={semester} onChange={e=>setSemester(Number(e.target.value))}><option value={0}>전체 학기</option><option value={1}>1학기</option><option value={2}>2학기</option></select></label>
   <label className="annual-field">대상 학년<select value={grade} onChange={e=>setGrade(Number(e.target.value))}><option value={0}>전체 학년</option>{source.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></label>
  </div>
  <div className="annual-form-grid">{exportKinds.map(([key,title,description])=><label key={key} className="annual-field" style={{border:"1px solid var(--border)",borderRadius:8,padding:12}}><span><input type="checkbox" checked={selected.includes(key)} onChange={e=>setSelected(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/> {title}</span><small>{description}</small></label>)}</div>
  <p>{snapshot?"마지막 확정본은 저장 당시 학사일정 자료를 그대로 사용합니다.":currentReportLabel}</p><p>연간 학사력은 전체 학년도 기준이며, 월별 달력은 선택 학기에 포함된 월 전체를 표시합니다. 한글 출력은 주요 학사일정·주별 현황·창체 운영계획표 중 선택한 자료만 생성합니다.</p>
  <div className="ar-tools"><Button disabled={mutation.pending||!selected.length} onClick={()=>output("xlsx")}>Excel 저장 ({selected.length}종)</Button><Button variant="outline" disabled={mutation.pending||!hwpxCount} onClick={()=>output("hwpx")}>한글(HWPX) 저장 ({hwpxCount}종)</Button></div>
  <p className="ar-muted">한글 출력은 편집 가능한 표 형식이며, 원본 학교 양식과 페이지 나눔은 다를 수 있습니다.</p><InlineNotice mutation={mutation}/>
 </section>;
}
