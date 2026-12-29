import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";
import type {TeachingUnit} from "./teaching";
import type {AssessmentChoice} from "./teaching-authoring";
type Term={number:number;start_date:string;end_date:string};
export function calendarAdjustmentRows(weeks:readonly TeachingWeek[],units:readonly TeachingUnit[]){
 return units.map(unit=>{
  const anchor=mondayOf(unit.start);
  const sameWeek=!!anchor&&mondayOf(unit.end||unit.start)===anchor;
  const matches=sameWeek?weeks.filter(w=>w.anchor===anchor):[];
  const week=matches.length===1?matches[0]:undefined;
  const conflict=!!week&&units.some(u=>u.id!==unit.id&&overlaps(u,week));
  const state=!sameWeek?"range":!week?"displaced":conflict?"conflict":unit.start!==week.start||(unit.end||unit.start)!==week.end?"changed":"aligned";
  return {unit,week,state};
 });
}
function overlaps(u:TeachingUnit,w:TeachingWeek){
 return !!u.start&&u.start<=w.end&&(u.end||u.start)>=w.start||mondayOf(u.start)===w.anchor;
}
function semesterOf(start:string,end:string,terms:readonly Term[]){
 const matches=terms.filter(t=>t.start_date<=start&&t.end_date>=end);
 return matches.length===1?matches[0].number:null;
}
export function calendarAdjustmentTargets(weeks:readonly TeachingWeek[],units:readonly TeachingUnit[],unitId:string,terms:readonly Term[],choices:readonly AssessmentChoice[],courseSemester:number){
 const matches=units.filter(u=>u.id===unitId);
 const u=matches.length===1?matches[0]:undefined;
 if(!u||!u.start||mondayOf(u.start)!==mondayOf(u.end||u.start)||!mondayOf(u.start)||(u.kind??"lesson")!=="lesson")return [];
 const sourceTerm=semesterOf(u.start,u.end||u.start,terms);
 // A single-semester course can explicitly repair a date displaced outside its
 // current term. For annual plans require an unambiguous original term.
 const term=courseSemester||sourceTerm;
 if(!term||(sourceTerm!==null&&sourceTerm!==term))return [];
 const links=u.assessment_links??[];
 if(links.some(l=>{const a=choices.filter(c=>c.item.id===l.assessment_id);return a.length!==1||a[0].semester!==term||!!l.stage_id&&!a[0].item.stages?.some(s=>s.id===l.stage_id);}))return [];
 return weeks.filter(w=>semesterOf(w.start,w.end,terms)===term&&!units.some(other=>other.id!==u.id&&overlaps(other,w))&&(u.start!==w.start||(u.end||u.start)!==w.end));
}
export function adjustCalendarUnit(weeks:readonly TeachingWeek[],units:TeachingUnit[],unitId:string,targetAnchor:string,terms:readonly Term[],choices:readonly AssessmentChoice[],courseSemester:number):TeachingUnit[]{
 const week=calendarAdjustmentTargets(weeks,units,unitId,terms,choices,courseSemester).find(w=>w.anchor===targetAnchor);
 if(!week)return units;
 return units.map(u=>u.id===unitId?{...u,start:week.start,end:week.end,month:week.month,week:week.week,day:week.day,period:week.period}:u);
}
