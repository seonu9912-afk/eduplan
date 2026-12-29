import {exactChoice,matchesChoice} from "../../src/lib/sheet-input";
import {describe,expect,it} from "vitest";
import {emptyTable,addColumn,addRow,type DynamicTable,type TableColumn} from "../../src/lib/dynamic-table";
import {captureCopy,clipboardHtml,localSource,pasteStyles} from "../../src/lib/sheet-clipboard";
import {parseTSV,pasteTarget,selectionCount,moveBlock,copyRectangle,pasteRectangle,clearRectangle,fillDown,extendSeries,rectangle} from "../../src/lib/dynamic-table-clipboard";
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

describe("sheet input and fill",()=>{
  it("resolves several codes and parses school and ISO dates without coercing invalid dates",()=>{
    const refs={standards:[...options.references.standards,{id:"s2",label:"[9국05-03] 다른 기준"}]};
    const result=pasteRectangle(fixture(),{row:0,column:2},[
      ["2026.12.2 ~ 2027/2/5","다음 단원","9국05-02, [9국05-03]"],
      ["1월 2일","겨울","작성한 문구"]
    ],{...options,references:refs});
    expect(result.rows[0].cells.day).toEqual({start:"2026-12-02",end:"2027-02-05"});
    expect(result.rows[1].cells.day).toEqual({start:"2027-01-02",end:"2027-01-02"});
    expect(result.rows[0].cells.standards).toEqual({ids:["standard1","s2"],note:""});
    expect(()=>pasteRectangle(fixture(),{row:0,column:2},[["2026.2.29"]],options)).toThrow();
  });
  it("requires a unique exact name and keeps a multi-word query together",()=>{
    const people=["김교사(국어)","김교사(수학)","유교사(국어)"].map(label=>({id:label,label}));
    expect(exactChoice(people,"김교사")).toBeUndefined();
    expect(exactChoice(people,"유교사")).toEqual(people[2]);
    const option={id:"1",label:"[9국05-03] 말하는 이의 차이와 해석"};
    expect(matchesChoice(option,"말하는 이")).toBe(true);
    expect(matchesChoice(option,"말하는 이 해석")).toBe(false);
    expect(exactChoice([option],"9국05-03")).toEqual(option);
    expect(exactChoice([option,{...option,id:"2"}],"9국05-03")).toBeUndefined();
  });
  it("extends two numbers as a series, repeats typed values and rejects incompatible destinations atomically",()=>{
    const data=pasteRectangle(fixture(),{row:0,column:0},[["3","1"],["3","2"],["4","4"]],options);
    const result=extendSeries(data,{top:0,bottom:1,left:1,right:1},{top:0,bottom:2,left:1,right:1});
    expect(result.rows[2].cells.week).toBe(3);
    expect(data.rows[2].cells.week).toBe(4);
    expect(()=>extendSeries(data,{top:0,bottom:0,left:0,right:0},{top:0,bottom:0,left:0,right:2})).toThrow();
    expect(data.rows[0].cells.week).toBe(1);
  });
});

describe("rectangular operations",()=>{
  const area={top:0,bottom:3,left:3,right:3};
  it("tiles only full repeats and counts overlapping cells once",()=>{
    expect(pasteTarget(area,[["A","B"],["C","D"]],true).values).toEqual([["A","B"],["C","D"],["A","B"],["C","D"]]);
    expect(()=>pasteTarget(area,[["A"],["B"],["C"]],true)).toThrow("배수");
    expect(pasteTarget(area,[["A"]],false).values).toEqual([["A"]]);
    expect(selectionCount([area,{...area,top:2,bottom:4}])).toBe(5);
    expect(moveBlock(["A","B","C","D"],0,1,2)).toEqual(["C","D","A","B"]);
    expect(parseTSV('"인용"\n줄',true)).toEqual([['"인용"'],['줄']]);
  });
  it("preserves private IDs and styles locally without trusting identical external text",()=>{
    const data=pasteRectangle(fixture(),{row:0,column:3},[["<b>자료</b>","9국05-02"],["",""]],options);
    data.presentation={styles:[{rowId:data.rows[0].id,columnId:"title",style:{bold:true}}],merges:[]};
    const source=captureCopy(data,{...area,bottom:0,right:4},options,true);
    const html=clipboardHtml(source);
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("standard1");
    expect(localSource(source,source.text,"")).toBeUndefined();
    expect(localSource(source,"다른 내용",html)).toBeUndefined();
    expect(localSource(source,source.text,html)).toBe(source);
    const result=pasteRectangle(data,{row:1,column:3},parseTSV(source.text),{},source.cells);
    expect(result.rows[1].cells.standards).toEqual({ids:["standard1"],note:""});
    const styled=pasteStyles(result,{...area,top:1,bottom:1,right:4},source.cells);
    expect(styled.presentation?.styles[1].style.bold).toBe(true);
  });
  it("accepts short years and continues a monthly and weekly sequence through January",()=>{
    const data=pasteRectangle(fixture(),{row:0,column:0},[["11","1","26/12/24~26/12/26"],["12","2","2026-12-31~2027-1-2"],["","",""]],options);
    const result=extendSeries(data,{top:0,bottom:1,left:0,right:2},{top:0,bottom:2,left:0,right:2});
    expect(result.rows[2].cells).toMatchObject({month:1,week:3,day:{start:"2027-01-07",end:"2027-01-09"}});
  });
});
