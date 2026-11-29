import {describe,it,expect} from "vitest";
import {emptyAssessment,emptyUnit,type TeachingDocument} from "../../src/lib/teaching";
import {courseStandardTrace} from "../../src/lib/course-standard-trace";
import type {TeachingWeek} from "../../src/lib/teaching-calendar-grid";
const w=(start:string,end:string):TeachingWeek=>({anchor:start,start,end,period:start,month:"9",week:"1",day:"",calendarNotes:[]});
const weeks=[w("2026-06-01","2026-06-05"),w("2026-09-07","2026-09-11")];
const terms=[{number:1,start_date:"2026-03-01",end_date:"2026-07-31"},{number:2,start_date:"2026-08-01",end_date:"2027-02-28"}];
const std=(id:string,version="2022 개정")=>({id,code:"[9국01-01]",content:"기준 원문",curriculum_version:version,school_type:"중학교",subject:"국어",grade_band:"중학교"});
const plan=(units:TeachingDocument["units"],items:TeachingDocument["evaluations"][number]["items"]):TeachingDocument=>({lesson_status:"작성 중",units,evaluations:[{semester:2,mode:"weighted",status:"작성 중",notes:"",items}]});
describe("course standard trace",()=>{
 it("separates same code by ID and same standard by semester",()=>{
  const a=std("a"),b=std("b","2015 개정"),item={...emptyAssessment(),standard_ids:[a.id,b.id]};
  const u={...emptyUnit(),start:weeks[0].start,end:weeks[0].end,standard_ids:[a.id]};
  const trace=courseStandardTrace(plan([u],[item]),[a,b],weeks,terms);
  expect(trace.map(r=>[r.id,r.semester,r.state])).toEqual([["a",1,"lesson_only"],["a",2,"assessment_only"],["b",2,"assessment_only"]]);
 });
 it("distinguishes co-occurrence, feedback and explicit preparation linkage",()=>{
  const s=std("a"),a={...emptyAssessment(),standard_ids:[s.id]},u={...emptyUnit(),start:weeks[1].start,end:weeks[1].end,standard_ids:[s.id]};
  const state=(unit:typeof u)=>courseStandardTrace(plan([unit],[a]),[s],weeks,terms)[0].state;
  expect(state(u)).toBe("unlinked");
  expect(state({...u,assessment_links:[{assessment_id:a.id,phase:"피드백"}]})).toBe("unlinked");
  expect(state({...u,assessment_links:[{assessment_id:a.id,phase:"준비"}]})).toBe("linked");
  expect(state({...u,start:"2026-09-08",assessment_links:[{assessment_id:a.id,phase:"준비"}]})).toBe("review");
 });
 it("retains missing references and orphan rubric IDs as review",()=>{
  const a={...emptyAssessment(),rubric:[{id:"r",element:"채점",standard_ids:["missing"],points:10,levels:[],note:""}]};
  const trace=courseStandardTrace(plan([],[a]),[],weeks,terms);
  expect(trace[0]).toMatchObject({id:"missing",state:"review",assessed:false});
  expect(trace[0].assessments[0].criteria).toHaveLength(1);
 });
});
