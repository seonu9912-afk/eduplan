import {describe,expect,it} from "vitest";
import {emptyEducationRequirements} from "../../src/lib/school-education-requirements";
import {newRequirement,newRule} from "../../src/lib/education-requirements-editor";
import {activeRules,emptyOperationPlan,newAssignment,validateAssignment,validateOperationBundle,type OperationBundle,type OperationChoices} from "../../src/lib/education-operation-editor";
const id=()=>crypto.randomUUID();
function fixture(){
 const rule={...newRule(id),title:"연간 운영",scope:{...newRule(id).scope,grades:[2]}};
 const r={...newRequirement(id),name:"다문화교육",rules:[rule]};
 const catalog={...emptyEducationRequirements(2026),requirements:[r]};
 const workspace=id(),yearId=id(),subject=id(),cls=id();
 const choices:OperationChoices={grades:[1,2,3],departments:["교육과정부"],subjects:[{id:subject,name:"국어"}],classes:[{id:cls,workspace_id:workspace,school_id:null,academic_year_id:yearId,grade:2,class_number:1}]};
 const a={...newAssignment(rule,id),method:"subject" as const,subject_id:subject,department_name:"교육과정부",class_id:cls};
 const bundle:OperationBundle={workspace_id:workspace,academic_year_id:yearId,catalog,plan:{...emptyOperationPlan(2026,null),assignments:[a]}};
 return {rule,catalog,workspace,yearId,choices,a,bundle};
}
describe("education operation plan editor",()=>{
 it("uses the rule's single target grade and supports multiple assignments without changing the criteria",()=>{
  const {rule,catalog,choices,a,bundle,workspace,yearId}=fixture();
  expect(a.grade).toBe(2);expect(activeRules(catalog)[0].rule.id).toBe(rule.id);
  const another={...newAssignment(rule,id),method:"assembly" as const,planned_metric:{kind:"quantity" as const,unit:"occurrence" as const,amount:1,comparison:"exact" as const}};
  bundle.plan.assignments.push(another);
  expect(validateOperationBundle(bundle,workspace,yearId,2026,choices).plan.assignments).toHaveLength(2);
  expect(bundle.plan.requirement_version).toBeNull();
 });
 it("rejects unknown subjects, invalid department names, grades and unrelated classes",()=>{
  const {a,catalog,choices}=fixture();
  expect(()=>validateAssignment({...a,subject_id:id()},catalog,choices)).toThrow("교과");
  expect(()=>validateAssignment({...a,department_name:"다른 학교"},catalog,choices)).toThrow("부서");
  expect(()=>validateAssignment({...a,grade:1},catalog,choices)).toThrow("학년");
  expect(()=>validateAssignment({...a,class_id:id()},catalog,choices)).toThrow("학급");
 });
 it("rejects another school or year and inactive rule references",()=>{
  const {bundle,workspace,yearId,choices}=fixture();
  expect(()=>validateOperationBundle(bundle,id(),yearId,2026,choices)).toThrow("학교");
  expect(()=>validateOperationBundle(bundle,workspace,id(),2026,choices)).toThrow("학년도");
  bundle.catalog.requirements[0].active=false;
  expect(()=>validateOperationBundle(bundle,workspace,yearId,2026,choices)).toThrow("사용 중");
 });
});
