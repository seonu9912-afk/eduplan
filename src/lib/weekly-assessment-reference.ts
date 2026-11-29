import type {TeachingUnit} from "./teaching";
import type {AssessmentChoice} from "./teaching-authoring";
import {mondayOf,type TeachingWeek} from "./teaching-calendar-grid";
import {choicesForTeachingWeek} from "./assessment-week-linkage";
type Term={number:number;start_date:string;end_date:string};
type Standard={id:string};
export type AssessmentReferenceSelection={content:boolean;assessment_method:boolean;standardIds:string[]};
export function weeklyAssessmentReferences(unit:TeachingUnit,choices:readonly AssessmentChoice[],week:TeachingWeek,terms:readonly Term[]){
 const sameTerm=new Set(choicesForTeachingWeek(choices,week,terms).map(c=>c.item.id));
 return [...new Set((unit.assessment_links??[]).map(l=>l.assessment_id))].map(id=>{
  const matching=choices.filter(c=>c.item.id===id);
  const choice=matching.length===1?matching[0]:undefined;
  const links=(unit.assessment_links??[]).filter(l=>l.assessment_id===id);
  return {id,choice,links,eligible:!!choice&&sameTerm.has(id)&&links.every(l=>!l.stage_id||choice.item.stages?.some(s=>s.id===l.stage_id))};
 });
}
export function assessmentReferencePatch(unit:TeachingUnit,choices:readonly AssessmentChoice[],week:TeachingWeek,terms:readonly Term[],standards:readonly Standard[],sourceId:string,selection:AssessmentReferenceSelection):Partial<TeachingUnit>{
 const source=weeklyAssessmentReferences(unit,choices,week,terms).find(r=>r.id===sourceId&&r.eligible)?.choice?.item;
 if(!source)return {};
 const patch:Partial<TeachingUnit>={};
 if(selection.content&&!unit.content.trim()&&source.element.trim())patch.content=source.element;
 if(selection.assessment_method&&!unit.assessment_method?.trim()&&source.method.trim())patch.assessment_method=source.method;
 if(!unit.standard_ids.length){
  const registered=new Set(standards.map(s=>s.id));
  const ids=[...new Set(selection.standardIds)].filter(id=>source.standard_ids.includes(id)&&registered.has(id));
  if(ids.length&&ids.length<=50)patch.standard_ids=ids;
 }
 return patch;
}
export function applyWeeklyAssessmentReference(units:TeachingUnit[],week:TeachingWeek,terms:readonly Term[],choices:readonly AssessmentChoice[],standards:readonly Standard[],sourceId:string,selection:AssessmentReferenceSelection):TeachingUnit[]{
 const candidates=units.filter(u=>(u.start&&u.start<=week.end&&(u.end||u.start)>=week.start)||mondayOf(u.start)===week.anchor);
 if(candidates.length!==1)return units;
 const u=candidates[0];
 if((u.kind??"lesson")!=="lesson"||mondayOf(u.start)!==week.anchor||mondayOf(u.end||u.start)!==week.anchor)return units;
 const patch=assessmentReferencePatch(u,choices,week,terms,standards,sourceId,selection);
 if(!Object.keys(patch).length)return units;
 return units.map(row=>row.id===u.id?{...row,...patch}:row);
}
