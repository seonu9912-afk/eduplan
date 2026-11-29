"use client";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {readTeachingSubmission} from "@/app/teaching-actions";
import {correctionTargets,correctionFields,correctionFieldLabel,latestCorrections,type Correction,type CorrectionInput} from "@/lib/submission-corrections";
import {diffValue} from "@/lib/submission-diff";
import type {SubmissionDetail,TeachingSubmission} from "@/lib/teaching-submissions";
export function CorrectionEditor({detail,rows,onChange,onUnaddedChange,disabled}:{detail:SubmissionDetail;rows:CorrectionInput[];onChange:(rows:CorrectionInput[])=>void;onUnaddedChange:(v:boolean)=>void;disabled:boolean}){
 const targets=correctionTargets(detail.scope,detail.content);
 const [target,setTarget]=useState(""),[field,setField]=useState("all"),[note,setNote]=useState("");
 const picked=targets.find(t=>t.id===target);
 const duplicate=rows.some(r=>r.target_id===target&&r.field===field);
 return <Disclosure compact label={"항목별 수정 요청 작성 · "+rows.length+"건"}>
 <p className="muted-small">제출 당시 단원 또는 평가과제에 의견을 연결합니다. 아래 추가 버튼으로 목록에 넣고 수정 요청을 보내야 저장됩니다.</p>
 {rows.map((r,i)=><article className="panel" key={r.target_id+":"+r.field}><strong>{targets.find(t=>t.id===r.target_id)?.label??"대상 확인"} · {correctionFieldLabel(r.field)}</strong><label>수정 의견<textarea rows={2} maxLength={1000} value={r.note} disabled={disabled} onChange={e=>onChange(rows.map((x,j)=>j===i?{...x,note:e.target.value}:x))}/></label><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={()=>onChange(rows.filter((_,j)=>j!==i))}>제거</Button></article>)}
 <label>수정 대상<select value={target} disabled={disabled} onChange={e=>{setTarget(e.target.value);setField("all");}}><option value="">선택</option>{targets.map((t,i)=><option key={t.id} value={t.id}>{i+1}. {t.label}</option>)}</select></label>
 <label>검토 항목<select value={field} disabled={disabled||!picked} onChange={e=>setField(e.target.value)}>{correctionFields(detail.scope).map(f=><option key={f} value={f}>{correctionFieldLabel(f)}</option>)}</select></label>
 {picked&&field!=="all"&&<Disclosure compact label="제출 당시 해당 내용"><div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:240,overflow:"auto"}}>{diffValue((picked.row as Record<string,unknown>)[field])}</div></Disclosure>}
 <label>수정 의견<textarea value={note} disabled={disabled} onChange={e=>{setNote(e.target.value);onUnaddedChange(!!e.target.value.trim());}} maxLength={1000} rows={3}/></label>
 {duplicate&&<p>같은 대상·항목의 의견은 기존 목록에서 수정하세요.</p>}
 <Button type="button" variant="outline" size="sm" disabled={disabled||!picked||!note.trim()||duplicate||rows.length>=20} onClick={()=>{if(picked)onChange([...rows,{target_id:picked.id,field,note:note.trim()}]);setNote("");onUnaddedChange(false);}}>의견 추가</Button>
 {note.trim()&&<p className="muted-small">아직 목록에 추가하지 않은 의견입니다.</p>}
 </Disclosure>;
}
export function CorrectionList({comments,scope,current}:{comments:Correction[];scope:SubmissionDetail["scope"];current?:unknown}){
 const targets=current===undefined?null:correctionTargets(scope,current);
 return <div>{comments.map((r,i)=>{const target=targets?.find(t=>t.id.toLowerCase()===r.target_id.toLowerCase());return <article key={i} className="panel"><strong>{r.target_label} · {correctionFieldLabel(r.field)}</strong><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{r.note}</p>{targets&&<p className="muted-small">{target?"현재 대상: "+target.label:"현재 동일 ID 대상 없음 · 삭제 또는 재구성 여부 확인"}</p>}{target&&r.field!=="all"&&<Disclosure compact label="현재 항목 내용"><div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:240,overflow:"auto"}}>{diffValue((target.row as Record<string,unknown>)[r.field])}</div></Disclosure>}</article>;})}</div>;
}
export function PriorCorrectionRequest({record,current}:{record:TeachingSubmission;current?:unknown}){
 const [open,setOpen]=useState(false),[response,setResponse]=useState<{key:string;detail?:SubmissionDetail;error?:string}|null>(null),[retry,setRetry]=useState(0);
 const requestKey=record.id+":"+retry;
 const detail=response?.key===requestKey?response.detail:null;
 const error=response?.key===requestKey?response.error:"";
 useEffect(()=>{if(!open)return;let active=true;readTeachingSubmission(record.id).then(r=>{if(active)setResponse(r.ok?{key:requestKey,detail:r.data}:{key:requestKey,error:r.error});}).catch(()=>{if(active)setResponse({key:requestKey,error:"수정 요청을 불러오지 못했습니다."});});return()=>{active=false;};},[open,record.id,requestKey]);
 return <div><Button type="button" variant="outline" size="sm" onClick={()=>{setResponse(null);setOpen(v=>!v);}}>{open?"수정 요청 접기":"v"+record.version+" 수정 요청 상세 확인"}</Button>{open&&<div><p className="muted-small">이전 제출본의 요청입니다. 현재 내용이 바뀌었더라도 수정 완료 여부를 자동 판정하지 않습니다.</p>{record.review_note&&<p>{record.review_note}</p>}{error?<><p role="alert">{error}</p><Button type="button" size="sm" variant="outline" onClick={()=>setRetry(n=>n+1)}>다시 시도</Button></>:detail?.id===record.id?<>{latestCorrections(detail).length?<CorrectionList comments={latestCorrections(detail)} scope={detail.scope} current={current}/>:<p className="muted-small">별도 항목별 의견이 없습니다.</p>}</>:<p role="status">수정 요청 불러오는 중…</p>}</div>}</div>;
}
