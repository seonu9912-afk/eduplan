import {describe,it,expect} from "vitest";
import {appendLevelTemplate,inspectLevelRows,planLevelTemplate,levelPresets} from "../../src/lib/narrative-level-authoring";
describe("achievement level authoring templates",()=>{
 it("adds blank descriptions only for missing labels and preserves grouped levels",()=>{
  const rows=[{label:"A·B",description:"교사 작성"},{label:"D",description:"기존 D"}];
  const next=appendLevelTemplate(rows,levelPresets.five,{kind:"semester"});
  expect(next).toEqual([...rows,{label:"C",description:""},{label:"E",description:""}]);
  expect(next[0]).toBe(rows[0]);
  expect(appendLevelTemplate(rows,["A","B","D"],{kind:"semester"})).toBe(rows);
 });
 it("requires a selected standard ID and never mixes distinct standards",()=>{
  const rows=[{label:"A",description:"원본",standard_id:"a"}];
  expect(appendLevelTemplate(rows,["A"],{kind:"standard",id:"b"},["a"])).toBe(rows);
  expect(appendLevelTemplate(rows,["A","B"],{kind:"standard",id:"b"},["a","b"])).toEqual([...rows,{label:"A",description:"",standard_id:"b",origin:{kind:"teacher"}},{label:"B",description:"",standard_id:"b",origin:{kind:"teacher"}}]);
 });
 it("rejects over-cap additions atomically and skips repeated or invalid input",()=>{
  const rows=Array.from({length:29},(_,i)=>({label:"기존"+i,description:"작성"}));
  expect(appendLevelTemplate(rows,["A","B"],{kind:"semester"})).toBe(rows);
  expect(planLevelTemplate([],["A·A","A","a","", "B"],{kind:"semester"}).additions.map(r=>r.label)).toEqual(["A","B"]);
 });
 it("identifies overlap by scope without calling every distinct standard a duplicate",()=>{
  const rows=[{label:"A·B",description:"작성",standard_id:"a"},{label:"B",description:"",standard_id:"a"},{label:"B",description:"작성",standard_id:"b"},{label:"C",description:"작성",standard_id:"unknown"}];
  const checks=inspectLevelRows(rows,["a","b"]);
  expect(checks.map(c=>c.overlap)).toEqual([true,true,false,false]);
  expect(checks.map(c=>c.complete)).toEqual([false,false,true,false]);
  expect(checks[1].missingDescription).toBe(true);
  expect(checks[3].unresolved).toBe(true);
 });
});

it("uses identical normalized keys for fullwidth labels and grouped levels",()=>{
 const rows=[{label:"Ａ · Ｂ",description:"기존"}];
 expect(planLevelTemplate(rows,["A","B","C"],{kind:"semester"}).additions.map(r=>r.label)).toEqual(["C"]);
});
