import {describe,expect,it} from "vitest";
import {emptyEducationRequirements,schoolEducationOperationPlanSchema,checkOperationPlan,type SchoolEducationOperationPlan} from "../../src/lib/school-education-requirements";
import {newRequirement,newRule} from "../../src/lib/education-requirements-editor";
const id=()=>crypto.randomUUID();
function fixture(){
 const rule={...newRule(id),title:"연간 기준"};
 const requirement={...newRequirement(id),name:"다문화교육",rules:[rule]};
 const catalog={...emptyEducationRequirements(2026),requirements:[requirement]};
 const plan:SchoolEducationOperationPlan={schema_version:1,academic_year:2026,requirement_version:3,note:"",assignments:[{id:id(),rule_id:rule.id,method:"subject",department_id:id(),subject_id:id(),grade:2,class_id:null,audience:"",period:{kind:"semester",start:null,end:null,description:"2학기"},planned_metric:{kind:"quantity",unit:"lesson",comparison:"exact",amount:1},note:"교과 배정"}]};
 return {catalog,plan};
}
describe("school operating decisions",()=>{
 it("keeps school allocations independent of legal thresholds",()=>{
  const {catalog,plan}=fixture();
  const original=structuredClone(catalog);
  expect(checkOperationPlan(schoolEducationOperationPlanSchema.parse(plan),catalog,3)).toEqual(plan);
  expect(catalog).toEqual(original);
 });
 it("rejects stale criteria and inactive or missing references",()=>{
  const {catalog,plan}=fixture();
  expect(()=>checkOperationPlan(plan,catalog,4)).toThrow("버전");
  catalog.requirements[0].active=false;
  expect(()=>checkOperationPlan(plan,catalog,3)).toThrow("사용 중");
 });
 it("keeps non-subject methods distinct",()=>{
  const {plan}=fixture();plan.assignments[0].method="assembly";
  expect(schoolEducationOperationPlanSchema.safeParse(plan).success).toBe(false);
  plan.assignments[0].subject_id=null;
  expect(schoolEducationOperationPlanSchema.safeParse(plan).success).toBe(true);
 });
});
