import type { Context } from "./models";
import type { AcademicTimetableSlot } from "./academic";
import { creativeActivityGroupName } from "./curriculum-design";
import { isCreativeGroup } from "./middle-curriculum";
import { curriculumPublicationForTerm, type CurriculumPublication } from "./school-publications";

export type ActivityArea = "자율·자치" | "동아리" | "진로" | "봉사";
export type ActivityCatalog = Pick<Context,"groups"|"subjects"|"curriculumPublications">;
export type ActivityMetadata = {creativeActivityGroups?:Record<string,string>};
export function activityArea(parent:string):ActivityArea|undefined {
  switch(parent){
    case "자율활동": case "자율·자치활동": return "자율·자치";
    case "동아리활동": return "동아리";
    case "진로활동": return "진로";
    case "봉사활동": return "봉사";
  }
}
/** undefined = unknown catalog ID; null = known creative program without an assigned area.
 * An explicit area from a published snapshot is authoritative for that subject ID. */
export function catalogAcademicArea(c:ActivityCatalog,id:string,metadata?:ActivityMetadata|null,nameAtPublication?:string):AcademicTimetableSlot["area"]|null|undefined {
  const assigned=metadata?.creativeActivityGroups?.[id];
  if(assigned){const area=activityArea(assigned);if(area)return area;}
  const subject=c.subjects.find(s=>s.id===id);
  if(!subject)return undefined;
  const group=c.groups.find(g=>g.id===subject.group_id)?.name??"";
  if(isCreativeGroup(group))return activityArea(creativeActivityGroupName(nameAtPublication??subject.name,group))??null;
  if(/학교\s*자율\s*시간/.test(group))return "학교자율시간";
  return "교과";
}
export function publicationActivityArea(c:ActivityCatalog,id:string,p:CurriculumPublication|undefined,grade:number,semester:number){
  if(!p||!p.hours.some(h=>h.subject_id===id&&h.grade===grade&&h.semester===semester))return undefined;
  return catalogAcademicArea(c,id,p.design,p.subject_names?.[id]);
}
export function timetableKindForArea(area:AcademicTimetableSlot["area"]|null|undefined):string{
  switch(area){
    case "자율":case "자율·자치":return "creative_self";
    case "동아리":return "creative_club";
    case "진로":return "creative_career";
    case "봉사":return "creative_volunteer";
    case "학교자율시간":return "autonomous";
    case null:return "creative_unassigned";
    default:return "subject";
  }
}
type PlanningCatalog=ActivityCatalog&Pick<Context,"year"|"grades"|"semesters"|"plans"|"hours"|"operations">;
/** A timetable subject is shared across grades. If cohort assignments disagree,
 * retain an unresolved kind; actual academic lookup resolves by class/date. */
export function planningTimetableKind(c:PlanningCatalog,id:string){
  const year=c.year?.year;
  if(!year)return timetableKindForArea(catalogAcademicArea(c,id));
  const values=new Set<AcademicTimetableSlot["area"]|null>();
  for(const grade of c.grades)for(const semester of [1,2]){
    const p=curriculumPublicationForTerm(c.curriculumPublications??[],year,grade,c.semesters.find(t=>t.number===semester)?.end_date);
    const plan=c.plans.find(p=>p.cohort_year===year-grade+1);
    const doc=plan?c.operations?.designs[plan.id]:undefined;
    const draftRow=plan&&c.hours.some(h=>h.plan_id===plan.id&&h.subject_id===id&&h.grade===grade&&h.semester===semester&&h.hours>0);
    const area=doc&&draftRow?catalogAcademicArea(c,id,doc):publicationActivityArea(c,id,p,grade,semester);
    if(area!==undefined)values.add(area);
  }
  if(values.size>1)return "creative_unassigned";
  return timetableKindForArea(values.size===1?[...values][0]:catalogAcademicArea(c,id));
}
