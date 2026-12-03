import { describe,it,expect } from "vitest";
import { curriculumTeachingTargets,teachingTargetAssignments,teacherPlanTargets,myTeachingTargets,selfServiceTeachingTargets,teachingSetupSuggestions,sharedPlanEditorSuggestions,sharedPlanSetupTarget,type TeachingTarget } from "../../src/lib/teaching-targets";
import {operatingPublishedTerms} from "../../src/lib/published-curriculum-table";
import type { CurriculumPublication } from "../../src/lib/school-publications";
import type { Context } from "../../src/lib/models";
const doc=(teacherId:string)=>({year:2026,status:"confirmed",classes:[{id:"a",grade:1,label:"1반"}],subjects:[{id:"s",label:"국어",kind:"subject"}],teachers:[],groups:[],rooms:[],weekly:[{id:"slot",scope:"class",scopeId:"a",weekday:1,period:1,subjectId:"s",teacherId,room:""}],dayRules:[],overrides:[]});
const context=()=>({year:{year:2026},semesters:[{number:1,start_date:"2026-03-01",end_date:"2026-07-31"},{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}],classes:[{id:"a",grade:1}],operations:{directory:[{id:"t1",user_id:"u1",display_name:"교사1",active:true},{id:"t2",user_id:"u2",display_name:"교사2",active:true}],effectiveTimetables:[{starts_on:"2026-03-01",document:doc("u1")},{starts_on:"2026-08-01",document:doc("t2")}]}} as unknown as Context);
describe("dated teaching assignment references",()=>{
  it("uses each term's effective timetable and normalizes account ID to directory ID",()=>{
    const c=context();
    expect(teachingTargetAssignments(c,1,1,"s")).toMatchObject({teacherId:"t1",classIds:["a"],assignmentState:"confirmed"});
    expect(teachingTargetAssignments(c,1,2,"s")).toMatchObject({teacherId:"t2",classIds:["a"],assignmentState:"confirmed"});
  });
  it("does not assign a single teacher after a mid-term change",()=>{
    const c=context();c.operations!.effectiveTimetables!.push({id:"change",starts_on:"2026-05-01",document:doc("t2")});
    expect(teachingTargetAssignments(c,1,1,"s")).toMatchObject({teacherId:undefined,classIds:[],assignmentState:"review"});
  });
  it("does not infer assignment from a draft or an undated publication",()=>{
    const c=context();c.operations!.effectiveTimetables=undefined;
    expect(teachingTargetAssignments(c,1,1,"s")).toMatchObject({classIds:[],assignmentState:"unavailable"});
  });
  it("does not infer past assignments from a later version",()=>{
    const c=context();c.operations!.effectiveTimetables!.shift();
    expect(teachingTargetAssignments(c,1,1,"s").assignmentState).toBe("unavailable");
  });
});

describe("teacher-specific authoring targets",()=>{
  function fixture(){
    const c=context();
    c.userId="u1";
    c.teaching={courses:[{id:"plan",grade:1,semester:0,subject_id:"s",teacher_id:"t2",owner_id:"u2",visibility:"workspace",archived:false}],classes:[{course_id:"plan",class_id:"a"}],editors:[{course_id:"plan",user_id:"u1"}]} as unknown as NonNullable<Context["teaching"]>;
    const target={grade:1,semester:1,subjectId:"s",subjectName:"국어",hours:68,unit:"hours",exists:true,...teachingTargetAssignments(c,1,1,"s")} satisfies TeachingTarget;
    return {c,target};
  }
  it("recognizes an existing shared annual plan when the assigned teacher is an explicit co-author",()=>{
    const {c,target}=fixture();
    expect(myTeachingTargets(c,[target])[0]).toMatchObject({teacherId:"t1",classIds:["a"],coveredClassIds:["a"],courseIds:["plan"],state:"linked"});
  });
  it("does not grant plan access or claim completion when a different teacher owns it without a co-author link",()=>{
    const {c,target}=fixture();
    c.teaching!.editors=[];
    expect(myTeachingTargets(c,[target])[0]).toMatchObject({courseIds:[],state:"unlinked"});
  });
  it("distinguishes incomplete class coverage and changed assignments",()=>{
    const {c,target}=fixture();
    const extended={...target,assignmentPairs:[...target.assignmentPairs,{teacherId:"t1",classId:"b"}]};
    expect(teacherPlanTargets(c,[extended],"t1")[0]).toMatchObject({state:"partial",coveredClassIds:["a"]});
    expect(teacherPlanTargets(c,[{...extended,assignmentState:"review"}],"t1")[0].state).toBe("review");
  });
  it("does not guess account linkage from a display name",()=>{
    const {c,target}=fixture();c.userId="unknown";
    expect(myTeachingTargets(c,[target])).toEqual([]);
  });
});

