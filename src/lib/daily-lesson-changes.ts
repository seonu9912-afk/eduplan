import {z} from "zod";
import {lessonParticipants} from "../../legacy/workspace/lib/lesson-domain.js";
import {absentRequiredTeachers,type DailyCaseInput} from "./daily-operations-cases";
import {createLessonResolver,timetableIssues} from "./school-operations";
import {datedLessonFields,lessonStaffFields,type TimetableDocument} from "./timetable-bridge";
import type {Context} from "./models";

export const changeLabels={substitute:"교과 대체",cancel:"결강",makeup:"추가·보강",move:"수업 이동",group:"합반·분반",participants:"참여 교원 변경",calendar:"학급·학년 일정 조정"} as const;
const cellSchema=z.object({
  date:z.iso.date(),period:z.number().int().min(1).max(12),scope:z.enum(["class","group"]),scopeId:z.string().min(1),
  beforeId:z.string().min(1).nullable(),
  replacement:z.object({subjectId:z.string().min(1),teacherId:z.string().min(1),room:z.string().max(70),...lessonStaffFields}).nullable(),
  inheritFrom:z.number().int().min(0).max(119).optional(),
});
export const editSchema=z.object({kind:z.literal("edit"),id:z.uuid(),type:z.enum(Object.keys(changeLabels) as [keyof typeof changeLabels,...(keyof typeof changeLabels)[]]),
  reason:z.string().trim().min(1).max(240),cells:z.array(cellSchema).min(1).max(120)});
export type DailyEdit=z.infer<typeof editSchema>;
export type EditCell=DailyEdit["cells"][number];

export function applyDailyEdit(c:Context,doc:TimetableDocument,edit:DailyEdit,absences:DailyCaseInput[]){
  const resolve=createLessonResolver(c,doc);
  const positions=new Set<string>();
  const sources=edit.cells.map(cell=>{
    const {scope,scopeId,period,date}=cell;
    const key=JSON.stringify([date,scope,scopeId,period]);
    if(positions.has(key))throw Error("조정 안에서 같은 칸을 두 번 지정했습니다.");
    positions.add(key);
    if(!(scope==="class"?doc.classes:doc.groups).some(row=>row.id===scopeId))throw Error("수업 대상을 확인하세요.");
    if(doc.overrides.some(row=>row.date===date&&row.scope===scope&&row.scopeId===scopeId&&row.period===period))throw Error("이미 변경된 칸입니다. 연결 작업과 이력을 확인하세요.");
    const rows=resolve(date).filter(row=>row.scope===scope&&row.scopeId===scopeId&&row.period===period);
    if(rows.length>1 || (rows[0]?.id??null)!==cell.beforeId || !cell.beforeId&&!cell.replacement)throw Error("변경 전 수업이 일치하지 않습니다.");
    return doc.weekly.find(row=>row.id===cell.beforeId);
  });
  const added=edit.cells.filter(cell=>cell.replacement), removed=edit.cells.filter(cell=>!cell.replacement);
  if(edit.type==="move"){
    const dest=added[0],source=removed[0],i=edit.cells.indexOf(source);
    if(added.length!==1 || removed.length!==1 || dest.beforeId || dest.inheritFrom!==i || dest.scope!==source.scope ||
       dest.scopeId!==source.scopeId || dest.replacement?.subjectId!==sources[i]?.subjectId || dest.replacement?.teacherId!==sources[i]?.teacherId)
      throw Error("수업 이동은 원본 취소와 같은 대상의 빈 교시 배정을 함께 지정하세요.");
  }
  if(edit.type==="cancel"&&added.length || edit.type==="makeup"&&edit.cells.some(cell=>cell.beforeId||!cell.replacement) ||
    ["substitute","participants"].includes(edit.type)&&edit.cells.some(cell=>!cell.beforeId||!cell.replacement) ||
    edit.type==="group"&&!edit.cells.some(cell=>cell.scope==="group") ||
    edit.type==="participants"&&edit.cells.some((cell,i)=>cell.replacement?.subjectId!==sources[i]?.subjectId))
    throw Error("변경 종류에 맞는 원본과 배정 내용을 선택하세요.");
  const changes=edit.cells.map((cell,i)=>{
    const {date,scope,scopeId,period,replacement}=cell;
    const from=cell.inheritFrom===undefined?sources[i]:sources[cell.inheritFrom];
    if(cell.inheritFrom!==undefined && !from)throw Error("이동할 원본 수업을 확인하세요.");
    if((from?.syncKey || (from?.blockLength??1)>1) && (!replacement||cell.inheritFrom!==undefined))
      throw Error("연속·동시 수업 묶음의 일부를 옮기거나 취소할 수 없습니다.");
    const id=edit.id+":"+i;
    const base={id,date,scope,scopeId,period,dailyChangeId:edit.id,note:changeLabels[edit.type]+" · "+edit.reason};
    if(!replacement)return {...base,action:"cancel"};
    const target={...datedLessonFields(from),...replacement,unitId:from?.unitId??from?.id??id};
    const participants=lessonParticipants(target);
    if(!doc.subjects.some(row=>row.id===target.subjectId) || (target.room&&!doc.rooms.includes(target.room)) ||
       participants.some(p=>!doc.teachers.some(row=>row.id===p.teacherId)) || new Set(participants.map(p=>p.teacherId)).size!==participants.length)
      throw Error("수업의 교과·교원·공간을 확인하세요.");
    if(absentRequiredTeachers(absences,target,date,period).length)throw Error("변경 후 수업이 등록된 부재와 겹칩니다.");
    return {...base,...target,action:"replace"};
  });
  const next={...doc,overrides:[...doc.overrides,...changes]};
  const oldIssues=new Set(timetableIssues(doc));
  const issue=timetableIssues(next).find(problem=>!oldIssues.has(problem));
  if(issue)throw Error(issue);
  const after=createLessonResolver(c,next);
  for(const row of changes.filter(change=>change.action==="replace")){
    const revised=after(row.date).find(lesson=>lesson.id===row.id);
    if(!revised || revised.blockedBy.length)throw Error(revised?.blockedBy.join(" · ")||"수업의 운영 날짜를 확인하세요.");
  }
  return next;
}
