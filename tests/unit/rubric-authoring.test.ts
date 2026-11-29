import {describe,it,expect} from "vitest";
import {rubricSummary,rubricTemplateTargets,applyRubricLevelTemplate} from "../../src/lib/rubric-authoring";
import type {RubricElement} from "../../src/lib/teaching";
const r=(id:string,points:number|null,levels:RubricElement["levels"]=[]):RubricElement=>({id,element:id,points,levels,note:""});
const source=r("a",25,[{id:"a1",label:"상",description:"근거를 제시한다",points:25},{id:"a2",label:"하",description:"근거 부족",points:10}]);
describe("rubric authoring",()=>{
 it("does not treat a missing element score as zero even when known scores match",()=>{
  expect(rubricSummary([r("a",25),r("b",null)],25,true)).toMatchObject({state:"incomplete",total:25,missing:1});
  expect(rubricSummary([r("a",25),r("b",0)],25,true)).toMatchObject({state:"complete",missing:0});
 });
 it("flags highest score mismatch and out-of-range levels",()=>{
  const result=rubricSummary([r("a",30,source.levels),r("b",20,source.levels)],50,true);
  expect(result.rows[0]).toMatchObject({max:25,min:10,maxMismatch:true});
  expect(result.rows[1]).toMatchObject({invalidScores:1,maxMismatch:true});
 });
 it("copies only selected empty structures, not descriptions or prior levels",()=>{
  const all=[source,r("b",25),r("c",20),r("d",25,source.levels)];
  expect(rubricTemplateTargets(all,"a",true,true).map(x=>x.id)).toEqual(["b"]);
  let n=0;const next=applyRubricLevelTemplate(all,"a",["b","c","d"],true,true,()=>String(++n));
  expect(next[1].levels).toEqual([{id:"1",label:"상",description:"",points:25},{id:"2",label:"하",description:"",points:10}]);
  expect(next[2]).toBe(all[2]);expect(next[3]).toBe(all[3]);expect(all[1].levels).toEqual([]);
  const names=applyRubricLevelTemplate(all,"a",["c"],false,true);
  expect(names[2].levels.map(x=>[x.label,x.points,x.description])).toEqual([["상",null,""],["하",null,""]]);
 });
 it("disallows score copying for descriptive evaluation and ambiguous level labels",()=>{
  const all=[source,r("b",25)];
  expect(applyRubricLevelTemplate(all,"a",["b"],true,false)).toBe(all);
  expect(rubricSummary(all,50,false)).toMatchObject({state:"descriptive",total:null});
  const duplicate={...source,levels:source.levels.map(l=>({...l,label:"상"}))};
  expect(rubricTemplateTargets([duplicate,all[1]],"a",false,true)).toEqual([]);
 });
});
