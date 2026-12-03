import type {SchoolEducationRequirements} from "./school-education-requirements";
import type {EducationAssignment} from "./education-operation-editor";
export const relationKinds={included_in:"포함 관계",additional_to:"추가 실시",joint_operation:"통합 운영",possible_overlap:"중복 가능"} as const;
export const recognitionLabels={unconfirmed:"미확인",allowed:"인정 가능",not_allowed:"인정 불가"} as const;
export function reviewRulePair(catalog:SchoolEducationRequirements,first:string,second:string){
 if(first===second)return {state:"review" as const,reason:"동일 기준에 대한 복수 배정 — 대상 및 인정량 확인 필요"};
 const relations=catalog.relations.filter(r=>r.from_rule_id===first&&r.to_rule_id===second||r.from_rule_id===second&&r.to_rule_id===first);
 if(relations.some(r=>r.recognition==="not_allowed"||r.kind==="additional_to"))return {state:"blocked" as const,reason:"추가 실시 또는 중복 인정 불가 기준"};
 if(relations.length&&relations.every(r=>r.recognition==="allowed"&&r.evidence.trim()&&r.kind!=="additional_to"))return {state:"eligible" as const,reason:"등록 근거상 인정 가능 · 실제 대상·내용 확인 필요"};
 return {state:"review" as const,reason:"통합 운영 및 중복 인정 근거 확인 필요"};
}
export function reviewActivityGroup(catalog:SchoolEducationRequirements,assignments:readonly EducationAssignment[],ids:readonly string[]){
 const unique=[...new Set(ids)];
 const pairs=unique.flatMap((a,i)=>unique.slice(i+1).map(b=>{
  const first=assignments.find(x=>x.id===a),second=assignments.find(x=>x.id===b);
  return {first:a,second:b,...(first&&second?reviewRulePair(catalog,first.rule_id,second.rule_id):{state:"review" as const,reason:"이전 배정 확인 필요"})};
 }));
 return pairs;
}
