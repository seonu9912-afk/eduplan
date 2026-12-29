import {z} from "zod";
import {checkOperationPlan,schoolEducationRequirementsSchema,schoolEducationOperationPlanSchema,schoolEducationAssignmentSchema,type SchoolEducationRequirements,type SchoolEducationOperationPlan,type EducationRule} from "./school-education-requirements";
import type {Context} from "./models";
export type EducationAssignment=SchoolEducationOperationPlan["assignments"][number];
export const operationMethodLabels={subject:"교과",creative_activity:"창체",assembly:"조례",school_event:"학교행사",other:"기타"} as const;
export const operationBundleSchema=z.object({workspace_id:z.uuid(),academic_year_id:z.uuid(),catalog:schoolEducationRequirementsSchema,plan:schoolEducationOperationPlanSchema}).strict();
export type OperationBundle=z.infer<typeof operationBundleSchema>;
export function emptyOperationPlan(year:number,version:number|null):SchoolEducationOperationPlan{return {schema_version:1,academic_year:year,requirement_version:version,assignments:[],note:""};}
export function operationChoices(c:Context){
 return {subjects:c.subjects.filter(s=>s.workspace_id===c.workspace.id).map(s=>({id:s.id,name:s.name})),
 classes:c.classes.filter(s=>s.workspace_id===c.workspace.id&&s.academic_year_id===c.year?.id),
 grades:[...c.grades].sort((a,b)=>a-b),
 departments:[...new Set((c.operations?.staff??[]).filter(s=>s.academic_year_id===c.year?.id).map(s=>s.department.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko"))};
}
export type OperationChoices=ReturnType<typeof operationChoices>;
export function activeRules(catalog:SchoolEducationRequirements){
 return catalog.requirements.filter(r=>r.active).flatMap(r=>r.rules.map(rule=>({name:r.name,rule})));
}
export function newAssignment(rule:EducationRule,id:()=>string):EducationAssignment{
 return {id:id(),rule_id:rule.id,method:"creative_activity",department_id:null,department_name:"",subject_id:null,grade:rule.scope.grades.length===1?rule.scope.grades[0]:null,class_id:null,audience:rule.scope.audience,period:{kind:"school_plan",start:null,end:null,description:""},planned_metric:null,note:""};
}
export function validateAssignment(input:unknown,catalog:SchoolEducationRequirements,choices:OperationChoices):EducationAssignment{
 const a=schoolEducationAssignmentSchema.parse(input);
 const rule=activeRules(catalog).find(r=>r.rule.id===a.rule_id)?.rule;
 if(!rule)throw Error("사용 중인 교육 기준을 선택하세요.");
 if(a.subject_id&&!choices.subjects.some(s=>s.id===a.subject_id))throw Error("현재 학교에 등록된 교과를 선택하세요.");
 if(a.grade!==null&&(!choices.grades.includes(a.grade)||(rule.scope.grades.length>0&&!rule.scope.grades.includes(a.grade))))throw Error("교육 기준의 적용 학년을 확인하세요.");
 if(a.class_id&&!choices.classes.some(c=>c.id===a.class_id&&c.grade===a.grade))throw Error("선택한 학년의 학급을 지정하세요.");
 if(a.department_name&&!choices.departments.includes(a.department_name))throw Error("현재 학교의 담당 부서를 선택하세요.");
 if(a.department_id!==null)throw Error("현재 부서명 방식으로 다시 지정하세요.");
 return a;
}
export function validateOperationBundle(input:unknown,workspace:string,yearId:string,year:number,choices:OperationChoices):OperationBundle{
 const b=operationBundleSchema.parse(input);
 if(b.workspace_id!==workspace||b.academic_year_id!==yearId||b.catalog.academic_year!==year||b.plan.academic_year!==year)throw Error("현재 학교·학년도의 운영계획 파일이 아닙니다.");
 checkOperationPlan(b.plan,b.catalog,b.plan.requirement_version);
 for(const a of b.plan.assignments)validateAssignment(a,b.catalog,choices);
 return b;
}
