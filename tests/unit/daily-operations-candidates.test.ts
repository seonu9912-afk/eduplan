import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import { dailyCandidates, proposeDatedCover } from "../../src/lib/daily-operations-candidates";
import { createLessonResolver, publishedTimetable } from "../../src/lib/school-operations";
import type { TimetableDocument } from "../../src/lib/timetable-bridge";

const date = "2027-03-02";
const now = new Date("2027-03-01T08:00:00+09:00");

describe("daily operations candidates", () => {
  it("excludes absent and occupied teachers but proposes an available cover without persisting", () => {
    const c = operationsPreviewContext();
    const doc = publishedTimetable(c)!;
    const rows = createLessonResolver(c, doc)(date);
    const source = rows.find(row => row.period === 2 && !row.blockedBy.length)!;
    const absent = doc.teachers.find(t => !doc.weekly.some(slot => slot.teacherId === t.id))!;
    const occupied = rows.find(row => row.period === 2 && row.teacherId !== source.teacherId)!;
    const result = dailyCandidates(c, source, [{kind:"absence", reason:"출장", teacherIds:[source.teacherId, absent.id],from:date,to:date,periods:[2]}], now);
    expect(result.covers).not.toContainEqual({teacherId:absent.id,label:absent.label});
    expect(result.blockedCovers).toContainEqual({ label: absent.label, reason:"등록된 부재" });
    expect(result.blockedCovers.find(item => item.label === doc.teachers.find(t => t.id === occupied.teacherId)!.label)?.reason).toMatch(/같은 교시/);
    expect(result.covers.length).toBeGreaterThan(0);
    const next = proposeDatedCover(c, doc, source, result.covers[0].teacherId);
    expect(next.overrides).toHaveLength(1);
    expect(next.weekly).toEqual(doc.weekly);
    expect(doc.overrides).toHaveLength(0);
  });

  it("accepts a compatible same-class, two-way swap and excludes one that crosses an absence", () => {
    const c = operationsPreviewContext();
    const doc = c.operations!.publication!.document as TimetableDocument;
    const sourceSlot = doc.weekly.find(slot => slot.weekday === 2 && slot.period === 1)!;
    const other = doc.weekly.find(slot => slot.weekday === 3 && slot.scopeId === sourceSlot.scopeId)!;
    const available = doc.teachers.find(t => !doc.weekly.some(slot => slot.teacherId === t.id))!;
    other.teacherId = available.id;
    other.period = 5;
    const source = createLessonResolver(c, publishedTimetable(c)!)(date).find(row => row.id === sourceSlot.id)!;
    expect(dailyCandidates(c, source, [], now).swaps.map(x => x.target.id)).toContain(other.id);
    const allDay = dailyCandidates(c, source, [{kind:"absence",reason:"출장",teacherIds:[source.teacherId],from:date,to:date,periods:[]}], now);
    expect(allDay.swaps.every(({target})=>target.date!==date)).toBe(true);
    expect(allDay.swaps.map(x=>x.target.id)).toContain(other.id);
    const acrossDays = dailyCandidates(c, source, [{kind:"absence",reason:"출장",teacherIds:[source.teacherId],from:date,to:"2027-03-03",periods:[]}], now);
    expect(acrossDays.swaps.every(({target})=>target.date>"2027-03-03")).toBe(true);
    const partial = dailyCandidates(c, source, [{kind:"absence",reason:"출장",teacherIds:[source.teacherId],from:date,to:"2027-03-03",periods:[1]}], now);
    expect(partial.swaps.every(({target})=>target.date>"2027-03-03" || target.period!==1)).toBe(true);
    expect(partial.swaps.map(x=>x.target.id)).toContain(other.id);

    const absent = dailyCandidates(c, source, [{kind:"absence",reason:"출장",teacherIds:[available.id],from:date,to:date,periods:[]}], now);
    expect(absent.swaps.map(x => x.target.id)).not.toContain(other.id);
    expect(absent.blockedSwaps).toContainEqual(expect.objectContaining({reason:"교환 후 등록된 부재와 겹침"}));
    expect(dailyCandidates(c, source, [], new Date("2027-03-12")).warning).toMatch(/이미 시작한/);
  });
});
