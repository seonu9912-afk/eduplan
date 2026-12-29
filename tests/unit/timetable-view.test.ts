import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { timetableAt, timetableModeForWeek, timetableWeek, visibleTimetableCell, readerTimetableEntries, lessonBadgeLabel, type TimetableCell } from "../../src/lib/timetable-view";
import { defaultAnnual } from "../../src/lib/academic";
import type { SchoolPlanPublication } from "../../src/lib/school-publications";

describe("published timetable sheet", () => {
  it("shows known assignments in basic mode when the calendar has a draft but no release", () => {
    const c = operationsPreviewContext();
    const date = "2027-03-04";
    c.schoolPublications = [];
    c.operations!.effectiveTimetables = [{ starts_on: "2027-03-01", id: "spring", document: c.operations!.publication!.document }];
    const mode = timetableModeForWeek(c, date);
    expect(mode).toBe("basic");
    expect(timetableWeek(c, date, mode).weekdays.some((day) => day.cells.length > 0)).toBe(true);
    expect(timetableWeek(c, date, "weekly").weekdays.every((day) => day.cells.length === 0)).toBe(true);
  });

  it("shows only effective releases and uses the school's own period count", () => {
    const c = operationsPreviewContext();
    const document = c.operations!.publication!.document as Record<string, unknown>;
    c.operations!.effectiveTimetables = [{
      starts_on: "2027-03-02", id: "spring", document, published_at: "2027-03-01T00:00:00Z",
    }, {
      starts_on: "2027-05-03", id: "revision", document: { ...document, weekly: [] },
    }];
    expect(timetableAt(c, "2027-03-01").document).toBeNull();
    expect(timetableAt(c, "2027-04-30").endsOn).toBe("2027-05-02");
    expect(timetableWeek(c, "2027-03-04", "basic").weekdays.some((day) => day.cells.length > 0)).toBe(true);
    expect(timetableWeek(c, "2027-05-03", "basic").weekdays.every((day) => day.cells.length === 0)).toBe(true);
  });

  it("uses the published calendar even when an editor has saved a closure draft", () => {
    const c = operationsPreviewContext();
    const document = c.operations!.publication!.document;
    c.operations!.effectiveTimetables = [{ starts_on: "2027-03-01", id: "spring", document }];
    const plan = defaultAnnual(c.grades);
    const stored = { ...plan, holidays: { "2027-03-02": "미공개 휴업" } };
    c.annual = { ...c.annual!, document: stored };
    c.schoolPublications = [{
      id: "calendar-version",
      workspace_id: c.workspace.id,
      academic_year_id: c.year!.id,
      domain: "calendar",
      source_version: 1,
      starts_on: "2027-03-01",
      published_at: "2027-03-01T00:00:00Z",
      published_by: c.userId,
      change_note: "",
      payload: { document: plan, semesters: c.semesters, classes: c.classes, events: [] },
    }] as SchoolPlanPublication[];
    expect(timetableModeForWeek(c, "2027-03-02")).toBe("weekly");
    const tue = timetableWeek(c, "2027-03-02", "weekly").weekdays[1];
    expect(tue.notice).not.toContain("미공개 휴업");
    expect(tue.cells.length).toBeGreaterThan(0);
  });
});

describe("independent timetable reference", () => {
  it("shows published weekday assignments without making them operational lessons", () => {
    const c = operationsPreviewContext();
    c.schoolPublications = [];
    c.operations!.effectiveTimetables = [{ starts_on: "2027-03-01", id: "spring", document: c.operations!.publication!.document }];
    const date = "2027-03-04";
    const basic = timetableWeek(c, date, "basic");
    const reference = timetableWeek(c, date, "weekly", true, true);
    expect(reference.weekdays.every(day => day.referenceOnly)).toBe(true);
    expect(reference.weekdays.map(day => day.cells)).toEqual(basic.weekdays.map(day => day.cells));
    expect(reference.weekdays.every(day => day.cells.every(cell => !cell.start && !cell.end && !cell.badges?.length))).toBe(true);
    expect(timetableWeek(c, date, "weekly").weekdays.every(day => day.cells.length === 0)).toBe(true);
  });
  it("does not show unpublished timetable dates or substitute for a published closure", () => {
    const c = operationsPreviewContext();
    c.operations!.effectiveTimetables = [{ starts_on: "2027-03-02", id: "spring", document: c.operations!.publication!.document }];
    const plan = defaultAnnual(c.grades);
    plan.holidays["2027-03-04"] = "학교 휴업";
    c.schoolPublications = [{
      id: "calendar", workspace_id: c.workspace.id, academic_year_id: c.year!.id, domain: "calendar",
      source_version: 1, starts_on: "2027-03-03", published_at: "2027-03-03T00:00:00Z",
      published_by: c.userId, change_note: "", payload: { document: plan, semesters: c.semesters, classes: c.classes, events: [] },
    }] as SchoolPlanPublication[];
    const week = timetableWeek(c, "2027-03-04", "weekly", true, true).weekdays;
    expect(week[0]).toMatchObject({ referenceOnly: false, cells: [] });
    expect(week[1].referenceOnly).toBe(true);
    expect(week[1].cells.length).toBeGreaterThan(0);
    expect(week[2].referenceOnly).toBe(false);
    expect(week[3]).toMatchObject({ referenceOnly: false, teaching: false, notice: "학교 휴업" });
  });
});

