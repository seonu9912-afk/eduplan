import {describe,it,expect} from "vitest";
import {emptyRowLinks,validateRowLinks,linkProgress,type LinkScope,type EducationRowLink} from "../../src/lib/education-row-links";
import {newRule} from "../../src/lib/education-requirements-editor";
import {newAssignment} from "../../src/lib/education-operation-editor";
import {emptyTable,addColumn,addRow,archiveRow,archiveColumn} from "../../src/lib/dynamic-table";
const id=()=>crypto.randomUUID();
function fixture(){
 const scope:LinkScope={workspace_id:id(),academic_year_id:id(),course_id:id(),semester:2,operation_version:1};
 const assignment={...newAssignment(newRule(id),id),semester:2 as const,planned_metric:{kind:"quantity" as const,comparison:"exact" as const,unit:"lesson" as const,amount:2}};
 const row=id(),other=id(),column="base:method",alt="base:note";
 const table=addRow(addRow(addColumn(addColumn(emptyTable(),{id:column,name:"수업방법",type:"text",typeVersion:1,width:100,options:{}}),{id:alt,name:"비고",type:"calendar",typeVersion:1,width:100,options:{}}),row),other);
 const a:EducationRowLink={id:id(),assignment_id:assignment.id,row_id:row,column_id:column,amount:1,unit:"lesson",note:"교육활동"};
 const draft={...emptyRowLinks(scope),links:[a]};
 return {scope,assignment,row,other,column,alt,table,a,draft};
}
describe("weekly education links",()=>{
 it("counts only active rows and columns, without counting the same assignment twice in one row",()=>{
  const {scope,assignment,row,table,a,draft,column,alt,other}=fixture();
  expect(validateRowLinks(draft,scope,table,[assignment])).toEqual(draft);
  expect(linkProgress(draft,table,assignment).amount).toBe(1);
  expect(linkProgress(draft,archiveRow(table,row),assignment).amount).toBe(0);
  expect(linkProgress(draft,archiveColumn(table,column),assignment).excluded).toBe(1);
  expect(()=>validateRowLinks({...draft,links:[a,{...a,id:id(),column_id:alt}]},scope,table,[assignment])).toThrow();
  expect(linkProgress({...draft,links:[a,{...a,id:id(),row_id:other}]},table,assignment).amount).toBe(2);
 });
 it("refuses stale versions, unrelated rows and mixed units",()=>{
  const {scope,assignment,table,draft,a}=fixture();
  expect(()=>validateRowLinks(draft,{...scope,operation_version:2},table,[assignment])).toThrow("버전");
  expect(()=>validateRowLinks({...draft,links:[{...a,row_id:id()}]},scope,table,[assignment])).toThrow();
  expect(()=>validateRowLinks({...draft,links:[{...a,unit:"hour"}]},scope,table,[assignment])).toThrow("단위");
 });
 it("reports qualitative links and annual reference without invented quantities",()=>{
  const {scope,assignment,table,draft,a}=fixture();
  const qualitative={...assignment,semester:null,planned_metric:null};
  const next={...draft,links:[{...a,amount:null,unit:null}]};
  expect(validateRowLinks(next,scope,table,[qualitative])).toEqual(next);
  expect(linkProgress(next,table,qualitative)).toMatchObject({amount:null,target:null,linkedRows:1,annual:true});
 });
});
