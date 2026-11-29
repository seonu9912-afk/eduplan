import {describe,it,expect} from "vitest";
import {emptyScorePolicy,basicScoreLabel,scorePolicyIssues,basicScoreRuleWarnings,assessmentScorePolicySchema} from "../../src/lib/assessment-score-policy";
import {emptyAssessment} from "../../src/lib/teaching";
describe("assessment score policy",()=>{
 it("distinguishes no separate score, unset and explicit zero",()=>{
  const p=emptyScorePolicy();
  expect(basicScoreLabel(undefined)).toBe("미설정");
  expect(basicScoreLabel({...p,basic_mode:"none"})).toBe("별도 기본점수 없음");
  expect(basicScoreLabel({...p,basic_mode:"fixed",basic_points:0})).toBe("0점");
 });
 it("checks fixed bounds and rule text only in weighted assessments",()=>{
  const item={...emptyAssessment(),points:25,score_policy:{...emptyScorePolicy(),basic_mode:"fixed" as const,basic_points:30}};
  expect(scorePolicyIssues(item,true)).toHaveLength(1);
  expect(scorePolicyIssues(item,false)).toEqual([]);
  expect(scorePolicyIssues({...item,score_policy:{...item.score_policy,basic_points:0}},true)).toEqual([]);
  expect(scorePolicyIssues({...item,score_policy:{...item.score_policy,basic_mode:"rule"}},true)).toHaveLength(1);
 });
 it("flags school-policy applicability for review and rejects extra fields",()=>{
  const item={...emptyAssessment(),score_policy:{...emptyScorePolicy(),basic_mode:"none" as const}};
  expect(basicScoreRuleWarnings({mode:"weighted",items:[item]},"required")).toHaveLength(1);
  expect(basicScoreRuleWarnings({mode:"descriptive",items:[item]},"required")).toEqual([]);
  expect(assessmentScorePolicySchema.safeParse({...emptyScorePolicy(),extra:1}).success).toBe(false);
 });
});
