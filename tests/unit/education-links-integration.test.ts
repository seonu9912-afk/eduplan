import {describe,it,expect} from "vitest";
import {emptyRowLinks,educationCellLabels,validTableEducationLinks,linkProgress,type LinkScope} from "../../src/lib/education-row-links";
import {dynamicDraftTableSchema} from "../../src/lib/dynamic-teaching-draft";
import {dynamicTeachingReportTable} from "../../src/lib/teaching-report-table";
import {projectLessonTable} from "../../src/lib/dynamic-lesson-bridge";
import {emptyTable,addColumn,addRow,archiveRow,archiveColumn,changeColumnType,defaultColumnRegistry} from "../../src/lib/dynamic-table";
import {newRule} from "../../src/lib/education-requirements-editor";
import {newAssignment} from "../../src/lib/education-operation-editor";
import {presentationIndex} from "../../src/lib/dynamic-table-presentation";
const id=()=>crypto.randomUUID();
function fixture(){
 const scope:LinkScope={workspace_id:id(),academic_year_id:id(),course_id:id(),semester:2,operation_version:1};
 const assignment={...newAssignment(newRule(id),id),semester:2 as const,planned_metric:{kind:"quantity" as const,comparison:"exact" as const,unit:"lesson" as const,amount:2}};
 const row=id(),other=id(),column="base:method",note="base:note";
 const raw=addRow(addRow(addColumn(addColumn(emptyTable(),{id:column,name:"수업방법",type:"text",typeVersion:1,width:140,options:{}}),{id:note,name:"비고",type:"calendar",typeVersion:1,width:100,options:{}}),row),other);
 const links={...emptyRowLinks(scope),links:[{id:id(),assignment_id:assignment.id,row_id:row,column_id:column,amount:1,unit:"lesson" as const,note:"비교 감상",label:"다문화교육"}]};
 const table=dynamicDraftTableSchema.parse({...raw,educationLinks:links});
 return {table,links,assignment,row,other,column,note};
}
describe("integrated education connections",()=>{
 it("preserves frozen names in the selected cells and reports independently of current criteria",()=>{
  const {table,row,other,column,note}=fixture();
  expect(educationCellLabels(table,row,column)).toEqual(["★ 다문화교육 (1차시) · 비교 감상"]);
  expect(educationCellLabels(table,row,note)).toEqual([]);
  expect(educationCellLabels(table,other,column)).toEqual([]);
  const report=dynamicTeachingReportTable(table,[]);
  expect(report.rows[0][0]).toContain("다문화교육");expect(report.rows[0][1]).not.toContain("다문화교육");
  expect(projectLessonTable(table,[])[0].id).toBe(row);
 });
 it("does not hide different links under a merged cell or count archived connections",()=>{
  const {table,links,assignment,row,other,column}=fixture();
  const merged={...table,presentation:{merges:[{columnId:column,rowIds:[row,other]}],styles:[]}};
  const layout=presentationIndex(merged,(r,c)=>educationCellLabels(merged,r,c));
  expect(layout.span(row,column)).toBe(1);
  expect(linkProgress(links,archiveRow(table,row),assignment).amount).toBe(0);
  expect(dynamicTeachingReportTable(archiveColumn(table,column),[]).rows.flat().join("")).not.toContain("다문화교육");
 });
 it("rejects invalid row/column anchors and missing frozen labels, and blocks changing linked column type",()=>{
  const {table,links,column}=fixture();
  expect(validTableEducationLinks({...table,educationLinks:{...links,links:[{...links.links[0],row_id:id()}]}})).toBe(false);
  expect(dynamicDraftTableSchema.safeParse({...table,educationLinks:{...links,links:[{...links.links[0],label:undefined}]}}).success).toBe(false);
  expect(()=>changeColumnType(table,column,defaultColumnRegistry.get("number")!)).toThrow("교육 의무");
 });
});
