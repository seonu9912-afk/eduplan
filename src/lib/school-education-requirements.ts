import {z} from "zod";
import type {SchoolCrossCurricular} from "./school-cross-curricular";

// A catalogue of school education requirements, not a fixed list of
// cross-curricular themes and not a legal compliance calculator.
const id=z.uuid();
const text=(max:number)=>z.string().max(max);
const nonblank=(max:number)=>z.string().trim().min(1).max(max);
const unique=(values:readonly string[])=>new Set(values.map(v=>v.trim().toLowerCase())).size===values.length;
const tags=z.array(nonblank(160)).max(40).refine(unique,"중복 항목이 있습니다.");
const grades=z.array(z.number().int().min(1).max(12)).max(12).refine(v=>new Set(v).size===v.length,"학년이 중복됩니다.");
const cohorts=z.array(z.number().int().min(1900).max(2200)).max(30).refine(v=>new Set(v).size===v.length,"입학 학년도가 중복됩니다.");
const date=z.iso.date();
export const requirementSourceSchema=z.object({
 id,kind:z.enum(["law","decree","ministerial_rule","national_notice","curriculum_notice","ordinance","ministry_guidance","local_guidance","school_plan","other"]),
 title:nonblank(300),citation:text(200),original_text:text(20000),url:z.union([z.literal(""),z.url({protocol:/^https?$/})]),
 effective_from:date.nullable(),effective_until:date.nullable(),verified_on:date.nullable(),
}).strict().refine(v=>!v.effective_from||!v.effective_until||v.effective_from<=v.effective_until,"근거의 적용 기간을 확인하세요.");
export const requirementScopeSchema=z.object({
 // Empty school-level/grade/cohort filters are unspecified, not exclusions.
 school_levels:tags,grades,entry_years:cohorts,audience:text(500),
 counting_unit:z.enum(["school","grade","class","student","group","manual"]),
 minimum_grade_count:z.number().int().min(1).max(12).nullable(),
}).strict().refine(v=>v.minimum_grade_count===null||!v.grades.length||v.minimum_grade_count<=v.grades.length,"최소 대상 학년 수가 적용 학년 수를 초과합니다.");
export const requirementPeriodSchema=z.object({
 kind:z.enum(["academic_year","semester","month","week","cohort","once","specific_window","school_plan","other"]),
 start:date.nullable(),end:date.nullable(),description:text(500),
}).strict().superRefine((v,ctx)=>{
 if(v.start&&v.end&&v.start>v.end)ctx.addIssue({code:"custom",message:"운영 기간의 시작일과 종료일을 확인하세요."});
 if(v.kind==="specific_window"&&!(v.start&&v.end)&&!v.description.trim())ctx.addIssue({code:"custom",message:"특정 운영 기간의 날짜 또는 설명을 입력하세요."});
});
export const requirementMetricSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("quantity"),unit:z.enum(["lesson","hour","minute","occurrence"]),comparison:z.enum(["at_least","exact","at_most"]),amount:z.number().finite().positive().max(100000)}).strict(),
 z.object({kind:z.literal("operation"),description:nonblank(2000)}).strict(),
 z.object({kind:z.literal("manual"),description:nonblank(2000)}).strict(),
]);
export const educationRuleSchema=z.object({
 id,title:nonblank(200),strength:z.enum(["required","recommended","optional","unconfirmed"]),
 source_ids:z.array(id).max(30).refine(unique,"근거가 중복됩니다."),
 scope:requirementScopeSchema,period:requirementPeriodSchema,metric:requirementMetricSchema,
 original_text:text(20000),interpretation_note:text(3000),
}).strict();
export const educationRequirementSchema=z.object({
 id,name:nonblank(160),active:z.boolean(),
 // Free classification labels; adding a subject never requires a code change.
 tags,description:text(3000),sources:z.array(requirementSourceSchema).max(30),
 rules:z.array(educationRuleSchema).max(100),
 // Legacy school targets remain distinguishable from statutory requirements.
 legacy_topic_id:id.nullable(),
}).strict().superRefine((v,ctx)=>{
 const sources=new Set(v.sources.map(s=>s.id.toLowerCase()));
 if(sources.size!==v.sources.length||!unique(v.rules.map(r=>r.id)))ctx.addIssue({code:"custom",message:"근거 또는 기준 ID가 중복됩니다."});
 for(const rule of v.rules)if(rule.source_ids.some(source=>!sources.has(source.toLowerCase())))ctx.addIssue({code:"custom",message:"등록되지 않은 근거를 연결했습니다."});
});
export const requirementRelationSchema=z.object({
 id,from_rule_id:id,to_rule_id:id,
 // A child may be included in a parent requirement. Joint recognition is
 // explicitly reviewed by staff; an edge never grants automatic credit.
 kind:z.enum(["included_in","additional_to","joint_operation","possible_overlap"]),
 recognition:z.enum(["unconfirmed","allowed","not_allowed"]),
 evidence:text(3000),
}).strict().superRefine((v,ctx)=>{
 if(v.from_rule_id.toLowerCase()===v.to_rule_id.toLowerCase())ctx.addIssue({code:"custom",message:"같은 기준을 연결할 수 없습니다."});
 if(v.recognition!=="unconfirmed"&&!v.evidence.trim())ctx.addIssue({code:"custom",message:"중복 인정 여부를 확인한 근거를 입력하세요."});
});
export const schoolEducationRequirementsSchema=z.object({
 schema_version:z.literal(1),academic_year:z.number().int().min(1900).max(2200),
 counting_note:text(3000),requirements:z.array(educationRequirementSchema).max(500),
 relations:z.array(requirementRelationSchema).max(2000),
}).strict().superRefine((v,ctx)=>{
 const allRules=v.requirements.flatMap(r=>r.rules.map(rule=>rule.id.toLowerCase()));
 const rules=new Set(allRules);
 if(!unique(v.requirements.map(r=>r.id))||rules.size!==allRules.length||!unique(v.relations.map(r=>r.id)))ctx.addIssue({code:"custom",message:"교육 의무, 기준 또는 관계 ID가 중복됩니다."});
 const legacy=v.requirements.flatMap(r=>r.legacy_topic_id?[r.legacy_topic_id]:[]);
 if(!unique(legacy))ctx.addIssue({code:"custom",message:"기존 주제가 중복 변환되었습니다."});
 const directed=new Map<string,string[]>(),edges=new Set<string>();
 for(const relation of v.relations){
  const from=relation.from_rule_id.toLowerCase(),to=relation.to_rule_id.toLowerCase();
  if(!rules.has(from)||!rules.has(to))ctx.addIssue({code:"custom",message:"존재하지 않는 기준 관계입니다."});
  const pair=relation.kind==="joint_operation"||relation.kind==="possible_overlap"?[from,to].sort():[from,to];
  const key=[relation.kind,...pair].join(":");
  if(edges.has(key))ctx.addIssue({code:"custom",message:"기준 관계가 중복되었습니다."});edges.add(key);
  if(relation.kind==="included_in"){const next=directed.get(from)??[];next.push(to);directed.set(from,next);}
 }
 const visiting=new Set<string>(),visited=new Set<string>();
 function cyclic(node:string):boolean{
  if(visiting.has(node))return true;
  if(visited.has(node))return false;
  visiting.add(node);
  for(const parent of directed.get(node)??[])if(cyclic(parent))return true;
  visiting.delete(node);visited.add(node);return false;
 }
 if([...directed.keys()].some(cyclic))ctx.addIssue({code:"custom",message:"포함 관계는 순환할 수 없습니다."});
});
export type EducationRequirement=z.infer<typeof educationRequirementSchema>;
export type EducationRule=z.infer<typeof educationRuleSchema>;
export type SchoolEducationRequirements=z.infer<typeof schoolEducationRequirementsSchema>;
export const emptyEducationRequirements=(academic_year:number):SchoolEducationRequirements=>({schema_version:1,academic_year,counting_note:"",requirements:[],relations:[]});
export const emptyRequirementScope=():z.infer<typeof requirementScopeSchema>=>({school_levels:[],grades:[],entry_years:[],audience:"",counting_unit:"manual",minimum_grade_count:null});

