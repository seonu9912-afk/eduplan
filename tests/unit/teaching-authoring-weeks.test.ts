import {describe,it,expect} from "vitest";
import {authoringTeachingWeeks,addMissingTeachingWeeks,snapshotInitialTeachingWeeks,teachingWeekInTerm} from "../../src/lib/teaching-authoring-weeks";
import {bindTeachingCalendarGrid,formatProjectedUnits,type TeachingWeek} from "../../src/lib/teaching-calendar-grid";
import {emptyUnit} from "../../src/lib/teaching";

const a:TeachingWeek={anchor:"2026-09-07",start:"2026-09-07",end:"2026-09-11",month:"9",week:"2",day:"9.7.~9.11.",period:"9월 2주",calendarNotes:[]};
const b:TeachingWeek={anchor:"2026-09-14",start:"2026-09-14",end:"2026-09-18",month:"9",week:"3",day:"9.14.~9.18.",period:"9월 3주",calendarNotes:[]};
const unit=()=>({...emptyUnit(),start:a.start,end:b.end,period:"9월 2~3주",title:"기존 단원",note:"기존 비고"});

describe("independent teaching authoring",()=>{
 it("keeps overlapping and multiweek authored units editable by identity",()=>{
  const first=unit(),second={...unit(),title:"두 번째 계획"};
  const weeks=authoringTeachingWeeks([a,b],[first,second]);
  const bound=bindTeachingCalendarGrid(weeks,[first,second]);
  expect(bound.rows.map(r=>r.unit?.id)).toEqual([first.id,second.id]);
  expect(bound.rows.every(r=>!r.conflict&&!r.changed)).toBe(true);
  expect(bound.unattached).toHaveLength(0);
  expect(formatProjectedUnits(weeks,[first,second])).toEqual([first,second]);
 });
 it("preserves the existing plan when a calendar week disappears",()=>{
  const saved=unit();
  const weeks=authoringTeachingWeeks([], [saved]);
  expect(weeks[0].period).toBe(saved.period);
  expect(bindTeachingCalendarGrid(weeks,[saved]).rows[0].unit).toEqual(saved);
 });
 it("uses actual suggested weeks for a first template, not a fixed week count",()=>{
  const first={...emptyUnit(),start:a.start,end:a.end,period:a.period,title:"첫 단원"};
  const saved=snapshotInitialTeachingWeeks([a,b],[],[first]);
  expect(saved).toHaveLength(2);
  expect(saved[0]).toEqual(first);
  expect(saved[1].start).toBe(b.start);
  expect(snapshotInitialTeachingWeeks([],saved,saved)).toBe(saved);
 });
 it("allows manual initial rows without materializing calendar weeks",()=>{
  const manual={...emptyUnit(),period:"9월 중"};
  const rows=[manual];
  expect(snapshotInitialTeachingWeeks([a,b],[],rows)).toBe(rows);
 });
 it("adds only missing weeks and does not split existing multiweek plans",()=>{
  const saved=unit();
  expect(addMissingTeachingWeeks([a,b],[saved])).toEqual([saved]);
 });
 it("retains a date-less plan and plans outside current term boundaries",()=>{
  const saved={...emptyUnit(),period:"9월 중"};
  const terms=[{number:1,start_date:"2026-03-01",end_date:"2026-07-17"},{number:2,start_date:"2026-08-19",end_date:"2027-02-28"}];
  const weeks=authoringTeachingWeeks([], [saved]);
  expect(teachingWeekInTerm(weeks[0],terms[1],terms)).toBe(true);
  expect(bindTeachingCalendarGrid(weeks,[saved]).rows[0].unit).toEqual(saved);
 });
});