describe("shared plan suggestions",()=>{
  it("requires stable scope, member account, full class coverage and both terms for annual plans",()=>{
    const c=context();
    c.members=[{user_id:"u1",display_name:"교사1"},{user_id:"u2",display_name:"교사2"}] as Context["members"];
    const p={id:"plan",grade:1,semester:1,subject_id:"s",teacher_id:"t1",owner_id:"u1",visibility:"workspace",archived:false} as NonNullable<Context["teaching"]>["courses"][number];
    c.teaching={courses:[p],classes:[{course_id:"plan",class_id:"a"}],editors:[]} as unknown as NonNullable<Context["teaching"]>;
    const target={grade:1,semester:1,subjectId:"s",subjectName:"국어",hours:68,unit:"hours",exists:true,...teachingTargetAssignments(c,1,1,"s"),assignmentPairs:[{teacherId:"t1",classId:"a"},{teacherId:"t2",classId:"a"}]} satisfies TeachingTarget;
    expect(sharedPlanEditorSuggestions(c,p,[target])).toEqual([{userId:"u2",teacherId:"t2",teacherName:"교사2",classIds:["a"]}]);
    expect(sharedPlanEditorSuggestions(c,{...p,semester:0},[target])).toEqual([]);
    expect(sharedPlanEditorSuggestions(c,p,[{...target,assignmentState:"review"}])).toEqual([]);
    expect(sharedPlanEditorSuggestions(c,p,[{...target,assignmentPairs:[...target.assignmentPairs,{teacherId:"t2",classId:"b"}]}])).toEqual([]);
    expect(sharedPlanEditorSuggestions(c,{...p,visibility:"private"},[target])).toEqual([]);
    expect(sharedPlanSetupTarget(target)).toBeNull();
    expect(sharedPlanSetupTarget({...target,exists:false})).toMatchObject({teacherId:undefined,classIds:["a"]});
  });
});

describe("published curriculum targets for regular teachers",()=>{
  it("matches the public reader by cohort and term without requiring a timetable",()=>{
    const c=context();
    c.grades=[1];c.plans=[];c.hours=[];c.subjects=[{id:"s",name:"국어"}] as Context["subjects"];
    c.operations=undefined;
    const p=(id:string,cohort_year:number,version:number,starts_on:string,first:number,second:number):CurriculumPublication=>({
      id,cohort_year,version,starts_on,confirmed_at:starts_on+"T00:00:00Z",unit:"hours",hours:[
        {grade:1,semester:1,subject_id:"s",hours:first},{grade:1,semester:2,subject_id:"s",hours:second},
      ],
    });
    c.curriculumPublications=[p("next",2026,3,"2027-03-01",90,91),p("fall",2026,2,"2026-08-01",20,58),p("wrong",2025,1,"2026-03-01",99,99),p("spring",2026,1,"2026-03-01",64,50)];
    // An inconsistent calendar end must not pull in a publication next year.
    c.semesters=c.semesters.map(term=>term.number===2?{...term,end_date:"2027-03-02"}:term);
    const reader=operatingPublishedTerms(c);
    const targets=curriculumTeachingTargets(c);
    expect(reader.map(t=>t.plan?.id)).toEqual(["spring","fall"]);
    expect(targets.map(t=>[t.hours,t.curriculumVersion,t.assignmentState])).toEqual([[64,1,"unavailable"],[58,2,"unavailable"]]);
    expect(targets.map(t=>t.hours)).toEqual(reader.map(t=>t.plan?.hours.find(h=>h.semester===t.semester)?.hours));
    c.semesters=[];
    expect(curriculumTeachingTargets(c)).toEqual([]);
    expect(operatingPublishedTerms(c).map(t=>t.plan?.id)).toEqual(["fall","fall"]);
  });
  it("uses the published cohort hours when draft rows are not readable",()=>{
    const c=context();
    c.grades=[1];c.plans=[];c.hours=[];c.subjects=[{id:"s",name:"국어"}] as Context["subjects"];
    c.curriculumPublications=[{id:"pub",cohort_year:2026,confirmed_at:"2026-02-20T00:00:00Z",starts_on:"2026-03-01",version:2,unit:"hours",hours:[{grade:1,semester:1,subject_id:"s",hours:68},{grade:1,semester:2,subject_id:"s",hours:51}]}];
    const targets=curriculumTeachingTargets(c);
    expect(targets.map(t=>[t.semester,t.hours,t.curriculumSource,t.teacherId])).toEqual([[1,68,"published","t1"],[2,51,"published","t2"]]);
    c.curriculumPublications=[];
    expect(curriculumTeachingTargets(c)).toEqual([]);
  });
});

