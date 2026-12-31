import {expect,it} from "vitest";
import {normalizePresentation} from "../dynamic-table-presentation";
import {template,editPlan,owner,importGrade,moveTerm,type Plan} from "./plan";
function write(p:Plan,name:string,key:string,value:number|null){
  const next=structuredClone(p);
  next.rows.find(r=>r.cells.name===name)!.cells[key]=value;
  return editPlan(p,next);
}
it("keeps the last input, including fractional weekly values and zero overrides",()=>{
  let p=write(template("annual",2026),"국어","h0",21);
  expect(p.rows[1].cells.w0).toBe(1.3);
  p=write(p,"수업 주 수","w0",17);
  expect(p.rows[1].cells.h0).toBe(21);
  p=write(p,"국어","w0",1.5);
  p=write(p,"수업 주 수","w0",16);
  expect(p.rows[1].cells.h0).toBe(24);
  p=write(p,"국어","hf",0);
  expect(p.rows[1].cells.delta).toBe(-24);
  expect(p.rows.at(-2)!.cells.h0).toBe(0);
  p=write(p,"주제선택활동","hf",24);
  expect(p.rows.at(-3)!.cells.delta).toBe(0);
  p=write(p,"국어","hf",null);
  expect(p.rows[1].cells.hf).toBe(24);
  expect(()=>write(p,"수업 주 수","w0",0)).toThrow();
});
it("shares a standard over merged subjects and imports only the requested grade",()=>{
  let p=write(template("cohort",2025),"사회","h0",34);
  p=write(p,"역사","h2",68);
  p=write(p,"도덕","h3",17);
  expect(normalizePresentation(p).presentation?.merges).toEqual(p.presentation?.merges);
  expect(owner(p,p.rows[4],"group").id).toBe(p.rows[2].id);
  expect(p.rows[2].cells.diff).toBe(119-510);
  const annual=importGrade(template("annual",2026),p,1);
  expect(annual.rows[2].cells.h0).toBeNull();
  expect(annual.rows[3].cells.h2).toBe(68);
  expect(annual.rows[4].cells.h3).toBe(17);
  expect(moveTerm(annual,"annual",2026,2).rows[3].cells.hf).toBe(68);
});

it("includes creative activities once and uses adjusted hours in the operating semester",()=>{
  let p=template("annual",2026);
  for(const [name,normal,actual] of [["국어",48,32],["도덕",16,0],["수학",32,16],["과학",32,0],["동아리 활동",21,5],["진로활동",16,0]] as const){
    p=write(write(p,name,"h0",normal),name,"hf",actual);
  }
  expect(p.rows.at(-3)!.cells.delta).toBe(-112);
  p=write(write(p,"주제선택활동","hf",80),"진로탐색활동","hf",32);
  expect(p.rows.at(-3)!.cells.delta).toBe(0);
  expect(p.rows.at(-2)!.cells.h0).toBe(165);
  expect(p.rows.at(-1)!.cells.h0).toBe("2(+0)");
});
it("extends the annual group for a new subject without changing the published source",()=>{
  const original=template("cohort",2026);
  original.rows[3].cells.name="지역사";
  const source=write(original,"지역사","h0",32);
  const annual=importGrade(template("annual",2026),source,0);
  const added=annual.rows.find(r=>r.cells.name==="지역사")!;
  expect(owner(annual,added,"group").cells.base).toBe(510);
  expect(normalizePresentation(annual).presentation?.merges).toEqual(annual.presentation?.merges);
  expect(annual.rows[2].cells.diff).toBe(-478);
  expect(source.rows[3].cells.h0).toBe(32);
});
