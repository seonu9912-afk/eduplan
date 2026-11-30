import {it,expect} from "vitest";
import {finalSubmissionCandidates,eligibleSubmissionIds} from "../../src/lib/final-submissions";
import {emptyTeachingDocument,emptyUnit} from "../../src/lib/teaching";
import {subjectSubmissionCoverage,type CoverageCourse} from "../../src/lib/class-submission-coverage";
import type {TeachingTarget} from "../../src/lib/teaching-targets";
import type {TeachingSubmission} from "../../src/lib/teaching-submissions";
const cls={id:"a",grade:2,class_number:1};
const course:CoverageCourse={id:"c",grade:2,semester:2,subject_id:"subject",subject_name:"국어",teacher_name:"교사",visibility:"workspace",archived:false,version:3,classIds:["a"],teacherIds:["t"],document:{...emptyTeachingDocument(2),units:[{...emptyUnit(),title:"문학"}]}};
const target:TeachingTarget={grade:2,semester:2,subjectId:"subject",subjectName:"국어",teacherName:"교사",classIds:["a"],hours:60,unit:"hours",exists:true,assignmentState:"confirmed",assignmentNote:"확정",assignmentPairs:[{teacherId:"t",classId:"a"}]};
const accepted:TeachingSubmission={id:"accepted",course_id:"c",version:3,scope:"lesson",status:"accepted",submitted_at:"2026-11-01",reviewed_at:"2026-11-02",review_note:"",grade:2,semester:2,subject_name:"국어",teacher_name:"교사",current_version:null,can_submit:false,submitted_subject_id:"subject",submitted_classes:[cls],submitted_visibility:"workspace"};
it("selects only current accepted documents with exact scope",()=>{
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[course],[accepted],2))).toEqual(["accepted"]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[{...course,version:4}],[accepted],2))).toEqual([]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[course],[{...accepted,submitted_classes:[]}],2))).toEqual([]);
});
it("never falls back to older acceptance after withdrawal or a correction request",()=>{
 for(const status of ["withdrawn","changes_requested","submitted"] as const){
 const r=finalSubmissionCandidates([target],[cls],[course],[{...accepted,id:"new",status,version:4},accepted],2);
 expect(r[0].historical).toBe(true);expect(eligibleSubmissionIds(r)).toEqual([]);
 }
});
it("holds duplicate plans, private plans and annual lessons without both terms",()=>{
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[course,{...course,id:"duplicate"}],[accepted],2))).toEqual([]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[{...course,visibility:"private"}],[accepted],2))).toEqual([]);
 const annual={...course,semester:0};const record={...accepted,semester:0};
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[annual],[record],2))).toEqual([]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target,{...target,semester:1}],[cls],[annual],[record],2))).toEqual(["accepted"]);
});

it("checks a grade common plan once without timetable or class assignment, and preserves the submitted scope",()=>{
 const p:CoverageCourse={...course,plan_scope:"grade",classIds:[],teacherIds:[]};
 const r:TeachingSubmission={...accepted,submitted_plan_scope:"grade",submitted_classes:[]};
 const t:TeachingTarget={...target,assignmentState:"unavailable",assignmentPairs:[],classIds:[]};
 expect(eligibleSubmissionIds(finalSubmissionCandidates([t],[],[p],[r],2))).toEqual(["accepted"]);
 expect(subjectSubmissionCoverage([t],[],[p],[r],2)).toMatchObject([{grade:2,label:"학년 공통",lesson:{state:"검토 완료"}}]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([t],[],[p],[{...r,submitted_plan_scope:"legacy"}],2))).toEqual([]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([t],[],[p,{...p,id:"duplicate"}],[r],2))).toEqual([]);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([t],[],[p,{...course,id:"legacy-other"}],[r],2))).toEqual([]);
 expect(subjectSubmissionCoverage([t],[],[],[],2)).toMatchObject([{lesson:{state:"계획 미등록"}}]);
});

it("allows an explicitly separate reviewed plan alongside a common plan without counting the common plan per class",()=>{
 const p:CoverageCourse={...course,id:"common",plan_scope:"grade",classIds:["a"],teacherIds:[]};
 const separate:CoverageCourse={...course,plan_scope:"separate"};
 const r:TeachingSubmission={...accepted,id:"common-submission",course_id:"common",submitted_plan_scope:"grade"};
 const e:TeachingSubmission={...accepted,submitted_plan_scope:"separate"};
 const rows=subjectSubmissionCoverage([target],[cls],[p,separate],[r,e],2);
 expect(rows.map(row=>row.label)).toEqual(["학년 공통","별도 계획"]);
 expect(rows.every(row=>row.lesson.state==="검토 완료")).toBe(true);
 expect(eligibleSubmissionIds(finalSubmissionCandidates([target],[cls],[p,separate],[r,e],2)).sort()).toEqual(["accepted","common-submission"]);
});
