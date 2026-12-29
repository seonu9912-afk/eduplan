"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useRef,useState,type ChangeEvent} from "react";
import {Button} from "@/components/ui/button";
import {Notice} from "@/components/common";
import {cellText,type DynamicTable} from "@/lib/dynamic-table";
import {eligibleLinkColumns,emptyRowLinks,validateRowLinks,linkProgress,type LinkScope,type EducationRowLink,type EducationRowLinkDraft} from "@/lib/education-row-links";
import type {EducationAssignment} from "@/lib/education-operation-editor";
import {requirementUnitLabels} from "@/lib/education-requirements-editor";
type Choice={assignment:EducationAssignment;name:string};
export function EducationRowLinkEditor({scope,table,choices,editable,onChange}:{scope:LinkScope;table:DynamicTable;choices:Choice[];editable:boolean;onChange:(next:EducationRowLinkDraft)=>void}){
 const draft=table.educationLinks??emptyRowLinks(scope);
 const [assignment,setAssignment]=useState(""),[row,setRow]=useState(""),[column,setColumn]=useState(""),[amount,setAmount]=useState(""),[note,setNote]=useState(""),[error,setError]=useState(""),[message,setMessage]=useState("");
 const input=useRef<HTMLInputElement>(null);
 const cols=eligibleLinkColumns(table),selected=choices.find(c=>c.assignment.id===assignment)?.assignment,metric=selected?.planned_metric;
 const rowLabel=(id:string)=>{const i=table.rows.findIndex(r=>r.id===id),r=table.rows[i];if(!r)return "보관·삭제된 행";const title=table.columns.find(c=>c.id==="base:title")??table.columns.find(c=>c.type==="text");return (i+1)+"행"+(title?" · "+cellText(title,r.cells[title.id]).slice(0,80):"");};
 const validate=(value:unknown)=>validateRowLinks(value,scope,table,choices.map(c=>c.assignment));
 const change=(next:EducationRowLinkDraft)=>{onChange(next);setError("");setMessage("");};
 const add=async ()=>{try{
  if(!editable||!selected||!table.rows.some(r=>r.id===row)||!cols.some(c=>c.id===column))throw Error("배정·주차 행·표시 열을 선택하세요.");
  const next:EducationRowLink={id:crypto.randomUUID(),assignment_id:assignment,row_id:row,column_id:column,amount:metric?.kind==="quantity"?Number(amount):null,unit:metric?.kind==="quantity"?metric.unit:null,note,label:choices.find(c=>c.assignment.id===assignment)?.name};
  const prior=draft.links.find(l=>l.assignment_id===assignment&&l.row_id===row);
  if(prior&&!(await confirmDialog("해당 주차의 기존 연결을 수정할까요?")))return;
  change(validate({...draft,links:[...draft.links.filter(l=>l.id!==prior?.id),{...next,id:prior?.id??next.id}]}));setNote("");setAmount("");
 }catch(e){setError(e instanceof Error?e.message:"연결 정보를 확인하세요.");}};
 const exportFile=()=>{try{const data=validate(draft);const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="교육의무-"+scope.course_id+"-"+scope.semester+"학기-주차연결.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage("백업 파일을 내보냈습니다. 문서 저장은 별도로 진행하세요.");}catch(e){setError(e instanceof Error?e.message:"연결 작성본을 확인하세요.");}};
 const importFile=async(e:ChangeEvent<HTMLInputElement>)=>{const file=e.target.files?.[0];e.target.value="";if(!file||!editable)return;if(draft.links.length&&!(await confirmDialog("현재 연결 작성본을 파일 내용으로 교체할까요?")))return;try{if(file.size>5000000)throw Error("5MB 이하 파일을 선택하세요.");const imported=validate(JSON.parse(await file.text()));change({...imported,links:imported.links.map(l=>({...l,label:choices.find(c=>c.assignment.id===l.assignment_id)?.name}))});setError("");setMessage("연결 작성본을 불러왔습니다.");}catch(e){setError(e instanceof Error?e.message:"파일을 확인하세요.");}};
 return <section className="dt-education-links">
  <h4>주차별 교육 의무 연결</h4><p className="muted-small">선택한 셀에 표시되며 교수학습계획을 저장하면 학교 계획 반영 현황에도 연결됩니다. 실제 교육 실시 여부와는 구분합니다.</p>
  {choices.map(c=>{const p=linkProgress(draft,table,c.assignment);return <div className="dt-education-link-progress" key={c.assignment.id}><strong>{c.name}</strong><span>{p.amount!==null&&p.unit? p.amount+" / "+p.target+requirementUnitLabels[p.unit]:p.linkedRows+"행 연결"}{p.annual?" · 연간 배정 중 이 학기 작성분":""}{p.excluded?" · 보관된 연결 "+p.excluded+"건 제외":""}{p.unitMismatch?" · 단위 확인 필요":""}</span></div>;})}
  {editable&&<div className="dt-education-link-form">
   <label>배정<select value={assignment} onChange={e=>{setAssignment(e.target.value);setAmount("");}}><option value="">선택</option>{choices.map(c=><option key={c.assignment.id} value={c.assignment.id}>{c.name} · {c.assignment.note||c.assignment.id.slice(0,6)}</option>)}</select></label>
   <label>주차 행<select value={row} onChange={e=>setRow(e.target.value)}><option value="">선택</option>{table.rows.map(r=><option key={r.id} value={r.id}>{rowLabel(r.id)}</option>)}</select></label>
   <label>표시할 열<select value={column} onChange={e=>setColumn(e.target.value)}><option value="">선택</option>{cols.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   {metric?.kind==="quantity"&&<label>반영량 ({requirementUnitLabels[metric.unit]})<input type="number" min="0.01" max="100000" step="any" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
   <label>교육내용<input value={note} maxLength={2000} onChange={e=>setNote(e.target.value)}/></label>
   <Button type="button" size="sm" disabled={!assignment||!row||!column} onClick={add}>주차 연결 반영</Button>
  </div>}
  {draft.links.map(l=><div className="dt-education-link-progress" key={l.id}><div><strong>{choices.find(c=>c.assignment.id===l.assignment_id)?.name??"배정 확인 필요"}</strong><small>{rowLabel(l.row_id)} · {cols.find(c=>c.id===l.column_id)?.name??"보관된 열"}{l.unit?" · "+l.amount+requirementUnitLabels[l.unit]:""}{l.note?" · "+l.note:""}</small></div>{editable&&<Button type="button" size="sm" variant="ghost" onClick={()=>change({...draft,links:draft.links.filter(x=>x.id!==l.id)})}>연결 제거</Button>}</div>)}
  <div className="dt-column-dialog-actions"><input type="file" ref={input} accept=".json,application/json" hidden onChange={e=>void importFile(e)}/>{editable&&<Button type="button" size="sm" variant="outline" onClick={()=>input.current?.click()}>연결 파일 불러오기</Button>}<Button type="button" size="sm" variant="outline" onClick={exportFile}>연결 파일 내보내기</Button></div>
  <Notice message={error} error/><Notice message={message}/>
 </section>;
}
