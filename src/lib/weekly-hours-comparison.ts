import {emptyUnit,type TeachingUnit} from "./teaching";
import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";
import type {TeachingAvailability} from "./teaching-availability";
const valid=(n:number|null|undefined):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=10000;
export function weeklyHoursComparison(weeks:readonly TeachingWeek[],units:readonly TeachingUnit[],availability:TeachingAvailability|undefined,classIds:readonly string[]){
 const ids=[...new Set(classIds)];
 const byAnchor=new Map(availability?.weeks.map(w=>[w.anchor,w])??[]);
 return weeks.map(week=>{
  // A multiweek unit, duplicate row or activity must not become a new weekly unit.
  const candidates=units.filter(u=>(u.start&&u.start<=week.end&&(u.end||u.start)>=week.start)||mondayOf(u.start)===week.anchor);
  const candidate=candidates.length===1?candidates[0]:undefined;
  const unit=candidate&&mondayOf(candidate.start)===week.anchor&&mondayOf(candidate.end||candidate.start)===week.anchor&&(candidate.kind??"lesson")==="lesson"?candidate:undefined;
  const conflict=candidates.length>0&&!unit;
  const source=byAnchor.get(week.anchor);
  // The availability range contains actual instructional days, while the
  // editor range may include closures. Reject a release outside the row range.
  const aligned=!!source&&source.start>=week.start&&source.end<=week.end;
  const matching=ids.map(id=>{
   const matches=source?.counts.filter(c=>c.classId===id)??[];
   return matches.length===1?matches[0]:undefined;
  });
  const trusted=!availability?.issue&&aligned&&ids.length>0&&source!.counts.length===ids.length&&matching.every(c=>c&&valid(c.available)&&Number.isInteger(c.available)&&c.unknownDays===0);
  const counts=ids.map((classId,i)=>({classId,count:matching[i],confirmed:!!trusted||!availability?.issue&&aligned&&!!matching[i]&&valid(matching[i]!.available)&&Number.isInteger(matching[i]!.available)&&matching[i]!.unknownDays===0}));
  const planned=unit?.lessons??null;
  const common=trusted&&matching.every(c=>c!.available===matching[0]!.available)?matching[0]!.available:null;
  const difference=counts.map(c=>({...c,remaining:c.confirmed&&valid(planned)?c.count!.available-planned:null}));
  const eligible=!conflict&&planned===null&&common!==null;
  return {week,unit,conflict,planned,aligned,trusted,common,counts:difference,eligible};
 });
}
/** Only explicit selection writes equal, fully verified counts into empty cells.
 * Preserve all original content, dates, links, zero values and unmatched rows. */
export function fillWeeklyHours(weeks:readonly TeachingWeek[],units:TeachingUnit[],availability:TeachingAvailability|undefined,classIds:readonly string[],anchors:readonly string[]):TeachingUnit[]{
 const selected=weeklyHoursComparison(weeks,units,availability,classIds).filter(r=>r.eligible&&anchors.includes(r.week.anchor));
 if(!selected.length||units.length+selected.filter(r=>!r.unit).length>500)return units;
 const amounts=new Map(selected.flatMap(r=>r.unit?[[r.unit.id,r.common!] as const]:[]));
 return [...units.map(u=>amounts.has(u.id)?{...u,lessons:amounts.get(u.id)!}:u),...selected.filter(r=>!r.unit).map(({week:w,common})=>({...emptyUnit(),kind:"lesson" as const,start:w.start,end:w.end,month:w.month,week:w.week,day:w.day,period:w.period,lessons:common!}))];
}
