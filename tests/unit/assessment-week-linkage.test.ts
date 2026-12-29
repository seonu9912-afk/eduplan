import {describe,it,expect} from "vitest";
import {emptyAssessment,emptyUnit} from "../../src/lib/teaching";
import {assessmentWeekOptions,addAssessmentWeeks,choicesForTeachingWeek} from "../../src/lib/assessment-week-linkage";
import type {TeachingWeek} from "../../src/lib/teaching-calendar-grid";
const w=(anchor:string,end:string):TeachingWeek=>({anchor,start:anchor,end,period:anchor,month:"9",week:"1",day:"",calendarNotes:[]});
const weeks=[w("2026-09-07","2026-09-11"),w("2026-09-14","2026-09-18")];
describe("weekly assessment linkage",()=>{
 it("links existing and empty weeks without changing authored content or creating duplicate links",()=>{
  const item=emptyAssessment(),u={...emptyUnit(),start:weeks[0].start,end:weeks[0].end,title:"기존 수업",content:"보존",lessons:3};
  const next=addAssessmentWeeks([u],weeks,item,"실시",null,weeks.map(w=>w.anchor));
  expect(next).toHaveLength(2);expect(next[0]).toMatchObject({id:u.id,title:"기존 수업",content:"보존",lessons:3});
  expect(next[1]).toMatchObject({start:weeks[1].start,title:"",lessons:null,assessment_links:[{assessment_id:item.id,phase:"실시",stage_id:null}]});
  expect(addAssessmentWeeks(next,weeks,item,"실시",null,weeks.map(w=>w.anchor))).toBe(next);
 });
 it("does not create a duplicate row over a multiweek or ambiguous plan",()=>{
  const item=emptyAssessment(),u={...emptyUnit(),start:weeks[0].start,end:weeks[1].end};
  expect(assessmentWeekOptions(weeks,[u],item,"준비",null).every(r=>r.conflict)).toBe(true);
  expect(addAssessmentWeeks([u],weeks,item,"준비",null,weeks.map(w=>w.anchor))).toEqual([u]);
 });
 it("restricts new choices by semester and preserves existing other-term links",()=>{
  const choices=[{semester:1,item:emptyAssessment()},{semester:2,item:emptyAssessment()}];
  const terms=[{number:1,start_date:"2026-03-01",end_date:"2026-07-31"},{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}];
  expect(choicesForTeachingWeek(choices,weeks[0],terms)).toEqual([choices[1]]);
  expect(choicesForTeachingWeek(choices,weeks[0],terms,[{assessment_id:choices[0].item.id,phase:"준비"}])).toEqual(choices);
  expect(choicesForTeachingWeek(choices,weeks[0],[])).toEqual([]);
 });
});
