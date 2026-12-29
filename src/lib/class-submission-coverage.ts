import {teachingDocumentSchema,type TeachingDocument} from "./teaching";
import type {Context} from "./models";
import {latestSubmission,submissionStatusLabels,type TeachingSubmission,type SubmissionScope} from "./teaching-submissions";
import type {TeachingTarget} from "./teaching-targets";
export type CoverageCourse={id:string;plan_scope?:"grade"|"separate"|"legacy";grade:number;semester:number;subject_id:string|null;subject_name:string;teacher_name:string;visibility:string;archived:boolean;version:number;classIds:string[];teacherIds:string[];document:TeachingDocument|null};
export type CoverageClass={id:string;grade:number;class_number:number};
export type CoverageCell={state:string;record?:TeachingSubmission;note?:string};
export function submissionCoverageCell(course:CoverageCourse,records:TeachingSubmission[],scope:SubmissionScope,cls:CoverageClass):CoverageCell{
 const record=latestSubmission(records,scope);
 if(record&&record.status!=="withdrawn"){
  if(!course.document)return {state:"원본 확인 필요",record};
  if((record.submitted_plan_scope??"legacy")!==(course.plan_scope??"legacy")||record.grade!==course.grade||record.semester!==course.semester||record.subject_name!==course.subject_name||record.teacher_name!==course.teacher_name||record.submitted_subject_id!==course.subject_id||record.submitted_visibility!=="workspace"||!record.submitted_classes?.some(c=>c.id===cls.id&&c.grade===cls.grade&&c.class_number===cls.class_number))
   return {state:"제출 범위 확인",record,note:"제출 당시 과목·학급·공유 범위가 현재 배정과 일치하는지 확인하세요."};
  if(record.version!==course.version)return {state:"저장본 변경 확인",record,note:submissionStatusLabels[record.status]+" · 다른 범위의 수정일 수도 있습니다."};
  return {state:submissionStatusLabels[record.status],record};
 }
 if(!course.document)return {state:"원본 확인 필요",record};
 const ready=scope==="lesson"?course.document.units.some(u=>u.title.trim()):!!course.document.evaluations.find(e=>e.semester===Number(scope.slice(-1)))?.items.length;
 return {state:ready?"미제출":"미작성",record,note:record?"이전 제출 철회":undefined};
}
export function classSubmissionCoverage(targets:readonly TeachingTarget[],classes:readonly CoverageClass[],courses:readonly CoverageCourse[],submissions:TeachingSubmission[],term:number){
 const active=courses.filter(c=>c.plan_scope!=="grade"&&!c.archived&&c.visibility==="workspace"&&(c.semester===term||c.semester===0));
 const rows=targets.filter(t=>t.semester===term&&t.assignmentState==="confirmed").flatMap(t=>{
  const assigned=[...new Set(t.assignmentPairs.map(p=>p.classId))];
  return assigned.flatMap(id=>{
   const cls=classes.find(c=>c.id===id&&c.grade===t.grade);
   if(!cls)return [];
   const teachers=[...new Set(t.assignmentPairs.filter(p=>p.classId===id).map(p=>p.teacherId))];
   const candidates=active.filter(c=>c.grade===t.grade&&c.subject_id===t.subjectId&&c.classIds.includes(id));
   const course=candidates.length===1?candidates[0]:undefined;
   const problem=!candidates.length?"계획 미등록":candidates.length>1?"중복 계획 확인":!teachers.every(id=>course!.teacherIds.includes(id))?"담당 교사 확인":null;
   const records=course?submissions.filter(s=>s.course_id===course.id):[];
   const cell=(scope:SubmissionScope):CoverageCell=>problem?{state:problem}:submissionCoverageCell(course!,records,scope,cls);
   return [{key:JSON.stringify([t.subjectId,term,cls.id]),classId:cls.id,grade:cls.grade,classNumber:cls.class_number,subjectId:t.subjectId,subjectName:t.subjectName,teacherName:course?.teacher_name??t.teacherName,courseId:course?.id,lesson:cell("lesson"),assessment:cell(term===1?"assessment_1":"assessment_2")}];
  });
 }).sort((a,b)=>a.grade-b.grade||a.classNumber-b.classNumber||a.subjectName.localeCompare(b.subjectName,"ko"));
 return {rows,unresolved:targets.filter(t=>t.semester===term&&(t.assignmentState!=="confirmed"||!t.assignmentPairs.length||t.assignmentPairs.some(p=>!classes.some(c=>c.id===p.classId&&c.grade===t.grade))))};
}

