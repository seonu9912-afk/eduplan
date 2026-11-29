"use server";
import {z} from "zod";
import {getWorkspaceContext} from "@/lib/data";
import {getOperationsData} from "@/lib/operations-data";
import {getTeachingData} from "@/lib/teaching-data";
import {currentCoverageCourses,classSubmissionCoverage} from "@/lib/class-submission-coverage";
import {curriculumTeachingTargets} from "@/lib/teaching-targets";
import {finalSubmissionCandidates} from "@/lib/final-submissions";
import {readTeachingSubmission} from "./teaching-actions";
import {readSchoolAssessmentRules} from "./school-assessment-rules-actions";
import {readSchoolAssessmentPolicy} from "./school-assessment-policy-actions";
import {readSchoolTeachingFormat} from "./school-teaching-format-actions";
import {readSchoolCrossCurricular} from "./school-cross-curricular-actions";
import {checkExportSnapshot,buildSubmittedExport,combinedSubmissionReport,compilationContents,submissionExportLabel,missingExportGrades,exportContextSignature,type ExportContentsEntry,type ExportIssue,type ExportEntry,type CurrentSchoolVersions} from "@/lib/final-submission-export";
import type {SubmissionDetail,TeachingSubmission} from "@/lib/teaching-submissions";
import type {Result} from "@/lib/models";
import type {TeachingReport} from "@/lib/teaching-report";
type Prepared={report:TeachingReport;included:ExportContentsEntry[];issues:ExportIssue[];warnings:ExportIssue[];preparedAt:string;filename:string};
const input=z.object({workspace:z.uuid(),yearId:z.uuid(),year:z.number().int(),term:z.union([z.literal(1),z.literal(2)]),grade:z.union([z.literal("all"),z.string().regex(/^[1-6]$/)]),scope:z.enum(["all","lesson","assessment"])});
export async function prepareFinalSubmissionExport(raw:unknown):Promise<Result<Prepared>>{
 try{
  const q=input.parse(raw);
  const c=await getWorkspaceContext(q.workspace,String(q.year),"teaching",true);
  if(c.role!=="admin"&&!c.access?.assessment||c.year?.id!==q.yearId)throw Error("학교 검토 담당자만 해당 학년도 자료를 취합할 수 있습니다.");
  const [operations,data,rules,policy,format,cross]=await Promise.all([getOperationsData(c,"teaching",true),getTeachingData(q.workspace,q.yearId),readSchoolAssessmentRules(q.workspace,q.yearId),readSchoolAssessmentPolicy(q.workspace,q.yearId),readSchoolTeachingFormat(q.workspace,q.yearId),readSchoolCrossCurricular(q.workspace,q.yearId)]);
  if(!data.submissions||!rules.ok||!policy.ok||!format.ok||!cross.ok)throw Error("최신 제출 기록 또는 학교 공통 기준을 확인하지 못했습니다.");
  c.operations=operations;c.teaching=data;
  if(q.grade!=="all"&&!c.grades.includes(Number(q.grade)))throw Error("학교 학년 범위를 확인하세요.");
  const initialContext=exportContextSignature(c);
  const versions:CurrentSchoolVersions={rules:rules.data.version,policy:policy.data.version,format:format.data.version,cross:cross.data.version};
  const targets=curriculumTeachingTargets(c),courses=currentCoverageCourses(c),records=data.submissions;
  const all=[...new Map([1,2].flatMap(t=>finalSubmissionCandidates(targets,c.classes,courses,records,t)).filter(x=>x.eligible).map(x=>[x.record.id,x.record])).values()];
  const selected=finalSubmissionCandidates(targets,c.classes,courses,records,q.term).filter(x=>!x.historical&&(q.grade==="all"||String(x.record.grade)===q.grade)&&(q.scope==="all"||(q.scope==="lesson")===(x.record.scope==="lesson")));
  const issues:ExportIssue[]=selected.filter(x=>!x.eligible).map(x=>({label:submissionExportLabel(x.record),reason:x.reasons.join(" · ")}));
  const desired=selected.filter(x=>x.eligible).map(x=>x.record);
  const coverage=classSubmissionCoverage(targets,c.classes,courses,records,q.term);
  const scopedGrade=(g:number)=>q.grade==="all"||String(g)===q.grade;
  for(const grade of missingExportGrades(c.grades,targets,q.term,q.grade))issues.push({label:grade+"학년 교육과정",reason:"작성 대상 원본 확인 필요"});
  for(const grade of c.grades.filter(scopedGrade))if(!c.classes.some(x=>x.grade===grade))issues.push({label:grade+"학년",reason:"학급 등록 확인 필요"});
  for(const t of coverage.unresolved.filter(t=>scopedGrade(t.grade)))issues.push({label:t.grade+"학년 "+t.subjectName,reason:"학급·교과·담당 배정 확인 필요"});
  for(const r of coverage.rows.filter(r=>scopedGrade(r.grade))){
   for(const [scope,cell] of [["lesson",r.lesson],["assessment",r.assessment]] as const){
    if(q.scope!=="all"&&q.scope!==scope)continue;
    if(cell.state!=="검토 완료")issues.push({label:r.grade+"-"+r.classNumber+" "+r.subjectName+" · "+(scope==="lesson"?"교수학습":"평가계획"),reason:cell.state});
   }
  }
  const courseIds=new Set(desired.map(r=>r.course_id));
  const toLoad=all.filter(r=>courseIds.has(r.course_id));
  if(toLoad.length>300)throw Error("자료가 많습니다. 학년 또는 출력 범위를 나누어 취합하세요.");
  const loaded:{row:TeachingSubmission;detail:SubmissionDetail}[]=[];
  for(let i=0;i<toLoad.length;i+=6){
   const batch=await Promise.all(toLoad.slice(i,i+6).map(async row=>({row,result:await readTeachingSubmission(row.id)})));
   for(const {row,result} of batch){
    const reasons=result.ok?checkExportSnapshot(result.data,row,versions):["제출 원본 조회 실패"];
    if(reasons.length){if(desired.some(r=>r.id===row.id))issues.push({label:submissionExportLabel(row),reason:reasons.join(" · ")});}
    else if(result.ok)loaded.push({row,detail:result.data});
   }
  }
  const entries:ExportEntry[]=[],warnings:ExportIssue[]=[];
  for(const row of desired){
   const x=loaded.find(l=>l.row.id===row.id);if(!x)continue;
   const result=buildSubmittedExport(c,row,x.detail,loaded);
   if("reason" in result){issues.push({label:submissionExportLabel(row),reason:result.reason});continue;}
   entries.push(result.entry);warnings.push(...result.warnings.map(reason=>({label:result.entry.label,reason})));
  }
  // Re-read current sources before returning; never substitute a newer or older
  // document if state changed during preparation. These are separate reads, not
  // an atomic database-wide publication snapshot.
  const [again,rr,pp,ff,cc,fresh]=await Promise.all([getTeachingData(q.workspace,q.yearId),readSchoolAssessmentRules(q.workspace,q.yearId),readSchoolAssessmentPolicy(q.workspace,q.yearId),readSchoolTeachingFormat(q.workspace,q.yearId),readSchoolCrossCurricular(q.workspace,q.yearId),getWorkspaceContext(q.workspace,String(q.year),"teaching",true)]);
  if(!again.submissions||!rr.ok||!pp.ok||!ff.ok||!cc.ok||rr.data.version!==versions.rules||pp.data.version!==versions.policy||ff.data.version!==versions.format||cc.data.version!==versions.cross)throw Error("취합 중 학교 기준 또는 제출 정보가 변경되었습니다. 다시 준비하세요.");
  if(fresh.year?.id!==q.yearId||fresh.role!=="admin"&&!fresh.access?.assessment)throw Error("취합 권한 또는 학년도가 변경되었습니다.");
  fresh.operations=await getOperationsData(fresh,"teaching",true);fresh.teaching=again;
  if(exportContextSignature(fresh)!==initialContext)throw Error("취합 중 교육과정·배정·성취기준 또는 제출 정보가 변경되었습니다. 다시 준비하세요.");
  const includedIds=new Set(entries.map(e=>e.id));
  for(const r of coverage.rows.filter(r=>scopedGrade(r.grade)))for(const [scope,cell] of [["lesson",r.lesson],["assessment",r.assessment]] as const){
   if(q.scope!=="all"&&q.scope!==scope)continue;
   if(cell.state==="검토 완료"&&(!cell.record||!includedIds.has(cell.record.id)))issues.push({label:r.grade+"-"+r.classNumber+" "+r.subjectName+" · "+(scope==="lesson"?"교수학습":"평가계획"),reason:"검토 완료 자료가 출력 후보 검증을 통과하지 못함"});
  }
  const preparedAt=new Date().toISOString();
  const title=q.year+"학년도 "+q.term+"학기 "+(q.grade==="all"?"학교":q.grade+"학년")+" 교수학습·평가계획 "+(issues.length||warnings.length?"부분 취합본":"검토 완료 자료 취합본");
  return {ok:true,data:{report:combinedSubmissionReport(title,entries,issues,warnings,preparedAt),included:compilationContents(entries,issues.length>0||warnings.length>0),issues,warnings,preparedAt,filename:title+".hwpx"}};
 }catch(e){return {ok:false,error:e instanceof z.ZodError?"출력 범위를 확인하세요.":e instanceof Error&&/[가-힣]/.test(e.message)?e.message:"통합 출력 자료를 준비하지 못했습니다. 다시 시도해 주세요."};}
}
