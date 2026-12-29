import type {Context} from "./models";
import {curriculumPublicationForTerm,type CurriculumPublication} from "./school-publications";
import {curriculumGroupRank,MIDDLE_GROUP_LABELS,orderedCurriculumSubjects} from "./curriculum-group-order";
import {MIDDLE_2022_GROUPS,matchGroup,studentChoiceHours,type CurriculumAreaKey} from "./curriculum-design";
import {creativeActivityGroupLabel} from "./curriculum-activity-groups";
import {countsTowardMiddleSubjectLimit,maximumStudentSubjectCount} from "./curriculum-standards";
export type PublishedTerm={grade:number;semester:number;plan?:CurriculumPublication};
/** Keep the cohort and term reference explicit; never substitute a newer term's publication. */
export function operatingPublishedTerms(c:Pick<Context,"year"|"grades"|"semesters"|"curriculumPublications">):PublishedTerm[]{
 if(!c.year)return [];
 const year=c.year.year;
 const publications=c.curriculumPublications??[];
 return c.grades.flatMap(grade=>[1,2].map(semester=>{
  const termEnd=c.semesters.find(t=>t.number===semester)?.end_date;
  return {grade,semester,plan:curriculumPublicationForTerm(publications,year,grade,termEnd)};
 }));
}
export type PublishedValue={actual:number|null;weekly:number|null;free:number|null;base:number|null};
export type PublishedRow={id:string;name:string;group:string;category:string;values:PublishedValue[]};
const empty=():PublishedValue=>({actual:null,weekly:null,free:null,base:null});
const AREA_TO_CATEGORY:Record<CurriculumAreaKey,string>={
 subject:"교과",
 autonomy:"학교자율시간",
 creative:"창의적 체험활동",
 free:"자유학기활동",
};
const CATEGORY_TO_AREA:Record<string,CurriculumAreaKey>={
 교과:"subject",
 학교자율시간:"autonomy",
 "창의적 체험활동":"creative",
 자유학기활동:"free",
};
export function publishedCurriculumRows(c:Pick<Context,"groups"|"subjects"|"schoolType">,terms:PublishedTerm[]){
 const catalog=orderedCurriculumSubjects(c.subjects,c.groups);
 const order=new Map(catalog.map((s,i)=>[s.id,i]));
 const ids=[...new Set(terms.flatMap(t=>t.plan?.hours.filter(h=>h.grade===t.grade&&h.semester===t.semester).map(h=>h.subject_id)??[]))];
 const rows=ids.map(id=>{
  const subject=catalog.find(s=>s.id===id);
  const meta=terms.map(t=>t.plan?.design?.subjectMeta?.[id]).find(Boolean);
  const name=meta?.name?.trim()||terms.map(t=>t.plan?.subject_names?.[id]).find(Boolean)||subject?.name||"이전 교과목";
  const original=c.groups.find(g=>g.id===subject?.group_id)?.name;
  const inferred=original&&curriculumGroupRank(original)!==7.5?original:name;
  const rank=curriculumGroupRank(inferred);
  const group=c.schoolType==="중학교"&&rank>=0&&rank<=10&&Number.isInteger(rank)?MIDDLE_GROUP_LABELS[rank]:original??"기타";
  const category = meta?.area
    ? AREA_TO_CATEGORY[meta.area]
    : rank === 9
      ? "창의적 체험활동"
      : rank === 10 || /주제선택활동|진로탐색활동|자유학기/.test(name)
        ? "자유학기활동"
        : /학교\s*자율\s*시간/.test(original ?? "") || /학교\s*자율\s*시간/.test(name)
          ? "학교자율시간"
          : "교과";
  const resolvedGroup = meta?.group?.trim()
    ? meta.group.trim()
    : category === "자유학기활동"
      ? "자유학기 활동"
      : category === "창의적 체험활동"
        ? creativeActivityGroupLabel(original ?? "창의적 체험활동", name)
        : category === "학교자율시간"
          ? "학교자율시간"
          : group;
  const values=terms.map(t=>{
    const p=t.plan;if(!p)return empty();
    const h=p.hours.find(r=>r.subject_id===id&&r.grade===t.grade&&r.semester===t.semester);
    if(!h)return empty();
    const cell=p.design?.format==="eduplan-curriculum-v2"?p.design.cells?.find(r=>r.subjectId===id&&r.grade===t.grade&&r.semester===t.semester):undefined;
    const free=cell?(cell.adjustments??[]).filter(a=>/자유학기/.test(a.kind)).reduce((n,a)=>n+a.hours,0):null;
    return {actual:h.hours,weekly:cell&&p.unit!=="credits"?cell.weekly:null,free,base:free===null?null:category==="자유학기활동"?0:h.hours-free};
  });
  return {id,name,group:resolvedGroup,category,values};
 });
 const catRank=(s:string)=>s==="교과"?0:s==="학교자율시간"?1:s==="창의적 체험활동"?2:3;
 return rows.sort((a,b)=>catRank(a.category)-catRank(b.category)||curriculumGroupRank(a.group)-curriculumGroupRank(b.group)||a.group.localeCompare(b.group,"ko")||(order.get(a.id)??9999)-(order.get(b.id)??9999)||a.name.localeCompare(b.name,"ko"));
}
export function sumPublished(values:(number|null)[]):number|null{return values.some(v=>v!==null)?values.reduce<number>((n,v)=>n+(v??0),0):null;}
export function strictPublished(values:(number|null)[]):number|null{return values.length&&values.every(v=>v!==null)?sumPublished(values):null;}
export function groupReference(group:string,cohort:number,schoolType:Context["schoolType"]){
 if(schoolType!=="중학교"||cohort<2000)return null;
 const key=matchGroup(group);return MIDDLE_2022_GROUPS.find(r=>r.key===key)?.hours??null;
}
export function publishedStudentTotal(rows:PublishedRow[],term:PublishedTerm,index:number):number|null{
 if(!term.plan)return null;
 const raw=sumPublished(rows.map(r=>r.values[index]?.actual??null));
 if(raw===null||!term.plan.design)return null;
 let result=raw;
 const assigned=new Set<string>();
 for(const set of term.plan.design.choiceSets??[]){
  if(set.grade!==term.grade||set.semester!==term.semester)continue;
  const amounts:number[]=[];
  for(const id of set.subjectIds){
   if(assigned.has(id))return null;
   assigned.add(id);
   const amount=rows.find(r=>r.id===id)?.values[index]?.actual;
   if(amount==null)return null;
   amounts.push(amount);
  }
  const student=studentChoiceHours(amounts,set.requiredCount);
  if(student===null)return null;
  result-=amounts.reduce((sum,value)=>sum+value,0)-student;
 }
 return result;
}
/** Count offered and student-taken subject courses per semester (excluding 창체 & 자유학기활동). */
export function publishedSubjectCount(
 rows:PublishedRow[],
 term:PublishedTerm,
 index:number,
):{offered:number;student:number|null}{
 const eligible=rows.filter(
  r=>(r.category==="교과"||r.category==="학교자율시간")&&(r.values[index]?.actual??0)>0,
 );
 const offered=eligible.length;
 const sets=(term.plan?.design?.choiceSets??[]).filter(
  s=>s.grade===term.grade&&s.semester===term.semester,
 );
 if(!sets.length)return {offered,student:offered};
 const activeIds=new Set(eligible.map(r=>r.id));
 const assigned=new Set<string>();
 let student=offered;
 for(const set of sets){
  let activeInSet=0;
  for(const id of set.subjectIds){
   if(assigned.has(id))return {offered,student:null};
   assigned.add(id);
   if(activeIds.has(id))activeInSet++;
  }
  if(activeInSet>0){
   if(set.requiredCount<1||!Number.isInteger(set.requiredCount)||set.requiredCount>activeInSet){
    return {offered,student:null};
   }
   student-=activeInSet-set.requiredCount;
  }
 }
 return {offered,student};
}

/** Same count rule as the editing worksheet; unavailable publication stays unknown. */
export function publishedLimitedSubjectCount(rows:PublishedRow[],term:PublishedTerm,index:number):number|null{
 if(!term.plan)return null;
 const revision=term.plan.cohort_year>=2025?"2022":"2015";
 const active=rows.filter(r=>(r.category==="교과"||r.category==="학교자율시간")&&(r.values[index]?.actual??0)>0);
 return maximumStudentSubjectCount(active.filter(r=>countsTowardMiddleSubjectLimit(r.group,r.name,revision,CATEGORY_TO_AREA[r.category])).map(r=>r.id),
  active.map(r=>r.id),(term.plan.design?.choiceSets??[]).filter(s=>s.grade===term.grade&&s.semester===term.semester));
}
