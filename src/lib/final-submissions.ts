import type {CoverageClass,CoverageCourse} from "./class-submission-coverage";
import {classSubmissionCoverage,gradeSubmissionCell} from "./class-submission-coverage";
import type {TeachingTarget} from "./teaching-targets";
import {latestSubmission,submissionStatusLabels,type TeachingSubmission,type SubmissionScope} from "./teaching-submissions";
export type FinalSubmissionCandidate={record:TeachingSubmission;course?:CoverageCourse;classIds:string[];reasons:string[];eligible:boolean;historical:boolean};
const sorted=(ids:readonly string[])=>[...new Set(ids)].sort();
const sameIds=(a:readonly string[],b:readonly string[])=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
export function finalSubmissionCandidates(targets:readonly TeachingTarget[],classes:readonly CoverageClass[],courses:readonly CoverageCourse[],submissions:TeachingSubmission[],term:number){
 if(term!==1&&term!==2)return [];
 const assessment:SubmissionScope=term===1?"assessment_1":"assessment_2";
 const coverage=new Map([1,2].map(t=>[t,classSubmissionCoverage(targets,classes,courses,submissions,t)]));
 const groups=new Map<string,TeachingSubmission[]>();
 for(const r of submissions){const k=r.course_id;if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(r);}
 const results:FinalSubmissionCandidate[]=[];
 for(const records of groups.values()){
  for(const scope of ["lesson",assessment] as const){
   const latest=latestSubmission(records,scope);
   // Historical acceptance is visible but never promoted past a newer request,
   // withdrawal, or resubmission.
   const accepted=records.filter(r=>r.scope===scope&&r.status==="accepted");
   for(const record of accepted){
    const course=courses.find(c=>c.id===record.course_id);
    if((record.semester!==0&&record.semester!==term)&&(course?.semester!==0&&course?.semester!==term))continue;
    const reasons:string[]=[];
    const historical=record.id!==latest?.id;
    if(historical)reasons.push("이후 제출 이력 있음 · "+(latest?submissionStatusLabels[latest.status]:"최신 이력 확인"));
    if(!course)reasons.push("현재 학교 공유 계획 확인 불가");
    else {
     if(course.archived)reasons.push("보관된 계획");
     if(course.visibility!=="workspace"||record.submitted_visibility!=="workspace")reasons.push("학교 공유 범위 확인 필요");
     if(course.version!==record.version)reasons.push("검토 완료 이후 저장 버전 변경");
     if(!course.subject_id||record.submitted_subject_id!==course.subject_id||record.grade!==course.grade||record.semester!==course.semester||record.subject_name!==course.subject_name||record.teacher_name!==course.teacher_name)reasons.push("제출 당시 과목·학년·학기·담당 표시 확인 필요");
     if(!course.document)reasons.push("현재 저장 원본 확인 필요");
     const terms=scope==="lesson"&&course.semester===0?[1,2]:[term];
     if(course.plan_scope==="grade"){
      if(gradeSubmissionCell(course,records,scope).state!=="검토 완료")reasons.push("학년 공통 제출 범위 확인 필요");
      for(const t of terms){
       if(targets.filter(x=>x.grade===course.grade&&x.subjectId===course.subject_id&&x.semester===t).length!==1)reasons.push(t+"학기 수합 대상 교과 확인 필요");
       const overlapping=courses.filter(p=>!p.archived&&p.visibility==="workspace"&&p.grade===course.grade&&p.subject_id===course.subject_id&&(p.semester===0||p.semester===t));
       if(overlapping.some(p=>p.id!==course.id&&p.plan_scope!=="separate"))reasons.push(t+"학기 중복·기존 계획 확인 필요");
      }
     }else{
      if((record.submitted_plan_scope??"legacy")!==(course.plan_scope??"legacy"))reasons.push("제출 당시 계획 적용 범위 변경");
      if((course.plan_scope??"legacy")==="legacy"&&terms.some(t=>courses.some(p=>p.plan_scope==="grade"&&!p.archived&&p.visibility==="workspace"&&p.grade===course.grade&&p.subject_id===course.subject_id&&(p.semester===0||p.semester===t))))reasons.push("학년 공통 계획과 기존 계획 중복 확인 필요");
     const current=sorted(course.classIds);
     const submitted=record.submitted_classes;
     if(!current.length||!submitted?.length||submitted.length!==sorted(submitted.map(c=>c.id)).length||!sameIds(current,submitted.map(c=>c.id))||submitted.some(s=>!classes.some(c=>c.id===s.id&&c.grade===course.grade&&c.grade===s.grade&&c.class_number===s.class_number)))reasons.push("제출 당시 학급 범위와 현재 학급 불일치 또는 미확인");
     for(const t of terms){
      const matches=targets.filter(x=>x.grade===course.grade&&x.subjectId===course.subject_id&&x.semester===t);
      if(matches.length!==1||matches[0].assignmentState!=="confirmed"){reasons.push(t+"학기 교육과정·시간표 배정 확인 필요");continue;}
      const rows=coverage.get(t)!.rows;
      const relevant=rows.filter(r=>r.courseId===course.id&&r.subjectId===course.subject_id&&r.grade===course.grade);
      if(!current.length||!sameIds(current,relevant.map(r=>r.classId))||relevant.some(r=>{const cell=scope==="lesson"?r.lesson:r.assessment;return cell.state!=="검토 완료"||cell.record?.id!==record.id;}))reasons.push(t+"학기 학급·교과·담당 교사 제출 범위 확인 필요");
     }
     }
    }
    results.push({record,course,classIds:record.submitted_classes?.map(c=>c.id)??[],reasons:[...new Set(reasons)],eligible:reasons.length===0,historical});
   }
  }
 }
 return results.sort((a,b)=>a.record.grade-b.record.grade||a.record.subject_name.localeCompare(b.record.subject_name,"ko")||a.record.course_id.localeCompare(b.record.course_id)||a.record.scope.localeCompare(b.record.scope)||Number(b.eligible)-Number(a.eligible)||Number(a.historical)-Number(b.historical));
}
export function eligibleSubmissionIds(rows:readonly FinalSubmissionCandidate[]){
 return [...new Set(rows.filter(r=>r.eligible).map(r=>r.record.id))];
}
