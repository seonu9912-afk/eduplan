import { describe,it,expect } from "vitest";
import { emptySchoolAssessmentPolicy,schoolAssessmentPolicySchema,schoolPolicySections } from "../../src/lib/school-assessment-policy";
describe("school assessment policy",()=>{
  it("starts without invented school policy",()=>{expect(schoolAssessmentPolicySchema.safeParse(emptySchoolAssessmentPolicy()).success).toBe(true);expect(schoolPolicySections(emptySchoolAssessmentPolicy())).toEqual([]);});
  it("preserves narrative and ignores blank sections",()=>{const p={...emptySchoolAssessmentPolicy(),policy:"가. 공통 방침\n나. 세부 사항",ai_policy:"  "};expect(schoolPolicySections(p)).toEqual([{key:"policy",label:"평가 방침 및 유의사항",text:p.policy}]);});
  it("rejects invalid payloads",()=>{expect(schoolAssessmentPolicySchema.safeParse({...emptySchoolAssessmentPolicy(),policy:123}).success).toBe(false);expect(schoolAssessmentPolicySchema.safeParse({...emptySchoolAssessmentPolicy(),policy:"가".repeat(15001)}).success).toBe(false);});
});
