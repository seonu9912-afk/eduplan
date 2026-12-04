import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { dailyOperationsGrid, matchesDailyGridRow, relatedDailyLesson } from "../../src/lib/daily-operations-grid";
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
