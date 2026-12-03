import {describe,expect,it} from "vitest";
import {newRequirement,newRule,ruleSummary,filterRequirements,parseRequirementDraft} from "../../src/lib/education-requirements-editor";
import {emptyEducationRequirements} from "../../src/lib/school-education-requirements";
const id=()=>crypto.randomUUID();
describe("school education requirement editor",()=>{
 it("summarizes multiple criteria without adding unlike quantities",()=>{
  const r=newRule(id);r.title="실시 횟수";r.period.kind="semester";r.metric={kind:"quantity",unit:"occurrence",amount:1,comparison:"at_least"};
  expect(ruleSummary(r)).toBe("학기별 · 1회 이상");
  r.metric={kind:"operation",description:"교육주간 운영"};r.period={kind:"specific_window",start:null,end:null,description:"5월 넷째 주"};
  expect(ruleSummary(r)).toBe("5월 넷째 주 · 교육주간 운영");
 });
 it("filters names, rule terms and strength independently and hides inactive records",()=>{
  const a={...newRequirement(id),name:"새 인식교육",rules:[{...newRule(id),title:"시민성",strength:"required" as const}]};
  const b={...newRequirement(id),name:"이전 교육",active:false};
  expect(filterRequirements([a,b],"시민성","required",false)).toEqual([a]);
  expect(filterRequirements([a,b],"","all",false)).toEqual([a]);
  expect(filterRequirements([a,b],"","all",true)).toEqual([a,b]);
 });
 it("rejects a different academic year and malformed import instead of replacing the draft",()=>{
  const value=emptyEducationRequirements(2026);
  expect(parseRequirementDraft(value,2026)).toEqual(value);
  expect(()=>parseRequirementDraft(value,2027)).toThrow("학년도");
  expect(()=>parseRequirementDraft({schema_version:1},2026)).toThrow();
 });
});
