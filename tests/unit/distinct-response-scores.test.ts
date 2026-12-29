import {describe,it,expect} from "vitest";
import {emptySchoolAssessmentRules,checkSchoolAssessmentRules} from "../../src/lib/school-assessment-rules";
describe("distinct written score categories",()=>{
 it("does not substitute essay scores for response scores or vice versa",()=>{
  const rule={...emptySchoolAssessmentRules(),written_rule:{minimum:40,basis:"semester_total" as const,include_performance:false,exempt_without_exam:false,category:"response" as const}};
  const exam={id:"e",name:"시험",type:"정기시험" as const,ratio:40,points:100,written_points:50,response_points:100,response_points_mode:"minimum" as const};
  const perf={id:"p",name:"수행",type:"수행평가" as const,ratio:60,points:100};
  const evaluation={mode:"weighted" as const,items:[exam,perf]};
  expect(checkSchoolAssessmentRules(rule,evaluation)[0]).toMatchObject({status:"pass",actual:40,lower_bound:true});
  expect(checkSchoolAssessmentRules(rule,{...evaluation,items:[{...exam,response_points:undefined},perf]})[0].status).toBe("review");
  expect(checkSchoolAssessmentRules({...rule,written_rule:{...rule.written_rule,category:"essay"}},evaluation)[0]).toMatchObject({status:"fail",actual:20});
 });
});
