import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { planDailyAlternatives, planDailyBatch } from "../../src/lib/daily-operations-batch";
import type { DailyCaseInput } from "../../src/lib/daily-operations-cases";
import { projectDailyDraft } from "../../src/lib/daily-operations-drafts";
import { createLessonResolver, publishedTimetable } from "../../src/lib/school-operations";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";

const date="2027-03-02", now=new Date("2027-03-01T09:00:00+09:00");
describe("daily operations batch analysis", () => {
  it("mixes swap and cover for simultaneous absences without double booking a replacement", () => {
    const c=operationsPreviewContext();
    const doc=c.operations!.publication!.document as TimetableDocument;
    const samePeriod=doc.weekly.filter(slot=>slot.weekday===2 && slot.period===2);
    const [one,two]=samePeriod;
    const swap=doc.weekly.find(slot=>slot.weekday===3 && slot.scopeId===one.scopeId)!;
    const free=doc.teachers.filter(t=>!doc.weekly.some(slot=>slot.teacherId===t.id));
    swap.teacherId=free[0].id;
    swap.period=5;
    const work:DailyCaseInput={kind:"absence",reason:"출장",from:date,to:date,teacherIds:[one.teacherId,two.teacherId],periods:[2]};
    const extra:DailyCaseInput={kind:"absence",reason:"연가",from:date,to:date,teacherIds:[free[1].id],periods:[2]};
    const result=planDailyBatch(c,work,[extra],now);
    expect(result).toMatchObject({total:2,solved:2,swaps:1,covers:1,unresolved:[]});
    const outcome=projectDailyDraft(c,result.draft!);
    const projected=createLessonResolver(outcome.context,publishedTimetable(outcome.context)!)(date).filter(row=>row.period===2&&!row.blockedBy.length);
    expect(new Set(projected.map(row=>row.teacherId)).size).toBe(projected.length);
    expect(projected.some(row=>[one.teacherId,two.teacherId,free[1].id].includes(row.teacherId))).toBe(false);
    expect(doc.overrides).toHaveLength(0);
  });

  it("labels unsolved cases when no registered teacher can take the lesson", () => {
    const c=operationsPreviewContext(), docs=publishedTimetable(c)!;
    const teacher=docs.weekly.find(slot=>slot.weekday===2&&slot.period===2)!.teacherId;
    const work:DailyCaseInput={kind:"absence",reason:"출장",from:date,to:date,teacherIds:[teacher],periods:[2]};
    const all:DailyCaseInput={...work,teacherIds:docs.teachers.map(t=>t.id)};
    const result=planDailyBatch(c,work,[all],now);
    expect(result).toMatchObject({solved:0,draft:null,total:1});
    expect(result.unresolved[0].reason).toMatch(/후보가 없어요/);
  });

  it("offers distinct goal-based alternatives, ranks the school preference first, and deduplicates identical plans", () => {
    const context=operationsPreviewContext();
    const doc=context.operations!.publication!.document as TimetableDocument;
    const source=doc.weekly.find(slot=>slot.weekday===2&&slot.period===2)!;
    const swap=doc.weekly.find(slot=>slot.weekday===3&&slot.scopeId===source.scopeId)!;
    const spare=doc.teachers.find(t=>!doc.weekly.some(slot=>slot.teacherId===t.id))!;
    swap.teacherId=spare.id; swap.period=5;
    const work:DailyCaseInput={kind:"absence",from:date,to:date,teacherIds:[source.teacherId],periods:[2],reason:"출장"};
    const comparison=planDailyAlternatives(context,work,[],"minimal",now);
    expect(comparison.options[0].goals).toContain("minimal");
    expect(comparison.options[0].result).toMatchObject({covers:1,swaps:0,solved:1});
    const preserve=comparison.options.find(option=>option.goals.includes("preserve"))!;
    expect(preserve.result).toMatchObject({covers:0,swaps:1,solved:1});
    expect(preserve.metrics).toMatchObject({changes:2,teachers:2,classes:1,crossDate:1,plannedSubjectDifference:0});
    expect(comparison.options.flatMap(entry=>entry.goals)).toHaveLength(4);
    expect(comparison.options.length).toBeLessThan(4);
    expect(comparison.options.every(entry=>entry.result.attempts<=50)).toBe(true);
  });
});

it("counts every affected participant and preserves a non-occupying support role in a cover", () => {
  const c=operationsPreviewContext();
  const doc=c.operations!.publication!.document as TimetableDocument;
  const source=doc.weekly.find(slot=>slot.weekday===2&&slot.period===2)!;
  const helper=doc.teachers.find(t=>!doc.weekly.some(slot=>slot.teacherId===t.id))!;
  source.additionalTeachers=[{teacherId:helper.id,role:"support",occupies:false,credit:.5,absence:"replace"}];
  const work:DailyCaseInput={kind:"absence",from:date,to:date,teacherIds:[helper.id],periods:[2],reason:"출장"};
  const comparison=planDailyAlternatives(c,work,[],"minimal",now);
  const option=comparison.options.find(entry=>entry.goals.includes("minimal"))!;
  expect(option.result).toMatchObject({total:1,solved:1,covers:1});
  expect(option.metrics).toMatchObject({teachers:3,peakCover:1,peakDay:0});
  const step=option.result.draft!.steps[0];
  expect(step).toMatchObject({kind:"cover",replacesTeacherId:helper.id});
  const outcome=projectDailyDraft(c,option.result.draft!);
  expect(outcome.days[0].overrides[0]).toMatchObject({
    teacherId:source.teacherId,
    additionalTeachers:[{role:"support",occupies:false,credit:.5,absence:"replace"}],
  });
});
