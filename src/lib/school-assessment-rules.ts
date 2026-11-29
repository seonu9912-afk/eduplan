import { z } from "zod";

const percent = z.number().finite().min(0).max(100);
const band = z.object({
  label: z.string().trim().min(1).max(30),
  minimum: percent,
}).strict();

const achievementProfile = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(120),
  bands: z.array(band).min(1).max(30),
}).strict().superRefine((profile, ctx) => {
  const labels = new Set<string>();
  profile.bands.forEach((entry, index) => {
    if (labels.has(entry.label)) {
      ctx.addIssue({ code: "custom", path: ["bands", index, "label"], message: "성취도 명칭이 중복됩니다." });
    }
    labels.add(entry.label);
    if (index > 0 && profile.bands[index - 1].minimum <= entry.minimum) {
      ctx.addIssue({ code: "custom", path: ["bands", index, "minimum"], message: "기준 성취율은 높은 값부터 서로 다르게 입력하세요." });
    }
  });
  if (profile.bands.at(-1)?.minimum !== 0) {
    ctx.addIssue({ code: "custom", path: ["bands"], message: "마지막 성취도는 0%부터 적용해야 합니다." });
  }
});

const writtenRule = z.object({
  minimum: percent,
  category: z.enum(["essay","response"]).optional(),
  basis: z.enum(["each_exam", "exam_total", "semester_total"]),
  include_performance: z.boolean(),
  exempt_without_exam: z.boolean(),
}).strict().superRefine((rule, ctx) => {
  if (rule.include_performance && rule.basis !== "semester_total") {
    ctx.addIssue({ code: "custom", path: ["include_performance"], message: "수행평가 포함은 학기말 전체 성적 기준에서만 가능합니다." });
  }
});

export const schoolAssessmentRulesSchema = z.object({
  schema_version: z.literal(1),
  performance_minimum: percent.nullable(),
  written_rule: writtenRule.nullable(),
  achievement_profiles: z.array(achievementProfile).max(30),
  basic_score_policy: z.enum(["unspecified", "allowed", "required", "prohibited"]),
  basic_score_note: z.string().max(5000),
  additional_note: z.string().max(5000),
}).strict().superRefine((rules, ctx) => {
  const ids = new Set<string>();
  for (const [index, profile] of rules.achievement_profiles.entries()) {
    if (ids.has(profile.id)) {
      ctx.addIssue({ code: "custom", path: ["achievement_profiles", index, "id"], message: "성취도 유형 식별자가 중복됩니다." });
    }
    ids.add(profile.id);
  }
});

export type SchoolAssessmentRules = z.infer<typeof schoolAssessmentRulesSchema>;

export function emptySchoolAssessmentRules(): SchoolAssessmentRules {
  return {
    schema_version: 1,
    performance_minimum: null,
    written_rule: null,
    achievement_profiles: [],
    basic_score_policy: "unspecified",
    basic_score_note: "",
    additional_note: "",
  };
}

export type AssessmentRuleInput = {
  id: string;
  name: string;
  type: "정기시험" | "수행평가" | "기타";
  ratio: number | null;
  points: number | null;
  // Explicit planned points only. Unknown is not equivalent to zero.
  response_points?: number | null;
  response_points_mode?: "exact" | "minimum" | "undecided";
  written_points?: number | null;
  written_points_mode?: "exact" | "minimum" | "undecided";
};
export type AssessmentRuleResult = {
  rule: "performance" | "written";
  status: "pass" | "fail" | "review" | "not_applicable";
  minimum: number;
  actual: number | null;
  lower_bound?: boolean;
  assessment_id?: string;
  message: string;
};

const tolerance = 0.000001;
const validPercent = (value: number | null): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

function validWritten(item: AssessmentRuleInput): boolean {
  return item.written_points_mode !== "undecided" && typeof item.points === "number" && Number.isFinite(item.points) && item.points > 0 &&
    typeof item.written_points === "number" && Number.isFinite(item.written_points) &&
    item.written_points >= 0 && item.written_points <= item.points;
}

