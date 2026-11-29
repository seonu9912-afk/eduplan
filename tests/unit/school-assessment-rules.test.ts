import { describe, expect, it } from "vitest";
import { achievementProfileScoreBands, checkSchoolAssessmentRules, emptySchoolAssessmentRules, schoolAssessmentRulesSchema, type AssessmentRuleInput, type SchoolAssessmentRules } from "../../src/lib/school-assessment-rules";

const item = (id: string, type: AssessmentRuleInput["type"], ratio: number | null, written_points?: number | null): AssessmentRuleInput =>
  ({ id, name: id, type, ratio, points: 100, written_points });
const evaluate = (rules: SchoolAssessmentRules, items: AssessmentRuleInput[]) =>
  checkSchoolAssessmentRules(rules, { mode: "weighted", items });
const written = (basis: NonNullable<SchoolAssessmentRules["written_rule"]>["basis"], minimum: number) =>
  ({ ...emptySchoolAssessmentRules(), written_rule: { basis, minimum, include_performance: false, exempt_without_exam: false } });

describe("school assessment rules", () => {
  it("does not invent a school rule", () => {
    const rules = emptySchoolAssessmentRules();
    expect(schoolAssessmentRulesSchema.safeParse(rules).success).toBe(true);
    expect(evaluate(rules, [])).toEqual([]);
  });
  it("supports performance-only courses and a minimum rather than an exact ratio", () => {
    const rules = { ...emptySchoolAssessmentRules(), performance_minimum: 30 };
    expect(evaluate(rules, [item("a", "수행평가", 50), item("b", "수행평가", 50)])[0]).toMatchObject({ status: "pass", actual: 100 });
    expect(evaluate(rules, [item("a", "정기시험", 80), item("b", "수행평가", 20)])[0]).toMatchObject({ status: "fail", actual: 20 });
  });
  it("keeps incomplete plans in review rather than silently counting missing weights as zero", () => {
    const rules = { ...emptySchoolAssessmentRules(), performance_minimum: 30 };
    expect(evaluate(rules, [item("a", "수행평가", null)])[0].status).toBe("review");
    expect(evaluate(rules, [item("a", "수행평가", 30)])[0].status).toBe("review");
  });
  it("does not impose numeric rules on descriptive evaluations", () => {
    expect(checkSchoolAssessmentRules({ ...emptySchoolAssessmentRules(), performance_minimum: 30 }, { mode: "descriptive", items: [] })).toEqual([]);
  });
  it("calculates the Bunseong example using semester weights, not the exam's internal percentage", () => {
    const items = [item("first", "정기시험", 35, 72), item("second", "정기시험", 35, 72), item("performance", "수행평가", 30)];
    const result = evaluate(written("semester_total", 50), items)[0];
    expect(result.status).toBe("pass");
    expect(result.actual).toBeCloseTo(50.4);
  });
  it("supports different exam weights and checks each exam independently when configured", () => {
    const items = [item("first", "정기시험", 30, 100), item("second", "정기시험", 40, 50), item("performance", "수행평가", 30)];
    expect(evaluate(written("each_exam", 60), items).map(result => result.status)).toEqual(["pass", "fail"]);
    expect(evaluate(written("exam_total", 70), items)[0].actual).toBeCloseTo(100 * 50 / 70);
  });
  it("distinguishes absent written points from explicit zero", () => {
    const rules = written("semester_total", 20);
    expect(evaluate(rules, [item("a", "정기시험", 100)])[0].status).toBe("review");
    expect(evaluate(rules, [item("a", "정기시험", 100, 0)])[0].status).toBe("fail");
  });
  it("only exempts no-exam courses when configured", () => {
    const base = written("semester_total", 20);
    const rules = { ...base, written_rule: { ...base.written_rule!, exempt_without_exam: true } };
    expect(evaluate(rules, [item("a", "수행평가", 100)])[0].status).toBe("not_applicable");
    expect(evaluate(base, [item("a", "수행평가", 100)])[0].status).toBe("fail");
  });
  it("counts written performance tasks only under a configured semester-wide rule", () => {
    const base = written("semester_total", 30);
    const rules = { ...base, written_rule: { ...base.written_rule!, include_performance: true } };
    const items = [item("a", "정기시험", 60, 25), item("b", "수행평가", 40, 50)];
    expect(evaluate(rules, items)[0]).toMatchObject({ status: "pass", actual: 35 });
  });
  it("rejects invalid or duplicate achievement thresholds", () => {
    const base = emptySchoolAssessmentRules();
    expect(schoolAssessmentRulesSchema.safeParse({ ...base, achievement_profiles: [{ id: "five", name: "5단계", bands: [{ label: "A", minimum: 90 }, { label: "B", minimum: 0 }] }] }).success).toBe(true);
    expect(schoolAssessmentRulesSchema.safeParse({ ...base, achievement_profiles: [{ id: "bad", name: "중복", bands: [{ label: "A", minimum: 90 }, { label: "A", minimum: 90 }] }] }).success).toBe(false);
  });
});

describe("explicit achievement profile application", () => {
  it("creates continuous non-overlapping editable bands without changing source profile", () => {
    const profile = { id: "general", name: "일반 교과", bands: [{label:"A",minimum:90},{label:"B",minimum:80},{label:"C",minimum:0}] };
    expect(achievementProfileScoreBands(profile)).toEqual([
      {label:"A",description:"90% 이상 100% 이하"},
      {label:"B",description:"80% 이상 90% 미만"},
      {label:"C",description:"0% 이상 80% 미만"},
    ]);
    expect(profile.bands[0].minimum).toBe(90);
  });
});

describe("planned minimum written scores",()=>{
  it("passes a guaranteed minimum and marks an insufficient lower bound for review",()=>{
    const exam={...item("exam","정기시험",40,40),written_points_mode:"minimum" as const};
    const items=[exam,item("performance","수행평가",60)];
    expect(evaluate(written("each_exam",40),items)[0]).toMatchObject({status:"pass",actual:40,lower_bound:true});
    expect(evaluate(written("semester_total",16),items)[0]).toMatchObject({status:"pass",actual:16,lower_bound:true});
    expect(evaluate(written("semester_total",20),items)[0]).toMatchObject({status:"review",actual:16,lower_bound:true});
    expect(evaluate(written("each_exam",40),[{...exam,written_points_mode:"undecided"},items[1]])[0].status).toBe("review");
  });
});
