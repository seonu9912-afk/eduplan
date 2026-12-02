import {describe, expect, test} from "vitest";
import {importLegacyLesson, projectLessonTable, unitTerm} from "../../src/lib/dynamic-lesson-bridge";
import {emptyUnit,emptyTeachingDocument} from "../../src/lib/teaching";
import {buildTeachingReport} from "../../src/lib/teaching-report";
import type {Context} from "../../src/lib/models";

const standard = "689e0ef8-25b4-4ea6-828b-45f0710d30ae";
const assessment = "689e0ef8-25b4-4ea6-828b-45f0710d30af";
const id = () => crypto.randomUUID();
describe("dynamic lesson release",()=>{
 test("imports a saved unit, retains identifiers and phases, and projects edited content",()=>{
  const unit={...emptyUnit(),title:"시 감상",content:"화자 찾기",month:"9",week:"3",start:"2026-09-14",end:"2026-09-18",
    standard_ids:[standard],assessment_links:[{assessment_id:assessment,phase:"준비" as const}],lessons:2};
  const draft=importLegacyLesson([unit],id);
  draft.table.rows[0].cells["base:content"]="화자와 어조 찾기";
  expect(projectLessonTable(draft.table,[unit])).toEqual([expect.objectContaining({
   id:unit.id,title:"시 감상",content:"화자와 어조 찾기",standard_ids:[standard],assessment_links:unit.assessment_links,lessons:2,
  })]);
  expect(unitTerm(unit,0,[])).toBe(2);
 });
 test("retains typed custom columns and frozen labels in printable report",()=>{
  const draft=importLegacyLesson([],id);
  draft.table.columns=[{id:"test",name:"해석 기록",width:120,type:"standards",typeVersion:1,options:{}}];
  draft.table.rows[0].cells.test={ids:[standard],note:"학생의 말"};
  const c={year:{year:2026},workspace:{name:"테스트 중학교"},classes:[],semesters:[]} as unknown as Context;
  const report=buildTeachingReport(c,{id:id(),semester:1,grade:2,subject_name:"국어",teacher_name:"교사",plan_scope:"grade"},
    emptyTeachingDocument(1),"lesson",false,undefined,undefined,[{semester:1,table:draft.table,references:[{id:standard,label:"제출 당시 기준"}]}]);
  expect(report.sections[0].blocks).toContainEqual({kind:"table",headers:["해석 기록"],widths:[120],rows:[["제출 당시 기준\n학생의 말"]]});
 });
});
