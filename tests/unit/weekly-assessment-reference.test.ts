import {describe,it,expect} from "vitest";
import {emptyAssessment,emptyUnit} from "../../src/lib/teaching";
import {assessmentReferencePatch,applyWeeklyAssessmentReference,weeklyAssessmentReferences} from "../../src/lib/weekly-assessment-reference";
import type {TeachingWeek} from "../../src/lib/teaching-calendar-grid";
const week:TeachingWeek={anchor:"2026-09-07",start:"2026-09-07",end:"2026-09-11",month:"9",week:"1",day:"7~11",period:"9월 1주",calendarNotes:[]};
const terms=[{number:1,start_date:"2026-03-01",end_date:"2026-07-31"},{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}];
function fixture(){
 const id=crypto.randomUUID(),missing=crypto.randomUUID(),a={...emptyAssessment(),name:"프로젝트",element:"근거 분석",method:"발표",task:"과제 원문",evidence:"발표 기록",standard_ids:[id,missing]};
 const u={...emptyUnit(),start:week.start,end:week.end,title:"기존 단원",lessons:3,note:"기존 비고",assessment_links:[{assessment_id:a.id,phase:"준비" as const}]};
 return {id,missing,a,u,choices:[{semester:2,item:a}],standards:[{id}]};
}
describe("weekly assessment reference",()=>{
 it("copies selected authored text and only registered selected source IDs into empty fields",()=>{
  const {id,missing,a,u,choices,standards}=fixture();
  const units=[u];
  const result=applyWeeklyAssessmentReference(units,week,terms,choices,standards,a.id,{content:true,assessment_method:true,standardIds:[id,missing,id,crypto.randomUUID()]});
  expect(result[0]).toEqual({...u,content:a.element,assessment_method:a.method,standard_ids:[id]});
  expect(result[0].assessment_links).toBe(u.assessment_links);
  expect(u.content).toBe("");expect(a.standard_ids).toEqual([id,missing]);
 });
 it("preserves existing fields and refuses cross-term or unrelated sources",()=>{
  const {id,a,u,choices,standards}=fixture(),existing={...u,content:"기존 내용",assessment_method:"기존 방법",standard_ids:[id]};
  const select={content:true,assessment_method:true,standardIds:[id]};
  expect(assessmentReferencePatch(existing,choices,week,terms,standards,a.id,select)).toEqual({});
  expect(weeklyAssessmentReferences(u,[{semester:1,item:a}],week,terms)[0].eligible).toBe(false);
  expect(assessmentReferencePatch(u,[{semester:1,item:a}],week,terms,standards,a.id,select)).toEqual({});
  expect(assessmentReferencePatch({...u,assessment_links:[]},choices,week,terms,standards,a.id,select)).toEqual({});
 });
 it("does not apply to ambiguous or multiweek original rows",()=>{
  const {id,a,u,choices,standards}=fixture(),units=[u,{...u,id:crypto.randomUUID()}];
  const selection={content:true,assessment_method:false,standardIds:[id]};
  expect(applyWeeklyAssessmentReference(units,week,terms,choices,standards,a.id,selection)).toBe(units);
  const multi=[{...u,end:"2026-09-18"}];
  expect(applyWeeklyAssessmentReference(multi,week,terms,choices,standards,a.id,selection)).toBe(multi);
 });
});

it("refuses to preview or import reference content into a unit from a different week",()=>{
 const {id,a,u,choices,standards}=fixture();
 const other={...u,start:"2026-09-14",end:"2026-09-18"};
 expect(assessmentReferencePatch(other,choices,week,terms,standards,a.id,{content:true,assessment_method:true,standardIds:[id]})).toEqual({});
});
