"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Notice} from "@/components/common";
import {readSchoolEducationEvents,readSchoolEducationOperation,saveSchoolEducationEvents} from "@/app/school-education-operation-actions";
import {activeRules,operationMethodLabels} from "@/lib/education-operation-editor";
import {requirementUnitLabels} from "@/lib/education-requirements-editor";
import {activityGroups,educationEventDraftSchema,validateEventLink,type EducationEventSnapshot,type EducationEventDraft} from "@/lib/education-event-links";
import type {Context} from "@/lib/models";
type Operation=Extract<Awaited<ReturnType<typeof readSchoolEducationOperation>>,{ok:true}>["data"];
type Props={context:Context;workspace:string;yearId:string;onDirtyChange:(v:boolean)=>void;onSavingChange:(v:boolean)=>void};
export function EducationEventLinksPanel({context,workspace,yearId,onDirtyChange,onSavingChange}:Props){
 const [snapshot,setSnapshot]=useState<EducationEventSnapshot|null>(null),[operation,setOperation]=useState<Operation|null>(null),[draft,setDraft]=useState<EducationEventDraft|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[reload,setReload]=useState(0);
 const [assignmentId,setAssignmentId]=useState(""),[eventId,setEventId]=useState(""),[date,setDate]=useState(""),[amount,setAmount]=useState(""),[note,setNote]=useState(""),[query,setQuery]=useState("");
 useEffect(()=>{let active=true;
  void Promise.all([readSchoolEducationOperation(workspace,yearId),readSchoolEducationEvents(workspace,yearId)]).then(([o,e])=>{if(!active)return;if(!o.ok||!e.ok){setError(!o.ok?o.error:!e.ok?e.error:"불러오기 실패");setSnapshot(null);setDraft(null);return;}setOperation(o.data);setSnapshot(e.data);setDraft(e.data.draft??(o.data.version?{operation_version:o.data.version,links:[]}:null));setError("");}).catch(()=>{if(active)setError("행사 연결을 불러오지 못했습니다.");}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[workspace,yearId,reload]);
 const dirty=!!draft&&JSON.stringify(draft)!==JSON.stringify(snapshot?.draft??(operation?.version?{operation_version:operation.version,links:[]}:null));
 const stale=!!operation?.plan&&(operation.plan.requirement_version!==operation.latest_requirement_version||draft?.operation_version!==operation.version);
 const rules=operation?.catalog?activeRules(operation.catalog):[];
 const choices=(operation?.plan?.assignments??[]).filter(a=>a.method!=="subject");
 const label=(id:string)=>{const a=choices.find(a=>a.id===id);const r=rules.find(r=>r.rule.id===a?.rule_id);return a?(r?.name??"교육 의무")+" · "+operationMethodLabels[a.method]+(a.grade?" · "+a.grade+"학년":"")+(a.department_name?" · "+a.department_name:""):"이전 배정 "+id.slice(0,8);};
 const selected=choices.find(a=>a.id===assignmentId),metric=selected?.planned_metric;
 const event=snapshot?.events.find(e=>e.id===eventId);
 const groups=draft&&operation?.catalog?activityGroups(draft,operation.catalog,choices):[];
 const change=(next:EducationEventDraft)=>{setDraft(next);onDirtyChange(JSON.stringify(next)!==JSON.stringify(snapshot?.draft??{operation_version:operation?.version,links:[]}));setError("");setMessage("");};
 const add=async ()=>{if(!draft||!selected||!event||stale)return;try{const term=context.semesters.find(s=>s.academic_year_id===yearId&&s.workspace_id===workspace&&s.number===selected.semester);
 const link=validateEventLink({assignment_id:selected.id,event_id:event.id,event_version:event.version,date,amount:metric?.kind==="quantity"?Number(amount):null,unit:metric?.kind==="quantity"?metric.unit:null,note},selected,event,term?{start:term.start_date,end:term.end_date}:undefined);
 if(draft.links.some(l=>l.assignment_id===link.assignment_id&&l.event_id===link.event_id&&l.date===link.date)&&!(await confirmDialog("같은 배정·행사·일자의 연결을 수정할까요?")))return;
 change({...draft,links:[...draft.links.filter(l=>!(l.assignment_id===link.assignment_id&&l.event_id===link.event_id&&l.date===link.date)),link]});setNote("");setAmount("");
 }catch(e){setError(e instanceof Error?e.message:"행사 연결을 확인하세요.");}};
 const save=async()=>{if(!draft||!snapshot||stale||busy)return;setBusy(true);onSavingChange(true);setError("");try{const checked=educationEventDraftSchema.parse(draft);const r=await saveSchoolEducationEvents(workspace,yearId,snapshot.version,checked);if(!r.ok){setError(r.error);return;}setSnapshot({...snapshot,version:r.data,draft});onDirtyChange(false);setMessage("행사 연결을 공동 저장했습니다.");}catch{setError("저장하지 못했습니다.");}finally{setBusy(false);onSavingChange(false);}};
 return <section className="education-requirements-panel"><div className="section-title"><div><h2>교과 외 교육활동 연결</h2><p className="muted-small">학사일정의 기존 행사와 창체·조례·학교행사 배정을 연결합니다.</p></div><Button variant="outline" type="button" disabled={loading||busy} onClick={async ()=>{if(dirty&&!(await confirmDialog("저장하지 않은 변경을 버릴까요?")))return;onDirtyChange(false);setLoading(true);setReload(n=>n+1);}}>최신 불러오기</Button></div>
 <p className="muted-small">행사 기간 전체를 자동으로 교육시간으로 환산하지 않습니다. 담당자가 연결 일자와 배정에 맞는 반영량을 입력하세요. 기존 행사를 수정하거나 추가하지 않습니다.</p>
 {loading?<p role="status">불러오는 중…</p>:!snapshot||!draft?<p>공동 저장된 학교 운영계획과 행사 연결 기능이 필요합니다.</p>:<>
 {stale&&<Notice message="기준 또는 운영계획 버전이 변경되었습니다. 기존 연결을 보존하며 자동 재연결하지 않습니다." error/>}
 <fieldset className="er-editor-controls" disabled={busy||stale}>
 <div className="er-pair"><label>교과 외 배정<select value={assignmentId} onChange={e=>{setAssignmentId(e.target.value);setAmount("");}}><option value="">선택</option>{choices.map(a=><option key={a.id} value={a.id}>{label(a.id)}</option>)}</select></label><label>행사 검색<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="학사일정 행사명"/></label></div>
 <div className="er-pair"><label>기존 학사일정<select value={eventId} onChange={e=>{setEventId(e.target.value);setDate(snapshot.events.find(x=>x.id===e.target.value)?.start_date??"");}}><option value="">행사 선택</option>{snapshot.events.filter(e=>e.id===eventId||e.title.includes(query.trim())).map(e=><option key={e.id} value={e.id}>{e.start_date} · {e.title}</option>)}</select></label><label>연결 일자<input type="date" min={event?.start_date} max={event?.end_date} value={date} onChange={e=>setDate(e.target.value)}/></label></div>
 {event&&<p className="muted-small">{event.event_type} · {event.activity_area||"영역 미지정"} · {event.target_grades.length?event.target_grades.join(", ")+"학년":"학년 미지정"}{event.target_class_ids.length?" · 지정 학급 "+event.target_class_ids.length+"개":""}</p>}
 {metric?.kind==="quantity"&&<label>계획 반영량 ({requirementUnitLabels[metric.unit]})<input type="number" min="0.01" max="100000" step="any" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
 <label>교육내용 및 확인 사항<input maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label><Button type="button" variant="outline" disabled={!selected||!event||!date} onClick={add}>＋ 행사 연결</Button>
 </fieldset>
 <div className="er-table-wrap"><table className="er-operation-table"><thead><tr><th>교육 의무 배정</th><th>행사·일자</th><th>반영량</th><th>확인 사항</th><th>관리</th></tr></thead><tbody>{draft.links.map(l=>{const e=snapshot.events.find(e=>e.id===l.event_id),changed=!e||e.version!==l.event_version;return <tr key={l.assignment_id+":"+l.event_id+":"+l.date}><td>{label(l.assignment_id)}</td><td>{e?.title??"삭제된 행사"}<small>{l.date}</small></td><td>{l.amount!==null&&l.unit?l.amount+requirementUnitLabels[l.unit]:"정성 연결"}</td><td>{changed?"일정 변경·삭제 확인 필요":l.note||"연결 등록"}{stale&&<small>이전 배정 버전</small>}</td><td><Button type="button" variant="ghost" size="sm" disabled={busy||stale} onClick={()=>(()=>{const links=draft.links.filter(x=>!(x.assignment_id===l.assignment_id&&x.event_id===l.event_id&&x.date===l.date));change({...draft,links,activities:draft.activities?.filter(a=>links.some(x=>x.event_id===a.event_id&&x.date===a.date&&x.event_version===a.event_version))});})()}>해제</Button></td></tr>;})}{!draft.links.length&&<tr><td colSpan={5}>등록된 행사 연결이 없습니다.</td></tr>}</tbody></table></div>
 <details open><summary>통합 운영 검토 · 활동별 시간 ({groups.length}건)</summary>
 <p className="muted-small">같은 행사·일자의 계획 활동시간은 한 번만 기록합니다. 여러 기준의 반영량을 합산해 활동시간으로 환산하지 않습니다. 인정 가능은 기준 간 근거 검토 결과일 뿐 해당 활동의 최종 인정이 아닙니다.</p>
 {groups.map(g=>{const e=snapshot.events.find(x=>x.id===g.eventId),valid=!!e&&g.links.every(l=>l.event_version===e.version);return <div className="er-detail er-fields" key={g.key}><strong>{e?.title??"삭제된 행사"} · {g.date}</strong><label>계획 활동시간 (분)<input type="number" min={1} max={1440} step={1} disabled={busy||stale||!valid} value={g.plannedMinutes??""} onChange={ev=>{if(!e)return;const minutes=ev.target.valueAsNumber;const rest=(draft.activities??[]).filter(a=>!(a.event_id===g.eventId&&a.date===g.date));change({...draft,activities:ev.target.value===""?rest:[...rest,{event_id:e.id,event_version:e.version,date:g.date,planned_minutes:minutes}]});}}/></label>
 <div>{g.links.map(l=><div key={l.assignment_id}>{label(l.assignment_id)} · {l.unit?l.amount+requirementUnitLabels[l.unit]:"정성 연결"}</div>)}</div>
 {!valid&&<p>행사 버전 확인 필요</p>}{g.pairs.map(p=><p key={p.first+":"+p.second}><strong>{p.state==="blocked"?"인정 불가·추가 실시":p.state==="eligible"?"근거상 인정 가능":"확인 필요"}</strong> · {label(p.first)} / {label(p.second)} — {p.reason}</p>)}</div>;})}</details>
 <div className="er-actions"><span className="er-spacer"/><span className="muted-small">{dirty?"저장하지 않은 변경 있음":"저장된 연결"}</span><Button type="button" disabled={!dirty||busy||stale} onClick={()=>void save()}>공동 저장</Button></div>
 </>}
 <Notice message={error} error/><Notice message={message}/>
 </section>;
}
