import {calculateAcademic, type AnnualPlan, type AcademicSlot, type AcademicSlotResolver} from "./academic";
import {createLessonResolver} from "./school-operations";
import {timetableDocumentSchema,type TimetableDocument} from "./timetable-bridge";
import {resourcesSchema,emptyResources} from "./planning-resources";
import type {Context} from "./models";

export function timetableArea(kind:string):string {
 const map:Record<string,string>={creative_self:"자율·자치",creative_club:"동아리",sports:"스포츠 동아리",creative_career:"진로",creative_volunteer:"봉사",autonomous:"학교자율시간"};
 return map[kind]??"교과";
}
type Source={id:string;starts_on:string;document:unknown;draft:boolean};
type Result={mode:"manual"|"draft"|"published";label:string;report:ReturnType<typeof calculateAcademic>};
/** Current calendar planning simulation: do not mutate historical publications, and do
 * not add legacy recurring entries on top of the chosen timetable source.
 * A published version is selected by its effective date, never by latest upload.
 * Unknown student group membership is deliberately not interpreted as whole-class delivery. */
export function calculateLinkedAcademic(c:Context,plan:AnnualPlan,choice:"auto"|"manual"="auto"):Result{
 const year=c.year?.year??2027;
 const manual=():Result=>({mode:"manual",label:"학사일정 직접 편성 · 시간표 미연계",report:calculateAcademic(year,plan,c.grades,c.semesters,c.classes,true)});
 if(choice==="manual")return manual();
 const ops=c.operations;
 const versions:Source[]=ops?.effectiveTimetables?.length
   ?ops.effectiveTimetables.map(v=>({...v,draft:false})).sort((a,b)=>b.starts_on.localeCompare(a.starts_on))
   :ops?.publication&&!ops.effectiveTimetables
     ?[{id:ops.publication.id,starts_on:year+"-03-01",document:ops.publication.document,draft:false}]
     :[];
 const draft=ops?.timetable?.document;
 if(!versions.length&&draft?.weekly.length)versions.push({id:"draft",starts_on:year+"-03-01",document:draft,draft:true});
 if(!versions.length)return manual();
 const mode=versions[0].draft?"draft":"published";
 const linkedPlan={...plan,recurring:[]};
 const cache=new Map<string,{doc:TimetableDocument;resolve:ReturnType<typeof createLessonResolver>;resources:ReturnType<typeof emptyResources>}|null>();
 const dateCache=new Map<string,{entry:NonNullable<ReturnType<typeof cache.get>>;bySlot:Map<string,ReturnType<ReturnType<typeof createLessonResolver>>>;bellPeriods:Set<number>|null;invalidBell:boolean}|null>();
 const unknown:AcademicSlot={state:"unknown"},excluded:AcademicSlot={state:"excluded"};
 const slot:AcademicSlotResolver=(day,grade,period,schoolClass)=>{
  if(!dateCache.has(day.date)){
   const version=versions.find(v=>v.starts_on<=day.date);
   if(!version){dateCache.set(day.date,null);}
   else{
    if(!cache.has(version.id)){
     const parsed=timetableDocumentSchema.safeParse(version.document);
     if(!parsed.success||parsed.data.year!==year)cache.set(version.id,null);
     else{
      const doc:TimetableDocument={...parsed.data,_published:false};
      const snapshot=resourcesSchema.safeParse(doc.publishedResources);
      const resources=version.draft?ops?.resources??emptyResources():snapshot.success?snapshot.data:ops?.resources??emptyResources();
      const context={...c,operations:ops?{...ops,resources}:undefined};
      cache.set(version.id,{doc,resources,resolve:createLessonResolver(context,doc,linkedPlan)});
     }
    }
    const entry=cache.get(version.id);
    if(!entry)dateCache.set(day.date,null);
    else{
     const apps=entry.resources.applications.filter(a=>a.starts_on<=day.date&&day.date<=a.ends_on);
     const bell=apps.length===1?entry.resources.bells.find(b=>b.id===apps[0].schedule_id):undefined;
     const invalidBell=apps.length>1||apps.length===1&&!bell;
     const bellPeriods=bell?new Set(bell.rows.filter(r=>r.type==="lesson"&&r.period!=null).map(r=>r.period!)):null;
     const bySlot=new Map<string,ReturnType<ReturnType<typeof createLessonResolver>>>();
     for(const lesson of entry.resolve(day.date))for(const id of lesson.classIds){
      const key=id+":"+lesson.period;
      const rows=bySlot.get(key)??[];rows.push(lesson);bySlot.set(key,rows);
     }
     dateCache.set(day.date,{entry,bySlot,bellPeriods,invalidBell});
    }
   }
  }
  const date=dateCache.get(day.date);
  if(!date||date.invalidBell)return unknown;
  if(date.bellPeriods&&!date.bellPeriods.has(period))return excluded;
  const one=(id:string):AcademicSlot=>{
   const rows=date.bySlot.get(id+":"+period)??[];
   const active=rows.filter(r=>!r.blockedBy.length || (mode==="draft"&&r.blockedBy.every(b=>b==="해당 교시의 수업 시각을 확인할 수 없습니다.")));
   if(active.length!==1)return unknown;
   const lesson=active[0],doc=date.entry.doc;
   const isGroup=doc.weekly.some(w=>w.id===lesson.id&&w.scope==="group")||doc.overrides.some(w=>w.date===day.date&&w.period===period&&w.scope==="group"&&doc.groups.some(g=>g.id===w.scopeId&&g.classIds.includes(id)));
   if(isGroup)return unknown;
   const subject=doc.subjects.find(s=>s.id===lesson.subjectId);
   if(!subject)return unknown;
   return {state:"assigned",area:timetableArea(subject.kind),title:subject.label,sourceId:subject.id};
  };
  if(schoolClass)return one(schoolClass.id);
  const values=c.classes.filter(cl=>cl.grade===grade).map(cl=>one(cl.id));
  const first=values[0];
  return first?.state==="assigned"&&values.every(v=>v.state==="assigned"&&v.area===first.area)?first:unknown;
 };
 const report=calculateAcademic(year,linkedPlan,c.grades,c.semesters,c.classes,true,slot);
 return {mode,label:mode==="draft"?"시간표 가편성 연계 · 잠정 시수":"적용일별 확정 시간표 + 현재 학사일정 · 운영 예정 시수",report};
}
