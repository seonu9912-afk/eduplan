import {it,expect} from "vitest";
import {allocationTotals,allocations} from "../../src/lib/allocation-sheet";
import {applyWrites} from "../../src/lib/sheet-engine/records-model";
import {fixedSheet} from "../../src/lib/dynamic-table";

const table=fixedSheet([{id:"name",name:"성명"},{id:"hours",name:"시수",type:"hours"},{id:"total",name:"합계",type:"number"}],[{id:"t",cells:{name:"임시",hours:4,total:4}}]);
it("applies typed edits atomically without writing a protected field",()=>{
  const p={table,derivedIds:["total"]};
  const first={row:0,column:0,text:"가상 교사"};
  expect(()=>applyWrites(p,[first,{row:0,column:2,text:"9"}])).toThrow("합계");
  expect(()=>applyWrites(p,[first,{row:0,column:1,text:"-2"}])).toThrow("시수");
  expect(()=>applyWrites({...p,mode:"read"},[first])).toThrow("조회");
  expect(()=>applyWrites(p,[{...first,row:-1}])).toThrow("머리글");
  expect(()=>applyWrites(p,[{...first,row:1}])).toThrow("합계");
  expect(table.rows[0].cells.name).toBe("임시");
  const next=applyWrites({...p,calculated:{total:r=>Number(r.cells.hours)}},[first,{row:0,column:1,text:"0"}]);
  expect(next.rows[0]).toEqual({id:"t",cells:{name:"가상 교사",hours:0,total:0}});
});
it("uses stable IDs for a 19-class paste and removes only the cleared class",()=>{
  const classes=Array.from({length:19},(_,i)=>({id:String(i),label:"반"+i,grade:1}));
  const grid=allocations({classes,teachers:[{id:"t",label:"교사"}],subjects:[{id:"s",label:"국어",kind:"교과"}]});
  const p={table:grid.sheet([]),allowRows:true,calculated:grid.calculated,newId:()=>"row"};
  const next=applyWrites(p,["교사","국어","국",...classes.map(()=>"33")].map((text,column)=>({row:0,column,text})));
  expect(next.rows[0].cells.total).toBe(627);
  const after=applyWrites({...p,table:next},[{row:0,column:3,text:""}]);
  expect(grid.decode(after).regular).toHaveLength(18);
  expect(grid.decode(after).regular[0]).toMatchObject({rowId:"row",teacherId:"t",subjectId:"s",scopeId:"1"});
});
it("counts shared classes once and keeps teaching load, pending activities and class coverage separate",()=>{
  const plan={classes:[{id:"a"},{id:"b"}],groups:["x","y","z","joint"].map(id=>({id,classIds:["a","b"]})),
    groupSplits:Object.fromEntries(["x","y","z"].map(id=>[id,{bundleId:"p",exclusive:true,coverage:"full"}]))};
  const fixed=plan.groups.map(g=>({scope:"group",scopeId:g.id,hours:2}));
  fixed.push({scope:"class",scopeId:"a",hours:1});
  const rows=[{id:"r",cells:{"class-a":3,extra:1}}];
  expect(allocationTotals(plan,fixed,rows).cells).toMatchObject({"class-a":8,"class-b":4,total:13,extra:1});
  expect(allocationTotals(plan,fixed.slice(1),rows).cells["class-b"]).toBe(2);
});

it("keeps native picker labels intact, including a comma in a teacher label",()=>{
  const choices=["김교사 (국어, 독서)","이교사 (수학)"];
  const roster=fixedSheet([{id:"people",name:"성명",type:"select",options:{choices,multiple:true}}],
    [{id:"r",cells:{people:[choices[0]]}}]);
  const selected={row:0,column:0,text:JSON.stringify(choices),choices};
  expect(applyWrites({table:roster},[selected]).rows[0].cells.people).toEqual(choices);
  expect(()=>applyWrites({table:roster},[{...selected,choices:["잘못된 이름"]}])).toThrow("입력값");
});
