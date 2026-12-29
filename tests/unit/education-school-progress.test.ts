import {describe,it,expect} from "vitest";
import {educationProgress,type EducationProgressSnapshot} from "../../src/lib/education-school-progress";
import {emptyEducationRequirements} from "../../src/lib/school-education-requirements";
import {newRequirement,newRule} from "../../src/lib/education-requirements-editor";
import {newAssignment,emptyOperationPlan} from "../../src/lib/education-operation-editor";
const id=()=>crypto.randomUUID();
function fixture(){
 const subject=id(),cl1=id(),cl2=id();
 const rule={...newRule(id),title:"연간 기준",scope:{...newRule(id).scope,grades:[2],counting_unit:"grade" as const}};
 const catalog={...emptyEducationRequirements(2026),requirements:[{...newRequirement(id),name:"다문화교육",rules:[rule]}]};
 const a={...newAssignment(rule,id),method:"subject" as const,subject_id:subject,grade:2,semester:null,planned_metric:{kind:"quantity" as const,unit:"lesson" as const,comparison:"exact" as const,amount:2}};
 const course=(semester:1|2,amount:number,scope="grade",ids=[cl1,cl2]):EducationProgressSnapshot["courses"][number]=>({course_id:id(),subject_id:subject,subject_name:"국어",grade:2,semester,plan_scope:scope,class_ids:ids,course_version:1,has_table:true,operation_version:1,scope_valid:true,start:null,end:null,facts:[{assignment_id:a.id,unit:"lesson",amount,linked_rows:1}]});
 const s:EducationProgressSnapshot={operation:{version:1,plan:{...emptyOperationPlan(2026,1),assignments:[a]},catalog,latest_requirement_version:1},courses:[course(1,1),course(2,1)],classes:[{id:cl1,grade:2,class_number:1},{id:cl2,grade:2,class_number:2}]};
 return {s,a,course,cl1,cl2};
}
describe("school education plan progress",()=>{
 it("combines annual term plans per class, not across classes",()=>{
  const {s}=fixture();const r=educationProgress(s,[1,2,3])[0];
  expect(r.state).toBe("reflected");expect(r.targets.map(t=>t.amount)).toEqual([2,2]);
 });
 it("does not add overlapping documents or outdated references",()=>{
  const {s,course}=fixture();s.courses.push(course(2,2));
  const r=educationProgress(s,[2])[0];expect(r.state).toBe("review");expect(r.targets[0].amount).toBeNull();
  s.courses.pop();s.courses[0].operation_version=2;
  expect(educationProgress(s,[2])[0].state).toBe("review");
 });
 it("does not let a class-specific document cover another class",()=>{
  const {s,course,cl1}=fixture();s.courses=[course(1,1,"separate",[cl1]),course(2,1,"separate",[cl1])];
  const r=educationProgress(s,[2])[0];expect(r.targets.map(t=>t.state)).toEqual(["reflected","missing"]);expect(r.state).toBe("partial");
 });
 it("separates non-subject, unassigned and recurring or audience-specific obligations",()=>{
  const {s}=fixture();const a=s.operation.plan!.assignments[0];a.method="assembly";a.subject_id=null;
  expect(educationProgress(s,[2])[0].state).toBe("manual");
  s.operation.plan!.assignments=[];expect(educationProgress(s,[2])[0].assignment).toBeNull();
  a.method="subject";a.subject_id=s.courses[0].subject_id;a.period.kind="month";s.operation.plan!.assignments=[a];
  expect(educationProgress(s,[2])[0].state).toBe("manual");
 });
 it("flags mismatched units and distinguishes no saved table from zero links",()=>{
  const {s}=fixture();s.courses[0].facts[0].unit="hour";expect(educationProgress(s,[2])[0].state).toBe("review");
  s.courses.forEach(c=>{c.facts=[];c.operation_version=null;c.has_table=false;});
  expect(educationProgress(s,[2])[0].state).toBe("missing");
  s.courses[0].has_table=true;expect(educationProgress(s,[2])[0].state).toBe("unreflected");
 });
});
