import {emptyTeachingDocument,teachingDocumentSchema,type TeachingDocument} from "./teaching";
import {submissionReportFormat,submissionReportPolicy,submissionScopeLabel,type SubmissionDetail,type TeachingSubmission} from "./teaching-submissions";
import {buildTeachingReport,type TeachingReport,type ReportSection} from "./teaching-report";
import type {Context,Row} from "./models";
import type {TeachingTarget} from "./teaching-targets";
import {teachingCollectionTargets} from "./teaching-collection-targets";
export type CurrentSchoolVersions={rules:number;policy:number;format:number;cross:number};
export type ExportIssue={label:string;reason:string};
export type ExportEntry={id:string;version:number;label:string;classes:string;grade:number;subject:string;teacher:string;courseId:string;scope:TeachingSubmission["scope"];sections:ReportSection[]};
export type ExportContentsEntry={id:string;version:number;label:string;firstSection:number;lastSection:number};
export const submissionExportLabel=(row:TeachingSubmission)=>row.grade+"학년 "+row.subject_name+" · "+row.teacher_name+" · "+submissionScopeLabel(row.scope)+(row.scope==="lesson"&&row.semester===0?" (연간)":"");
export function checkExportSnapshot(detail:SubmissionDetail,row:TeachingSubmission,versions:CurrentSchoolVersions):string[]{
 const reasons:string[]=[];
 if(detail.id!==row.id||detail.version!==row.version||detail.scope!==row.scope||detail.status!=="accepted")reasons.push("제출 원본 또는 검토 상태 변경");
 const ids=(rows:{id:string;grade:number;class_number:number}[]|null|undefined)=>JSON.stringify((rows??[]).map(x=>[x.id,x.grade,x.class_number]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 if((detail.course.plan_scope??"legacy")!==(row.submitted_plan_scope??"legacy")||detail.course.grade!==row.grade||detail.course.semester!==row.semester||detail.course.subject_name!==row.subject_name||detail.course.teacher_name!==row.teacher_name||ids(detail.course.classes)!==ids(row.submitted_classes))reasons.push("제출 원본의 교과·학급 정보 불일치");
 if(submissionReportFormat(detail)?.kind!=="ready"||detail.teaching_format_version!==versions.format)reasons.push("제출 당시 출력 양식 미기록·변경 또는 확인 불가");
 if(detail.scope==="lesson"){
  if(detail.cross_curricular_version!==versions.cross||(versions.cross===0?detail.cross_curricular_snapshot!=null:!detail.cross_curricular_snapshot))reasons.push("범교과 운영 기준 미기록 또는 변경");
 }else{
  if(detail.assessment_rule_version!==versions.rules)reasons.push("학교 평가 규정 미기록 또는 변경");
  if(submissionReportPolicy(detail)?.kind!=="ready"||detail.assessment_policy_version!==versions.policy)reasons.push("공통 평가 방침 미기록·변경 또는 확인 불가");
 }
 return reasons;
}
export function parseSubmittedDocument(detail:SubmissionDetail):TeachingDocument|null{
 const lesson=detail.scope==="lesson",term=lesson?detail.course.semester:Number(detail.scope.slice(-1));
 if(![0,1,2].includes(term))return null;
 const p=teachingDocumentSchema.safeParse({...emptyTeachingDocument(term),...(detail.report!=null?{report:detail.report}:{}),...(lesson?{units:detail.content}:{evaluations:[detail.content]})});
 if(!p.success||(!lesson&&p.data.evaluations[0].semester!==term))return null;
 return p.data;
}
export function buildSubmittedExport(c:Context,row:TeachingSubmission,detail:SubmissionDetail,companions:{row:TeachingSubmission;detail:SubmissionDetail}[]):{entry:ExportEntry;warnings:string[]}|{reason:string}{
 if(row.id!==detail.id||row.version!==detail.version||row.scope!==detail.scope||row.status!=="accepted"||detail.status!=="accepted")return {reason:"검토 완료 제출 원본 일치 여부 확인 필요"};
 const doc=parseSubmittedDocument(detail);
 if(!doc)return {reason:"제출 원본 저장 형식 확인 필요"};
 const warnings:string[]=[];
 const lesson=detail.scope==="lesson",term=lesson?detail.course.semester:Number(detail.scope.slice(-1));
 const supporting=companions.filter(x=>x.row.course_id===row.course_id&&x.row.version===row.version&&x.row.id!==row.id&&x.row.status==="accepted"&&x.detail.status==="accepted"&&x.detail.id===x.row.id&&x.detail.scope===x.row.scope&&x.detail.version===x.row.version).flatMap(x=>{const d=parseSubmittedDocument(x.detail);return d?[{scope:x.row.scope,doc:d}]:[];});
 if(lesson){
  const evaluations=supporting.filter(x=>x.scope!=="lesson").flatMap(x=>x.doc.evaluations);
  const ids=new Set(evaluations.flatMap(e=>e.items.map(i=>i.id)));
  if(!detail.dynamic_lesson?.length && doc.units.some(u=>u.assessment_links?.some(l=>!ids.has(l.assessment_id))))return {reason:"동일 버전의 검토 완료 평가계획에서 수업·평가 연결을 확인할 수 없음"};
  if(!detail.dynamic_lesson?.length && doc.units.some(u=>u.assessment_links?.some(l=>l.stage_id&&!evaluations.flatMap(e=>e.items).find(i=>i.id===l.assessment_id)?.stages?.some(s=>s.id===l.stage_id))))return {reason:"연결된 평가 진행 단계 확인 필요"};
  if(evaluations.length)doc.evaluations=evaluations;
 }else{
  const related=supporting.find(x=>x.scope==="lesson");
  if(related)doc.units=related.doc.units;
  else warnings.push("동일 버전의 검토 완료 교수학습계획이 없어 수업 연계 표는 생략");
 }
 const known=new Set(c.teaching?.standards.map(s=>s.id)??[]);
 const ids=lesson?doc.units.flatMap(u=>u.standard_ids):doc.evaluations.flatMap(e=>e.items.flatMap(i=>[...i.standard_ids,...i.rubric.flatMap(r=>r.standard_ids??[]),...(i.detail?.standard_levels??[]).flatMap(r=>r.standard_id?[r.standard_id]:[])]));
 const pinned=new Set(lesson?detail.dynamic_lesson?.flatMap(p=>p.references?.map(r=>r.id)??[]):[]);
 if(ids.some(id=>!known.has(id)&&!pinned.has(id)))return {reason:"현재 참조 가능한 성취기준 원문 누락"};
 const cls=[...(detail.course.classes??[])].sort((a,b)=>a.grade-b.grade||a.class_number-b.class_number||a.id.localeCompare(b.id));
 const context={...c,classes:cls.map(x=>({...x,workspace_id:c.workspace.id,academic_year_id:c.year!.id} as Row<"classes">)),teaching:{...c.teaching!,classes:cls.map(x=>({course_id:row.course_id,class_id:x.id,grade:x.grade,workspace_id:c.workspace.id,academic_year_id:c.year!.id}))}};
 const course={id:row.course_id,...detail.course,plan_scope:detail.course.plan_scope??undefined,semester:term};
 const report=buildTeachingReport(context,course,doc,lesson?"lesson":"assessment",false,submissionReportPolicy(detail),submissionReportFormat(detail),detail.dynamic_lesson??undefined,
  detail.header_print?{kind:"ready",fields:detail.header_print}:undefined);
 if(!report.sections.length)return {reason:"출력할 구역 없음"};
 return {entry:{id:row.id,version:row.version,label:submissionExportLabel(row),grade:row.grade,subject:row.subject_name,teacher:row.teacher_name,courseId:row.course_id,scope:row.scope,classes:row.submitted_plan_scope==="grade"?"학년 공통":cls.map(x=>x.grade+"-"+x.class_number).join(", "),sections:report.sections},warnings};
}
// Use structured identifiers, not display labels, to keep companion plans adjacent.
const compareText=(a:string,b:string)=>a.localeCompare(b,"ko",{numeric:true})||(a<b?-1:a>b?1:0);
const scopeOrder=(scope:ExportEntry["scope"])=>scope==="lesson"?0:scope==="assessment_1"?1:2;
export function orderedExportEntries(entries:readonly ExportEntry[]):ExportEntry[]{
 return [...new Map(entries.map(e=>[e.id,e])).values()].sort((a,b)=>
  a.grade-b.grade||compareText(a.subject,b.subject)||compareText(a.teacher,b.teacher)||
  compareText(a.courseId,b.courseId)||scopeOrder(a.scope)-scopeOrder(b.scope)||compareText(a.id,b.id));
}
export function compilationContents(entries:readonly ExportEntry[],hasNotes:boolean):ExportContentsEntry[]{
 let next=hasNotes?4:3; // 1-based document section numbers, not physical pages.
 return orderedExportEntries(entries).map(e=>{
  const firstSection=next;
  next+=e.sections.length;
  return {id:e.id,version:e.version,label:e.label,firstSection,lastSection:next-1};
 });
}
export function combinedSubmissionReport(title:string,entries:ExportEntry[],issues:ExportIssue[],warnings:ExportIssue[],preparedAt:string):TeachingReport{
 const unique=orderedExportEntries(entries),hasNotes=issues.length>0||warnings.length>0;
 const contents=compilationContents(unique,hasNotes);
 const cover:ReportSection={title,orientation:"portrait",blocks:[
  {kind:"text",text:(hasNotes?"부분 취합본":"검토 완료 자료 취합본")+" · 준비 시각 "+preparedAt},
  {kind:"text",text:"포함 "+unique.length+"건 · 확인/누락 "+issues.length+"건 · 참고사항 "+warnings.length+"건."},
  {kind:"text",text:"학교 전체 최종 승인 또는 법정 요건 충족을 의미하지 않습니다. 성취기준 원문 및 학교명은 현재 참조 자료를 사용합니다. 제출 시 보존된 양식·방침을 사용합니다."},
  {kind:"text",text:hasNotes?"취합 제외 대상과 참고사항은 목차 다음의 확인 목록을 참고하세요.":"준비 과정에서 확인된 누락·참고사항이 없습니다."}
 ]};
 const toc:ReportSection={title:"목차",orientation:"portrait",blocks:[
  {kind:"text",text:"학년 → 교과명(가나다순) → 담당 교사 → 동일 교과 계획별 교수학습·평가 순. 구역 번호는 문서 내 순서이며 실제 인쇄 쪽 번호와 다를 수 있습니다."},
  ...(hasNotes?[{kind:"text" as const,text:"취합 제외 및 출력 참고사항 · 구역 3"}]:[]),
  ...(unique.length?[{kind:"table" as const,headers:["번호","교과·범위","학급","버전","구역"],widths:[1,6,2,1,2],rows:unique.map((e,n)=>{const c=contents[n];return [String(n+1),e.label,e.classes,"v"+e.version,c.firstSection===c.lastSection?String(c.firstSection):c.firstSection+"–"+c.lastSection];})}]:[{kind:"text" as const,text:"포함 문서 없음"}])
 ]};
 const notes:ReportSection={title:"취합 제외 및 출력 참고사항",orientation:"portrait",blocks:[
  ...(issues.length?[{kind:"heading" as const,text:"취합 제외 및 확인 대상"},{kind:"table" as const,headers:["대상","사유"],widths:[4,6],rows:issues.map(e=>[e.label,e.reason])}]:[]),
  ...(warnings.length?[{kind:"heading" as const,text:"출력 참고사항"},{kind:"table" as const,headers:["대상","내용"],widths:[4,6],rows:warnings.map(e=>[e.label,e.reason])}]:[])
 ]};
 return {title,sections:[cover,toc,...(hasNotes?[notes]:[]),...unique.flatMap(e=>e.sections)]};
}

export function missingExportGrades(grades:readonly number[],targets:readonly Pick<TeachingTarget,"grade"|"semester">[],term:number,grade:string){
 return grades.filter(g=>(grade==="all"||String(g)===grade)&&!targets.some(t=>t.grade===g&&t.semester===term));
}
// Compare deterministic projections, not volatile UI fields. This is a
// best-effort second read, not a transaction spanning all sources.
export function exportContextSignature(c:Context):string{
 const d=c.teaching;
 const ordered=(rows:unknown[])=>rows.map(r=>JSON.stringify(r)).sort();
 return JSON.stringify([
  c.year?.id,c.year?.version,c.annual?.version,c.workspace.name,c.schoolType,[...c.grades].sort(),
  ordered(c.events.map(x=>[x.id,x.version])),
  ordered(c.classes.map(x=>[x.id,x.grade,x.class_number])),
  ordered(c.semesters.map(x=>[x.number,x.start_date,x.end_date])),
  d?.collectionTargets?.version,
  ordered(teachingCollectionTargets(c).map(t=>[t.grade,t.semester,t.subjectId,t.subjectName,t.hours,t.unit,t.curriculumSource,t.curriculumVersion,t.assignmentState,ordered(t.assignmentPairs.map(p=>[p.classId,p.teacherId]))])),
  ordered((d?.courses??[]).map(x=>[x.id,x.version,x.grade,x.semester,x.subject_id,x.subject_name,x.teacher_id,x.teacher_name,x.owner_id,x.visibility,x.archived,x.plan_scope])),
  ordered((d?.classes??[]).map(x=>[x.course_id,x.class_id])),
  ordered((d?.editors??[]).map(x=>[x.course_id,x.user_id])),
  ordered((c.operations?.directory??[]).map(x=>[x.id,x.user_id,x.active,x.display_name])),
  ordered((d?.standards??[]).map(x=>[x.id,x.code,x.content,x.curriculum_version,x.school_type,x.subject,x.grade_band])),
  ordered((d?.submissions??[]).map(x=>[x.id,x.status,x.version,x.scope,x.course_id,x.submitted_at,x.grade,x.semester,x.subject_name,x.teacher_name,x.submitted_subject_id,x.submitted_visibility,x.submitted_plan_scope,ordered((x.submitted_classes??[]).map(cl=>[cl.id,cl.grade,cl.class_number]))]))
 ]);
}
