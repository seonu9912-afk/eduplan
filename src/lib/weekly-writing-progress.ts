import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";
import {authoringLessonColumns} from "./school-teaching-format";
import type {ReportFormat} from "./teaching-format";
import type {TeachingUnit} from "./teaching";
export const progressFieldKeys=["title","standards","content","method","assessment_method","alignment"] as const;
export type ProgressField=typeof progressFieldKeys[number];
type Standard={id:string};
export function weeklyProgressFields(format?:ReportFormat|null){
 // Showing hidden columns for editing must not change the progress denominator.
 return authoringLessonColumns(format,false).filter(c=>progressFieldKeys.includes(c.key as ProgressField)).map(c=>({key:c.key as ProgressField,label:c.label}));
}
function filled(unit:TeachingUnit|undefined,key:ProgressField){
 if(!unit)return false;
 return key==="standards"?unit.standard_ids.length>0:!!unit[key]?.trim();
}
export function weeklyWritingProgress(weeks:readonly TeachingWeek[],units:readonly TeachingUnit[],format:ReportFormat|null|undefined,standards:readonly Standard[]){
 const fields=weeklyProgressFields(format);
 const known=new Set(standards.map(s=>s.id));
 const mapped=new Set<string>();
 const rows=weeks.map(week=>{
  const candidates=units.filter(u=>(u.start&&u.start<=week.end&&(u.end||u.start)>=week.start)||mondayOf(u.start)===week.anchor);
  const candidate=candidates.length===1?candidates[0]:undefined;
  const unit=candidate&&mondayOf(candidate.start)===week.anchor&&mondayOf(candidate.end||candidate.start)===week.anchor?candidate:undefined;
  if(unit)mapped.add(unit.id);
  const conflict=candidates.length>0&&!unit;
  const activity=!!unit&&(unit.kind??"lesson")!=="lesson";
  // Do not classify activity/reflection rows or overlapping legacy rows as
  // ordinary complete/empty lessons: the author must inspect their scope.
  const review=conflict||activity;
  const missing=review?[]:fields.filter(f=>!filled(unit,f.key)).map(f=>f.key);
  const unresolved=unit?.standard_ids.filter(id=>!known.has(id))??[];
  const present=review?0:fields.length-missing.length;
  const state=review||unresolved.length?"review":present===0?"empty":missing.length?"partial":"filled";
  return {week,unit,conflict,activity,missing,unresolved,present,state};
 });
 const count=(state:string)=>rows.filter(r=>r.state===state).length;
 const eligible=rows.filter(r=>!r.conflict&&!r.activity);
 const totalFields=eligible.length*fields.length;
 const writtenFields=eligible.reduce((n,r)=>n+r.present,0);
 const byField=fields.map(f=>({...f,missing:eligible.filter(r=>r.missing.includes(f.key)).length}));
 return {fields,rows,filled:count("filled"),partial:count("partial"),empty:count("empty"),review:count("review"),totalFields,writtenFields,byField,unattached:units.filter(u=>!mapped.has(u.id))};
}