/** Non-destructive import. Legacy targets are locally configured lesson
 * targets, NOT verified legal duties. Null and zero remain distinct.
 * No database write, deletion, automatic credit or legal classification. */
export function importLegacyCrossCurricular(legacy:SchoolCrossCurricular,academicYear:number,newId:()=>string):SchoolEducationRequirements{
 const result:SchoolEducationRequirements={...emptyEducationRequirements(academicYear),counting_note:legacy.counting_note,
 requirements:legacy.topics.map(topic=>({
  id:topic.id,name:topic.name,active:topic.active,tags:[],description:topic.source_note,sources:[],legacy_topic_id:topic.id,
  rules:topic.targets.map(target=>({
   id:newId(),title:target.grade+"학년 기존 학교 목표",strength:"unconfirmed",source_ids:[],
   scope:{...emptyRequirementScope(),grades:[target.grade],counting_unit:"grade"},
   period:{kind:"academic_year",start:null,end:null,description:""},
   metric:target.minimum_hours===null?{kind:"manual",description:"기존 학교 목표 미설정"}:target.minimum_hours===0?{kind:"manual",description:"기존 학교 목표 0차시"}:{kind:"quantity",unit:"lesson",comparison:"at_least",amount:target.minimum_hours},
   original_text:topic.source_note,interpretation_note:"기존 학교 설정에서 가져온 목표이며 법정 의무 기준으로 검증되지 않았습니다.",
  })),
 }))};
 return schoolEducationRequirementsSchema.parse(result);
}

