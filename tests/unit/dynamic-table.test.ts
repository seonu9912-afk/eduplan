import {describe,it,expect} from "vitest";
import {addColumn,addRow,archiveColumn,archiveRow,restoreColumn,restoreRow,changeColumnType,createColumnRegistry,defaultColumnRegistry,emptyTable,moveItem,updateColumn,writeCell,cellText,tableIssues,type TableColumn} from "../../src/lib/dynamic-table";
const col:TableColumn={id:"c",name:"단원",type:"text",typeVersion:1,width:150,options:{}};
const seed=()=>addRow(addColumn(emptyTable(),col),"r");
describe("동적 표",()=>{
 it("열 이름·순서를 바꿔도 ID와 값이 유지된다",()=>{
  let t=writeCell(seed(),"r","c","문학");t=addColumn(t,{...col,id:"d"});t=updateColumn(t,"c",{name:"학습 주제"});t={...t,columns:moveItem(t.columns,0,1)};
  expect(t.columns[1].name).toBe("학습 주제");expect(t.rows[0].cells.c).toBe("문학");
 });
 it("열과 행 보관 및 복원 시 값을 잃지 않는다",()=>{
  let t=writeCell(seed(),"r","c","문학");t=archiveColumn(t,"c");t=archiveRow(t,"r");expect(t.retiredRows[0].cells.c).toBe("문학");t=restoreRow(restoreColumn(t,"c"),"r");expect(t.rows[0].cells.c).toBe("문학");
 });
 it("값이 있는 열의 유형 변경과 중복 ID를 거절한다",()=>{
  const t=writeCell(seed(),"r","c","문학");expect(()=>changeColumnType(t,"c",defaultColumnRegistry.get("number")!)).toThrow();expect(()=>addColumn(t,col)).toThrow();expect(()=>addRow(t,"r")).toThrow();
 });
 it("기능형 열은 참조 ID와 직접 설명을 저장하고 표시한다",()=>{
  let t=changeColumnType(seed(),"c",defaultColumnRegistry.get("standards")!);t=writeCell(t,"r","c",{ids:["std-1"],note:"설명"});expect(cellText(t.columns[0],t.rows[0].cells.c,[{id:"std-1",label:"성취기준 A"}])).toBe("성취기준 A\n설명");expect(()=>writeCell(t,"r","c",{ids:["x","x"],note:""})).toThrow();
 });
 it("입력값·필수 여부와 날짜를 검증한다",()=>{
  let t=changeColumnType(seed(),"c",defaultColumnRegistry.get("month")!);t=updateColumn(t,"c",{options:{required:true}});expect(tableIssues(t)).toHaveLength(1);expect(()=>writeCell(t,"r","c",13)).toThrow();expect(tableIssues(writeCell(t,"r","c",3))).toEqual([]);const d=defaultColumnRegistry.get("date")!;expect(d.valid("2026-02-30",{})).toBe(false);
 });
 it("새 유형을 표 엔진 수정 없이 등록한다",()=>{
  const text=defaultColumnRegistry.get("text")!;const next={...text,id:"competency",label:"교과 역량"};const registry=createColumnRegistry([...defaultColumnRegistry.values(),next]);let t=changeColumnType(seed(),"c",next);t=writeCell(t,"r","c","공동체",registry);expect(cellText(t.columns[0],t.rows[0].cells.c,undefined,registry)).toBe("공동체");expect(()=>createColumnRegistry([text,text])).toThrow();
 });
});
