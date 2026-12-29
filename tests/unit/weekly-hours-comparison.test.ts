import {describe,it,expect} from "vitest";
import {emptyUnit} from "../../src/lib/teaching";
import {weeklyHoursComparison,fillWeeklyHours} from "../../src/lib/weekly-hours-comparison";
import type {TeachingWeek} from "../../src/lib/teaching-calendar-grid";
import type {TeachingAvailability} from "../../src/lib/teaching-availability";
const week:TeachingWeek={anchor:"2026-09-07",start:"2026-09-07",end:"2026-09-11",month:"9",week:"1",day:"7~11",period:"9월 1주",calendarNotes:[]};
const avail=(a:number,b:number,unknownDays=0):TeachingAvailability=>({weeks:[{anchor:week.anchor,start:"2026-09-08",end:week.end,counts:[{classId:"a",available:a,unknownDays:0},{classId:"b",available:b,unknownDays}]}],totals:[],issue:null,notes:[]});
const unit=()=>({...emptyUnit(),start:week.start,end:week.end,title:"문학",note:"기존 기록",assessment_links:[{assessment_id:crypto.randomUUID(),phase:"실시" as const}]});
describe("weekly planned and available lesson comparison",()=>{
 it("compares each class separately without writing an average",()=>{
  const u={...unit(),lessons:4};
  const r=weeklyHoursComparison([week],[u],avail(3,5),["a","b"])[0];
  expect(r.common).toBeNull();expect(r.counts.map(c=>c.remaining)).toEqual([-1,1]);expect(r.eligible).toBe(false);
 });
 it("fills only explicitly selected empty cells with complete equal counts, preserving authored content",()=>{
  const u=unit(),units=[u],source=avail(3,3);
  expect(fillWeeklyHours([week],units,source,["a","b"],[])).toBe(units);
  expect(fillWeeklyHours([week],units,source,["a","b"],[week.anchor])[0]).toEqual({...u,lessons:3});
  const zero=[{...u,lessons:0}];expect(fillWeeklyHours([week],zero,source,["a","b"],[week.anchor])).toBe(zero);
  expect(fillWeeklyHours([week],[],avail(0,0),["a","b"],[week.anchor])[0]).toMatchObject({start:week.start,lessons:0,title:""});
 });
 it("does not fill from incomplete or mismatched data",()=>{
  const units=[unit()];
  for(const source of [avail(3,3,1),{...avail(3,3),weeks:[]},{...avail(3,3),issue:"누락"}])expect(fillWeeklyHours([week],units,source,["a","b"],[week.anchor])).toBe(units);
  expect(fillWeeklyHours([week],units,avail(3,3),["a","b","c"],[week.anchor])).toBe(units);
  expect(weeklyHoursComparison([week],[{...units[0],lessons:4}],avail(3,3,1),["a","b"])[0].counts.map(c=>c.remaining)).toEqual([-1,null]);
 });
 it("does not overwrite multiweek or duplicate plans",()=>{
  const u={...unit(),end:"2026-09-18"},units=[u];
  expect(fillWeeklyHours([week],units,avail(3,3),["a","b"],[week.anchor])).toBe(units);
 });
});

it("does not compare or fill hours for an unreconciled saved date range",()=>{
 const u={...unit(),start:"2026-09-08",lessons:4};
 const r=weeklyHoursComparison([week],[u],avail(3,3),["a","b"])[0];
 expect(r.conflict).toBe(true);expect(r.counts.map(c=>c.remaining)).toEqual([null,null]);
 const units=[{...u,lessons:null}];
 expect(fillWeeklyHours([week],units,avail(3,3),["a","b"],[week.anchor])).toBe(units);
});
