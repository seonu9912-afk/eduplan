import { z } from "zod";

const narrative = z.string().max(15000);
export const schoolAssessmentPolicySchema = z.object({
  schema_version: z.literal(1),
  purpose: narrative,
  direction: narrative,
  policy: narrative,
  absence_policy: narrative,
  ai_policy: narrative,
}).strict();
export type SchoolAssessmentPolicy = z.infer<typeof schoolAssessmentPolicySchema>;
export function emptySchoolAssessmentPolicy(): SchoolAssessmentPolicy {
  return {schema_version:1,purpose:"",direction:"",policy:"",absence_policy:"",ai_policy:""};
}
export const schoolPolicyFields = [
  {key:"purpose",label:"공통 평가 목적"},
  {key:"direction",label:"공통 평가 방향"},
  {key:"policy",label:"평가 방침 및 유의사항"},
  {key:"absence_policy",label:"미응시자·학적변동자 처리"},
  {key:"ai_policy",label:"인공지능 활용 관련 유의사항"},
] as const;
// Presentation only: common and subject-specific text are kept separate.
// Empty sections are omitted. Do not copy or rewrite teacher-authored text.
export function schoolPolicySections(policy: SchoolAssessmentPolicy) {
  return schoolPolicyFields.filter(field=>policy[field.key].trim()).map(field=>({key:field.key,label:field.label,text:policy[field.key]}));
}
