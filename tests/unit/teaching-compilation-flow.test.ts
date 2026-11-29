import {describe,it,expect} from "vitest";
import JSZip from "jszip";
import {XMLValidator} from "fast-xml-parser";
import {emptyTeachingDocument,emptyUnit,emptyAssessment,teachingDocumentSchema} from "../../src/lib/teaching";
import {defaultReportFormat} from "../../src/lib/teaching-format";
import {finalSubmissionCandidates,eligibleSubmissionIds} from "../../src/lib/final-submissions";
import {classSubmissionCoverage,type CoverageCourse} from "../../src/lib/class-submission-coverage";
import {checkExportSnapshot,buildSubmittedExport,combinedSubmissionReport,compilationContents,type ExportEntry} from "../../src/lib/final-submission-export";
import {exportTeachingHwpx} from "../../src/lib/teaching-hwpx";
import {teachingPrintHtml} from "../../src/lib/teaching-print-html";
import type {Context} from "../../src/lib/models";
import type {TeachingTarget} from "../../src/lib/teaching-targets";
import type {SubmissionDetail,TeachingSubmission} from "../../src/lib/teaching-submissions";

function scenario(){
 const cls={id:crypto.randomUUID(),grade:2,class_number:1},subject=crypto.randomUUID(),teacher=crypto.randomUUID(),courseId=crypto.randomUUID(),standard=crypto.randomUUID();
 const doc=emptyTeachingDocument(2);
 const assessment={...emptyAssessment(),name:"문학 토론 수행평가",standard_ids:[standard],ratio:100,points:100};
 doc.evaluations[0].items=[assessment];
 doc.units=[{...emptyUnit(),title:"문학 작품 토론",standard_ids:[standard],assessment_links:[{assessment_id:assessment.id,phase:"실시"}]}];
 const course:CoverageCourse={id:courseId,grade:2,semester:2,subject_id:subject,subject_name:"국어",teacher_name:"교사",visibility:"workspace",archived:false,version:3,classIds:[cls.id],teacherIds:[teacher],document:doc};
 const target:TeachingTarget={grade:2,semester:2,subjectId:subject,subjectName:"국어",teacherName:"교사",classIds:[cls.id],hours:60,unit:"hours",exists:true,assignmentState:"confirmed",assignmentNote:"확정",assignmentPairs:[{teacherId:teacher,classId:cls.id}]};
 const row:TeachingSubmission={id:crypto.randomUUID(),course_id:courseId,version:3,scope:"lesson",status:"accepted",submitted_at:"2026-11-01",reviewed_at:"2026-11-02",review_note:"",grade:2,semester:2,subject_name:"국어",teacher_name:"교사",current_version:3,can_submit:false,submitted_subject_id:subject,submitted_classes:[cls],submitted_visibility:"workspace"};
 const evaluationRow:TeachingSubmission={...row,id:crypto.randomUUID(),scope:"assessment_2"};
 const lessonDetail:SubmissionDetail={id:row.id,version:3,scope:"lesson",status:"accepted",events:[],course:{grade:2,semester:2,subject_name:"국어",teacher_name:"교사",classes:[cls]},content:doc.units,teaching_format_version:0,teaching_format_source:"default",teaching_format_snapshot:defaultReportFormat(),cross_curricular_version:0,cross_curricular_snapshot:null};
 const evaluationDetail:SubmissionDetail={...lessonDetail,id:evaluationRow.id,scope:"assessment_2",content:doc.evaluations[0],assessment_rule_version:0,assessment_policy_version:0,assessment_policy_snapshot:null};
 const context={year:{id:"year",year:2026},workspace:{id:"school",name:"검증중학교"},classes:[cls],teaching:{classes:[],standards:[{id:standard,code:"[9국05-01]",content:"문학 작품을 읽고 토론한다.",curriculum_version:"2022 개정"}]}} as unknown as Context;
 return {cls,doc,course,target,row,evaluationRow,lessonDetail,evaluationDetail,context};
}
describe("teaching plan compilation regression",()=>{
 it("carries the same confirmed class, accepted versions and linked assessment into contents, print and HWPX",async()=>{
  const s=scenario(),records=[s.evaluationRow,s.row],versions={rules:0,policy:0,format:0,cross:0};
  expect(teachingDocumentSchema.safeParse(s.doc).success).toBe(true);
  const coverage=classSubmissionCoverage([s.target],[s.cls],[s.course],records,2);
  expect(coverage.rows.map(r=>[r.lesson.state,r.assessment.state])).toEqual([["검토 완료","검토 완료"]]);
  expect(eligibleSubmissionIds(finalSubmissionCandidates([s.target],[s.cls],[s.course],records,2))).toEqual(expect.arrayContaining([s.row.id,s.evaluationRow.id]));
  const details=[{row:s.evaluationRow,detail:s.evaluationDetail},{row:s.row,detail:s.lessonDetail}];
  const entries:ExportEntry[]=[];
  for(const x of details){
   expect(checkExportSnapshot(x.detail,x.row,versions)).toEqual([]);
   const result=buildSubmittedExport(s.context,x.row,x.detail,details);
   if("reason" in result)throw Error(result.reason);
   expect(result.warnings).toEqual([]);
   entries.push(result.entry);
  }
  const report=combinedSubmissionReport("취합본",entries,[],[],"2026-11-30");
  expect(compilationContents(entries,false).map(x=>x.id)).toEqual([s.row.id,s.evaluationRow.id]);
  expect(JSON.stringify(report.sections[2])).toContain("문학 토론 수행평가");
  const html=teachingPrintHtml(report);
  expect(html).toContain("문학 작품 토론");
  expect(html).toContain("문학 토론 수행평가");
  const zip=await JSZip.loadAsync(await exportTeachingHwpx(report),{checkCRC32:true});
  const section=await zip.file("Contents/section2.xml")!.async("string");
  expect(XMLValidator.validate(section)).toBe(true);
  expect(section).toContain("문학 작품 토론");
  expect(section).toContain("문학 토론 수행평가");
 });
 it("holds stale, mismatched, or unconfirmed linked sources instead of silently exporting",()=>{
  const s=scenario();
  const records=[s.row,s.evaluationRow];
  expect(eligibleSubmissionIds(finalSubmissionCandidates([s.target],[s.cls],[{...s.course,version:4}],records,2))).toEqual([]);
  expect(eligibleSubmissionIds(finalSubmissionCandidates([s.target],[{...s.cls,class_number:2}],[s.course],records,2))).toEqual([]);
  expect(checkExportSnapshot(s.lessonDetail,s.row,{rules:0,policy:0,format:1,cross:0})).not.toEqual([]);
  const missing=buildSubmittedExport(s.context,s.row,s.lessonDetail,[]);
  expect("reason" in missing).toBe(true);
  const mismatch=buildSubmittedExport(s.context,s.row,s.lessonDetail,[{row:s.evaluationRow,detail:{...s.evaluationDetail,id:crypto.randomUUID()}}]);
  expect("reason" in mismatch).toBe(true);
  expect("reason" in buildSubmittedExport(s.context,s.row,{...s.lessonDetail,status:"withdrawn"},[])).toBe(true);
 });
});
