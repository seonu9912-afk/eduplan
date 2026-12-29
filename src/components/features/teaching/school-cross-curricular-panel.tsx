"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useEffect,useState,useRef} from "react";
import { ReaderViewSegment } from "../reader-controls";
import {Button} from "@/components/ui/button";
import {Notice} from "@/components/common";
import {Disclosure} from "@/components/ui/disclosure";
import type {Context} from "@/lib/models";
import {CrossCurricularSummary} from "./cross-curricular-summary";
import {EducationRequirementsPanel} from "./education-requirements-panel";
import {EducationEventLinksPanel} from "./education-event-links-panel";
import {EducationOperationPanel} from "./education-operation-panel";
import {EducationSchoolProgressPanel} from "./education-school-progress-panel";
import {emptySchoolCrossCurricular,newCrossCurricularTopic,schoolCrossCurricularSchema,type SchoolCrossCurricular,type CrossCurricularTopic} from "@/lib/school-cross-curricular";
import {readSchoolCrossCurricular,listSchoolCrossCurricularVersions,saveSchoolCrossCurricular} from "@/app/school-cross-curricular-actions";
import "./school-assessment-rules-panel.css";
type Snapshot={version:number;settings:SchoolCrossCurricular|null;updated_at:string|null};
type History={version:number;updated_at:string;updated_by:string};
type PanelProps={context:Context;workspace:string;yearId:string;year:number;onDirtyChange:(v:boolean)=>void;onSavingChange:(v:boolean)=>void;onOpenCourse:(id:string)=>void;onRefresh:()=>void};
export function SchoolCrossCurricularPanel(props:PanelProps){
 const [mode,setMode]=useState<"requirements"|"operation"|"events"|"progress"|"legacy">("requirements"),[dirty,setDirty]=useState(false),[saving,setSaving]=useState(false);
 const onDirtyChange=(v:boolean)=>{setDirty(v);props.onDirtyChange(v);};
 const onSavingChange=(v:boolean)=>{setSaving(v);props.onSavingChange(v);};
 const switchMode=async (next:typeof mode)=>{if(next===mode||saving)return;if(dirty&&!(await confirmDialog("내보내거나 저장하지 않은 변경을 버리고 이동할까요?")))return;onDirtyChange(false);setMode(next);};
 return <section className="assessment-rules-panel">
  <ReaderViewSegment variant="page" className="er-mode-switch" label="학교 의무교육 관리 보기"
    value={mode} onChange={switchMode} disabled={saving} options={[
      {value:"requirements",label:"교육 의무 기준"},
      {value:"operation",label:"학교 운영계획"},
      {value:"events",label:"교과 외 교육활동"},
      {value:"progress",label:"계획 반영 현황"},
      {value:"legacy",label:"기존 범교과 편성·집계"},
    ] as const}/>
  {mode==="requirements"?<EducationRequirementsPanel workspace={props.workspace} yearId={props.yearId} year={props.year} onDirtyChange={onDirtyChange} onSavingChange={onSavingChange}/>:mode==="operation"?<EducationOperationPanel context={props.context} workspace={props.workspace} yearId={props.yearId} year={props.year} onDirtyChange={onDirtyChange} onSavingChange={onSavingChange}/>:mode==="events"?<EducationEventLinksPanel context={props.context} workspace={props.workspace} yearId={props.yearId} onDirtyChange={onDirtyChange} onSavingChange={onSavingChange}/>:mode==="progress"?<EducationSchoolProgressPanel context={props.context} workspace={props.workspace} yearId={props.yearId} year={props.year} onOpenCourse={props.onOpenCourse}/>:<LegacyCrossCurricularPanel {...props} onDirtyChange={onDirtyChange} onSavingChange={onSavingChange}/>}
 </section>;
}
function LegacyCrossCurricularPanel({context,workspace,yearId,year,onDirtyChange,onSavingChange,onOpenCourse,onRefresh}:PanelProps){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[draft,setDraft]=useState<SchoolCrossCurricular>(emptySchoolCrossCurricular),[history,setHistory]=useState<History[]>([]),[previous,setPrevious]=useState<Snapshot|null>(null),[previousVersion,setPreviousVersion]=useState(""),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[historyError,setHistoryError]=useState(""),[message,setMessage]=useState(""),[reload,setReload]=useState(0);
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const baseline=snapshot?.settings??emptySchoolCrossCurricular();
 const dirty=!!snapshot&&JSON.stringify(draft)!==JSON.stringify(baseline);
 useEffect(()=>{let active=true;Promise.all([readSchoolCrossCurricular(workspace,yearId),listSchoolCrossCurricularVersions(workspace,yearId)]).then(([current,versions])=>{if(!active)return;if(current.ok){setSnapshot(current.data);setDraft(current.data.settings??emptySchoolCrossCurricular());setError("");}else setError(current.error);if(versions.ok){setHistory(versions.data);setHistoryError("");}else setHistoryError(versions.error);setLoading(false);}).catch(()=>{if(active){setError("범교과 기준을 불러오지 못했습니다.");setLoading(false);}});return()=>{active=false;};},[workspace,yearId,reload]);
 useEffect(()=>{if(!previousVersion)return;let active=true;readSchoolCrossCurricular(workspace,yearId,Number(previousVersion)).then(r=>{if(active){if(r.ok)setPrevious(r.data);else setHistoryError(r.error);}}).catch(()=>{if(active)setHistoryError("이전 기준을 불러오지 못했습니다.");});return()=>{active=false;};},[workspace,yearId,previousVersion]);
 const change=(next:SchoolCrossCurricular)=>{setDraft(next);setMessage("");setError("");onDirtyChange(JSON.stringify(next)!==JSON.stringify(baseline));};
 const patch=(id:string,next:Partial<CrossCurricularTopic>)=>change({...draft,topics:draft.topics.map(t=>t.id===id?{...t,...next}:t)});
 const retry=async ()=>{if(saving||dirty&&!(await confirmDialog("입력 중인 기준을 버리고 최신 기준을 불러올까요?")))return;onDirtyChange(false);setLoading(true);setSnapshot(null);setPrevious(null);setPreviousVersion("");setError("");setMessage("");setReload(n=>n+1);};
 const save=async()=>{if(!snapshot||saving)return;const parsed=schoolCrossCurricularSchema.safeParse(draft);if(!parsed.success){setError(parsed.error.issues[0]?.message??"입력값을 확인하세요.");return;}setSaving(true);onSavingChange(true);setError("");setMessage("");try{const result=await saveSchoolCrossCurricular(workspace,yearId,snapshot.version,parsed.data);if(!mounted.current)return;if(!result.ok){setError(result.error);return;}setSnapshot({version:result.data,settings:parsed.data,updated_at:null});setDraft(parsed.data);onDirtyChange(false);setMessage("범교과 주제학습 기준을 저장했습니다.");const [current,versions]=await Promise.all([readSchoolCrossCurricular(workspace,yearId),listSchoolCrossCurricularVersions(workspace,yearId)]);if(!mounted.current)return;if(current.ok){setSnapshot(current.data);setDraft(current.data.settings??emptySchoolCrossCurricular());if(current.data.version!==result.data)setMessage("저장 후 다른 변경이 확인되어 최신 기준을 표시합니다.");}else setError(current.error);if(versions.ok){setHistory(versions.data);setHistoryError("");}else setHistoryError(versions.error);}catch{if(mounted.current)setError("저장 결과를 확인하지 못했습니다. 최신 기준을 확인하세요.");}finally{if(mounted.current){setSaving(false);onSavingChange(false);}}};
 if(loading)return <p role="status">범교과 기준을 불러오는 중…</p>;
 if(!snapshot)return <section className="panel"><Notice message={error} error/><Button type="button" onClick={retry}>다시 불러오기</Button></section>;
 return <section className="assessment-rules-panel"><CrossCurricularSummary context={context} settings={snapshot.settings} version={snapshot.version} onOpenCourse={onOpenCourse} onRefresh={async ()=>{if(!saving&&(!dirty||(await confirmDialog("기준 편집 내용은 저장되지 않았습니다. 저장된 계획을 새로고침할까요?"))))onRefresh();}}/><div className="section-title"><div><h2>범교과 주제학습 운영 기준</h2><p className="muted-small">{year}학년도 · {snapshot.version?"버전 "+snapshot.version:"미설정"}</p></div><Button type="button" variant="outline" disabled={saving} onClick={retry}>최신 기준 불러오기</Button></div>
 <p className="muted-small">학교에서 확인한 연간 학년별 목표 시수를 등록합니다. 빈 목표는 미설정이며 0차시와 다릅니다. 학년 번호는 교육과정에 등록된 학년과 동일하게 입력하세요. 법정 의무 시수나 실제 실시 시수를 자동 산출하지 않습니다.</p>
 <form className="form-stack" onSubmit={e=>{e.preventDefault();void save();}}><fieldset className="assessment-rules-fields" disabled={saving}>
 <label>학교 공통 집계 유의사항<textarea maxLength={3000} rows={3} value={draft.counting_note} onChange={e=>change({...draft,counting_note:e.target.value})} placeholder="중복 인정 여부, 교과·창체 집계 범위 등 학교에서 확인한 기준"/></label>
 {draft.topics.map((t,i)=><section className="panel assessment-rule-section" key={t.id}><div className="section-title"><h3>주제 {i+1}{t.active?"":" · 사용 중지"}</h3>{!baseline.topics.some(x=>x.id===t.id)&&<Button type="button" variant="ghost" onClick={()=>change({...draft,topics:draft.topics.filter(x=>x.id!==t.id)})}>삭제</Button>}</div>
 <label>주제명<input maxLength={160} value={t.name} onChange={e=>patch(t.id,{name:e.target.value})}/></label>
 <label className="assessment-rule-check"><input type="checkbox" checked={t.active} onChange={e=>patch(t.id,{active:e.target.checked})}/> 현재 사용</label>
 <label>근거 및 적용 범위<textarea rows={2} maxLength={2000} value={t.source_note} onChange={e=>patch(t.id,{source_note:e.target.value})} placeholder="지침명, 적용 학년도, 학교 결정 사항"/></label>
 <h4>학년별 연간 목표 시수</h4>{t.targets.map((g,j)=><div className="form-two" key={j}><label>학년<select value={g.grade} onChange={e=>patch(t.id,{targets:t.targets.map((x,k)=>j===k?{...x,grade:Number(e.target.value)}:x)})}>{Array.from({length:12},(_,n)=>n+1).filter(n=>n===g.grade||!t.targets.some(x=>x.grade===n)).map(n=><option key={n} value={n}>{n}학년</option>)}</select></label><label>목표 차시<input type="number" min={0} max={10000} step="any" value={g.minimum_hours??""} onChange={e=>patch(t.id,{targets:t.targets.map((x,k)=>j===k?{...x,minimum_hours:e.target.value===""?null:e.target.valueAsNumber}:x)})}/></label><Button type="button" variant="ghost" onClick={()=>patch(t.id,{targets:t.targets.filter((_,k)=>j!==k)})}>목표 행 제거</Button></div>)}
 <Button type="button" size="sm" variant="outline" disabled={t.targets.length>=12} onClick={()=>{const g=Array.from({length:12},(_,n)=>n+1).find(n=>!t.targets.some(x=>x.grade===n));if(g)patch(t.id,{targets:[...t.targets,{grade:g,minimum_hours:null}]});}}>학년 목표 추가</Button>
 </section>)}
 <Button type="button" variant="outline" disabled={draft.topics.length>=100} onClick={()=>change({...draft,topics:[...draft.topics,newCrossCurricularTopic()]})}>범교과 주제 추가</Button>
 </fieldset><Notice message={error} error/><Notice message={message}/><div className="assessment-rule-save"><span className="muted-small">{dirty?"저장되지 않은 변경 있음":"저장된 기준과 동일"}</span><Button type="submit" disabled={!dirty||saving}>{saving?"저장 중…":"운영 기준 저장"}</Button></div></form>
 <Disclosure compact label="변경 이력"><Notice message={historyError} error/><select aria-label="이전 기준 버전" value={previousVersion} onChange={e=>{setPrevious(null);setPreviousVersion(e.target.value);}}><option value="">버전 선택</option>{history.map(h=><option key={h.version} value={h.version}>버전 {h.version} · {new Date(h.updated_at).toLocaleString("ko-KR")}</option>)}</select>{previous?.settings&&<div><p>{previous.settings.counting_note}</p>{previous.settings.topics.map(t=><article key={t.id}><strong>{t.name} · {t.active?"사용":"사용 중지"}</strong><p>{t.source_note}</p><p>{t.targets.map(g=>g.grade+"학년 "+(g.minimum_hours===null?"미설정":g.minimum_hours+"차시")).join(" / ")||"목표 미설정"}</p></article>)}</div>}</Disclosure>
 </section>;
}
