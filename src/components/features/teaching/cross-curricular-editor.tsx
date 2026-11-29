"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Modal} from "@/components/common";
import {readSchoolCrossCurricular} from "@/app/school-cross-curricular-actions";
import {allocationChecks,crossCurricularAllocationsSchema,type CrossCurricularAllocation} from "@/lib/cross-curricular-allocation";
import type {SchoolCrossCurricular} from "@/lib/school-cross-curricular";
type Snapshot={version:number;settings:SchoolCrossCurricular|null};
export function CrossCurricularEditor({workspace,yearId,grade,period,rows,planned,aligned,editable,onChange}:{workspace:string;yearId:string;grade:number;period:string;rows:CrossCurricularAllocation[];planned:number|null;aligned:boolean;editable:boolean;onChange:(rows:CrossCurricularAllocation[],planned:number|null)=>void}){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState<CrossCurricularAllocation[]>([]),[baseline,setBaseline]=useState(""),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[choice,setChoice]=useState("");
 const [draftPlanned,setDraftPlanned]=useState<number|null>(null);
 const request=useRef(0);
 const start=async()=>{const token=++request.current;setDraftPlanned(planned);setDraft(rows.map(r=>({...r})));setBaseline(JSON.stringify([rows,planned]));setSnapshot(null);setError("");setChoice("");setOpen(true);setLoading(true);try{const r=await readSchoolCrossCurricular(workspace,yearId);if(token!==request.current)return;if(r.ok)setSnapshot(r.data);else setError(r.error);}catch{if(token===request.current)setError("학교 기준을 불러오지 못했습니다.");}finally{if(token===request.current)setLoading(false);}};
 const settings=snapshot?.settings??null;
 const result=allocationChecks(draft,settings,grade,draftPlanned,aligned);
 const choices=(settings?.topics??[]).filter(t=>t.active&&!draft.some(r=>r.topic_id.toLowerCase()===t.id.toLowerCase()));
 const patch=(id:string,next:Partial<CrossCurricularAllocation>)=>setDraft(old=>old.map(r=>r.topic_id===id?{...r,...next}:r));
 const changed=JSON.stringify([draft,draftPlanned])!==baseline;
 const apply=()=>{if(!editable||!changed||JSON.stringify([rows,planned])!==baseline){setError("기존 입력이 변경되었습니다. 창을 닫고 다시 확인하세요.");return;}const p=crossCurricularAllocationsSchema.safeParse(draft);if(!p.success){setError(p.error.issues[0]?.message??"입력값을 확인하세요.");return;}if(draftPlanned!==null&&(!Number.isFinite(draftPlanned)||draftPlanned<0||draftPlanned>10000)){setError("교과 계획 차시를 확인하세요.");return;}if(!aligned&&draftPlanned!==planned){setError("주차를 먼저 조정하세요.");return;}onChange(p.data,draftPlanned);request.current++;setOpen(false);};
 if(!rows.length&&(!editable||!aligned))return null;
 return <div className="cross-curricular-control"><Button type="button" variant="outline" size="sm" onClick={()=>void start()}>{rows.length?"범교과 "+rows.length+"건":"범교과 주제"}</Button>
 {rows.length>0&&<small>{rows.map(r=>r.topic_name+" "+(r.hours===null?"미정":r.hours+"차시")).join(" · ")}</small>}
 <Modal open={open} onOpenChange={v=>{if(!v&&changed&&editable&&!window.confirm("입력 중인 범교과 변경을 버릴까요?"))return;if(!v){request.current++;setLoading(false);}setOpen(v);}} title="범교과 주제학습" description={period+" · "+grade+"학년 · 교과 수업 내 계획 차시"} wide>
 <p className="muted-small">연결된 학급에 공통 적용되는 계획입니다. 기존 교과 시수를 늘리지 않으며 실제 실시 실적이 아닙니다. 여러 주제의 중복 인정은 학교 기준에 따라 별도 확인합니다.</p>
 <label>교과 계획 차시 (기존 교수학습계획의 차시와 동일)<input type="number" min={0} max={10000} step="any" value={draftPlanned??""} disabled={!editable||!aligned} onChange={e=>setDraftPlanned(e.target.value===""?null:e.target.valueAsNumber)}/></label><p className="muted-small">이 값을 변경하면 기존 교과 계획 차시도 함께 수정됩니다. 범교과 차시를 별도로 더하지 않습니다.{snapshot?" · 학교 기준 버전 "+snapshot.version:""}</p>
 {loading&&<p role="status">학교 기준 불러오는 중…</p>}{error&&<p role="alert">{error}</p>}
 {snapshot&&!settings&&<p>학교 범교과 운영 기준이 아직 설정되지 않았습니다.</p>}
 {settings?.counting_note&&<p className="muted-small">{settings.counting_note}</p>}
 {!aligned&&<p>학사일정과 일치하는 일반 수업 주차로 조정한 후 신규 편성하세요. 기존 연결은 보존하거나 해제할 수 있습니다.</p>}
 {result.checks.map(({row,topic,gradeTarget,problems},i)=><section key={row.topic_id+":"+i} className="panel"><strong>{topic?.name??row.topic_name}</strong>{topic&&topic.name!==row.topic_name&&<small>등록 당시: {row.topic_name}</small>}
 <p className="muted-small">학년 연간 목표: {gradeTarget===null?"미설정":gradeTarget+"차시"}</p>
 <label>편성 차시<input type="number" min="0.000001" max={10000} step="any" value={row.hours??""} disabled={!editable||!aligned||!topic?.active} onChange={e=>patch(row.topic_id,{hours:e.target.value===""?null:e.target.valueAsNumber})}/></label>
 <label>학습 내용·근거<textarea maxLength={1000} rows={2} value={row.note} disabled={!editable||!aligned||!topic?.active} onChange={e=>patch(row.topic_id,{note:e.target.value})}/></label>
 {problems.length>0&&<p className="muted-small">{problems.join(" · ")}</p>}
 {editable&&<Button type="button" variant="ghost" size="sm" onClick={()=>{if(window.confirm("이 주제의 편성 연결을 해제할까요?"))setDraft(old=>old.filter((_,j)=>j!==i));}}>연결 해제</Button>}</section>)}
 {result.unknownPlanned&&draft.length>0&&<p className="muted-small">교과 계획 차시가 미입력되어 학교 집계가 보류됩니다.</p>}
 {result.overlap&&<p className="muted-small">주제별 입력 차시 합계 {result.total}차시 (중복 인정 여부 미확정){result.overPlanned?" · 교과 계획 차시 초과":""}</p>}
 {editable&&aligned&&snapshot&&choices.length>0&&<><label>학교 등록 주제<select value={choice} onChange={e=>setChoice(e.target.value)}><option value="">선택</option>{choices.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><Button type="button" variant="outline" disabled={!choice||draft.length>=100} onClick={()=>{const t=choices.find(x=>x.id===choice);if(t){setDraft(old=>[...old,{topic_id:t.id,topic_name:t.name,hours:null,note:""}]);setChoice("");}}}>주제 연결</Button></>}
 {editable&&<Button type="button" disabled={!changed||loading} onClick={apply}>작성 내용 반영</Button>}
 </Modal></div>;
}
