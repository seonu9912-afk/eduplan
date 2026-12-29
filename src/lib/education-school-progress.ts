import {z} from "zod";
import {schoolEducationOperationPlanSchema,schoolEducationRequirementsSchema,type EducationRule} from "./school-education-requirements";
import {activeRules,type EducationAssignment} from "./education-operation-editor";
const unit=z.enum(["lesson","hour","minute","occurrence"]);
const fact=z.object({assignment_id:z.uuid(),unit:unit.nullable(),amount:z.number().finite().nonnegative().nullable(),linked_rows:z.number().int().positive()});
export const educationProgressSnapshotSchema=z.object({
 operation:z.object({version:z.number().int().nonnegative(),plan:schoolEducationOperationPlanSchema.nullable(),catalog:schoolEducationRequirementsSchema.nullable(),latest_requirement_version:z.number().int().nonnegative()}),
 courses:z.array(z.object({course_id:z.uuid(),subject_id:z.uuid(),subject_name:z.string(),grade:z.number().int().positive(),semester:z.union([z.literal(1),z.literal(2)]),plan_scope:z.string().nullable(),class_ids:z.array(z.uuid()),course_version:z.number().int().positive(),has_table:z.boolean(),operation_version:z.number().int().positive().nullable(),scope_valid:z.boolean(),start:z.string().nullable(),end:z.string().nullable(),facts:z.array(fact)})),
 classes:z.array(z.object({id:z.uuid(),grade:z.number().int().positive(),class_number:z.number().int().positive()})),
});
export type EducationProgressSnapshot=z.infer<typeof educationProgressSnapshotSchema>;
type Course=EducationProgressSnapshot["courses"][number];
export type ProgressState="reflected"|"partial"|"unreflected"|"missing"|"review"|"manual";
export const progressLabels:Record<ProgressState,string>={reflected:"배정량 반영",partial:"일부 반영",unreflected:"미반영",missing:"문서 없음",review:"확인 필요",manual:"별도 점검"};
function applicable(a:EducationAssignment,c:Course){
 return c.subject_id===a.subject_id&&(a.grade===null||a.grade===c.grade)&&(!a.semester||a.semester===c.semester)&&
  !(c.start&&c.end&&(a.period.start&&a.period.start>c.end||a.period.end&&a.period.end<c.start));
}
export type ProgressTarget={grade:number;classId:string|null;label:string;state:ProgressState;amount:number|null;target:number|null;unit:"lesson"|"hour"|"minute"|"occurrence"|null;linkedRows:number|null;documents:{courseId:string;semester:1|2;hasTable:boolean}[];reason:string};
export type ProgressRow={name:string;rule:EducationRule;assignment:EducationAssignment|null;targets:ProgressTarget[];state:ProgressState};
export function educationProgress(snapshot:EducationProgressSnapshot,grades:readonly number[]):ProgressRow[]{
 const {operation,courses,classes}=snapshot;
 if(!operation.plan||!operation.catalog)return [];
 const rules=activeRules(operation.catalog);
 const stale=operation.plan.requirement_version!==operation.latest_requirement_version;
 return rules.flatMap<ProgressRow>(({name,rule})=>{
  const assignments=operation.plan!.assignments.filter(a=>a.rule_id===rule.id);
  if(!assignments.length)return [{name,rule,assignment:null,targets:[],state:"missing" as ProgressState}];
  return assignments.map(a=>{
   if(a.method!=="subject")return {name,rule,assignment:a,targets:[],state:"manual" as ProgressState};
   const metric=a.planned_metric?.kind==="quantity"?a.planned_metric:null;
   const targetGrades=grades.filter(g=>(a.grade===null||a.grade===g)&&(!rule.scope.grades.length||rule.scope.grades.includes(g)));
   const targetClasses=classes.filter(c=>targetGrades.includes(c.grade)&&(!a.class_id||a.class_id===c.id));
   const scopes=targetGrades.flatMap<{grade:number;classId:string|null;label:string}>(grade=>{
    const list=targetClasses.filter(c=>c.grade===grade);
    return list.length?list.map(c=>({grade,classId:c.id,label:grade+"학년 "+c.class_number+"반"})):a.class_id?[]:[{grade,classId:null,label:grade+"학년 (학급 미등록)"}];
   });
   const targets=scopes.map(t=>{
    const matching=courses.filter(c=>applicable(a,c)&&c.grade===t.grade&&(t.classId?c.class_ids.includes(t.classId)||(!a.class_id&&c.plan_scope==="grade"):c.plan_scope==="grade"));
    const terms=([1,2] as const).filter(term=>!a.semester||a.semester===term);
    const relevant=terms.filter(term=>{
      const known=courses.find(c=>c.semester===term&&c.start&&c.end);
      return !known||!(a.period.start&&a.period.start>known.end!||a.period.end&&a.period.end<known.start!);
    });
    const candidates=matching.filter(c=>relevant.includes(c.semester));
    const duplicate=relevant.some(term=>candidates.filter(c=>c.semester===term).length>1);
    const outdated=candidates.some(c=>c.operation_version!==null&&c.operation_version!==operation.version||!c.scope_valid);
    const valid=candidates.filter(c=>c.has_table&&c.operation_version===operation.version&&c.scope_valid);
    const facts=valid.flatMap(c=>c.facts.filter(f=>f.assignment_id===a.id));
    const mismatch=facts.some(f=>metric?f.unit!==metric.unit||f.amount===null:f.unit!==null||f.amount!==null);
    const manual=!metric||!["grade","class"].includes(rule.scope.counting_unit)||["month","week","cohort","other"].includes(a.period.kind)||(!a.semester&&a.period.kind==="semester")||(!a.semester&&rule.period.kind==="semester")||["month","week","cohort"].includes(rule.period.kind)||!!a.audience.trim()||!!rule.scope.audience.trim()||!!rule.scope.entry_years.length||rule.scope.minimum_grade_count!==null||t.classId===null;
    const uncertain=stale||duplicate||outdated||mismatch;
    const amount=metric&&!uncertain?Number(facts.reduce((n,f)=>n+(f.amount??0),0).toFixed(6)):null;
    const linkedRows=uncertain?null:facts.reduce((n,f)=>n+f.linked_rows,0);
    const state:ProgressState=uncertain?"review":!candidates.some(c=>c.has_table)?"missing":manual?"manual":amount!>=metric!.amount?"reflected":amount!>0?"partial":"unreflected";
    return {...t,state,amount,target:metric?.amount??null,unit:metric?.unit??null,linkedRows,documents:candidates.map(c=>({courseId:c.course_id,semester:c.semester,hasTable:c.has_table})),reason:stale?"학교 기준 개정":duplicate?"같은 학기·학급에 복수 문서":outdated?"이전 배정 버전 또는 문서 범위 불일치":mismatch?"연결 단위 불일치":manual?"대상·주기·비정량 기준 별도 확인":!candidates.some(c=>c.has_table)?"저장된 교수학습계획 표 없음":""};
   });
   const state:ProgressState=targets.length===0||targets.some(t=>t.state==="review")?"review":targets.every(t=>t.state==="reflected")?"reflected":targets.some(t=>t.state==="manual")?"manual":targets.every(t=>t.state==="missing")?"missing":targets.every(t=>t.state==="unreflected"||t.state==="missing")?"unreflected":"partial";
   return {name,rule,assignment:a,targets,state};
  });
 });
}
