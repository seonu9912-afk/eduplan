import {emptyUnit,type AssessmentItem,type TeachingUnit} from "./teaching";
import {matchTeachingWeek,type TeachingWeek} from "./teaching-calendar-grid";
import {assessmentPlannedMonths,lessonPlannedMonths,comparePlannedMonths} from "./assessment-plan-timing";
type Link=NonNullable<TeachingUnit["assessment_links"]>[number];
export function assessmentWeekOptions(weeks:readonly TeachingWeek[],units:readonly TeachingUnit[],item:AssessmentItem,phase:Link["phase"],stageId:string|null){
 return weeks.map(week=>{
  const {unit,conflict:overlap,changed}=matchTeachingWeek(week,units);
  const conflict=overlap||changed||!!unit&&(unit.kind??"lesson")!=="lesson";
  const already=!!unit?.assessment_links?.some(l=>l.assessment_id===item.id&&l.phase===phase&&(l.stage_id??null)===stageId);
  const full=(unit?.assessment_links?.length??0)>=100;
  const relation=phase==="실시"?comparePlannedMonths(assessmentPlannedMonths(item),lessonPlannedMonths(week)):"unknown";
  const dateHint=phase!=="실시"?"준비·피드백 시기는 자유롭게 설정":relation==="within"?"평가 예정 월 포함":relation==="overlap"?"예정 월 일부 겹침":relation==="outside"?"평가 예정 월 밖 · 확인 필요":"월 단위 비교 생략";
  return {week,unit,conflict,already,full,dateHint,eligible:!conflict&&!already&&!full};
 });
}
export function addAssessmentWeeks(units:TeachingUnit[],weeks:readonly TeachingWeek[],item:AssessmentItem,phase:Link["phase"],stageId:string|null,anchors:readonly string[]):TeachingUnit[]{
 if(stageId&&!item.stages?.some(s=>s.id===stageId))return units;
 const rows=assessmentWeekOptions(weeks,units,item,phase,stageId).filter(r=>anchors.includes(r.week.anchor)&&r.eligible);
 if(!rows.length)return units;
 if(units.length+rows.filter(r=>!r.unit).length>500)return units;
 const link:Link={assessment_id:item.id,phase,stage_id:stageId};
 const byId=new Set(rows.flatMap(r=>r.unit?[r.unit.id]:[]));
 return [...units.map(u=>byId.has(u.id)?{...u,assessment_links:[...(u.assessment_links??[]),link]}:u),...rows.filter(r=>!r.unit).map(({week:w})=>({...emptyUnit(),kind:"lesson" as const,start:w.start,end:w.end,month:w.month,week:w.week,day:w.day,period:w.period,assessment_links:[link]}))];
}
export function choicesForTeachingWeek<T extends {semester:number;item:{id:string}}>(choices:readonly T[],week:Pick<TeachingWeek,"start"|"end">,terms:readonly {number:number;start_date:string;end_date:string}[],links:readonly Link[]=[]):T[]{
 const matches=terms.filter(t=>t.start_date<=week.start&&t.end_date>=week.end);
 const existing=new Set(links.map(l=>l.assessment_id));
 return choices.filter(c=>existing.has(c.item.id)||matches.length===1&&matches[0].number===c.semester);
}
