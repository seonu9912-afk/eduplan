"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Modal} from "@/components/common";
import {weeklyAssessmentReferences,assessmentReferencePatch,type AssessmentReferenceSelection} from "@/lib/weekly-assessment-reference";
import type {AssessmentChoice} from "@/lib/teaching-authoring";
import type {TeachingWeek} from "@/lib/teaching-calendar-grid";
import type {TeachingUnit} from "@/lib/teaching";
type Standard={id:string;code:string;content:string;curriculum_version:string};
type Term={number:number;start_date:string;end_date:string};
export function WeeklyAssessmentReference({unit,week,choices,terms,standards,editable,onApply,contentLabel,methodLabel}:{unit:TeachingUnit;week:TeachingWeek;choices:AssessmentChoice[];terms:Term[];standards:Standard[];editable:boolean;onApply:(id:string,selection:AssessmentReferenceSelection)=>void;contentLabel:string;methodLabel:string}){
 const [open,setOpen]=useState(false),[sourceId,setSourceId]=useState(""),[selection,setSelection]=useState<AssessmentReferenceSelection>({content:false,assessment_method:false,standardIds:[]});
 const refs=weeklyAssessmentReferences(unit,choices,week,terms);
 const ref=refs.find(r=>r.id===sourceId);
 const a=ref?.choice?.item;
 const patch=assessmentReferencePatch(unit,choices,week,terms,standards,sourceId,selection);
 const reset=()=>setSelection({content:false,assessment_method:false,standardIds:[]});
 if(!refs.length)return null;
 return <><Button type="button" size="sm" variant="ghost" onClick={()=>{setSourceId(refs[0].id);reset();setOpen(true);}}>평가계획 참조</Button>
 <Modal open={open} onOpenChange={setOpen} title="연결된 평가계획 참조" description={week.period+" · "+(unit.title||"단원명 미입력")} wide>
 <p className="muted-small">평가계획의 현재 원문을 참조합니다. 해당 주차에서 실제로 다룰 내용만 선택하세요. 가져온 내용은 독립적으로 수정할 수 있으며 이후 평가계획 변경으로 자동 덮어쓰지 않습니다.</p>
 <label>연결된 평가과제<select value={sourceId} onChange={e=>{setSourceId(e.target.value);reset();}}>{refs.map(r=><option key={r.id} value={r.id}>{r.choice?r.choice.semester+"학기 · "+(r.choice.item.name||"평가명 미입력"):"평가 원본 확인 필요"}</option>)}</select></label>
 {ref&&<><p>{ref.links.map(l=>l.phase+(l.stage_id?" · "+(a?.stages?.find(s=>s.id===l.stage_id)?.title||"단계 확인 필요"):"")).join(" / ")}</p>
 {!ref.eligible&&<p role="status" className="muted-small">같은 학기의 유효한 과제·단계 연결을 확인해야 가져올 수 있습니다.</p>}
 {a&&<div className="weekly-assessment-reference-fields">
 <section><h4>평가요소</h4><p>{a.element||"미작성"}</p><label><input type="checkbox" checked={selection.content} disabled={!editable||!ref.eligible||!!unit.content.trim()||!a.element.trim()} onChange={e=>setSelection(s=>({...s,content:e.target.checked}))}/> 빈 {contentLabel}에 가져오기{unit.content.trim()?" (기존 입력 유지)":""}</label></section>
 <section><h4>평가방법</h4><p>{a.method||"미작성"}</p><label><input type="checkbox" checked={selection.assessment_method} disabled={!editable||!ref.eligible||!!unit.assessment_method?.trim()||!a.method.trim()} onChange={e=>setSelection(s=>({...s,assessment_method:e.target.checked}))}/> 빈 {methodLabel}에 가져오기{unit.assessment_method?.trim()?" (기존 입력 유지)":""}</label></section>
 <section><h4>성취기준</h4><p className="muted-small">{unit.standard_ids.length?"기존 성취기준을 유지합니다.":"이 주차에 다룰 기준을 선택하세요."}</p>
 {[...new Set(a.standard_ids)].map(id=>{const s=standards.find(x=>x.id===id);return <label key={id}><input type="checkbox" checked={selection.standardIds.includes(id)} disabled={!editable||!ref.eligible||!!unit.standard_ids.length||!s} onChange={e=>setSelection(old=>({...old,standardIds:e.target.checked?[...new Set([...old.standardIds,id])]:old.standardIds.filter(x=>x!==id)}))}/><span>{s?s.code+" · "+s.curriculum_version+" · "+s.content:"등록 성취기준 원본 확인 필요"}</span></label>})}
 {!a.standard_ids.length&&<p>연결된 성취기준 없음</p>}</section>
 <section><h4>과제 및 수행 증거 (참조 전용)</h4><p>{a.task||"과제 미작성"}</p><p>{a.evidence||"수행 증거 미작성"}</p>{ref.links.filter(l=>l.stage_id).map((l,i)=>{const s=a.stages?.find(s=>s.id===l.stage_id);return s?<p key={i}>{s.title} · {s.description}</p>:null;})}</section>
 </div>}</>}
 {editable&&<Button type="button" disabled={!Object.keys(patch).length} onClick={()=>{if(window.confirm("선택한 평가계획 원문을 비어 있는 수업 항목에 가져올까요? 기존 작성 내용은 유지됩니다.")){onApply(sourceId,selection);setOpen(false);}}}>선택 항목 가져오기</Button>}
 </Modal></>;
}