describe("official timetable cancellation display",()=>{
 it("keeps known weekday lessons for a published in-term closure but not ordinary free periods",()=>{
  const c=operationsPreviewContext();
  const original=timetableWeek(c,"2027-03-02","basic").weekdays[1].cells;
  expect(original.length).toBeGreaterThan(0);
  const plan=defaultAnnual(c.grades);
  plan.holidays["2027-03-02"]="학교 휴업";
  c.schoolPublications=[{id:"closed",workspace_id:c.workspace.id,academic_year_id:c.year!.id,domain:"calendar",source_version:1,starts_on:"2027-03-01",published_at:"2027-03-01T00:00:00Z",published_by:c.userId,change_note:"",payload:{document:plan,semesters:c.semesters,classes:c.classes,events:[]}}] as SchoolPlanPublication[];
  const tue=timetableWeek(c,"2027-03-02","weekly",true).weekdays[1];
  expect(tue.teaching).toBe(false);
  expect(tue.cells.map(cell=>cell.id)).toEqual(original.map(cell=>cell.id));
  expect(tue.cells.every(cell=>cell.badges?.includes("미실시"))).toBe(true);
 });
});

it("filters only confirmed cancellations in the class timetable and retains warnings",()=>{
 const lesson:TimetableCell={id:"one",period:1,subject:"체육",kind:"subject",teacher:"교사",teacherId:"t",classes:"1-1",classIds:["c"]};
 const cancelled:TimetableCell={...lesson,blocked:"보결 배정",badges:["미실시"]};
 const substitute:TimetableCell={...lesson,id:"two",teacherId:"t2",badges:["보결"]};
 const unresolved:TimetableCell={...lesson,blocked:"충돌",badges:["확인 필요"]};
 expect([cancelled,substitute,unresolved].filter(cell=>visibleTimetableCell(cell,"class"))).toEqual([substitute,unresolved]);
 expect(visibleTimetableCell(cancelled,"teacher")).toBe(true);
 expect(visibleTimetableCell(cancelled,"mine")).toBe(true);
 expect(visibleTimetableCell(lesson,"class")).toBe(true);
});

it("collapses superseded lessons without losing independent cancellations or warnings", () => {
  const base: TimetableCell = {id:"old",period:2,subject:"국어",kind:"subject",teacher:"교사",teacherId:"t",classes:"1-1",classIds:["c"]};
  const old: TimetableCell = {...base,blocked:"수업 취소·교환 또는 보결 변경",badges:["미실시"]};
  const changed: TimetableCell = {...base,id:"new",classes:"3-1",classIds:["d"],changed:true,badges:["변경"]};
  const cancelled: TimetableCell = {...old,id:"event",blocked:"진로 탐색의 날"};
  const warning: TimetableCell = {...old,id:"conflict",blocked:"충돌",badges:["확인 필요"]};
  expect(readerTimetableEntries([old,changed])).toEqual([{cell:changed,history:[old]}]);
  expect(readerTimetableEntries([old])).toEqual([{cell:old,history:[]}]);
  expect(readerTimetableEntries([old,changed,cancelled,warning])).toEqual([{cell:changed,history:[old]},{cell:cancelled,history:[]},{cell:warning,history:[]}]);
  expect(readerTimetableEntries([old,{...changed,period:3}])).toHaveLength(2);
  expect(lessonBadgeLabel("미실시")).toBe("취소");
});