export function currentCoverageCourses(c:Context):CoverageCourse[]{
 const data=c.teaching,teachers=c.operations?.directory??[];
 if(!data||!c.year)return [];
 return data.courses.filter(p=>p.workspace_id===c.workspace.id&&p.academic_year_id===c.year!.id).map(p=>{
   const parsed=teachingDocumentSchema.safeParse(data.plans.find(d=>d.course_id===p.id)?.document);
   return {...p,classIds:data.classes.filter(l=>l.course_id===p.id).map(l=>l.class_id),teacherIds:teachers.filter(t=>t.active&&(p.teacher_id===t.id||!!t.user_id&&(p.owner_id===t.user_id||data.editors.some(e=>e.course_id===p.id&&e.user_id===t.user_id)))).map(t=>t.id),document:parsed.success?parsed.data:null};
 });
}

// Common plans are checked once per curriculum subject, independently of timetable assignment.
export function gradeSubmissionCell(course:CoverageCourse,records:TeachingSubmission[],scope:SubmissionScope):CoverageCell{
 const record=latestSubmission(records,scope);
 if(record&&record.status!=="withdrawn"){
  if(!course.document)return {state:"원본 확인 필요",record};
  if(record.submitted_plan_scope!=="grade"||record.grade!==course.grade||record.semester!==course.semester||record.subject_name!==course.subject_name||record.teacher_name!==course.teacher_name||record.submitted_subject_id!==course.subject_id||record.submitted_visibility!=="workspace")return {state:"제출 범위 확인",record};
  if(record.version!==course.version)return {state:"저장본 변경 확인",record};
  return {state:submissionStatusLabels[record.status],record};
 }
 if(!course.document)return {state:"원본 확인 필요",record};
 const ready=scope==="lesson"?course.document.units.some(u=>u.title.trim()):!!course.document.evaluations.find(e=>e.semester===Number(scope.slice(-1)))?.items.length;
 return {state:ready?"미제출":"미작성",record};
}
export function subjectSubmissionCoverage(targets:readonly TeachingTarget[],classes:readonly CoverageClass[],courses:readonly CoverageCourse[],submissions:TeachingSubmission[],term:number){
 const active=courses.filter(c=>!c.archived&&c.visibility==="workspace"&&(c.semester===term||c.semester===0));
 const legacy=classSubmissionCoverage(targets,classes,courses,submissions,term);
 const assessment:SubmissionScope=term===1?"assessment_1":"assessment_2";
 const aggregate=(cells:CoverageCell[]):CoverageCell=>{
  if(!cells.length)return {state:"계획 미등록"};
  const states=[...new Set(cells.map(c=>c.state))];
  const ids=new Set(cells.map(c=>c.record?.id));
  return {state:states.length===1?states[0]:"별도 계획 확인",record:ids.size===1?cells[0].record:undefined,note:states.length>1?states.join(" · "):undefined};
 };
 return targets.filter(t=>t.semester===term).flatMap(t=>{
  const matching=active.filter(c=>c.grade===t.grade&&c.subject_id===t.subjectId);
  const common=matching.filter(c=>c.plan_scope==="grade");
  const base={grade:t.grade,subjectId:t.subjectId,subjectName:t.subjectName};
  const key=t.grade+":"+t.subjectId;
  if(common.length){
   const ambiguous=common.length!==1||matching.some(c=>!c.plan_scope||c.plan_scope==="legacy");
   const p=common[0],records=submissions.filter(s=>s.course_id===p.id);
   const cell=(scope:SubmissionScope):CoverageCell=>ambiguous?{state:"중복·기존 계획 확인"}:gradeSubmissionCell(p,records,scope);
   const primary={...base,key,label:"학년 공통",teacherName:p.teacher_name,lesson:cell("lesson"),assessment:cell(assessment)};
   const extras=matching.filter(c=>c.plan_scope==="separate").map(c=>{
    const rows=legacy.rows.filter(r=>r.courseId===c.id);
    return {...base,key:key+":"+c.id,label:"별도 계획",teacherName:c.teacher_name,lesson:rows.length?aggregate(rows.map(r=>r.lesson)):{state:"별도 범위 확인"},assessment:rows.length?aggregate(rows.map(r=>r.assessment)):{state:"별도 범위 확인"}};
   });
   return [primary,...extras];
  }
  const rows=legacy.rows.filter(r=>r.grade===t.grade&&r.subjectId===t.subjectId);
  const unknown=legacy.unresolved.some(x=>x.grade===t.grade&&x.subjectId===t.subjectId);
  return [{...base,key,label:matching.length?"기존·별도 계획":"학년 공통",teacherName:matching.map(c=>c.teacher_name).filter(Boolean).join(", "),lesson:unknown&&matching.length?{state:"기존 범위 확인"}:aggregate(rows.map(r=>r.lesson)),assessment:unknown&&matching.length?{state:"기존 범위 확인"}:aggregate(rows.map(r=>r.assessment))}];
 }).sort((a,b)=>a.grade-b.grade||a.subjectName.localeCompare(b.subjectName,"ko")||a.key.localeCompare(b.key));
}
