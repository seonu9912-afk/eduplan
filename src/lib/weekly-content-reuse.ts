import {emptyUnit,type TeachingUnit} from "./teaching";
import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";
export const reusableWeekFields=["title","standard_ids","content","method","assessment_method","alignment"] as const;
export type ReusableWeekField=typeof reusableWeekFields[number];
type Term={number:number;start_date:string;end_date:string};
function termOf(w:TeachingWeek,terms:readonly Term[]){
 const matches=terms.filter(t=>t.start_date<=w.start&&t.end_date>=w.end);
 return matches.length===1?matches[0].number:null;
}
function rowOf(w:TeachingWeek,units:readonly TeachingUnit[]){
 const candidates=units.filter(u=>(u.start&&u.start<=w.end&&(u.end||u.start)>=w.start)||mondayOf(u.start)===w.anchor);
 if(!candidates.length)return {unit:undefined,conflict:false};
 const u=candidates[0];
 if(candidates.length!==1||mondayOf(u.start)!==w.anchor||mondayOf(u.end||u.start)!==w.anchor||(u.kind??"lesson")!=="lesson")return {unit:undefined,conflict:true};
 return {unit:u,conflict:false};
}
function nonempty(u:TeachingUnit|undefined,key:ReusableWeekField){
 if(!u)return false;
 return key==="standard_ids"?u.standard_ids.length>0:!!u[key]?.trim();
}
export function weekReuseOptions(weeks:readonly TeachingWeek[],units:readonly TeachingUnit[],terms:readonly Term[],sourceAnchor:string,fields:readonly ReusableWeekField[]){
 const sourceWeek=weeks.find(w=>w.anchor===sourceAnchor);
 const source=sourceWeek?rowOf(sourceWeek,units):undefined;
 const term=sourceWeek?termOf(sourceWeek,terms):null;
 const keys=[...new Set(fields.filter(k=>reusableWeekFields.includes(k)&&nonempty(source?.unit,k)))];
 return {source:source?.unit,keys,rows:weeks.filter(w=>w.anchor!==sourceAnchor).map(week=>{
  const row=rowOf(week,units);
  const sameTerm=term!==null&&termOf(week,terms)===term;
  const fill=source?.unit&&!source.conflict&&!row.conflict&&sameTerm?keys.filter(k=>!nonempty(row.unit,k)):[];
  return {week,...row,sameTerm,fill,eligible:fill.length>0};
 })};
}
export function reuseWeeklyContent(weeks:readonly TeachingWeek[],units:TeachingUnit[],terms:readonly Term[],sourceAnchor:string,fields:readonly ReusableWeekField[],anchors:readonly string[]):TeachingUnit[]{
 const {source,rows}=weekReuseOptions(weeks,units,terms,sourceAnchor,fields);
 const selected=rows.filter(r=>r.eligible&&anchors.includes(r.week.anchor));
 if(!source||!selected.length||units.length+selected.filter(r=>!r.unit).length>500)return units;
 const patches=new Map<string,Partial<TeachingUnit>>();
 const additions:TeachingUnit[]=[];
 for(const r of selected){
  const patch:Partial<TeachingUnit>={};
  for(const k of r.fill){
   if(k==="standard_ids")patch.standard_ids=[...source.standard_ids];
   else patch[k]=source[k];
  }
  if(r.unit)patches.set(r.unit.id,patch);
  else {const w=r.week;additions.push({...emptyUnit(),kind:"lesson",start:w.start,end:w.end,month:w.month,week:w.week,day:w.day,period:w.period,...patch});}
 }
 return [...units.map(u=>patches.has(u.id)?{...u,...patches.get(u.id)}:u),...additions];
}
