import {describe,it,expect} from "vitest";
import {emptyUnit,emptyAssessment} from "../../src/lib/teaching";
import {calendarAdjustmentRows,calendarAdjustmentTargets,adjustCalendarUnit} from "../../src/lib/teaching-calendar-adjustment";
import {formatProjectedUnits,type TeachingWeek} from "../../src/lib/teaching-calendar-grid";
const w=(start:string,end:string):TeachingWeek=>({anchor:start,start,end,period:start,month:"9",week:"1",day:"",calendarNotes:[]});
const weeks=[w("2026-09-07","2026-09-11"),w("2026-09-14","2026-09-18"),w("2026-06-01","2026-06-05")];
const terms=[{number:1,start_date:"2026-03-01",end_date:"2026-07-31"},{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}];
describe("calendar adjustment",()=>{
 it("retains authored dates in projection and explicitly adjusts dates only",()=>{
  const u={...emptyUnit(),start:"2026-09-08",end:"2026-09-10",title:"단원",lessons:3,note:"직접 비고"};
  const units=[u];
  expect(calendarAdjustmentRows(weeks,units)[0].state).toBe("changed");
  expect(formatProjectedUnits(weeks,units)[0]).toEqual(u);
  const next=adjustCalendarUnit(weeks,units,u.id,weeks[0].anchor,terms,[],2);
  expect(next[0]).toMatchObject({id:u.id,start:weeks[0].start,end:weeks[0].end,title:u.title,lessons:3,note:u.note});
  expect(calendarAdjustmentRows(weeks,next)[0].state).toBe("aligned");
 });
 it("moves a displaced unit only to a free eligible same-term week without touching links",()=>{
  const a=emptyAssessment(),u={...emptyUnit(),start:"2026-09-01",end:"2026-09-04",assessment_links:[{assessment_id:a.id,phase:"실시" as const}]};
  const other={...emptyUnit(),start:weeks[0].start,end:weeks[0].end};
  const units=[u,other],choices=[{semester:2,item:a}];
  expect(calendarAdjustmentRows(weeks,units)[0].state).toBe("displaced");
  expect(calendarAdjustmentTargets(weeks,units,u.id,terms,choices,2).map(w=>w.anchor)).toEqual([weeks[1].anchor]);
  const next=adjustCalendarUnit(weeks,units,u.id,weeks[1].anchor,terms,choices,2);
  expect(next[0].assessment_links).toBe(u.assessment_links);expect(next[1]).toBe(other);
  expect(adjustCalendarUnit(weeks,units,u.id,weeks[2].anchor,terms,choices,2)).toBe(units);
 });
 it("does not move multiweek plans, ambiguous annual terms or unknown links",()=>{
  const u={...emptyUnit(),start:"2026-09-07",end:"2026-09-18"};
  expect(calendarAdjustmentTargets(weeks,[u],u.id,terms,[],2)).toEqual([]);
  const bad={...u,end:"2026-09-11",assessment_links:[{assessment_id:crypto.randomUUID(),phase:"준비" as const}]};
  expect(calendarAdjustmentTargets(weeks,[bad],bad.id,terms,[],2)).toEqual([]);
  expect(calendarAdjustmentTargets(weeks,[{...u,end:"2026-09-11"}],u.id,[],[],0)).toEqual([]);
 });
});
