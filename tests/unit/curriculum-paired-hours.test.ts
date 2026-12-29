import {describe,it,expect} from "vitest";
import {getCell,evaluateCell,pairedWeekly,withPairedHours,withTermWeeks,isValidWeekCount,type CurriculumDocument} from "../../src/lib/curriculum-design";
const id="00000000-0000-4000-8000-000000000001";
const initial:CurriculumDocument={format:"eduplan-curriculum-v2",cohortYear:2027,weeks:{"2027":{count:16,status:"confirmed"}},cells:[]};
const cell=(d:CurriculumDocument)=>getCell(d,id,1,1)!;
const total=(d:CurriculumDocument)=>evaluateCell(d,cell(d)).total;
const edit=(d:CurriculumDocument,basis:"weekly"|"total",v:number)=>withPairedHours(d,id,1,1,basis,v);
const weeks=(d:CurriculumDocument,count:number)=>withTermWeeks(d,2027,1,{count,status:"confirmed"});
describe("paired curriculum input",()=>{
  it("uses the last edited unit and preserves exact totals after JSON round trips",()=>{
    const a=edit(initial,"weekly",3);
    expect(total(a)).toBe(48);
    expect(total(weeks(a,17))).toBe(51);
    const b=edit(a,"total",21);
    expect(pairedWeekly(b,cell(b))).toBe(21/16);
    const c=weeks(JSON.parse(JSON.stringify(b)),17);
    expect(total(c)).toBe(21);
    expect(pairedWeekly(c,cell(c))).toBe(21/17);
    expect(total(edit(c,"weekly",2))).toBe(34);
  });
  it("accepts independent term lengths beyond 16 and 17 weeks",()=>{
    const a=edit(initial,"weekly",3);
    const b=weeks(a,19);
    expect(total(b)).toBe(57);
    expect(b.termWeeks?.["2027:1"]?.count).toBe(19);
    expect(b.weeks["2027"].count).toBe(16);
    expect(total(weeks(edit(b,"total",40),15))).toBe(40);
    expect([1,15,18,19,52].every(isValidWeekCount)).toBe(true);
    expect([0,-1,2.5,53,NaN].some(isValidWeekCount)).toBe(false);
  });
  it("does not erase named adjustments when switching input unit",()=>{
    const a=edit(initial,"weekly",3);
    const b={...a,cells:[{...cell(a),adjustments:[{id:"free",kind:"자유학기",hours:-16}]}]};
    const c=edit(b,"total",40);
    expect(total(c)).toBe(40);
    expect(cell(c).adjustments).toEqual(cell(b).adjustments);
    expect(total(weeks(c,17))).toBe(40);
  });
});

it("rounds only for display and recalculates from the last direct input", async()=>{
  const {displayCurriculumHours:show}=await import("../../src/lib/curriculum-design");
  const doc=edit(initial,"total",50);
  expect(pairedWeekly(doc,cell(doc))).toBe(3.125);
  expect([3.125,4,2.15,0.15,2.99,0,0.04].map(show)).toEqual(["3.1","4","2.2","0.2","3","0","0"]);
  expect(total(weeks(doc,17))).toBe(50);
  expect(total(edit(doc,"weekly",4))).toBe(64);
});
