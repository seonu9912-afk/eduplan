import {z} from "zod";
import {lessonStaffFields, type TimetableDocument} from "./timetable-bridge";
type Allocation=NonNullable<TimetableDocument["timetableConfig"]>["lessons"][number];
const header=["배당 ID","대상 유형","대상 ID","교과 ID","주 담당 ID","주당 시수","연속 교시","공간 ID","동시수업","고정 요일","고정 교시","참여 정책"];
const staff=z.object(lessonStaffFields);
export async function allocationWorkbook(doc:TimetableDocument) {
  const {Workbook}=await import("exceljs");
  const book=new Workbook(), sheet=book.addWorksheet("수업 배당");
  sheet.addRow(header);
  for(const row of doc.timetableConfig?.lessons??[]) sheet.addRow([row.id,row.scope,row.scopeId,row.subjectId,row.teacherId,row.hours,row.block??1,row.room,row.syncKey??"",row.fixedDay??0,row.fixedPeriod??0,JSON.stringify(staff.parse(row))]);
  sheet.views=[{state:"frozen",ySplit:1}];
  const source=book.addWorksheet("공통 자료");
  source.addRow(["유형","ID","이름"]);
  for(const [kind,rows] of [["class",doc.classes],["group",doc.groups],["subject",doc.subjects],["teacher",doc.teachers]] as const)
    for(const row of rows)source.addRow([kind,row.id,row.label]);
  for(const id of doc.rooms)source.addRow(["room",id,doc.roomLabels?.[id]??id]);
  return book.xlsx.writeBuffer();
}
export async function readAllocationWorkbook(bytes:ArrayBuffer,doc:TimetableDocument) {
  if(bytes.byteLength>4_000_000)throw Error("4MB 이하의 배당 파일을 선택하세요.");
  const {Workbook}=await import("exceljs");
  const book=new Workbook();
  await book.xlsx.load(bytes);
  const sheet=book.getWorksheet("수업 배당");
  if(!sheet||sheet.rowCount>1201||!header.every((h,i)=>sheet.getCell(1,i+1).value===h))throw Error("배당 파일의 시트·머리글·행 수를 확인하세요.");
  const ids=new Set<string>(), incoming:Allocation[]=[];
  sheet.eachRow((r,n)=>{
    if(n===1)return;
    const value=(i:number)=>String(r.getCell(i).value??"").trim();
    const id=value(1),scope=value(2),scopeId=value(3),subjectId=value(4),teacherId=value(5),room=value(8);
    const hours=Number(value(6)),block=Number(value(7)||1),fixedDay=Number(value(10)),fixedPeriod=Number(value(11));
    const policy=staff.parse(JSON.parse(value(12)||"{}"));
    const people=[teacherId,...policy.additionalTeachers?.map(p=>p.teacherId)??[]].filter(Boolean);
    if(!id||ids.has(id)||!(scope==="class"||scope==="group")||!(scope==="class"?doc.classes:doc.groups).some(x=>x.id===scopeId)
      ||!doc.subjects.some(x=>x.id===subjectId)||people.some(person=>!doc.teachers.some(t=>t.id===person))||new Set(people).size!==people.length
      ||(room&&!doc.rooms.includes(room))||!Number.isInteger(hours)||hours<1||hours>30||![1,2,3].includes(block)
      ||!Number.isInteger(fixedDay)||fixedDay<0||fixedDay>5||!Number.isInteger(fixedPeriod)||fixedPeriod<0||fixedPeriod>12||!!fixedDay!==!!fixedPeriod)
      throw Error(`${n}행의 ID, 공통 자료 또는 시수를 확인하세요.`);
    ids.add(id);
    incoming.push({...doc.timetableConfig?.lessons.find(x=>x.id===id),id,scope,scopeId,subjectId,teacherId,room,hours,block,fixedDay,fixedPeriod,syncKey:value(9),...policy});
  });
  if(!incoming.length)throw Error("가져올 배당이 없습니다.");
  return [...(doc.timetableConfig?.lessons??[]).filter(x=>!ids.has(x.id)),...incoming];
}
