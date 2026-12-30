"use client";
import {useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {confirmDialog} from "@/components/ui/feedback-dialog";
import {useToast} from "@/components/ui/work-toast";
import type {AnnualPlan} from "@/lib/academic";
import {operationNames} from "@/lib/work-operation-items";
import {emptyWorkInput,WORK_FIELDS,WORK_HEADERS,WORK_LIMIT,normalizeWorkDate,reviewWorkBatch,type WorkInput} from "@/lib/work-batch";
import "./work-batch.css";
import dynamic from "next/dynamic";
import {ArrowLeft} from "lucide-react";
import {fixedSheet, type DynamicTable} from "@/lib/dynamic-table";
const DynamicTableEditor = dynamic(()=>import("@/components/ui/dynamic-table").then(m=>m.DynamicTableEditor));

function batchSheet(input:WorkInput[], plan:AnnualPlan, departments:readonly string[]) {
  const rows=[...input,...Array.from({length:Math.max(0,8-input.length)},emptyWorkInput)];
  return fixedSheet(WORK_FIELDS.map((id,i)=>({
    id,name:WORK_HEADERS[i],width:[130,140,320,100,130,160,120][i],
    type:id==="date"?"date":id==="department"||id==="kind"?"select":"text",
    options:id==="department"?{choices:[...departments]}:id==="kind"?{choices:["업무","출장",...operationNames(plan)]}:{},
  })),rows.map((row,i)=>({id:"work-"+i,cells:{...row,department:row.department?[row.department]:[],kind:row.kind?[row.kind]:[]}})));
}
function inputs(table:DynamicTable) {
  return table.rows.map(({cells})=>Object.fromEntries(WORK_FIELDS.map(k=>[k,String(cells[k]??"")])) as WorkInput);
}
export function WorkBatch({plan,departmentChoices,start,end,date,onApply,onRegister,disabled,onDraftChange,defaultDepartment,onBack}:{onBack?:()=>void;defaultDepartment?:string;departmentChoices?:readonly string[];plan:AnnualPlan;start:string;end:string;date:string;onRegister?:(rows:AnnualPlan["business"])=>void;onApply?:(rows:AnnualPlan["business"])=>void;disabled:boolean;onDraftChange?:(dirty:boolean)=>void}){
 const toast=useToast();
 const mergedDepartments=useMemo(()=>[...new Set([...plan.departments,...(departmentChoices??[])].filter(Boolean))].slice(0,20),[plan.departments,departmentChoices]);
 const effectivePlan=useMemo(()=>({...plan,departments:mergedDepartments}),[plan,mergedDepartments]);
 const [table,setTable]=useState(()=>batchSheet([],plan,mergedDepartments));
 const [externalEdit,setExternalEdit]=useState<{before:DynamicTable}>();
 const rows=useMemo(()=>inputs(table),[table]);
 const [dept,setDept]=useState(defaultDepartment??mergedDepartments[0]??""),[day,setDay]=useState(date),[busy,setBusy]=useState(false),[ack,setAck]=useState(false);
 const picker=useRef<HTMLInputElement>(null);
 const review=useMemo(()=>reviewWorkBatch(rows,effectivePlan,start,end,dept,day),[rows,effectivePlan,start,end,dept,day]);
 const filled=(row:WorkInput)=>Object.values(row).some(v=>v.trim());
 const hasInput=rows.some(filled);
 function update(next:DynamicTable){setTable(next);setAck(false);onDraftChange?.(inputs(next).some(filled));}
 function replace(input:WorkInput[]){setExternalEdit({before:table});update(batchSheet(input,plan,mergedDepartments));}
 function reset(){replace([]);}
 async function upload(file?:File){if(!file)return;if(!file.name.toLowerCase().endsWith(".xlsx")||file.size>2*1024*1024){toast.warning("2MB 이하 .xlsx 파일을 선택해 주세요.");return;}if(hasInput&&!(await confirmDialog({title:"현재 입력을 엑셀 내용으로 교체할까요?",description:"작성 중인 내용은 새 파일 내용으로 바뀝니다.",confirmLabel:"교체",tone:"destructive"})))return;setBusy(true);try{const {readWorkExcel}=await import("@/lib/work-batch");const loaded=await readWorkExcel(await file.arrayBuffer());replace(loaded);toast.success(loaded.length+"행을 불러왔습니다.");}catch(err){toast.error(err instanceof Error?err.message:"파일을 읽지 못했습니다.");}finally{setBusy(false);}}
 const download=async()=>{setBusy(true);try{const {workExcelTemplate}=await import("@/lib/work-batch");const {downloadBlob}=await import("@/lib/academic-files");downloadBlob(await workExcelTemplate(),"업무계획_입력양식.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");}catch{toast.error("양식을 만들지 못했습니다.");}finally{setBusy(false);}};
 return <section className="work-batch no-print" aria-label="업무계획 일괄 입력">
 <header className="work-batch-heading">
  {onBack&&<Button variant="ghost" size="icon" aria-label="달력으로 돌아가기" disabled={disabled||busy} onClick={onBack}><ArrowLeft/></Button>}
  <h2>일정 일괄 등록</h2>
  <Button disabled={disabled||busy||!review.items.length||!!review.errors.length||!!review.duplicates.length&&!ack} onClick={()=>{if(onRegister){onRegister(review.items);return;}const count=review.items.length;reset();onApply?.(review.items.map(r=>({...r,id:crypto.randomUUID()})));toast.success(count+"건을 초안에 추가했습니다. 상단 '업무계획 저장' → '확정·공개'로 반영하세요.");}}>{review.items.length}건 {onRegister?"일정 등록":"초안에 추가"}</Button>
 </header>
 <div className="work-batch-defaults">
 <label>기본 날짜<input type="date" min={start} max={end} value={day} disabled={busy||disabled} onChange={e=>{setAck(false);setDay(e.target.value)}}/></label>
 <label>기본 부서<select value={dept} disabled={busy||disabled} onChange={e=>{setAck(false);setDept(e.target.value)}}><option value="">부서 선택</option>{mergedDepartments.map(d=><option key={d}>{d}</option>)}</select></label>
 </div>
 <input ref={picker} type="file" accept=".xlsx" className="sr-only" aria-label="업무계획 엑셀 선택" onChange={e=>{void upload(e.target.files?.[0]);e.target.value="";}}/>
 <DynamicTableEditor table={table} tableLabel="일괄 입력 표" mode={busy||disabled?"read":"write"}
    allowRows maxRows={WORK_LIMIT} allowFormatting={false} allowArchive={false} frameless
    fileActions={[{label:"엑셀 양식",run:download,disabled:busy},{label:"엑셀 업로드",run:()=>picker.current?.click(),disabled:disabled||busy}]}
    editActions={[{label:"입력 비우기",run:async()=>{if(!hasInput||await confirmDialog({title:"입력 내용을 비울까요?",description:"작성 중인 일정이 모두 지워집니다.",confirmLabel:"비우기",tone:"destructive"}))reset();}}]}
    onDeleteRows={async(rows,remove)=>{if(await confirmDialog("입력한 일정 "+rows.length+"행을 삭제할까요?"))remove();}}
    externalEdit={externalEdit} academicYear={Number(start.slice(0,4))}
    preparePaste={(matrix,left)=>{
      if(left!==0)return matrix;
      const values=matrix[0]?.map(v=>v.trim()).join("\t")===WORK_HEADERS.join("\t")?matrix.slice(1):matrix;
      return values.map(([d,...rest])=>[normalizeWorkDate(d??""),...rest]);
    }}
    cellLabel={(row,col)=>(table.rows.indexOf(row)+1)+"행 "+col.name}
    onChange={update}/>
 <div className="work-batch-summary">
   <span>등록 가능 {review.items.length}건 · 최대 {WORK_LIMIT}행</span>
   <details><summary>입력 도움말</summary>날짜와 부서를 비우면 기본값을 적용합니다. 엑셀 범위를 복사해 원하는 셀에 붙여넣으세요. {onRegister?"등록하면 학교 구성원에게 공유됩니다.":"초안에 추가한 뒤 업무계획을 저장하고 확정·공개하세요."}</details>
 </div>
 {!!review.errors.length&&<div className="work-batch-errors" role="alert">{review.errors.slice(0,20).map((e,i)=><p key={i}>{e.row?e.row+"행 · ":""}{e.message}</p>)}{review.errors.length>20&&<p>외 {review.errors.length-20}건</p>}</div>}
 {!!review.duplicates.length&&<label className="work-batch-duplicate"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>동일 일정 {review.duplicates.length}건({review.duplicates.join(", ")}행)을 제외하고 추가합니다.</label>}
 </section>;
}
