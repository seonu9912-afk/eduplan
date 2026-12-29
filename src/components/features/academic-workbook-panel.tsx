"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { WorkspaceSplit, WorkspaceSidebar, SidebarSection } from "@/components/ui/workspace-content";
import { CalendarRange, ClipboardList, ChartNoAxesColumn, FileSpreadsheet, FileText } from "lucide-react";
import { InlineNotice, useMutation } from "@/components/common";
import { downloadBlob } from "@/lib/academic-files";
import type { ExportData } from "@/lib/academic-workbook";
import { exportKinds, type ExportKind } from "@/lib/academic-school-report";
import type { AnnualPlan } from "@/lib/academic";

export function AcademicWorkbookPanel({year,plan,context,schoolName,lastModified}:{year:number;plan:AnnualPlan;context:ExportData;schoolName:string;lastModified:string}){
 const [paper,setPaper]=useState<"A3"|"A4">("A3"),[semester,setSemester]=useState(0),[grade,setGrade]=useState(0);
 const [selected,setSelected]=useState<ExportKind[]>(["monthly","weekly","creative","annual"]);
 const mutation=useMutation();
 const source=context;
 const supportsHwpx=(k:ExportKind)=>k==="monthly"||k==="weekly"||k==="creative";
 const hwpxCount=selected.filter(supportsHwpx).length;
 const groups: {label:string;icon:typeof CalendarRange;kinds:ExportKind[]}[]=[
  {label:"학사일정",icon:CalendarRange,kinds:["monthly","annual"]},
  {label:"교육활동 운영",icon:ClipboardList,kinds:["creative","events"]},
  {label:"수업일수·시수",icon:ChartNoAxesColumn,kinds:["weekly","hours"]},
 ];
 function output(format:"xlsx"|"hwpx"){
  return mutation.execute(async()=>{
   try{
    const options={paper,grade:source.grades.includes(grade)?grade:0,semester,selected};
    const {exportSchoolExcel,exportSchoolHwpx}=await import("@/lib/academic-school-export");
    const fn=format==="xlsx"?exportSchoolExcel:exportSchoolHwpx;
    const buffer=await fn(year,plan,source,options,schoolName,lastModified?"최종 수정 "+lastModified:"");
    const suffix=semester?semester+"학기":"전체학기";
    downloadBlob(new Uint8Array(buffer),year+"학년도_"+schoolName+"_학사일정_"+suffix+"."+format,format==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"application/hwp+zip");
    return {ok:true,data:undefined};
   }catch(error){return {ok:false,error:error instanceof Error?error.message:"파일을 생성하지 못했습니다."};}
  });
 }
 const settings=<WorkspaceSidebar className="ar-export-settings" aria-label="출력 설정">
   <SidebarSection title="출력 설정">
    <div className="ar-export-fields">
     <label>Excel 인쇄 용지<select value={paper} onChange={e=>setPaper(e.target.value==="A4"?"A4":"A3")}><option value="A3">A3 가로</option><option value="A4">A4 가로</option></select></label>
     <label>대상 학기<select value={semester} onChange={e=>setSemester(Number(e.target.value))}><option value={0}>전체 학기</option><option value={1}>1학기</option><option value={2}>2학기</option></select></label>
     <label>대상 학년<select value={grade} onChange={e=>setGrade(Number(e.target.value))}><option value={0}>전체 학년</option>{source.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></label>
    </div>
   </SidebarSection>
   <SidebarSection title="선택한 자료" detail={selected.length+"종"}>
     {selected.length?<ul className="ar-export-selected">{exportKinds.filter(([key])=>selected.includes(key)).map(([key,title])=><li key={key}>{title}</li>)}</ul>:<p className="ar-review-help">출력할 자료를 선택하세요.</p>}
     <div className="ar-export-actions"><Button disabled={mutation.pending||!selected.length} onClick={()=>output("xlsx")}><FileSpreadsheet/>Excel 저장 ({selected.length}종)</Button><Button variant="outline" disabled={mutation.pending||!hwpxCount} onClick={()=>output("hwpx")}><FileText/>한글(HWPX) 저장 ({hwpxCount}종)</Button></div>
     <InlineNotice mutation={mutation}/>
   </SidebarSection>
   <p className="ar-review-help">한글 출력은 편집 가능한 표 형식이며, 원본 학교 양식과 페이지 나눔은 다를 수 있습니다.</p>
 </WorkspaceSidebar>;
 return <WorkspaceSplit className="ar-review-workbench ar-export-workbench" sidebarWidth="clamp(280px,30%,380px)" sidebar={settings} mobileOpen>
   <section className="ar-review-main" aria-label="출력 자료">
     <div className="ar-review-heading"><h3>출력 자료</h3><span>{selected.length}종 선택</span></div>
     <p className="ar-review-help">학교 교육계획 및 업무 관리에 필요한 자료를 선택하세요.</p>
     {groups.map(({label,icon:Icon,kinds})=><section className="ar-export-group" key={label}>
       <h4><Icon aria-hidden="true"/>{label}</h4>
       <div className="ar-export-cards">{exportKinds.filter(([key])=>kinds.includes(key)).map(([key,title,description])=><label key={key} className="ar-export-card" data-selected={selected.includes(key)||undefined}>
         <input type="checkbox" checked={selected.includes(key)} onChange={e=>setSelected(old=>e.target.checked?[...old,key]:old.filter(k=>k!==key))}/>
         <span className="ar-export-card-body"><strong>{title}</strong><small>{description}</small><span className="ar-export-formats"><span data-format="xlsx"><FileSpreadsheet aria-hidden="true"/>Excel</span>{supportsHwpx(key)&&<span data-format="hwpx"><FileText aria-hidden="true"/>한글</span>}</span></span>
       </label>)}</div>
     </section>)}
     <p className="ar-review-help">연간 학사력은 전체 학년도 기준이며, 월별 달력은 선택 학기에 포함된 월 전체를 표시합니다. 한글 출력은 지원되는 자료만 생성합니다.</p>
   </section>
 </WorkspaceSplit>;
}
