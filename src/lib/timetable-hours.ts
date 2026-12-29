import {resourcesSchema} from "./planning-resources";
import {lessonHours,lessonParticipants} from "../../legacy/workspace/lib/lesson-domain.js";
import {academicDays,annualSchema,isTeachingDay} from "./academic";
import {addDays} from "./domain";
import type {Context} from "./models";
import {clockMinutes,createLessonResolver,seoulClock,type DatedLesson} from "./school-operations";
import {curriculumPublicationForTerm,publicationAt,publishedSchoolContext} from "./school-publications";
import {timetableDocumentSchema,type TimetableDocument} from "./timetable-bridge";
import {operationVersionAt} from "./timetable-operations";

export type HourAxis="class"|"grade"|"subject"|"teacher"|"group";
export type HourFilter={classId:string;subjectId:string;teacherId:string};
export type RecordedHour={date:string;period:number;lesson_id:string;class_id:string;teacher_id:string;subject_id:string;outcome:"held"|"cancelled"};
type Count={id:string;label:string;elapsed:number;future:number;base:number;credit:number;target:number|null;held:number};
const empty=(id:string,label:string):Count=>({id,label,elapsed:0,future:0,base:0,credit:0,target:null,held:0});
const noFilter:HourFilter={classId:"",subjectId:"",teacherId:""};

export function periodHourMeasures(doc:TimetableDocument,lessons:DatedLesson[],axis:HourAxis,filter:HourFilter=noFilter){
  const placed=lessons.filter(row=>!row.blockedBy.length && row.scope && row.scopeId &&
    (!filter.subjectId || row.subjectId===filter.subjectId) && (!filter.classId || row.classIds.includes(filter.classId)) &&
    (!filter.teacherId || lessonParticipants(row).some(p=>p.teacherId===filter.teacherId)))
    .map(row=>({...row,scope:row.scope!,scopeId:row.scopeId!}));
  const hours=lessonHours(doc,placed);
  const counts=new Map<string,number>();
  const add=(id:string,n:number)=>counts.set(id,(counts.get(id)??0)+n);
  if(axis==="teacher")for(const [id,n] of hours.teacherOccupancy){if(!filter.teacherId||id===filter.teacherId)add(id,n);}
  if(axis==="group")for(const [id,n] of hours.groupHours)add(id,n);
  for(const [id,n] of hours.classHours){
    if(filter.classId&&id!==filter.classId)continue;
    if(axis==="class")add(id,n);
    if(axis==="grade"){const cls=doc.classes.find(c=>c.id===id);if(cls)add(String(cls.grade),n);}
    if(axis==="subject")for(const [subject,amount] of hours.classSubjects.get(id)??[])add(subject,amount);
  }
  return {counts,credit:hours.teacherCredit};
}

