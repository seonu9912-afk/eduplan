import {emptyUnit,type TeachingUnit} from "./teaching";
import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";

type Term={number:number;start_date:string;end_date:string};
const overlaps=(u:TeachingUnit,w:TeachingWeek)=>!!u.start&&u.start<=w.end&&(u.end||u.start)>=w.start;
const shortDate=(d:string)=>Number(d.slice(5,7))+"."+Number(d.slice(8,10))+".";

// Calendar weeks are suggestions. Authored rows always keep their own period,
// dates, UUID, order and assessment links, even across vacations or overlaps.
export function authoringTeachingWeeks(reference:readonly TeachingWeek[],units:readonly TeachingUnit[]):TeachingWeek[]{
 if(!units.length)return [...reference];
 const anchors=units.map(u=>mondayOf(u.start));
 return units.map((u,i)=>{
  const anchor=anchors[i];
  const unique=anchor&&anchors.filter(a=>a===anchor).length===1;
  const end=u.end||u.start;
  const day=u.day||(u.start?(u.start===end?shortDate(u.start):shortDate(u.start)+"~"+shortDate(end)):"");
  return {anchor:anchor&&unique?anchor:u.id,planUnitId:u.id,start:u.start,end,
   month:u.month??(u.start?String(Number(u.start.slice(5,7))):""),
   week:u.week??"",day,period:u.period||day||"시기 미입력",
   calendarNotes:[...new Set(reference.filter(w=>overlaps(u,w)).flatMap(w=>w.calendarNotes))]};
 });
}

export function missingTeachingWeeks(reference:readonly TeachingWeek[],units:readonly TeachingUnit[]){
 return reference.filter(w=>!units.some(u=>overlaps(u,w)||mondayOf(u.start)===w.anchor));
}

export function addMissingTeachingWeeks(reference:readonly TeachingWeek[],units:TeachingUnit[]):TeachingUnit[]{
 const missing=missingTeachingWeeks(reference,units);
 if(!missing.length||units.length+missing.length>500)return units;
 const result=[...units];
 for(const w of missing){
  const row={...emptyUnit(),start:w.start,end:w.end,period:w.period,month:w.month,week:w.week,day:w.day};
  const index=result.findIndex(u=>!u.start||u.start>w.start);
  result.splice(index<0?result.length:index,0,row);
 }
 return result;
}

export function snapshotInitialTeachingWeeks(reference:readonly TeachingWeek[],before:readonly TeachingUnit[],after:TeachingUnit[]){
 return before.length===0&&after.some(u=>reference.some(w=>u.start===w.start&&(u.end||u.start)===w.end))?addMissingTeachingWeeks(reference,after):after;
}

export function teachingWeekInTerm(week:Pick<TeachingWeek,"start"|"end">,term:Term|undefined,terms:readonly Term[]){
 if(!term||!week.start)return true;
 const end=week.end||week.start;
 return week.start<=term.end_date&&end>=term.start_date||
  !terms.some(t=>week.start<=t.end_date&&end>=t.start_date);
}
