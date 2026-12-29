"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Notice} from "@/components/common";
import {distributeTeachingDocuments} from "@/app/teaching-template-catalog-actions";
import {distributionKey,type TemplateCatalog} from "@/lib/teaching-template-catalog";
import {teachingTargetAssignments} from "@/lib/teaching-targets";
import type {Context} from "@/lib/models";

export function DocumentDistributionPanel({context:c,catalog,version,disabled,onSavingChange}:{context:Context;catalog:TemplateCatalog;version:number;disabled:boolean;onSavingChange:(v:boolean)=>void}){
 const [semester,setSemester]=useState<1|2>(1),[selected,setSelected]=useState<Record<string,string>>({}),[created,setCreated]=useState<Record<string,string>>({}),[message,setMessage]=useState(""),[error,setError]=useState(""),[pending,setPending]=useState(false);
 const teachers=(c.operations?.directory??[]).filter(t=>t.active&&t.user_id&&c.members.some(m=>m.user_id===t.user_id));
 const targets=catalog.distributions.filter(d=>d.semester===semester).sort((a,b)=>a.grade-b.grade||(c.subjects.find(s=>s.id===a.subjectId)?.name??"").localeCompare(c.subjects.find(s=>s.id===b.subjectId)?.name??"","ko"));
 const existing=(d:typeof targets[number])=>c.teaching?.courses.some(p=>!p.archived&&p.visibility==="workspace"&&p.grade===d.grade&&p.subject_id===d.subjectId&&(p.semester===0||p.semester===d.semester));
 const eligible=targets.filter(d=>!existing(d)&&!created[distributionKey(d)]&&c.subjects.some(s=>s.id===d.subjectId));
 const recipients=eligible.flatMap(d=>teachers.some(t=>t.id===selected[distributionKey(d)])?[{semester:d.semester,grade:d.grade,subjectId:d.subjectId,teacherId:selected[distributionKey(d)]}]:[]);
 const busy=disabled||pending||version<1;
 async function deliver(){
  if(busy||!recipients.length||!c.year)return;
  if(!(await confirmDialog(recipients.length+"개 학교 공유 문서를 생성해 지정한 담당 교사에게 배부할까요? 기존 문서는 변경하지 않습니다.")))return;
  setPending(true);onSavingChange(true);setError("");setMessage("");
  try{const result=await distributeTeachingDocuments(c.workspace.id,c.year.id,version,recipients);
   if(!result.ok){setError(result.error);return;}
   setCreated(old=>({...old,...Object.fromEntries(result.data.created.map(d=>[distributionKey(d),d.courseId]))}));
   setMessage(result.data.created.length+"개 문서 배부 완료 · "+result.data.skipped.length+"개 기존 문서 유지");
  }catch{setError("배부 결과를 확인하지 못했습니다. 최신 문서 목록을 확인한 뒤 다시 시도하세요.");}
  finally{setPending(false);onSavingChange(false);}
 }
 return <section className="template-editor teaching-document-distribution">
  <div className="section-title"><div><h3>작성 문서 배부</h3><p className="muted-small">저장된 교과별 양식과 기본 행으로 학교 공유 문서를 생성합니다.</p></div><select aria-label="문서 배부 학기" value={semester} disabled={pending} onChange={e=>setSemester(e.target.value==="1"?1:2)}><option value="1">1학기</option><option value="2">2학기</option></select></div>
  <p className="muted-small">담당 교사를 직접 선택하세요. 확정 시간표가 있으면 대표 담당자를 추천할 수 있습니다. 이미 존재하는 학교 공유 계획은 변경하지 않습니다.</p>
  <div className="dt-toolbar"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>setSelected(old=>{const next={...old};for(const d of eligible){const t=teachingTargetAssignments(c,d.grade,d.semester,d.subjectId);if(!next[distributionKey(d)]&&t.assignmentState==="confirmed"&&teachers.some(x=>x.id===t.teacherId))next[distributionKey(d)]=t.teacherId!;}return next;})}>확정 시간표 담당자 추천</Button><small>배부 선택 {recipients.length}건</small></div>
  <div className="table-scroll"><table className="plan-table"><thead><tr><th>학년·교과</th><th>양식 버전</th><th>담당 교사</th><th>상태</th></tr></thead><tbody>
   {targets.map(d=>{const key=distributionKey(d),name=c.subjects.find(s=>s.id===d.subjectId)?.name,done=!!created[key],exists=existing(d);return <tr key={key}><th>{d.grade}학년 {name??"교과 확인 필요"}</th><td>v{d.sourceVersion}</td><td>{done||exists?"—":<select aria-label={d.grade+"학년 "+(name??"교과")+" 담당 교사"} value={selected[key]??""} disabled={busy||!name} onChange={e=>setSelected(old=>({...old,[key]:e.target.value}))}><option value="">선택 안 함</option>{teachers.map(t=><option key={t.id} value={t.id}>{t.display_name}</option>)}</select>}</td><td>{done?"배부 완료":exists?"기존 문서 유지":selected[key]?"배부 예정":"미선택"}</td></tr>})}
   {!targets.length&&<tr><td colSpan={4}>먼저 교과별 양식 배부 버전을 지정하고 저장하세요.</td></tr>}
  </tbody></table></div>
  {!teachers.length&&<p className="muted-small">배부할 계정이 연결된 교사가 없습니다. 교직원관리에서 확인하세요.</p>}
  {disabled&&<p className="muted-small">양식 변경을 먼저 저장한 후 문서를 배부하세요.</p>}
  <Notice message={error} error/><Notice message={message}/>
  <Button type="button" disabled={busy||!recipients.length||recipients.length>100} onClick={()=>void deliver()}>{pending?"배부 중…":recipients.length+"개 문서 배부"}</Button>
  <p className="muted-small">한 번에 최대 100개 문서. 대표 담당자가 자신의 문서에서 작성할 수 있습니다. 공동작성자 일괄 지정은 후속 작업입니다.</p>
 </section>;
}
