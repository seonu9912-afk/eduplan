import { academicDays, annualSchema, isTeachingDay, operatingPeriodRange, type AcademicDay } from "./academic";
import { addDays } from "./domain";
import type { Context, Row } from "./models";
import { publicationAt,publishedSchoolContext } from "./school-publications";
import { timetableDocumentSchema } from "./timetable-bridge";
import { createLessonResolver } from "./school-operations";
import { mondayOf } from "./teaching-calendar-grid";

export type AvailableCount={classId:string;available:number;unknownDays:number};
export type AvailableWeek={anchor:string;start:string;end:string;counts:AvailableCount[]};
export type TeachingAvailability={weeks:AvailableWeek[];totals:AvailableCount[];issue:string|null;notes:string[]};
// This is a prospective schedule count, NOT attendance or evidence that a lesson occurred.
export function teachingAvailability(c:Context,course:Pick<Row<"teaching_courses">,"id"|"subject_id"|"semester"|"grade">):TeachingAvailability {
  const classIds=[...new Set((c.teaching?.classes??[]).filter(l=>l.course_id===course.id).map(l=>l.class_id))];
  const terms=c.semesters.filter(t=>course.semester===0||t.number===course.semester);
  const unavailable=(issue:string):TeachingAvailability=>({weeks:[],totals:[],issue,notes:[]});
  if(!c.year||!course.subject_id||!classIds.length)return unavailable("과목·학급·학년도 연결을 확인하세요.");
  if(!terms.length||(course.semester===0&&new Set(terms.map(t=>t.number)).size!==2)||terms.some(t=>!t.start_date||!t.end_date||t.start_date>t.end_date))return unavailable("학기 기간을 확인하세요.");
  const versions=[...(c.operations?.effectiveTimetables??[])].sort((a,b)=>b.starts_on.localeCompare(a.starts_on)).map(v=>({...v,parsed:timetableDocumentSchema.safeParse(v.document)}));
  if(!versions.length||!c.schoolPublications?.some(p=>p.domain==="calendar"))return unavailable("적용일이 있는 확정 학사일정과 시간표가 필요합니다.");
  const calendarCache=new Map<string,{context:Context;plan:ReturnType<typeof annualSchema.parse>;days:Map<string,AcademicDay>}>();
  const resolverCache=new Map<string,ReturnType<typeof createLessonResolver>>();
  const weeks=new Map<string,AvailableWeek>();
  const totals=classIds.map(classId=>({classId,available:0,unknownDays:0}));
  const notes=new Set<string>();
  const uncertain=/확인|충돌|중복|상충|없는 학급|미등록/;
  const inSavedTerm=(date:string)=>terms.some(t=>t.start_date<=date&&date<=t.end_date);
  const start=c.year.year+"-03-01",end=(c.year.year+1)+"-03-01";
  for(let date=start;date<end;date=addDays(date,1)){
    const publication=publicationAt(c.schoolPublications,"calendar",date);
    let calendar=publication?calendarCache.get(publication.id):undefined;
    if(publication&&!calendar){
      try{
        const raw=publication.payload as {document?:unknown;semesters?:unknown;classes?:unknown};
        if(!annualSchema.safeParse(raw?.document).success||!Array.isArray(raw?.semesters)||!raw.semesters.length||!Array.isArray(raw?.classes))throw Error("invalid publication");
        const official=publishedSchoolContext(c,date);
        const plan=annualSchema.parse(official.annual?.document);
        calendar={context:official,plan,days:new Map(academicDays(c.year.year,plan,official.semesters).map(d=>[d.date,d]))};
        calendarCache.set(publication.id,calendar);
      }catch{notes.add("확정 학사일정 원본 확인 필요");}
    }
    const day=calendar?.days.get(date);
    // Official term boundaries take precedence. If the source is missing,
    // mark the saved period as unknown rather than a zero lesson day.
    if(day?day.semester===0||!!course.semester&&day.semester!==course.semester:!inSavedTerm(date))continue;
    if(day&&!isTeachingDay(day))continue;
    const anchor=mondayOf(date);
    if(!anchor)continue;
    let week=weeks.get(anchor);
    if(!week){week={anchor,start:date,end:date,counts:classIds.map(classId=>({classId,available:0,unknownDays:0}))};weeks.set(anchor,week);}
    week.end=date;
    const version=versions.find(v=>v.starts_on<=date);
    const source=version?.parsed.success?version.parsed.data:null;
    const missing=!calendar||!day||!source||source.year!==c.year.year;
    let resolved:ReturnType<ReturnType<typeof createLessonResolver>>=[];
    let resolveFailed=false;
    if(!missing&&version&&source){
      const key=version.id;
      try{
        if(!resolverCache.has(key))resolverCache.set(key,createLessonResolver(c,{...source,_published:true}));
        resolved=resolverCache.get(key)!(date);
      }catch{resolveFailed=true;notes.add("시간표 계산 오류 · 원본 확인 필요");}
    }
    for(const [i,cls] of week.counts.entries()){
      const id=cls.classId;
      let unknown=missing||resolveFailed||!calendar?.context.classes.some(x=>x.id===id&&x.grade===course.grade)||!source?.classes.some(x=>x.id===id&&x.grade===course.grade)||!day||!calendar||!operatingPeriodRange(day,calendar.plan,course.grade);
      // A class having other subjects is not evidence that this subject was fully assigned.
      if(source&&(!source.subjects.some(s=>s.id===course.subject_id)||!source.weekly.some(s=>s.subjectId===course.subject_id&&(s.scope==="class"&&s.scopeId===id||s.scope==="group"&&source.groups.some(g=>g.id===s.scopeId&&g.classIds.includes(id))))))unknown=true;
      if(source?.weekly.some(s=>s.subjectId===course.subject_id&&s.scope==="group"&&source.groups.some(g=>g.id===s.scopeId&&g.classIds.includes(id)))){unknown=true;notes.add("그룹·선택 과목은 학급 전체 차시로 환산하지 않습니다.");}
      if(!missing&&resolved.length===0&&source?.weekly.some(s=>s.weekday===day?.weekday&&(s.scope==="class"&&s.scopeId===id||s.scope==="group"&&source.groups.some(g=>g.id===s.scopeId&&g.classIds.includes(id)))))unknown=true;
      const matches=resolved.filter(l=>l.subjectId===course.subject_id&&l.classIds.includes(id));
      const periods=new Set<number>();
      for(const lesson of matches){
        const group=lesson.classIds.length!==1||!!source?.weekly.some(s=>s.id===lesson.id&&s.scope==="group")||!!source?.overrides.some(o=>o.date===date&&o.period===lesson.period&&o.scope==="group"&&source.groups.some(g=>g.id===o.scopeId&&g.classIds.includes(id)));
        if(group){unknown=true;notes.add("그룹·선택 과목은 학급 전체 차시로 환산하지 않습니다.");continue;}
        if(lesson.blockedBy.some(b=>uncertain.test(b))||!lesson.teacherId){unknown=true;continue;}
        if(!lesson.blockedBy.length)periods.add(lesson.period);
      }
      // Count per class/period, never sum across classes or treat missing
      // reference data as a confirmed absence.
      cls.available+=periods.size;totals[i].available+=periods.size;
      if(unknown){cls.unknownDays++;totals[i].unknownDays++;}
    }
  }
  if(totals.some(t=>t.unknownDays))notes.add("확정 자료 누락·미배정·충돌·그룹 수업은 확인 필요로 표시합니다. 표시된 차시는 확인 가능한 범위입니다.");
  return {weeks:[...weeks.values()],totals,issue:weeks.size?null:"해당 기간에 확인 가능한 수업일이 없습니다.",notes:[...notes]};
}

export function availabilityRange(counts:AvailableCount[]):string {
  if(!counts.length)return "확인 필요";
  const values=counts.map(c=>c.available);
  const min=Math.min(...values),max=Math.max(...values);
  return (min===max?String(min):min+"~"+max)+"차시"+(counts.some(c=>c.unknownDays)?" · 일부 확인 필요":"");
}