/** School decisions are independent of source wording and legal thresholds.
 * This draft model is deliberately not a compliance or implementation count. */
export const schoolEducationAssignmentSchema=z.object({
 id,rule_id:id,method:z.enum(["subject","creative_activity","assembly","school_event","other"]),
 department_id:id.nullable(),department_name:text(160).optional(),subject_id:id.nullable(),grade:z.number().int().min(1).max(12).nullable(),
 class_id:id.nullable(),audience:text(500),semester:z.union([z.literal(1),z.literal(2)]).nullable().optional(),period:requirementPeriodSchema,
 planned_metric:requirementMetricSchema.nullable(),note:text(3000),
}).strict().superRefine((v,ctx)=>{
 if(v.method==="subject"&&!v.subject_id)ctx.addIssue({code:"custom",message:"교과 운영은 교과를 지정하세요."});
 if(v.method!=="subject"&&v.subject_id!==null)ctx.addIssue({code:"custom",message:"교과 외 운영은 교과를 지정하지 않습니다."});
});
export const schoolEducationOperationPlanSchema=z.object({
 schema_version:z.literal(1),academic_year:z.number().int().min(1900).max(2200),requirement_version:z.number().int().positive().nullable(),
 assignments:z.array(schoolEducationAssignmentSchema).max(10000),note:text(3000),
}).strict().refine(v=>unique(v.assignments.map(a=>a.id)),"운영계획 ID가 중복됩니다.");
export type SchoolEducationOperationPlan=z.infer<typeof schoolEducationOperationPlanSchema>;
export function checkOperationPlan(plan:SchoolEducationOperationPlan,catalog:SchoolEducationRequirements,version:number|null){
 if(plan.academic_year!==catalog.academic_year||plan.requirement_version!==version)throw Error("운영계획과 교육 의무 기준의 학년도 또는 버전을 확인하세요.");
 const rules=new Map(catalog.requirements.filter(r=>r.active).flatMap(r=>r.rules.map(rule=>[rule.id,rule] as const)));
 for(const assignment of plan.assignments)if(!rules.has(assignment.rule_id))throw Error("현재 사용 중인 기준에 연결되지 않은 운영계획이 있습니다.");
 return plan;
}
