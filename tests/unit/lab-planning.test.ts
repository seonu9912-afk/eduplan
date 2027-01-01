import {applyWrites} from "../../src/lib/sheet-engine/records-model";
import {custom,editColumn,insertRow,removeRows} from "../../src/lib/lab/structure";
import {expect,it} from "vitest";
import "../../src/lib/lab/plan.test";
import {template,editPlan,moveTerm,withSheetSpace,lockedCell,sections} from "../../src/lib/lab/plan";
import {planLayout} from "../../src/lib/lab/layout";
import {supplyView,emptySupply} from "../../src/lib/lab/supply";
it("counts the reference hours once and keeps the free term under its grade",()=>{
  const p=moveTerm(template("annual",2027),"annual",2027,3);
  expect(p.rows.at(-3)?.cells.base).toBe(3366);
  expect(p.columns.findIndex(c=>c.id==="hf")).toBe(16);
  expect(planLayout(p).style(3,8).n?.pattern).toBe('0"주"');
});
it("uses actual hours once, preserves zero overrides and keeps support reciprocal",()=>{
  const p=template("annual",2027),q=structuredClone(p);
  Object.assign(q.rows[1].cells,{w0:4,wf:3,w2:2,w4:1});
  const annual=editPlan(p,q);
  let s=emptySupply();
  const view=(term=0)=>supplyView(annual,[2,2,2],s,term);
  const edit=(row:string,cells:Record<string,number|string|null>)=>{
    const v=view(),t=structuredClone(v.table);
    Object.assign(t.rows.find(r=>r.id===row)!.cells,cells);
    s=v.apply(t);
  };
  const value=(row:string,col:string,term=0)=>view(term).table.rows.find(r=>r.id===row)!.cells[col];
  expect(value("lesson","item-1")).toBe(12);
  edit("lesson",{"item-1":0});
  s.classes[0]=3;
  expect(value("lesson","item-1")).toBe(0);
  edit("lesson",{"item-1":""});
  expect(value("lesson","item-1")).toBe(15);
  edit("creative",{"item-1":2});
  edit("staff",{"item-1":2});
  edit("take-0",{"item-4":"국어","n:item-4":3});
  expect(value("give-0","item-1")).toBe("도덕");
  expect(value("average","item-1")).toBe(10);
  expect(value("give","item-1",1)).toBe(0);
  expect(value("staff","item-1",1)).toBe(2);
  edit("give-0",{"n:item-1":2});
  expect(value("take","item-4")).toBe(2);
  edit("take-0",{"item-4":""});
  expect(value("give","item-1")).toBe(0);
});

it("accepts signed adjustments, a complete reduction and clearing the override",()=>{
  let p=template("annual",2027);
  function write(id:string,text:string){
    const column=p.columns.findIndex(c=>c.id===id);
    p=editPlan(p,applyWrites({table:p,cellLocked:lockedCell(p)},[{row:1,column,text}]));
  }
  write("h0","48");
  write("delta","-16");
  expect(p.rows[1].cells).toMatchObject({h0:48,hf:32,wf:2,delta:-16,applied:32});
  expect(p.rows.at(-3)?.cells.delta).toBe(-16);
  expect(()=>write("delta","-49")).toThrow();
  write("delta","-48");
  expect(p.rows[1].cells.hf).toBe(0);
  write("delta","");
  expect(p.rows[1].cells.hf).toBe(48);
  write("delta","+16");
  expect(p.rows[1].cells.wf).toBe(4);
});
it("keeps adjacent tables independent of curriculum totals and structure",()=>{
  let p=withSheetSpace(template("cohort",2027));
  const end=p.rows.length,extra=p.columns.findIndex(c=>custom(c.id));
  const totals=structuredClone(p.rows[end-3].cells);
  const next=applyWrites({table:p,cellLocked:lockedCell(p),allowRows:true,
    plainCell:(i,c)=>i>=end||custom(c.id)},[
    {row:1,column:extra,text:"비고"},{row:end+1,column:8,text:"참고"},{row:end+1,column:9,text:"16"}
  ]);
  p=editPlan(p,next);
  expect(sections(p).has(p.rows[end+1].id)).toBe(false);
  expect(p.rows[end-3].cells).toEqual(totals);
  p=editPlan(p,insertRow(p,3));
  p=editPlan(p,editColumn(p,9,"insert","",true));
  const grid=planLayout(p);
  expect(grid.spans.some(s=>s.startColumn<=9&&s.endColumn>=9)).toBe(false);
  expect(grid.spans).toContainEqual({startRow:3,endRow:3,startColumn:0,endColumn:7});
  expect(grid.style(4,8).bd?.l?.s).toBe(1);
  p=moveTerm(structuredClone(p),"cohort",2027,3);
  expect(p.rows[1].cells[p.columns[extra+1].id]).toBe("비고");
  expect(p.rows[end+2].cells).toMatchObject({h0:"참고",w0:16});
  p=editPlan(p,editColumn(p,9,"remove"));
  p=editPlan(p,removeRows(p,3,3));
  expect(p.rows[end+1].cells.h0).toBe("참고");
  expect(()=>editColumn(p,0,"remove")).toThrow();
});
it("keeps the full week and total captions when inserting after the area column",()=>{
  const original=template("annual",2027);
  const p=editPlan(original,editColumn(original,1,"insert","",true));
  const grid=planLayout(p);
  expect(grid.spans).toContainEqual({startRow:3,endRow:3,startColumn:0,endColumn:8});
  expect(lockedCell(p)(p.rows[0],p.columns[1])).toBe(true);
  expect(lockedCell(p)(p.rows.at(-1)!,p.columns[1])).toBe(true);
  expect(lockedCell(p)(p.rows[1],p.columns[1])).toBe(false);
});
it("keeps notes under the same worksheet address when free semester columns move",()=>{
  const p=template("annual",2027);
  const index=p.columns.findIndex(c=>c.id==="hf");
  p.rows.push({id:"note",cells:{hf:"검토",delta:0}});
  const moved=moveTerm(p,"annual",2027,2);
  expect(moved.rows.at(-1)?.cells[moved.columns[index].id]).toBe("검토");
  expect(moved.rows.at(-1)?.cells[moved.columns[index+1].id]).toBe(0);
  expect(moveTerm(moved,"annual",2027,0).rows.at(-1)).toEqual(p.rows.at(-1));
});
