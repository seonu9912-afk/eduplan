import {describe,expect,it} from "vitest";
import {emptyTable,addColumn,addRow,type DynamicTable,type TableColumn} from "../../src/lib/dynamic-table";
import {parseTSV,copyRectangle,pasteRectangle,clearRectangle,fillDown,rectangle} from "../../src/lib/dynamic-table-clipboard";
function fixture():DynamicTable{
  const columns:TableColumn[]=[["month","월","month"],["week","주","week"],["day","일","range"],["title","단원명","text"],["standards","성취기준","standards"],["activity","평가요소","text"]].map(([id,name,type])=>({id,name,type,typeVersion:1,width:160,options:{}}));
  return addRow(columns.reduce(addColumn,emptyTable()),"row1");
}
const options={academicYear:2026,semester:2,allowRows:true,newId:(()=>{let n=1;return ()=>"row"+(++n);})(),references:{standards:[{id:"standard1",label:"[9국05-02] 갈등의 진행과 해결 과정을 파악하며 작품을 감상한다."}]}};
describe("document table clipboard",()=>{
  it("parses Excel multiline text and escaped quotes",()=>{
    expect(parseTSV('8\t"동백꽃\n갈등"\t"말 ""인용"""\r\n9\t\t끝\r\n')).toEqual([["8","동백꽃\n갈등",'말 "인용"'],["9","","끝"]]);
  });
  it("imports 21 weeks, resolves standards and retains unmatched notes",()=>{
    const data=Array.from({length:21},(_,i)=>[i===20?"1":"8",String(i+1),i===20?"26~29":i===1?"31~4":"24~28","동백꽃",i===2?"전 성취기준":"[9국05-02]","• 첫 활동\n• 두 번째 활동"]);
    const original=fixture();const result=pasteRectangle(original,{row:0,column:0},data,options);
    expect(original.rows).toHaveLength(1);expect(result.rows).toHaveLength(21);
    expect(result.rows[1].cells.day).toEqual({start:"2026-08-31",end:"2026-09-04"});
    expect(result.rows[20].cells.day).toEqual({start:"2027-01-26",end:"2027-01-29"});
    expect(result.rows[0].cells.standards).toEqual({ids:["standard1"],note:""});
    expect(result.rows[2].cells.standards).toEqual({ids:[],note:"전 성취기준"});
    expect(result.rows[0].cells.activity).toBe("• 첫 활동\n• 두 번째 활동");
    expect(parseTSV(copyRectangle(result,rectangle({row:0,column:3},{row:0,column:5}),options))).toEqual([["동백꽃",options.references.standards[0].label,"• 첫 활동\n• 두 번째 활동"]]);
  });
  it("rejects invalid data and overflow without changing the source",()=>{
    const table=fixture();
    expect(()=>pasteRectangle(table,{row:0,column:0},[["8","1","24~28"],["9","2","31~32"]],options)).toThrow("2행");
    expect(()=>pasteRectangle(table,{row:0,column:5},[["one","two"]],options)).toThrow("열");
    expect(table.rows[0].cells).toEqual({});
  });
  it("fills typed references down and clears without deleting rows",()=>{
    let table=pasteRectangle(fixture(),{row:0,column:0},[["8","1","24~28","동백꽃","9국05-02"],["8","2","31~4","다른 단원","전 성취기준"]],options);
    const area=rectangle({row:1,column:4},{row:0,column:3});
    table=fillDown(table,area);
    expect(table.rows[1].cells.standards).toEqual(table.rows[0].cells.standards);
    expect(table.rows[1].cells.title).toBe("동백꽃");
    table=clearRectangle(table,area);
    expect(table.rows).toHaveLength(2);expect(table.rows[0].cells.standards).toBeUndefined();expect(table.rows[1].cells.month).toBe(8);
  });
});
