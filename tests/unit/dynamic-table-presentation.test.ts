import { describe,expect,it } from "vitest";
import { personalDraft,dynamicDraftPayloadSchema } from "../../src/lib/dynamic-teaching-draft";
import { writeCell,archiveRow,restoreRow } from "../../src/lib/dynamic-table";
import { applyCellStyle,applyColumnStyle,mergeVerticalCells,normalizePresentation,presentationIndex,unmergeCells,validPresentation } from "../../src/lib/dynamic-table-presentation";

const id=(n:number)=>`98de0000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const strip={top:0,bottom:1,left:3,right:3};
function specimen(){
  const draft=personalDraft(()=>id(100));
  draft.table.rows=[1,2,3].map(n=>({id:id(n),cells:{"base:title":n===3?"다음 단원":"반복 단원","base:standards":{ids:[id(22+n)],note:"유지"}}}));
  return draft;
}
describe("dynamic table presentation is independent of source rows",()=>{
  it("merges only equal values and refuses a conflicting manual merge without edits",()=>{
    const {table}=specimen();
    const merged=mergeVerticalCells(table,strip);
    expect(merged.rows).toEqual(table.rows);
    expect(presentationIndex(merged).span(id(1),"base:title")).toBe(2);
    expect(presentationIndex(merged).owner(id(2),"base:title")).toBe(id(1));
    expect(()=>mergeVerticalCells(table,{...strip,bottom:2})).toThrow(/서로 다른 값/);
    expect(()=>mergeVerticalCells(table,{...strip,left:4,right:4})).toThrow(/서로 다른 값/);
    expect(unmergeCells(merged,strip).rows).toEqual(table.rows);
  });

  it("auto-merges repeated runs and drops invalid spans after editing or moving",()=>{
    const {table}=specimen();
    const auto=mergeVerticalCells(table,{...strip,bottom:2},true);
    expect(auto.presentation?.merges).toHaveLength(1);
    const edited=normalizePresentation(writeCell(auto,id(1),"base:title","고침"));
    expect(edited.presentation?.merges).toHaveLength(0);
    expect(edited.rows[1].cells["base:title"]).toBe("반복 단원");
    const moved={...auto,rows:[auto.rows[0],auto.rows[2],auto.rows[1]]};
    expect(validPresentation(moved)).toBe(false);
    expect(normalizePresentation(moved).presentation?.merges).toHaveLength(0);
  });

  it("keeps a row-specific label visible even if identical underlying cells have a saved merge",()=>{
    const {table}=specimen();
    const merged=mergeVerticalCells(table,strip);
    const labels=(row:string,column:string)=>row===id(2)&&column==="base:title"?["가상 범교과 주제"]:[];
    expect(presentationIndex(merged,labels).owner(id(2),"base:title")).toBe(id(2));
    expect(presentationIndex(merged,labels).span(id(1),"base:title")).toBe(1);
    expect(presentationIndex(merged).span(id(1),"base:title")).toBe(2);
    expect(()=>mergeVerticalCells(table,strip,false,labels)).toThrow(/서로 다른 값/);
    expect(()=>mergeVerticalCells(table,strip,true,labels)).toThrow(/같은 값이 이어지는 셀/);
    expect(merged.rows).toEqual(table.rows);
  });

  it("saves typed styles without editing structure and preserves archived styles",()=>{
    const draft=specimen();
    const styled=applyCellStyle(draft.table,strip,{bold:true,color:"blue",h:"center",v:"top",bullet:true});
    expect(dynamicDraftPayloadSchema.parse({...draft,table:styled}).table.columns).toEqual(draft.table.columns);
    expect(styled.rows).toEqual(draft.table.rows);
    const archived=normalizePresentation(archiveRow(styled,id(1)));
    expect(presentationIndex(normalizePresentation(restoreRow(archived,id(1)))).style(id(1),"base:title")).toMatchObject({bold:true,color:"blue"});
    expect(applyCellStyle(styled,strip,null).presentation?.styles).toHaveLength(0);
  });
});

describe("spreadsheet inherited column styles",()=>{
  it("applies a column style to new rows and clears only overridden active style keys",()=>{
    const {table}=specimen();
    const old=applyCellStyle(table,{top:0,bottom:0,left:3,right:3},{bold:false,underline:true,color:"red"});
    const next=applyColumnStyle(old,3,3,{bold:true});
    expect(next.columns[3].options.appearance?.style?.bold).toBe(true);
    expect(next.presentation?.styles[0].style).toEqual({underline:true,color:"red"});
    expect(next.rows).toEqual(table.rows);
    expect(next.columns[2]).toBe(table.columns[2]);
    const reset=applyColumnStyle(next,3,3,null);
    expect(reset.columns[3].options.appearance?.style).toBeUndefined();
    expect(reset.presentation?.styles[0].style).toEqual({underline:true});
  });
});
