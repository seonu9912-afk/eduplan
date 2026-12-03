import type {EducationRequirement,EducationRule,SchoolEducationRequirements} from "./school-education-requirements";
import {emptyRequirementScope,schoolEducationRequirementsSchema} from "./school-education-requirements";

export const requirementStrengthLabels={required:"필수",recommended:"권장",optional:"선택",unconfirmed:"미확인"} as const;
export const requirementPeriodLabels={academic_year:"연간",semester:"학기별",month:"월별",week:"주별",cohort:"입학·재학 기간",once:"1회",specific_window:"특정 기간",school_plan:"학교 자체 계획",other:"기타"} as const;
export const requirementUnitLabels={lesson:"차시",hour:"시간",minute:"분",occurrence:"회"} as const;
export const requirementComparisonLabels={at_least:"이상",exact:"",at_most:"이하"} as const;
export const requirementSourceLabels={law:"법률",decree:"시행령",ministerial_rule:"시행규칙",national_notice:"고시",curriculum_notice:"교육과정 고시",ordinance:"조례",ministry_guidance:"교육부 지침",local_guidance:"교육청 지침",school_plan:"학교 계획",other:"기타"} as const;
export const requirementScopeLabels={school:"학교",grade:"학년",class:"학급",student:"학생",group:"대상 집단",manual:"담당자 확인"} as const;
export function newRequirement(newId:()=>string):EducationRequirement{
 return {id:newId(),name:"",active:true,tags:[],description:"",sources:[],rules:[],legacy_topic_id:null};
}
export function newRule(newId:()=>string):EducationRule{
 return {id:newId(),title:"",strength:"unconfirmed",source_ids:[],scope:emptyRequirementScope(),period:{kind:"academic_year",start:null,end:null,description:""},metric:{kind:"quantity",unit:"lesson",comparison:"at_least",amount:1},original_text:"",interpretation_note:""};
}
export function ruleSummary(rule:EducationRule):string{
 const period=rule.period.description||[rule.period.start,rule.period.end].filter(Boolean).join("~")||requirementPeriodLabels[rule.period.kind];
 const scope=[rule.scope.audience,rule.scope.grades.length?rule.scope.grades.join(", ")+"학년":"",rule.scope.entry_years.length?rule.scope.entry_years.join(", ")+"학년도 입학생":"",rule.scope.minimum_grade_count!==null?"최소 "+rule.scope.minimum_grade_count+"개 학년":""].filter(Boolean).join(" · ");
 const metric=rule.metric.kind==="quantity"?[rule.metric.amount+requirementUnitLabels[rule.metric.unit],requirementComparisonLabels[rule.metric.comparison]].filter(Boolean).join(" "):rule.metric.description;
 return [scope,period,metric].filter(Boolean).join(" · ");
}
export function parseRequirementDraft(input:unknown,year:number):SchoolEducationRequirements{
 const value=schoolEducationRequirementsSchema.parse(input);
 if(value.academic_year!==year)throw Error("선택한 학년도와 파일의 학년도가 다릅니다.");
 return value;
}
export function filterRequirements(requirements:readonly EducationRequirement[],query:string,strength:string,includeInactive:boolean){
 const q=query.trim().toLowerCase();
 return requirements.filter(r=>(includeInactive||r.active)&&(strength==="all"||r.rules.some(x=>x.strength===strength))&&(!q||[r.name,r.description,...r.tags,...r.rules.map(ruleSummary),...r.rules.map(x=>x.title),...r.sources.map(s=>s.title+" "+s.citation)].join(" ").toLowerCase().includes(q)));
}
