import {describe, expect, test} from "vitest";
import {importLegacyLesson, projectLessonTable, unitTerm} from "../../src/lib/dynamic-lesson-bridge";
import {emptyUnit,emptyTeachingDocument} from "../../src/lib/teaching";
import {buildTeachingReport} from "../../src/lib/teaching-report";
import type {Context} from "../../src/lib/models";
import {writeCell,isReference} from "../../src/lib/dynamic-table";
import {dynamicDraftPayloadSchema} from "../../src/lib/dynamic-teaching-draft";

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
 test("editing a reference note preserves the existing assessment ID and phase",()=>{
  const unit={...emptyUnit(),title:"시 감상",alignment:"관찰평가",note:"학교 행사",assessment_links:[{assessment_id:assessment,phase:"준비" as const}]};
  const draft=importLegacyLesson([unit],id);
  const row=draft.table.rows[0];
  const col=draft.table.columns.find(c=>c.type==="assessment")!;
  const calendar=draft.table.columns.find(c=>c.type==="calendar")!;
  const value=row.cells[col.id];
  const note=row.cells[calendar.id];
  if(!isReference(value)||!isReference(note))throw Error("reference values missing");
  const edited=writeCell(writeCell(draft.table,row.id,col.id,{...value,note:"관찰평가\n자기평가"}),row.id,calendar.id,{...note,note:"학교 행사\n추가 안내"});
  const payload=dynamicDraftPayloadSchema.parse({...draft,table:edited});
  expect(payload.table.rows[0].cells[col.id]).toEqual({ids:[assessment],note:"관찰평가\n자기평가"});
  expect(projectLessonTable(payload.table,[unit])[0]).toMatchObject({alignment:"관찰평가\n자기평가",note:"학교 행사\n추가 안내",assessment_links:unit.assessment_links});
  const disconnected=dynamicDraftPayloadSchema.parse({...draft,table:writeCell(payload.table,row.id,col.id,{ids:[],note:"관찰평가\n자기평가"})});
  expect(projectLessonTable(disconnected.table,[unit])[0]).toMatchObject({alignment:"관찰평가\n자기평가",assessment_links:[]});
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
