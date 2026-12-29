import { describe,expect,it } from "vitest";
import { teachingCollectionTargets } from "../../src/lib/teaching-collection-targets";
import { subjectSubmissionCoverage } from "../../src/lib/class-submission-coverage";
import { finalSubmissionCandidates } from "../../src/lib/final-submissions";
import { emptyTeachingDocument,emptyUnit } from "../../src/lib/teaching";
import type { Context } from "../../src/lib/models";
import type { TeachingSubmission } from "../../src/lib/teaching-submissions";

const ctx={workspace:{id:"school"},year:{id:"year",year:2027},grades:[1,2,3],subjects:[{id:"korean",name:"국어"},{id:"social",name:"사회"}],
  plans:[],hours:[],semesters:[{number:1},{number:2}],classes:[],teaching:{
    collectionTargets:{version:1,targets:[{semester:2,grade:2,subjectId:"social"}]},
    courses:[{id:"current",workspace_id:"school",academic_year_id:"year",grade:1,semester:2,subject_id:"korean",visibility:"workspace",archived:false},
      {id:"hidden",workspace_id:"school",academic_year_id:"year",grade:3,semester:2,subject_id:"social",visibility:"private",archived:false}],
  }} as unknown as Context;

describe("school submission collection without an active curriculum",()=>{
  it("uses registered and reviewer-selected groups, never an unrelated private draft",()=>{
    const targets=teachingCollectionTargets(ctx);
    expect(targets.map(t=>[t.grade,t.subjectName])).toEqual([[1,"국어"],[2,"사회"]]);
    const coverage=subjectSubmissionCoverage(targets,[],[],[],2);
    expect(coverage.map(t=>t.lesson.state)).toEqual(["계획 미등록","계획 미등록"]);
  });
  it("does not force a timetable or curriculum on an accepted grade-common document",()=>{
    const document=emptyTeachingDocument(2);document.units=[{...emptyUnit(),title:"발표 활동"}];
    const course={id:"current",plan_scope:"grade" as const,grade:1,semester:2,subject_id:"korean",subject_name:"국어",
      teacher_name:"가상 교사",visibility:"workspace",archived:false,version:2,classIds:[],teacherIds:[],document};
    const submission={id:"submission",course_id:"current",version:2,grade:1,semester:2,subject_name:"국어",teacher_name:"가상 교사",
      submitted_subject_id:"korean",submitted_visibility:"workspace",submitted_plan_scope:"grade",status:"accepted",scope:"lesson"} as TeachingSubmission;
    expect(finalSubmissionCandidates(teachingCollectionTargets(ctx),[],[course],[submission],2)[0]).toMatchObject({eligible:true,reasons:[]});
  });
});