it("suggests only my confirmed classes without an existing shared overlap",()=>{
 const c=context();c.userId="u1";c.teaching={courses:[],classes:[],editors:[]} as unknown as NonNullable<Context["teaching"]>;
 const t={grade:1,semester:1,subjectId:"s",subjectName:"국어",hours:68,unit:"hours",exists:false,...teachingTargetAssignments(c,1,1,"s"),assignmentPairs:[{teacherId:"t1",classId:"a"},{teacherId:"t2",classId:"b"}]} satisfies TeachingTarget;
 expect(selfServiceTeachingTargets(c,[t])).toMatchObject([{teacherId:"t1",classIds:["a"],assignmentPairs:[{teacherId:"t1",classId:"a"}]}]);
 expect(selfServiceTeachingTargets(c,[{...t,assignmentState:"review"}])).toEqual([]);
 c.teaching.courses=[{id:"other",grade:1,semester:0,subject_id:"s",owner_id:"u2",teacher_id:"t2",visibility:"workspace",archived:false}] as NonNullable<Context["teaching"]>["courses"];
 c.teaching.classes=[{course_id:"other",class_id:"a"}] as NonNullable<Context["teaching"]>["classes"];
 expect(selfServiceTeachingTargets(c,[t])).toEqual([]);
});

describe("grade-common class coverage after roster changes",()=>{
  it("identifies only missing current grade classes without rewriting old links",async()=>{
    const {missingGradeCommonClasses}=await import("../../src/lib/teaching-targets");
    const classes=[{id:"a",grade:2,class_number:1},{id:"b",grade:2,class_number:2},{id:"c",grade:2,class_number:3},{id:"d",grade:1,class_number:1}];
    const links=[{course_id:"plan",class_id:"a"},{course_id:"plan",class_id:"b"},{course_id:"other",class_id:"c"}];
    const course={id:"plan",grade:2,plan_scope:"grade"};
    const before=structuredClone(links);
    expect(missingGradeCommonClasses(classes,links,course).map(c=>c.id)).toEqual(["c"]);
    expect(missingGradeCommonClasses(classes,[...links,{course_id:"plan",class_id:"c"}],course)).toEqual([]);
    expect(missingGradeCommonClasses(classes,links,{...course,plan_scope:"separate"})).toEqual([]);
    expect(missingGradeCommonClasses(classes,links,{...course,archived:true})).toEqual([]);
    expect(links).toEqual(before);
  });
});

describe("independent teaching setup suggestions",()=>{
 function fixture(){
  const c=context();
  c.userId="u1";c.grades=[1];c.plans=[];c.hours=[];
  c.subjects=[{id:"s",name:"국어"}] as Context["subjects"];
  c.curriculumPublications=[];
  c.teaching={courses:[],classes:[],editors:[]} as unknown as NonNullable<Context["teaching"]>;
  return c;
 }
 it("recommends my stable dated timetable assignment but leaves curriculum coverage unchanged",()=>{
  const c=fixture();
  expect(curriculumTeachingTargets(c)).toEqual([]);
  expect(teachingSetupSuggestions(c)).toMatchObject([{grade:1,semester:1,subjectId:"s",teacherId:"t1",classIds:["a"],setupSource:"timetable"}]);
  expect(teachingSetupSuggestions(c)[0]).not.toHaveProperty("hours");
 });
 it("does not suggest duplicate shared plans, uncertain assignments, or unregistered subjects",()=>{
  const c=fixture();
  c.teaching!.courses=[{grade:1,semester:0,subject_id:"s",plan_scope:"grade",visibility:"workspace",archived:false}] as NonNullable<Context["teaching"]>["courses"];
  expect(teachingSetupSuggestions(c)).toEqual([]);
  c.teaching!.courses=[];
  c.operations!.effectiveTimetables!.push({id:"change",starts_on:"2026-05-01",document:doc("t2")});
  expect(teachingSetupSuggestions(c)).toEqual([]);
  const missing=fixture();missing.subjects=[];
  expect(teachingSetupSuggestions(missing)).toEqual([]);
 });
 it("prefers an existing curriculum target and never duplicates the suggestion",()=>{
  const c=fixture();
  c.curriculumPublications=[{id:"pub",cohort_year:2026,confirmed_at:"2026-02-20T00:00:00Z",starts_on:"2026-03-01",version:2,unit:"hours",hours:[{grade:1,semester:1,subject_id:"s",hours:68}]}];
  const rows=teachingSetupSuggestions(c);
  expect(rows).toHaveLength(1);
  expect(rows[0].setupSource).toBeUndefined();
 });
});
