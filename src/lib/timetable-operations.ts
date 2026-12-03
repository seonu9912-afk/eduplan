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

/** A linked swap is immutable until both ends are restored. Unrelated legacy
 * inconsistencies do not prevent a repair or ordinary date-only operation. */
export function assertLinkedSwapChanges(before:TimetableDocument,after:TimetableDocument){
  const swapId=(o:TimetableDocument["overrides"][number])=>typeof o.swapId==="string"?o.swapId:"";
  const key=(o:TimetableDocument["overrides"][number])=>JSON.stringify([o.date,o.scope,o.scopeId,o.period]);
  const group=(doc:TimetableDocument,id:string)=>doc.overrides.filter(o=>swapId(o)===id).sort((a,b)=>key(a).localeCompare(key(b)));
  const ids=new Set([...before.overrides,...after.overrides].map(swapId).filter(Boolean));
  for(const id of ids){
    const old=group(before,id),next=group(after,id);
    if(canonical(old)===canonical(next))continue;
    if(old.length&&next.length)throw Error("연결된 수업 교환은 두 교시를 함께 해제한 후 다시 변경하세요.");
    if(!next.length)continue;
    const triple = next.length===3 && next.every(row=>row.cycleSize===3 && typeof row.fromLessonId==="string" && !!row.fromLessonId &&
      next.some(other=>other!==row && other.date===row.fromDate && other.period===row.fromPeriod)) &&
      new Set(next.map(row=>JSON.stringify([row.fromDate,row.fromPeriod]))).size===3;
    if((!triple&&(next.length!==2||next.some(row=>row.cycleSize!==undefined)))||next.some(o=>o.scope!=="class"||o.action!=="replace"||o.scopeId!==next[0].scopeId)||new Set(next.map(key)).size!==next.length)
      throw Error("수업 교환은 같은 학급의 서로 다른 두 교시를 함께 저장해야 합니다.");
    if(next.some(o=>before.overrides.some(prior=>key(prior)===key(o))))
      throw Error("이미 변경된 수업은 기존 변경을 먼저 해제한 후 교환하세요.");
  }
}
