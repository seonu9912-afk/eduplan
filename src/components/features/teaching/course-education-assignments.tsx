"use client";
import {useEffect,useState} from "react";
import {readSchoolEducationOperation} from "@/app/school-education-operation-actions";
import {courseEducationAssignments} from "@/lib/course-education-assignments";
import {requirementUnitLabels,ruleSummary} from "@/lib/education-requirements-editor";
import type {Context,Row} from "@/lib/models";
import {Button} from "@/components/ui/button";
import {EducationRowLinkEditor} from "./education-row-link-editor";
import type {DynamicTable} from "@/lib/dynamic-table";
type Snapshot=Extract<Awaited<ReturnType<typeof readSchoolEducationOperation>>,{ok:true}>["data"];
export function CourseEducationAssignments({context:c,course,semester,table,editable,onLinkDirtyChange}:{context:Context;course:Row<"teaching_courses">;semester:1|2;table?:DynamicTable;editable:boolean;onLinkDirtyChange:(v:boolean)=>void}){
 const [data,setData]=useState<Snapshot|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false),[opened,setOpened]=useState(false),[reload,setReload]=useState(0);
 const [linkDirty,setLinkDirty]=useState(false);
 const eligible=course.visibility==="workspace"&&!!course.subject_id&&course.workspace_id===c.workspace.id&&course.academic_year_id===c.year?.id;
 useEffect(()=>{if(!eligible||!opened)return;let active=true;
  queueMicrotask(()=>{if(active){setLoading(true);setError("");}});
  void readSchoolEducationOperation(course.workspace_id,course.academic_year_id).then(r=>{if(active){if(r.ok)setData(r.data);else setError(r.error);}}).catch(()=>{if(active)setError("학교 배정을 불러오지 못했습니다.");}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[eligible,opened,course.workspace_id,course.academic_year_id,reload]);
 if(!eligible)return null;
 const classIds=(c.teaching?.classes??[]).filter(x=>x.course_id===course.id&&x.academic_year_id===course.academic_year_id&&x.workspace_id===course.workspace_id).map(x=>x.class_id);
 const term=c.semesters.find(s=>s.academic_year_id===course.academic_year_id&&s.workspace_id===course.workspace_id&&s.number===semester);
 const rows=data?.plan&&data.catalog?courseEducationAssignments(data.plan,data.catalog,{subjectId:course.subject_id,grade:course.grade,classIds,semester,start:term?.start_date,end:term?.end_date}):[];
 const stale=!!data?.plan&&data.plan.requirement_version!==data.latest_requirement_version;
 return <details className="dt-lesson-help" onToggle={e=>{if(e.currentTarget.open)setOpened(true);}}>
  <summary>학교 의무교육 배정{data?" · "+rows.length+"건":""}</summary>
  <div className="dt-education-assignments">
   <p className="muted-small">학교에서 공동 저장한 교과 배정입니다. 연간 배정은 두 학기에 참고용으로 표시되며, 이 화면은 실제 반영이나 실시 실적을 집계하지 않습니다.</p>
   {loading&&<p role="status">학교 배정을 불러오는 중…</p>}
   {error&&<p role="alert">{error}</p>}
   {stale&&<p role="alert">이 운영계획은 이전 기준 버전에 연결되어 있습니다. 담당자 확인이 필요합니다.</p>}
   {!loading&&!error&&!rows.length&&<p className="muted-small">해당 교과·학년·학기의 공동 배정이 없습니다.</p>}
   {rows.map(({assignment:a,name,rule})=><div className="dt-education-assignment" key={a.id}><div><strong>{name}</strong><small>{rule.title} · {ruleSummary(rule)}</small></div><div><strong>{a.planned_metric?.kind==="quantity"?a.planned_metric.amount+requirementUnitLabels[a.planned_metric.unit]:a.planned_metric?.description||"배정량 미정"}</strong><small>{a.semester?a.semester+"학기":"학기 미지정 · 연간 참고"}{a.class_id?" · "+(c.classes.find(x=>x.id===a.class_id)?.class_number??"")+"반":""}{a.department_name?" · "+a.department_name:""}</small></div>{a.note&&<p>{a.note}</p>}</div>)}
   {data?.plan&&data.version>0&&table&&rows.length>0&&<EducationRowLinkEditor key={course.id+":"+semester+":"+data.version+":"+reload} scope={{workspace_id:course.workspace_id,academic_year_id:course.academic_year_id,course_id:course.id,semester,operation_version:data.version}} table={table} choices={rows.map(r=>({assignment:r.assignment,name:r.name}))} editable={editable&&!stale&&!loading&&!error} onDirtyChange={v=>{setLinkDirty(v);onLinkDirtyChange(v);}}/>}
   <Button type="button" size="sm" variant="outline" disabled={loading} onClick={()=>{if(linkDirty&&!window.confirm("내보내지 않은 주차 연결 작성본을 먼저 보존하지 않고 최신 배정을 확인할까요?"))return;setLinkDirty(false);onLinkDirtyChange(false);setReload(n=>n+1);}}>최신 배정 확인</Button>
  </div>
 </details>;
}
