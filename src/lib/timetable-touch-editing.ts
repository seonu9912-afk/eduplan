import type { Context } from "./models";
import { datedLessonFields, type TimetableDocument } from "./timetable-bridge";
import { createLessonResolver, timetableIssues } from "./school-operations";
export function assertNoLinkedSwap(doc: TimetableDocument, scope: "class"|"group", scopeId: string, date: string, period: number) {
  if (doc.overrides.some(o=>o.scope===scope&&o.scopeId===scopeId&&o.date===date&&o.period===period&&typeof o.swapId==="string"&&o.swapId)) throw Error("연결된 수업 교환을 먼저 해제한 후 다시 변경하세요.");
}
export function linkedOverrideEntries(doc: TimetableDocument, entry: TimetableDocument["overrides"][number]) {
  return typeof entry.swapId==="string"&&entry.swapId ? doc.overrides.filter(o=>o.swapId===entry.swapId) : [entry];
}
/** A UI-independent, atomic proposal; final persistence uses the existing timetable CAS writer. */
export function proposeDatedSwap(
  c: Context,
  doc: TimetableDocument,
  classId: string,
  firstDate: string,
  firstPeriod: number,
  secondDate: string,
  secondPeriod: number,
): TimetableDocument {
  return proposeDatedRotation(c,doc,classId,[{date:firstDate,period:firstPeriod},{date:secondDate,period:secondPeriod}]);
}

type Coordinate = {date:string;period:number;id?:string};
export function proposeDatedRotation(c:Context,doc:TimetableDocument,classId:string,positions:Coordinate[]):TimetableDocument {
  if (![2,3].includes(positions.length) || new Set(positions.map(p=>JSON.stringify([p.date,p.period]))).size!==positions.length)
    throw Error("서로 다른 두 수업 또는 세 수업을 선택하세요.");
  for (const {date,period} of positions){
    assertNoLinkedSwap(doc,"class",classId,date,period);
    if(doc.overrides.some(row=>row.scope==="class" && row.scopeId===classId && row.date===date && row.period===period))
      throw Error("이미 변경된 수업은 기존 변경을 먼저 해제한 후 교환하세요.");
  }
  const resolve=createLessonResolver(c,doc);
  const lessons=positions.map(({date,period,id})=>{
    const lessons=resolve(date).filter(row=>row.period===period && row.classIds.includes(classId) && !row.blockedBy.length);
    if (lessons.length!==1 || (id && lessons[0].id!==id)) throw Error("수업의 운영일·학사일정·시각과 충돌을 확인하세요.");
    const raw=doc.weekly.find(row=>row.id===lessons[0].id);
    if (!raw || raw.scope!=="class" || raw.scopeId!==classId) throw Error("합반·분반 수업은 전체 시간표에서 조정해 주세요.");
    if ((raw.blockLength??1)>1 || raw.syncKey) throw Error("연속·동시 수업은 묶음 전체의 운영 조건을 확인하세요.");
    return raw;
  });
  const swapId=crypto.randomUUID();
  const changes=lessons.map((raw,i)=>{
    const origin=positions[i], destination=positions[(i+1)%positions.length];
    return {...datedLessonFields(raw),id:crypto.randomUUID(),scope:"class" as const,scopeId:classId,
      date:destination.date,period:destination.period,subjectId:raw.subjectId,teacherId:raw.teacherId,room:raw.room,
      action:"replace",note:positions.length===3?"연쇄 교환":"수업 교환",swapId,
      ...(positions.length===3 && {cycleSize:3,fromDate:origin.date,fromPeriod:origin.period,fromLessonId:raw.id})};
  });
  const next={...doc,overrides:[...doc.overrides,...changes]};
  const known=new Set(timetableIssues(doc));
  const problems=timetableIssues(next).filter(issue=>!known.has(issue));
  if(problems.length) throw Error(problems.join(" · "));
  const result=createLessonResolver(c,next);
  for(const change of changes){
    const moved=result(change.date).find(row=>row.id===change.id);
    if(!moved || moved.blockedBy.length)throw Error(moved?.blockedBy.join(" · ") || "교환 후 수업을 확인할 수 없습니다.");
  }
  return next;
}