export function operatingHourReport(c:Context,from:string,to:string,axis:HourAxis,filter:HourFilter=noFilter,now=new Date()){
  const groups=new Map<string,Count>(),clock=seoulClock(now),year=c.year?.year;
  let missing=0,blocked=0,hasPublication=false;
  const docs=new Map<string,TimetableDocument|null>();
  const calendars=new Map<string,{context:Context;days:Map<string,boolean>}>();
  const resolvers=new Map<string,{current:ReturnType<typeof createLessonResolver>;baseline:ReturnType<typeof createLessonResolver>}>();
  const named=(id:string,doc?:TimetableDocument)=>axis==="grade"?id+"학년":axis==="class"?
    doc?.classes.find(x=>x.id===id)?.label??c.classes.find(x=>x.id===id)?.class_number.toString()??id:
    axis==="subject"?doc?.subjects.find(x=>x.id===id)?.label??c.subjects.find(x=>x.id===id)?.name??id:
    axis==="group"?doc?.groups.find(x=>x.id===id)?.label??id:
    doc?.teachers.find(x=>x.id===id)?.label??c.operations?.directory.find(x=>x.id===id)?.display_name??id;
  function entry(id:string,doc?:TimetableDocument){if(!groups.has(id))groups.set(id,empty(id,named(id,doc)));return groups.get(id)!;}
  if(year && from<=to && from>=year+"-03-01" && to<(year+1)+"-03-01"){
    for(let date=from;date<=to;date=addDays(date,1)){
      const cal=c.schoolPublications && publicationAt(c.schoolPublications,"calendar",date);
      if(c.schoolPublications&&!cal){missing++;continue;}
      const calendarId=cal?.id??"base";
      if(!calendars.has(calendarId)){
        const context=publishedSchoolContext(c,date), plan=annualSchema.safeParse(context.annual?.document);
        calendars.set(calendarId,{context,days:new Map(plan.success?academicDays(year,plan.data,context.semesters).map(d=>[d.date,isTeachingDay(d)]):[])});
      }
      const official=calendars.get(calendarId)!;
      if(!official.days.has(date)){missing++;continue;}
      if(!official.days.get(date))continue;
      const versions=c.operations?.effectiveTimetables;
      const version=versions?operationVersionAt(versions,date):c.operations?.publication;
      if(!version){missing++;continue;}
      if(!docs.has(version.id))docs.set(version.id,timetableDocumentSchema.safeParse(version.document).data??null);
      const doc=docs.get(version.id);if(!doc){missing++;continue;}
      hasPublication=true;
      const key=version.id+"|"+calendarId;
      if(!resolvers.has(key)){
        const ctx={...official.context,operations:official.context.operations && {...official.context.operations}};
        const resources=resourcesSchema.safeParse(doc.publishedResources);
        if(ctx.operations && resources.success)ctx.operations.resources=resources.data;
        const current=createLessonResolver(ctx,{...doc,_published:false});
        resolvers.set(key,{current,baseline:createLessonResolver(ctx,{...doc,overrides:[],_published:false})});
      }
      const resolved=resolvers.get(key)!;
      const rows=resolved.current(date);
      blocked+=rows.filter(row=>row.blockedBy.length&&!row.blockedBy.includes("수업 취소·교환 또는 보결 변경")).length;
      for(const [kind,list] of [["current",rows],["baseline",doc.overrides.some(o=>o.date===date)?resolved.baseline(date):rows]] as const){
        const byPeriod=new Map<number,DatedLesson[]>();
        for(const row of list){if(!byPeriod.has(row.period))byPeriod.set(row.period,[]);byPeriod.get(row.period)!.push(row);}
        for(const part of byPeriod.values()){
          const measures=periodHourMeasures(doc,part,axis,filter);
          const elapsed=date<clock.date || date===clock.date && (clockMinutes(part[0].end)??1440)<=clock.minutes;
          for(const [id,n] of measures.counts)entry(id,doc)[kind==="baseline"?"base":elapsed?"elapsed":"future"]+=n;
          if(kind==="current"&&axis==="teacher")for(const [id,n] of measures.credit)if(!filter.teacherId||filter.teacherId===id)entry(id,doc).credit+=n;
        }
      }
    }
    // A curriculum total is comparable only for a full semester or full school year.
    const fullYear=from===year+"-03-01" && to===addDays((year+1)+"-03-01",-1);
    const terms=c.semesters.filter(t=>fullYear||t.start_date===from&&t.end_date===to);
    if(terms.length && (!fullYear||terms.length===2) && !filter.teacherId && ["class","subject","grade"].includes(axis)){
      const pending=new Map<string,number>(), unknown=new Set<string>();
      for(const cls of c.classes.filter(cls=>!filter.classId||filter.classId===cls.id)){
        for(const term of terms){
          const plan=curriculumPublicationForTerm(c.curriculumPublications??[],year,cls.grade,term.end_date);
          const groupId=axis==="grade"?String(cls.grade):cls.id;
          if(!plan || plan.unit!=="hours"){unknown.add(axis==="subject"?"*":groupId);continue;}
          const amounts=plan.hours.filter(h=>h.grade===cls.grade&&h.semester===term.number&&(!filter.subjectId||h.subject_id===filter.subjectId));
          const choices=plan.design?.choiceSets?.filter(set=>set.grade===cls.grade&&set.semester===term.number)??[];
          for(const h of amounts){
            const id=axis==="subject"?h.subject_id:groupId;
            if(choices.some(set=>set.requiredCount<set.subjectIds.length && set.subjectIds.includes(h.subject_id))){unknown.add(id);continue;}
            pending.set(id,(pending.get(id)??0)+h.hours);
          }
        }
      }
      for(const [id,n] of pending)if(!unknown.has("*")&&!unknown.has(id))entry(id).target=n;
    }
  }
  return {groups,missing,blocked,hasPublication};
}

export function recordedHourCounts(records:RecordedHour[],axis:HourAxis,filter:HourFilter,classes:Context["classes"]){
  const counts=new Map<string,number>(),seen=new Set<string>();
  for(const row of records){
    if(row.outcome!=="held" || axis==="group" || filter.subjectId&&filter.subjectId!==row.subject_id ||
      filter.classId&&filter.classId!==row.class_id || filter.teacherId&&filter.teacherId!==row.teacher_id)continue;
    const id=axis==="class"?row.class_id:axis==="subject"?row.subject_id:axis==="teacher"?row.teacher_id:String(classes.find(c=>c.id===row.class_id)?.grade??"");
    const identity=JSON.stringify([row.date,row.period,row.lesson_id,axis==="teacher"?id:row.class_id]);
    if(!id||seen.has(identity))continue;
    counts.set(id,(counts.get(id)??0)+1);seen.add(identity);
  }
  return counts;
}

/** Compare only the affected dates, using the same class/teacher counting rules as the ledger. */
export function adjustmentHourChanges(context:Context,before:TimetableDocument,after:TimetableDocument,dates:string[]){
  const original=createLessonResolver(context,{...before,_published:false}), revised=createLessonResolver(context,{...after,_published:false});
  const totals=new Map<string,{key:string;label:string;amount:number}>();
  for(const date of dates){
    for(const [doc,rows,sign] of [[before,original(date),-1],[after,revised(date),1]] as const){
      for(const axis of ["class","subject","teacher","group"] as const){
        const {counts}=periodHourMeasures(doc,rows,axis);
        for(const [id,n] of counts){
          const key=axis+":"+id;
          const directory={class:doc.classes,subject:doc.subjects,teacher:doc.teachers,group:doc.groups}[axis];
          const row=totals.get(key)??{key,label:directory.find(x=>x.id===id)?.label??id,amount:0};
          row.amount+=sign*n;totals.set(key,row);
        }
      }
    }
  }
  return [...totals.values()].filter(row=>row.amount!==0);
}
