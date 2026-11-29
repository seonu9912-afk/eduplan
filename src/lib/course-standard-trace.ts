import type {TeachingDocument,TeachingUnit,AssessmentItem} from "./teaching";
import {matchTeachingWeek,type TeachingWeek} from "./teaching-calendar-grid";
type Term={number:number;start_date:string;end_date:string};
type Standard={id:string;code:string;content:string;curriculum_version:string;school_type:string;subject:string;grade_band:string;source?:string};
type Link=NonNullable<TeachingUnit["assessment_links"]>[number];
function termOf(u:TeachingUnit,terms:readonly Term[]){
 if(!u.start||u.start>(u.end||u.start))return null;
 const matches=terms.filter(t=>t.start_date<=u.start&&t.end_date>=(u.end||u.start));
 return matches.length===1?matches[0].number:null;
}
/** Trace only registered IDs explicitly used in this plan. No claim that every
 * national standard belongs to the course, or that a link proves mastery. */
export function courseStandardTrace<S extends Standard>(doc:TeachingDocument,standards:readonly S[],weeks:readonly TeachingWeek[],terms:readonly Term[]){
 const source=new Map(standards.map(s=>[s.id,s]));
 const aligned=new Set(weeks.flatMap(w=>{const m=matchTeachingWeek(w,doc.units);return m.unit&&!m.conflict&&!m.changed&&(m.unit.kind??"lesson")==="lesson"?[m.unit.id]:[];}));
 const items=doc.evaluations.flatMap(e=>e.items.map(item=>({semester:e.semester,item})));
 const byId=new Map<string,number>();
 for(const {item} of items)byId.set(item.id,(byId.get(item.id)??0)+1);
 type Lesson={unit:TeachingUnit;aligned:boolean;links:Link[]};
 type Assessment={item:AssessmentItem;declared:boolean;criteria:AssessmentItem["rubric"];levels:NonNullable<AssessmentItem["detail"]>["standard_levels"];learningLinks:{unit:TeachingUnit;link:Link}[];reviewLinks:{unit:TeachingUnit;link:Link}[]};
 type Bucket={id:string;semester:number|null;lessons:Lesson[];assessments:Assessment[]};
 const buckets=new Map<string,Bucket>();
 const get=(id:string,semester:number|null)=>{
  const key=JSON.stringify([id,semester]);
  if(!buckets.has(key))buckets.set(key,{id,semester,lessons:[],assessments:[]});
  return buckets.get(key)!;
 };
 for(const unit of doc.units){
  const semester=termOf(unit,terms);
  for(const id of new Set(unit.standard_ids))get(id,semester).lessons.push({unit,aligned:aligned.has(unit.id),links:unit.assessment_links??[]});
 }
 for(const {item,semester} of items){
  const ids=new Set([...item.standard_ids,...item.rubric.flatMap(r=>r.standard_ids??[]),...(item.detail?.standard_levels??[]).flatMap(l=>l.standard_id?[l.standard_id]:[])]);
  for(const id of ids){
   const declared=item.standard_ids.includes(id);
   const criteria=item.rubric.filter(r=>r.standard_ids?.includes(id));
   const levels=(item.detail?.standard_levels??[]).filter(l=>l.standard_id===id);
   const learningLinks:{unit:TeachingUnit;link:Link}[]=[],reviewLinks:{unit:TeachingUnit;link:Link}[]=[];
   for(const unit of doc.units.filter(u=>u.standard_ids.includes(id))){
    for(const link of unit.assessment_links??[]){
     if(link.assessment_id!==item.id)continue;
     const valid=declared&&byId.get(item.id)===1&&termOf(unit,terms)===semester&&aligned.has(unit.id)&&(!link.stage_id||item.stages?.some(s=>s.id===link.stage_id));
     (valid?learningLinks:reviewLinks).push({unit,link});
    }
   }
   get(id,semester).assessments.push({item,declared,criteria,levels,learningLinks,reviewLinks});
  }
 }
 return [...buckets.values()].map(b=>{
  const standard=source.get(b.id);
  const taught=b.lessons.length>0;
  const assessed=b.assessments.some(a=>a.declared);
  const connected=b.assessments.some(a=>a.learningLinks.some(l=>l.link.phase!=="피드백"));
  const review=!standard||b.semester===null||b.lessons.some(l=>!l.aligned)||b.assessments.some(a=>!a.declared||byId.get(a.item.id)!>1||a.reviewLinks.length>0);
  const state=review?"review":taught&&assessed?connected?"linked":"unlinked":taught?"lesson_only":"assessment_only";
  return {...b,standard,taught,assessed,connected,state};
 }).sort((a,b)=>(a.semester??99)-(b.semester??99)||(a.standard?.code??a.id).localeCompare(b.standard?.code??b.id,"ko")||a.id.localeCompare(b.id));
}