function decision(rule: AssessmentRuleResult["rule"], minimum: number, actual: number | null, label: string, id?: string, lowerBound = false): AssessmentRuleResult {
  if (actual === null) return { rule, status: "review", minimum, actual, assessment_id: id, message: label + ": 반영 비율 또는 배점 정보 확인 필요" };
  const passed = actual + tolerance >= minimum;
  return { rule, status: passed ? "pass" : lowerBound ? "review" : "fail", minimum, actual, assessment_id: id, ...(lowerBound ? { lower_bound: true } : {}), message: label + (passed ? ": 학교 기준 충족" : lowerBound ? ": 현재 보장된 최소값으로는 충족 여부를 확인할 수 없습니다." : ": 학교 최소 기준 미충족") };
}

export function checkSchoolAssessmentRules(
  rules: SchoolAssessmentRules,
  evaluation: { mode: "weighted" | "descriptive"; items: readonly AssessmentRuleInput[] },
): AssessmentRuleResult[] {
  // Descriptive assessments do not have semester-grade weights.
  if (evaluation.mode !== "weighted") return [];
  const results: AssessmentRuleResult[] = [];
  const items = evaluation.items;
  const allWeightsKnown = items.length > 0 && items.every(item => validPercent(item.ratio));
  const total = allWeightsKnown ? items.reduce((sum, item) => sum + item.ratio!, 0) : null;
  const completeWeights = total !== null && Math.abs(total - 100) <= tolerance;
  if (rules.performance_minimum !== null) {
    const actual = completeWeights
      ? items.filter(item => item.type === "수행평가").reduce((sum, item) => sum + item.ratio!, 0)
      : null;
    results.push(decision("performance", rules.performance_minimum, actual, "수행평가 반영 비율"));
  }
  const written = rules.written_rule;
  if (!written) return results;
  const category=written.category??"essay";
  const label=category==="response"?"서답형":"서·논술형";
  const metricItems=category==="response"?items.map(item=>({...item,written_points:item.response_points,written_points_mode:item.response_points_mode})):items;
  const exams = metricItems.filter(item => item.type === "정기시험");
  const applicable = written.basis === "semester_total" && written.include_performance
    ? metricItems.filter(item => item.type === "정기시험" || item.type === "수행평가")
    : exams;
  if (!items.length || !completeWeights) {
    results.push(decision("written", written.minimum, null, label+" 평가"));
    return results;
  }
  if (!exams.length && written.exempt_without_exam) {
    results.push({ rule: "written", status: "not_applicable", minimum: written.minimum, actual: null, message: "지필평가 미실시 교과에 대한 학교 규정상 예외" });
    return results;
  }
  if (written.basis === "each_exam") {
    if (!exams.length) results.push(decision("written", written.minimum, null, "지필평가 실시 여부 확인"));
    for (const exam of exams) {
      results.push(decision("written", written.minimum, validWritten(exam) ? 100 * exam.written_points! / exam.points! : null, exam.name || "정기시험", exam.id, exam.written_points_mode === "minimum"));
    }
    return results;
  }
  if (!applicable.every(item => validPercent(item.ratio) && validWritten(item))) {
    results.push(decision("written", written.minimum, null, label+" 평가"));
    return results;
  }
  const contribution = applicable.reduce((sum, item) => sum + item.ratio! * item.written_points! / item.points!, 0);
  const examWeight = exams.reduce((sum, item) => sum + item.ratio!, 0);
  const actual = written.basis === "semester_total" ? contribution : examWeight > 0 ? 100 * contribution / examWeight : null;
  results.push(decision("written", written.minimum, actual, label+" 평가 반영 비율", undefined, applicable.some(item => item.written_points_mode === "minimum")));
  return results;
}

/** Explicitly copy a chosen school profile into the existing plan's editable score bands.
 * Do not update historical plans when school rules change. */
export function achievementProfileScoreBands(profile: SchoolAssessmentRules["achievement_profiles"][number]) {
  return profile.bands.map((band, index) => ({
    label: band.label,
    description: band.minimum + "% 이상 " + (index === 0 ? "100% 이하" : profile.bands[index - 1].minimum + "% 미만"),
  }));
}
