import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { dailyPublicationCanRestore, dailyPublicationReview } from "../../src/lib/daily-operations-publication";
import { appendDraftStep, startDailyDraft } from "../../src/lib/daily-operations-drafts";
import { createLessonResolver, publishedTimetable } from "../../src/lib/school-operations";

const date="2027-03-02",now=new Date("2027-03-01T09:00:00+09:00");
describe("preflight of a daily operations release", () => {
  it("creates reversible date snapshots and identifies old and new teachers without writing", () => {
    const c=operationsPreviewContext(), doc=publishedTimetable(c)!;
    const existing=createLessonResolver(c,doc)(date).find(row=>row.period===2)!;
    const cover=doc.teachers.find(t=>!doc.weekly.some(slot=>slot.teacherId===t.id))!;
    const base=startDailyDraft(c,date,{kind:"absence",reason:"출장",teacherIds:[existing.teacherId],from:date,to:date,periods:[2]});
    const one=appendDraftStep(base,{kind:"cover",source:existing,teacherId:cover.id});
    const result=dailyPublicationReview(c,one,now);
    expect(result).toMatchObject({changes:1,before:[{date,overrides:[]}],affectedTeachers:[existing.teacherId,cover.id].sort()});
    expect(result.after[0].overrides[0].teacherId).toBe(cover.id);
    expect(dailyPublicationCanRestore(result.after,result.after)).toBe(true);
    expect(dailyPublicationCanRestore(result.before,result.after)).toBe(false);
    expect(publishedTimetable(c)!.overrides).toHaveLength(0);
    expect(()=>dailyPublicationReview(c,one,new Date("2027-03-03T09:00:00+09:00"))).toThrow(/지나간/);
    expect(()=>dailyPublicationReview(c,base,now)).toThrow(/확정할 변경/);
  });
});
