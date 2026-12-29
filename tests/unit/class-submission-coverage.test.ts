import {it,expect} from "vitest";
import {submissionCoverageCell,classSubmissionCoverage,type CoverageCourse} from "../../src/lib/class-submission-coverage";
import {emptyTeachingDocument,emptyUnit} from "../../src/lib/teaching";
import type {TeachingSubmission} from "../../src/lib/teaching-submissions";
import type {TeachingTarget} from "../../src/lib/teaching-targets";
const a={id:"a",grade:2,class_number:1},b={id:"b",grade:2,class_number:2};
const course:CoverageCourse={id:"course",grade:2,semester:2,subject_id:"subject",subject_name:"국어",teacher_name:"교사",visibility:"workspace",archived:false,version:3,classIds:["a","b"],teacherIds:["teacher"],document:{...emptyTeachingDocument(2),units:[{...emptyUnit(),title:"문학"}]}};
const record:TeachingSubmission={id:"s",course_id:course.id,version:3,scope:"lesson",status:"accepted",submitted_at:"2026-11-01",reviewed_at:null,review_note:"",grade:2,semester:2,subject_name:"국어",teacher_name:"교사",current_version:null,can_submit:false,submitted_subject_id:"subject",submitted_classes:[a],submitted_visibility:"workspace"};
const target:TeachingTarget={grade:2,semester:2,subjectId:"subject",subjectName:"국어",teacherName:"교사",classIds:["a","b"],hours:60,unit:"hours",exists:true,assignmentState:"confirmed",assignmentNote:"확정",assignmentPairs:[{teacherId:"teacher",classId:"a"},{teacherId:"teacher",classId:"b"}]};
it("does not credit a newly linked class or a changed saved version as current acceptance",()=>{
 expect(submissionCoverageCell(course,[record],"lesson",a).state).toBe("검토 완료");
 expect(submissionCoverageCell(course,[record],"lesson",b).state).toBe("제출 범위 확인");
 expect(submissionCoverageCell({...course,version:4},[record],"lesson",a).state).toBe("저장본 변경 확인");
 expect(submissionCoverageCell(course,[{...record,submitted_classes:undefined}],"lesson",a).state).toBe("제출 범위 확인");
});
it("separates missing plans, unsubmitted content, duplicate plans and private drafts",()=>{
 const r=classSubmissionCoverage([target],[a,b],[{...course,classIds:["a"]},{...course,id:"private",visibility:"private",classIds:["b"]}],[],2);
 expect(r.rows.map(x=>x.lesson.state)).toEqual(["미제출","계획 미등록"]);
 expect(r.rows[0].assessment.state).toBe("미작성");
 expect(classSubmissionCoverage([target],[a,b],[course,{...course,id:"duplicate"}],[],2).rows.every(x=>x.lesson.state==="중복 계획 확인")).toBe(true);
});

it("does not credit a changed class number or submitted display metadata",()=>{
 expect(submissionCoverageCell(course,[record],"lesson",{...a,class_number:3}).state).toBe("제출 범위 확인");
 expect(submissionCoverageCell(course,[{...record,subject_name:"문학"}],"lesson",a).state).toBe("제출 범위 확인");
 expect(submissionCoverageCell(course,[{...record,teacher_name:"이전 교사"}],"lesson",a).state).toBe("제출 범위 확인");
});
