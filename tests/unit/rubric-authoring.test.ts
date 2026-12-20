import {describe,it,expect} from "vitest";
import { rubricSummary, rubricTemplateTargets, applyRubricLevelTemplate, planRubricScores, spacedRubricScores, mergeRubricLevels, scoreLevels, minimumLevelTotal } from "../../src/lib/rubric-authoring";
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

describe("per-element scores", () => {
  it("preserves explicit intervals, decimals, zero, and the order of the judgments", () => {
    expect(planRubricScores("40 / 35 / 25 / 10", null, 0)).toEqual({points:40, scores:[40,35,25,10]});
    expect(planRubricScores("0, 2.25\t3.1\n8 · 10", 12, 2)).toEqual({points:12, scores:[0,2.25,3.1,8,10]});
    expect(planRubricScores("0", 0, 0)).toEqual({points:0,scores:[0]});
    expect(planRubricScores("11/6/2", 10, 0)).toHaveProperty("error");
    expect(planRubricScores("10/6", 10, 3)).toHaveProperty("error");
    expect(planRubricScores(Array(51).fill(1).join("/"), 1, 0)).toHaveProperty("error");
    for (const invalid of ["", "10 // 5", "10 / / 5", "10 / -2", "10 /", "10, ,2", "10001", "abc", "1e2"]) {
      expect(planRubricScores(invalid, null, 0),invalid).toHaveProperty("error");
    }
  });

  it("preserves ids, judgments and other criteria, and never truncates authored levels", () => {
    const levels=scoreLevels(source.levels,[25,13.5,0]);
    expect(levels[1]).toEqual({...source.levels[1],points:13.5});
    expect(levels[2]).toMatchObject({description:"",label:"수준 3",points:0});
    expect(source.levels[1].points).toBe(10);
    expect(scoreLevels(levels,[25])).toBe(levels);
    expect(minimumLevelTotal([source,r("b",25,levels)])).toBe(10);
    expect(minimumLevelTotal([source,r("b",25)])).toBeNull();
    expect(minimumLevelTotal([r("a",25,[{...levels[0],points:null}])])).toBeNull();
  });

  it("supports optional fixed intervals and rejects negative or impossible series", () => {
    expect(spacedRubricScores(0.3,4,0.1)).toEqual({points:0.3,scores:[0.3,0.2,0.1,0]});
    expect(spacedRubricScores(20,4,7)).toHaveProperty("error");
    expect(spacedRubricScores(null,4,3)).toHaveProperty("error");
    expect(spacedRubricScores(20,3,0)).toHaveProperty("error");
    expect(spacedRubricScores(20,2.5,1)).toHaveProperty("error");
  });

  it("combines adjacent judgments without silently losing text or exceeding schema limits", () => {
    expect(mergeRubricLevels(source.levels,0)).toEqual([
      {id:"a1",label:"상 / 하",description:"근거를 제시한다\n근거 부족",points:25},
    ]);
    expect(mergeRubricLevels(source.levels,1)).toBeNull();
    const tooLong={...source.levels[1],description:"가".repeat(3000)};
    expect(mergeRubricLevels([source.levels[0],tooLong],0)).toBeNull();
  });
});
