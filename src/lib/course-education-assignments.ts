import type {SchoolEducationOperationPlan,SchoolEducationRequirements} from "./school-education-requirements";
import {activeRules} from "./education-operation-editor";
export type CourseAssignmentTarget={subjectId:string|null;grade:number;classIds:readonly string[];semester:1|2;start?:string;end?:string};
export function courseEducationAssignments(plan:SchoolEducationOperationPlan,catalog:SchoolEducationRequirements,target:CourseAssignmentTarget){
 if(!target.subjectId||plan.academic_year!==catalog.academic_year)return [];
 const rules=new Map(activeRules(catalog).map(r=>[r.rule.id,r]));
 return plan.assignments.flatMap(a=>{
  if(a.method!=="subject"||a.subject_id!==target.subjectId||a.grade!==null&&a.grade!==target.grade||a.class_id&&!target.classIds.includes(a.class_id)||a.semester&&a.semester!==target.semester)return [];
  const entry=rules.get(a.rule_id);
  if(!entry||entry.rule.scope.grades.length&&!entry.rule.scope.grades.includes(target.grade))return [];
  if(target.start&&target.end&&(a.period.start&&a.period.start>target.end||a.period.end&&a.period.end<target.start))return [];
  return [{assignment:a,...entry}];
 });
}
