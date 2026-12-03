import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { annualSchema } from "../../src/lib/academic";
import { analyzeDailyCase, dailyCaseOptions, type DailyCaseInput } from "../../src/lib/daily-operations-cases";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";

const date = "2027-03-02";
const absence = (teacherIds: string[]): DailyCaseInput => ({ kind: "absence", reason: "출장", teacherIds, from: date, to: date, periods: [2] });

describe("daily operations cases", () => {
  it("extracts exact periods for multiple teachers and handles full days across dates", () => {
    const c = operationsPreviewContext();
    const doc = c.operations!.publication!.document as TimetableDocument;
    const teachers = [...new Set(doc.weekly.filter(slot => slot.weekday === 2 && slot.period === 2).map(slot => slot.teacherId))].slice(0,2);
    const found = analyzeDailyCase(c, absence(teachers));
    expect(found.affected).toHaveLength(2);
    expect(found.affected.every(x => x.lesson.period === 2 && x.status === "조정 대상")).toBe(true);
    const sick = analyzeDailyCase(c, { kind: "absence", reason: "병가", teacherIds: teachers, from: date, to: "2027-03-03", periods: [] });
    expect(sick.affected).toHaveLength(16);
    expect(sick.classes).toBe(8);
  });

  it("reports existing cover separately rather than recommending that covered lesson again", () => {
    const c = operationsPreviewContext();
    const doc = c.operations!.publication!.document as TimetableDocument;
    const source = doc.weekly.find(slot => slot.weekday === 2 && slot.period === 2)!;
    const cover = doc.teachers.find(t => !doc.weekly.some(slot => slot.teacherId === t.id))!;
    doc.overrides.push({ id: "covered-lesson", date, scope: source.scope, scopeId: source.scopeId, period: source.period, action: "replace", subjectId: source.subjectId, teacherId: cover.id, room: "" });
    expect(analyzeDailyCase(c, absence([source.teacherId])).affected.map(item => item.status)).toEqual(["기존 변경"]);
    expect(analyzeDailyCase(c, absence([cover.id])).affected.map(item => item.status)).toEqual(["조정 대상"]);
    expect(doc.overrides).toHaveLength(1);
  });

  it("lists only explicitly linked event lessons in that grade and period", () => {
    const c = operationsPreviewContext();
    const plan = annualSchema.parse(c.annual!.document);
    plan.allocations.push({ id: "synthetic-allocation", eventId: "synthetic-event", date, start: 1, end: 1, areas: { "1": "진로" }, title: "1학년 체험학습", department: "" });
    c.annual = { ...c.annual!, document: plan };
    expect(dailyCaseOptions(c, date, date).events.get("synthetic-event")).toBe("1학년 체험학습");
    const impacts = analyzeDailyCase(c, { kind: "event", from: date, to: date, eventId: "synthetic-event" });
    expect(impacts.affected).toHaveLength(3);
    expect(impacts.affected.every(x => x.lesson.period === 1 && x.status === "운영 제외")).toBe(true);
    expect(() => analyzeDailyCase(c, { kind: "event", from: date, to: date, eventId: "not-linked" })).toThrow("공개 학사일정");
  });

  it("rejects invalid periods and reports missing evidence instead of assuming free time", () => {
    const c = operationsPreviewContext();
    const teacherId = (c.operations!.publication!.document as TimetableDocument).teachers[0].id;
    expect(() => analyzeDailyCase(c, { ...absence([teacherId]), to: "2027-04-05" })).toThrow("1~31일");
    expect(() => analyzeDailyCase(c, { kind:"absence", from:date, to:date, teacherIds:[teacherId], periods:[13], reason:"출장" })).toThrow();
    c.annual = null;
    expect(analyzeDailyCase(c, absence([teacherId]))).toMatchObject({ affected: [], missing: [{ date, reason: "공개 학사일정 없음" }] });
  });
});
