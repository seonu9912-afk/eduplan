import {describe,expect,it} from "vitest";
import {emptyEducationRequirements,type SchoolEducationOperationPlan} from "../../src/lib/school-education-requirements";
import {newRequirement,newRule} from "../../src/lib/education-requirements-editor";
import {emptyOperationPlan,newAssignment} from "../../src/lib/education-operation-editor";
import {courseEducationAssignments,type CourseAssignmentTarget} from "../../src/lib/course-education-assignments";
const id=()=>crypto.randomUUID();
function fixture(){
 const rule={...newRule(id),title:"교육 기준",scope:{...newRule(id).scope,grades:[2]}};
 const catalog={...emptyEducationRequirements(2026),requirements:[{...newRequirement(id),name:"다문화교육",rules:[rule]}]};
 const subjectId=id(),classId=id();
 const a={...newAssignment(rule,id),method:"subject" as const,subject_id:subjectId,class_id:classId,semester:2 as const};
 const plan:SchoolEducationOperationPlan={...emptyOperationPlan(2026,1),assignments:[a]};
 const target:CourseAssignmentTarget={subjectId,grade:2,classIds:[classId],semester:2,start:"2026-08-24",end:"2027-02-28"};
 return {catalog,plan,a,target};
}
describe("course education assignments",()=>{
 it("matches exact subject, grade, class and semester",()=>{
  const {catalog,plan,a,target}=fixture();
  expect(courseEducationAssignments(plan,catalog,target).map(x=>x.assignment.id)).toEqual([a.id]);
  for(const patch of [{subjectId:id()},{grade:1},{classIds:[]},{semester:1 as const},{subjectId:null}])
   expect(courseEducationAssignments(plan,catalog,{...target,...patch})).toEqual([]);
 });
 it("does not interpret annual or free-text timing as a specific semester",()=>{
  const {catalog,plan,a,target}=fixture();plan.assignments=[{...a,semester:null,class_id:null,period:{kind:"school_plan",start:null,end:null,description:"2학기 확인 예정"}}];
  expect(courseEducationAssignments(plan,catalog,{...target,semester:1})).toHaveLength(1);
  expect(courseEducationAssignments(plan,catalog,target)).toHaveLength(1);
 });
 it("excludes a non-overlapping date range, non-subject method and inactive criterion",()=>{
  const {catalog,plan,a,target}=fixture();
  expect(courseEducationAssignments({...plan,assignments:[{...a,period:{kind:"specific_window",start:"2026-04-01",end:"2026-04-02",description:""}}]},catalog,target)).toEqual([]);
  expect(courseEducationAssignments({...plan,assignments:[{...a,method:"assembly",subject_id:null}]},catalog,target)).toEqual([]);
  catalog.requirements[0].active=false;
  expect(courseEducationAssignments(plan,catalog,target)).toEqual([]);
 });
});
