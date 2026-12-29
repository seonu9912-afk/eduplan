"use client";
import {useEffect,useState} from "react";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { SummaryMetrics } from "@/components/ui/workspace-content";
import {Button} from "@/components/ui/button";
import {Notice} from "@/components/common";
import {activityGroups,eventLinkStatus,type EducationEventSnapshot} from "@/lib/education-event-links";
import {readSchoolEducationEvents,readSchoolEducationProgress} from "@/app/school-education-operation-actions";
import {educationProgress,progressLabels,type EducationProgressSnapshot,type ProgressRow} from "@/lib/education-school-progress";
import {requirementUnitLabels,ruleSummary} from "@/lib/education-requirements-editor";
import {operationMethodLabels} from "@/lib/education-operation-editor";
import type {Context} from "@/lib/models";
import "./education-requirements-panel.css";
type Props={context:Context;workspace:string;yearId:string;year:number;onOpenCourse:(id:string)=>void};
export function EducationSchoolProgressPanel({context,workspace,yearId,year,onOpenCourse}:Props){
 const [eventData,setEventData]=useState<EducationEventSnapshot|null>(null),[eventError,setEventError]=useState("");
 const [data,setData]=useState<EducationProgressSnapshot|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 const [query,setQuery]=useState(""),[department,setDepartment]=useState("all"),[state,setState]=useState("all"),[method,setMethod]=useState("all");
 const [expanded,setExpanded]=useState<string[]>([]);
 useEffect(()=>{let active=true;
  void readSchoolEducationProgress(workspace,yearId).then(r=>{if(!active)return;if(r.ok){setData(r.data);setError("");}else{setError(r.error);setData(null);}}).catch(()=>{if(active){setError("학교 반영 현황을 불러오지 못했습니다.");setData(null);}}).finally(()=>{if(active)setLoading(false);});
  void readSchoolEducationEvents(workspace,yearId).then(r=>{if(active){if(r.ok){setEventData(r.data);setEventError("");}else{setEventData(null);setEventError(r.error);}}}).catch(()=>{if(active){setEventData(null);setEventError("행사 연결을 불러오지 못했습니다.");}});
  return()=>{active=false;};
 },[workspace,yearId,reload]);
 const rows=data?educationProgress(data,context.grades):[];
 const departments=[...new Set(rows.map(r=>r.assignment?.department_name).filter((v):v is string=>!!v))].sort((a,b)=>a.localeCompare(b,"ko"));
 const subject=(r:ProgressRow)=>context.subjects.find(s=>s.id===r.assignment?.subject_id)?.name??"교과 확인 필요";
 const visible=rows.filter(r=>(!query.trim()||[r.name,r.rule.title,r.assignment?.note??"",subject(r)].join(" ").includes(query.trim()))&&(department==="all"||r.assignment?.department_name===department)&&(state==="all"||r.state===state)&&(method==="all"||(r.assignment?.method??"unassigned")===method));
 const stale=!!data?.operation.plan&&data.operation.plan.requirement_version!==data.operation.latest_requirement_version;
 const status=(r:ProgressRow)=>r.assignment?progressLabels[r.state]:"미배정";
 const eventGroups=eventData?.draft&&data?.operation.catalog&&data.operation.plan?activityGroups(eventData.draft,data.operation.catalog,data.operation.plan.assignments):[];
 const eventInfo=(r:ProgressRow)=>{if(!r.assignment||r.assignment.method==="subject")return "";if(eventError)return "행사 연결 조회 불가";if(!eventData)return "행사 연결 확인 중";const s=eventLinkStatus(eventData,data?.operation.version??0,r.assignment.id);const pairs=eventGroups.flatMap(g=>g.pairs.filter(p=>p.first===r.assignment?.id||p.second===r.assignment?.id));return s.stale||s.changed?s.links.length+"건 연결 · 변경 확인 필요":s.links.length+"건 연결 · "+(pairs.some(p=>p.state==="blocked")?"중복 인정 불가·추가 실시 확인":pairs.some(p=>p.state==="review")?"중복 인정 근거 확인":pairs.length?"통합 운영 대상·인정 조건 확인":"대상·반영량 별도 점검");};
 return <section className="education-requirements-panel">
  <div className="section-title"><div><h2>학교 의무교육 계획 반영 현황</h2><p className="muted-small">{year}학년도 · 최신 저장 문서 기준{data?.operation.version?" · 운영계획 v"+data.operation.version:""}</p></div><Button type="button" variant="outline" disabled={loading} onClick={()=>{setLoading(true);setError("");setReload(n=>n+1);}}>새로고침</Button></div>
  <p className="muted-small">교과별 배정량과 저장된 교수학습계획의 연결을 비교합니다. 동일 학급에 여러 문서가 있거나 기준·배정 버전이 다르면 합산하지 않습니다. 계획 반영량은 실제 실시 실적이나 법령 충족 판정이 아닙니다.</p>
  {loading?<p role="status">학교 반영 현황을 불러오는 중…</p>:error?<Notice message={error} error/>:!data?.operation.plan?<p>공동 저장된 학교 운영계획이 없습니다. 학교 운영계획 탭에서 먼저 배정하세요.</p>:<>
   {stale&&<Notice message="학교 기준이 개정되었습니다. 이전 운영계획과 연결된 문서는 확인이 필요합니다." error/>}
   <PageToolbar slots={{
    search:<SearchField aria-label="교육 영역 검색" placeholder="교육 영역·기준·교과 검색" value={query} onValueChange={setQuery}/>,
    actions:<ToolbarGroup>
      <select aria-label="담당 부서 필터" value={department} onChange={e=>setDepartment(e.target.value)}><option value="all">전체 부서</option>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select>
    <select aria-label="반영 방법 필터" value={method} onChange={e=>setMethod(e.target.value)}><option value="all">전체 방법</option><option value="unassigned">미배정</option>{Object.entries(operationMethodLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    <select aria-label="반영 상태 필터" value={state} onChange={e=>setState(e.target.value)}><option value="all">전체 상태</option>{Object.entries(progressLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    </ToolbarGroup>,
   }}/>
   <SummaryMetrics label="계획 반영 현황 요약" layout="inline" items={[
      {label:"등록된 배정",value:rows.filter(r=>r.assignment).length},
      {label:"배정량 반영",value:rows.filter(r=>r.assignment&&r.state==="reflected").length},
      {label:"나머지 기준·배정",value:rows.filter(r=>!r.assignment||r.state!=="reflected").length}
   ]}/>
   <div className="er-table-wrap"><table className="er-progress-table"><thead><tr><th>교육 영역 / 기준</th><th>방법·담당 부서</th><th>교과 / 대상</th><th>배정량</th><th>반영 상태</th><th>상세</th></tr></thead><tbody>
   {visible.map(r=>{const key=r.assignment?.id??r.rule.id,open=expanded.includes(key),a=r.assignment,metric=a?.planned_metric;return <ProgressLine key={key} row={r} subject={a?.method==="subject"?subject(r):"—"} status={status(r)} eventInfo={eventInfo(r)} open={open} amount={metric?.kind==="quantity"?metric.amount+requirementUnitLabels[metric.unit]:metric?.description||"—"} toggle={()=>setExpanded(old=>open?old.filter(k=>k!==key):[...old,key])} onOpenCourse={onOpenCourse}/>;})}
   {!visible.length&&<tr><td colSpan={6}>조건에 맞는 기준 또는 배정이 없습니다.</td></tr>}</tbody></table></div>
   <p className="muted-small">연간 배정은 동일 학급의 학기별 문서를 합산하되 학급끼리는 합산하지 않습니다. 교과 외 운영, 대상 집단·입학년도·반복 주기 등 복합 기준은 별도 점검 대상으로 표시합니다. 기존 범교과 집계는 합산하지 않습니다.</p>
  </>}
 </section>;
}
function ProgressLine({row:r,subject,status,eventInfo,open,amount,toggle,onOpenCourse}:{row:ProgressRow;subject:string;status:string;eventInfo:string;open:boolean;amount:string;toggle:()=>void;onOpenCourse:(id:string)=>void}){
 const a=r.assignment;
 return <><tr><td><strong>{r.name}</strong><small>{r.rule.title} · {ruleSummary(r.rule)}</small></td><td>{a?operationMethodLabels[a.method]:"미배정"}<small>{a?.department_name||"—"}</small></td><td>{subject}<small>{a?.grade?a.grade+"학년":"기준 대상 전체"}{a?.semester?" · "+a.semester+"학기":a?" · 학기 미지정":""}</small></td><td>{amount}</td><td><span className={"er-progress-state er-progress-"+r.state}>{status}</span>{eventInfo&&<small>{eventInfo}</small>}</td><td><Button type="button" size="sm" variant="ghost" disabled={!r.targets.length} aria-expanded={open} onClick={toggle}>{open?"접기":"학급별 보기"}</Button></td></tr>
 {open&&<tr><td colSpan={6} className="er-progress-details"><table><thead><tr><th>대상</th><th>계획 반영량</th><th>상태 및 확인 사항</th><th>교수학습계획</th></tr></thead><tbody>{r.targets.map(t=><tr key={t.classId??t.grade}><td>{t.label}</td><td>{t.amount!==null&&t.unit?t.amount+" / "+t.target+requirementUnitLabels[t.unit]:t.linkedRows!==null?t.linkedRows+"행 연결":"—"}</td><td>{progressLabels[t.state]}{t.reason&&<small>{t.reason}</small>}</td><td>{t.documents.length?t.documents.map(d=><Button key={d.courseId+":"+d.semester} type="button" variant="ghost" size="sm" onClick={()=>onOpenCourse(d.courseId)}>{d.semester}학기{d.hasTable?"":" · 표 없음"}</Button>):"문서 없음"}</td></tr>)}</tbody></table></td></tr>}</>;
}
