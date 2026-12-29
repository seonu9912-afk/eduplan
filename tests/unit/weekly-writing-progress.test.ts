import {describe,it,expect} from "vitest";
import {emptyUnit} from "../../src/lib/teaching";
import {defaultReportFormat} from "../../src/lib/teaching-format";
import {weeklyWritingProgress} from "../../src/lib/weekly-writing-progress";
import type {TeachingWeek} from "../../src/lib/teaching-calendar-grid";
const w=(start:string,end:string):TeachingWeek=>({anchor:start,start,end,period:start,month:"9",week:"1",day:"",calendarNotes:[]});
const weeks=[w("2026-09-07","2026-09-11"),w("2026-09-14","2026-09-18"),w("2026-09-21","2026-09-25")];
const id=crypto.randomUUID();
const unit=(i:number)=>({...emptyUnit(),start:weeks[i].start,end:weeks[i].end});
const full=(i:number)=>({...unit(i),title:"단원",standard_ids:[id],content:"요소",method:"방법",assessment_method:"관찰",alignment:"주안점"});
describe("weekly writing progress",()=>{
 it("distinguishes empty, partial and filled without requiring hours or notes",()=>{
  const units=[full(0),{...unit(1),title:"단원"}];
  const result=weeklyWritingProgress(weeks,units,null,[{id}]);
  expect(result).toMatchObject({filled:1,partial:1,empty:1,review:0,totalFields:18,writtenFields:7});
  expect(result.rows[1].missing).toContain("standards");
  expect(result.rows[0].missing).toEqual([]);
  expect(result.byField.find(f=>f.key==="title")?.missing).toBe(1);
 });
 it("respects school format but retains core authoring controls",()=>{
  const f=defaultReportFormat();
  f.lesson_columns=f.lesson_columns.map(c=>({...c,enabled:["month","week","day","title","standards","lessons","note"].includes(c.key)}));
  const result=weeklyWritingProgress([weeks[0]],[{...unit(0),title:"단원",standard_ids:[id]}],f,[{id}]);
  expect(result).toMatchObject({filled:1,totalFields:2,writtenFields:2});
 });
 it("marks conflicting and activity rows for review without counting them as ordinary missing fields",()=>{
  const units=[{...full(0),end:weeks[1].end},{...unit(2),kind:"activity" as const}];
  const result=weeklyWritingProgress(weeks,units,null,[{id}]);
  expect(result).toMatchObject({review:3,totalFields:0,writtenFields:0,filled:0});
  expect(result.unattached).toHaveLength(1);
 });
 it("does not count unresolved standard references as completed weeks",()=>{
  const result=weeklyWritingProgress([weeks[0]],[full(0)],null,[]);
  expect(result).toMatchObject({review:1,filled:0});
  expect(result.rows[0].unresolved).toEqual([id]);
 });
});
