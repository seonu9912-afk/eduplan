import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { dailyOperationsGrid, compactDailyClasses, dailySheetVisible, matchesDailyGridRow, relatedDailyLesson } from "../../src/lib/daily-operations-grid";
import {exclusionCases,excludedAssignments,excludedSlotKey,compactDailySubject} from "../../src/lib/daily-sheet-exclusions";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";

const date = "2027-03-02";
describe("daily operations grid", () => {
  it("indexes one official lesson under its teacher and class and shows basic hours", () => {
    const context = operationsPreviewContext();
    const teacherView = dailyOperationsGrid(context, date, "teacher");
    const teacher = teacherView.rows.find(row => row.label === "김국어")!;
    const lesson = teacher.slots.flatMap(slot => slot.lessons).find(item => item.date === date)!;
    expect(teacherView.days).toHaveLength(5);
    expect(teacher.hours).toBe(16);
    expect(lesson.subject).toBe("국어");
    expect(matchesDailyGridRow(teacher, "김국어 국어")).toBe(true);
    expect(matchesDailyGridRow(teacher, "존재하지 않는 교원")).toBe(false);
    const classView = dailyOperationsGrid(context, date, "class");
    const classRow = classView.rows.find(row => row.id === lesson.classIds[0])!;
    const same = classRow.slots.flatMap(slot => slot.lessons).find(item => item.key === lesson.key)!;
    expect(same.teacher).toBe("김국어");
    expect(relatedDailyLesson(same, lesson)).toBe(true);
    expect(dailyOperationsGrid(context, "2027-03-06", "date").days[0]).toMatchObject({ date: "2027-03-06", teaching: false });
  });

  it("shows a confirmed override without changing the original timetable", () => {
    const context = operationsPreviewContext();
    const doc = context.operations!.publication!.document as TimetableDocument;
    const source = doc.weekly.find(l => l.weekday === 2)!;
    const replacement = doc.teachers.find(t => !doc.weekly.some(l => l.teacherId === t.id))!;
    doc.overrides.push({ id: "daily-ops-cover", date, scope: source.scope, scopeId: source.scopeId, period: source.period, action: "replace", subjectId: source.subjectId, teacherId: replacement.id, room: "" });
    const grid = dailyOperationsGrid(context, date, "date");
    const prospective = grid.rows.find(row => row.id === replacement.id)!;
    expect(prospective.slots.flatMap(slot => slot.lessons)).toEqual([expect.objectContaining({ teacherId: replacement.id, badges: ["보결"] })]);
    expect(prospective.hours).toBe(0);
    const active=dailyOperationsGrid(context,date,"date",1,true);
    const activeLessons=active.rows.flatMap(row=>row.slots.flatMap(slot=>slot.lessons));
    expect(activeLessons.every(l=>!l.badges?.includes("미실시"))).toBe(true);
    expect(activeLessons.some(l=>l.id==="daily-ops-cover"&&l.changed&&l.badges?.includes("보결"))).toBe(true);
    expect(active.rows.find(row=>row.id===source.teacherId)?.slots.find(slot=>slot.period===source.period)?.lessons.some(l=>l.id===source.id)).toBe(false);
    expect(doc.weekly.find(l => l.id === source.id)?.teacherId).toBe(source.teacherId);
  });

  it("distinguishes a missing calendar from an operational day", () => {
    const context = operationsPreviewContext();
    context.annual = null;
    const { days, rows } = dailyOperationsGrid(context, date, "date");
    expect(days[0]).toMatchObject({ reference: true });
    expect(rows.flatMap(row => row.slots).flatMap(slot => slot.lessons).length).toBeGreaterThan(0);
  });
});

it("uses each week's effective timetable when extending to three weeks",()=>{
  const c=operationsPreviewContext();
  const sheet=dailyOperationsGrid(c,"2027-03-04","class",3);
  expect(sheet.days).toHaveLength(15);
  expect(new Set(sheet.days.map(d=>d.date)).size).toBe(15);
  const doc=c.operations!.publication!.document as {rooms:string[]};
  expect(dailyOperationsGrid(c,"2027-03-04","room").rows.map(r=>r.id)).toEqual(doc.rooms);
});

it("hides non-operated originals without hiding active changes or unresolved conflicts",()=>{
  const base=dailyOperationsGrid(operationsPreviewContext(),date,"date").rows.flatMap(row=>row.slots.flatMap(slot=>slot.lessons))[0];
  expect(base).toBeDefined();
  expect(dailySheetVisible({...base,id:"original:"+base.id,badges:["미실시"]})).toBe(false);
  expect(dailySheetVisible({...base,badges:["미실시"]})).toBe(false);
  expect(dailySheetVisible({...base,badges:["확인 필요"]})).toBe(true);
  expect(dailySheetVisible({...base,changed:true,badges:["변경"]})).toBe(true);
  expect(dailySheetVisible({...base,changed:true,badges:["보결"]})).toBe(true);
});

it("uses compact class labels only on the active working sheet and preserves the full label",()=>{
  const context=operationsPreviewContext();
  const active=dailyOperationsGrid(context,date,"date",1,true);
  const row=active.rows.find(r=>r.slots.some(s=>s.lessons.some(l=>l.classIds.length===1)))!;
  const lesson=row.slots.flatMap(s=>s.lessons).find(l=>l.classIds.length===1)!;
  const cls=context.classes.find(c=>c.id===lesson.classIds[0])!;
  expect(lesson.compactClasses).toBe(`${cls.grade}-${cls.class_number}`);
  expect(matchesDailyGridRow(row,lesson.compactClasses!)).toBe(true);
  const labels=new Map([["a","1-1"],["b","1-2"]]);
  expect(compactDailyClasses({classIds:["a","b"],classes:"1학년 1반, 1학년 2반"},labels)).toBe("1-1, 1-2");
  expect(compactDailyClasses({classIds:["a","unknown"],classes:"전체"},labels)).toBe("전체");
});

it("collects excluded occupied lessons while retaining empty cells as constraints",()=>{
  const context=operationsPreviewContext();
  const grid=dailyOperationsGrid(context,date,"teacher",1,true);
  const row=grid.rows.find(r=>r.slots.some(s=>s.date===date&&s.lessons.some(l=>!l.blocked)))!;
  const occupied=row.slots.find(s=>s.date===date&&s.lessons.some(l=>!l.blocked))!;
  const empty=row.slots.find(s=>s.date===date&&s.available&&!s.lessons.length);
  const slots=[{teacherId:row.id,date,period:occupied.period},...(empty?[{teacherId:row.id,date,period:empty.period}]:[])];
  const result=excludedAssignments(context,slots);
  expect(result.lessons.length).toBeGreaterThan(0);
  expect(result.occupied.has(excludedSlotKey(slots[0]))).toBe(true);
  expect(exclusionCases(slots)).toEqual([expect.objectContaining({teacherIds:[row.id],periods:slots.map(s=>s.period).sort((a,b)=>a-b)})]);
  if(empty)expect(result.occupied.has(excludedSlotKey(slots[1]))).toBe(false);
  expect(compactDailySubject("자율·자치활동")).toBe("자율");
  expect(compactDailySubject("동아리활동")).toBe("동아리");
  expect(compactDailySubject("기술·가정")).toBe("기술·가정");
});
