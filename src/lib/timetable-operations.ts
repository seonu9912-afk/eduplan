import type { Context } from "./models";
import type { OperationsData } from "./staffing";
import { timetableDocumentSchema, officialTimetableDayRules, type TimetableDocument } from "./timetable-bridge";
import { publicationAt, publishedSchoolContext } from "./school-publications";
import { resourcesSchema } from "./planning-resources";

export type EffectiveVersions = NonNullable<OperationsData["effectiveTimetables"]>;
export function operationVersionAt(versions: EffectiveVersions, date:string){
  return [...versions].sort((a,b)=>b.starts_on.localeCompare(a.starts_on)).find(v=>v.starts_on<=date);
}
export function operationContext(c:Context,document:TimetableDocument,date:string){
  const official=publishedSchoolContext(c,date);
  const resources=resourcesSchema.safeParse(document.publishedResources);
  return {...official,operations:official.operations?{...official.operations,resources:resources.success?resources.data:undefined}:undefined};
}
export function operationalTimetableAt(c:Context,versions:EffectiveVersions,date:string){
  const version=operationVersionAt(versions,date);
  const parsed=timetableDocumentSchema.safeParse(version?.document);
  if(!version||!parsed.success)return null;
  const context=operationContext(c,parsed.data,date);
  const document={...parsed.data,_published:false,dayRules:officialTimetableDayRules(context)};
  const calendarId=c.schoolPublications?publicationAt(c.schoolPublications,"calendar",date)?.id:null;
  return {version,context,document,calendarId,ready:!!version.operation_stamp&&(!c.schoolPublications||!!calendarId)};
}
export type OperationDay={date:string;overrides:TimetableDocument["overrides"]};
const canonical=(value:unknown):string=>JSON.stringify(value,(_,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export function operationDayDiff(before:TimetableDocument,after:TimetableDocument):OperationDay[]{
  const dates=[...new Set([...before.overrides,...after.overrides].map(o=>o.date))].sort();
  return dates.flatMap(date=>{
    const old=before.overrides.filter(o=>o.date===date),next=after.overrides.filter(o=>o.date===date);
    return canonical(old)===canonical(next)?[]:[{date,overrides:next}];
  });
}
