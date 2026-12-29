import { z } from "zod";
import type { RubricElement } from "./teaching";

const text = (max = 2000) => z.string().max(max);
const amount = z.number().finite().min(0).max(10000).nullable();
const uuid = z.string().uuid();

export const deductionUnits = ["건당", "항목당", "회당", "고정"] as const;
export type DeductionUnit = (typeof deductionUnits)[number];

export const deductionRuleSchema = z
  .object({
    id: uuid,
    condition: text(500),
    deduction: amount,
    unit: z.enum(deductionUnits),
  })
  .strict();

export const cumulativeCriterionSchema = z
  .object({
    id: uuid,
    condition: text(500),
    points: amount,
  })
  .strict();

export const rubricScoringSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("levels") }).strict(),
  z
    .object({
      mode: z.literal("deduction"),
      base_points: amount,
      floor_points: amount.optional(),
      max_deduction: amount.optional(),
      rules: z.array(deductionRuleSchema).max(30),
    })
    .strict(),
  z
    .object({
      mode: z.literal("cumulative"),
      criteria: z.array(cumulativeCriterionSchema).max(30),
    })
    .strict(),
  z
    .object({
      mode: z.literal("free"),
      content: text(3000),
      max_points: amount,
      min_points: amount,
    })
    .strict(),
]);

export type RubricScoring = z.infer<typeof rubricScoringSchema>;
export type RubricScoringMode = RubricScoring["mode"];
export type DeductionRule = z.infer<typeof deductionRuleSchema>;
export type CumulativeCriterion = z.infer<typeof cumulativeCriterionSchema>;

export const rubricScoringModeLabels: Record<RubricScoringMode, string> = {
  levels: "수준별 배점형",
  deduction: "감점형",
  cumulative: "충족 기준 누적형",
  free: "자유 입력형",
};

/** Reference presets matching Korean middle/high school assessment plan documents. */
export const assessmentMethodPresets = [
  "실험·실습",
  "토론·토의",
  "포트폴리오",
  "프로젝트",
  "조사·발표",
  "서술·논술",
  "형성평가",
  "관찰평가",
  "자기평가",
  "동료평가",
] as const;

export const subjectCompetencyPresets = [
  "창의적 사고력",
  "비판적 사고력",
  "정보 활용 능력",
  "의사소통 및 협업 능력",
  "공동체·대인관계 역량",
  "자기관리 역량",
  "지식정보처리 역량",
  "심미적 감성 역량",
] as const;

const normalizeToken = (s: string) =>
  s
    .trim()
    .replace(/[·･•ㆍ]/g, "·")
    .replace(/\s+/g, " ");

/** Parse comma/newline-separated checkbox items into selected presets + custom leftovers. */
export function parsePresetSelections(
  raw: string,
  presets: readonly string[],
): { selected: string[]; custom: string[] } {
  const normalizedPresets = new Map(presets.map((p) => [normalizeToken(p), p]));
  const tokens = raw
    .split(/[,/\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const selected: string[] = [];
  const custom: string[] = [];
  for (const token of tokens) {
    const matched = normalizedPresets.get(normalizeToken(token));
    if (matched) {
      if (!selected.includes(matched)) selected.push(matched);
    } else if (!custom.includes(token)) {
      custom.push(token);
    }
  }
  return { selected, custom };
}

export function formatPresetSelections(selected: readonly string[], custom: readonly string[]): string {
  return [...selected, ...custom.map((s) => s.trim()).filter(Boolean)].join(", ");
}

/** Render HWPX / Print checkbox text like "☑ 프로젝트   □ 서술·논술". */
export function formatCheckboxLine(raw: string, presets: readonly string[]): string {
  const { selected, custom } = parsePresetSelections(raw, presets);
  const set = new Set(selected);
  const boxes = presets.map((p) => `${set.has(p) ? "☑" : "□"} ${p}`);
  if (custom.length) {
    boxes.push(...custom.map((c) => `☑ ${c}`));
  }
  return boxes.join("   ");
}

const isValidNumber = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 10000;
const round = (n: number) => Number(n.toFixed(6));

export function getRubricScoringMode(element: Pick<RubricElement, "scoring">): RubricScoringMode {
  return element.scoring?.mode ?? "levels";
}

export function hasScoringContent(element: RubricElement): boolean {
  const mode = getRubricScoringMode(element);
  if (mode === "levels") {
    return element.levels.some((l) => l.description.trim().length > 0 || l.points !== null);
  }
  if (mode === "deduction" && element.scoring?.mode === "deduction") {
    return (
      element.scoring.rules.some((r) => r.condition.trim().length > 0 || r.deduction !== null) ||
      element.scoring.floor_points != null ||
      element.scoring.max_deduction != null
    );
  }
  if (mode === "cumulative" && element.scoring?.mode === "cumulative") {
    return element.scoring.criteria.some((c) => c.condition.trim().length > 0 || c.points !== null);
  }
  if (mode === "free" && element.scoring?.mode === "free") {
    return element.scoring.content.trim().length > 0 || element.scoring.min_points !== null;
  }
  return false;
}

export function switchRubricScoringMode(
  element: RubricElement,
  nextMode: RubricScoringMode,
  makeId: () => string = () => crypto.randomUUID(),
): RubricElement {
  const currentMode = getRubricScoringMode(element);
  if (currentMode === nextMode) return element;

  const basePoints = element.points;
  if (nextMode === "levels") {
    const levels = element.levels.length
      ? element.levels
      : [
          { id: makeId(), label: "수준 1", description: "", points: basePoints },
          { id: makeId(), label: "수준 2", description: "", points: null },
          { id: makeId(), label: "수준 3", description: "", points: null },
          { id: makeId(), label: "수준 4", description: "", points: null },
        ];
    const next: RubricElement = { ...element, levels };
    delete next.scoring;
    return next;
  }

  if (nextMode === "deduction") {
    return {
      ...element,
      levels: [],
      scoring: {
        mode: "deduction",
        base_points: basePoints,
        floor_points: 0,
        max_deduction: null,
        rules: [{ id: makeId(), condition: "", deduction: 1, unit: "건당" }],
      },
    };
  }

  if (nextMode === "cumulative") {
    return {
      ...element,
      levels: [],
      scoring: {
        mode: "cumulative",
        criteria: [{ id: makeId(), condition: "", points: basePoints }],
      },
    };
  }

  return {
    ...element,
    levels: [],
    scoring: {
      mode: "free",
      content: "",
      max_points: basePoints,
      min_points: 0,
    },
  };
}

export type RubricElementBounds = {
  mode: RubricScoringMode;
  max: number | null;
  min: number | null;
  missingScores: number;
  invalidScores: number;
  maxMismatch: boolean;
};

/** Compute effective max & min score for any rubric element regardless of scoring mode. */
export function rubricElementBounds(
  element: RubricElement,
  weighted: boolean,
): RubricElementBounds {
  const mode = getRubricScoringMode(element);
  const close = (a: number, b: number) => Math.abs(a - b) <= 0.000001;

  if (!weighted) {
    return {
      mode,
      max: null,
      min: null,
      missingScores: 0,
      invalidScores: 0,
      maxMismatch: false,
    };
  }

  if (mode === "deduction" && element.scoring?.mode === "deduction") {
    const base = isValidNumber(element.scoring.base_points)
      ? element.scoring.base_points
      : isValidNumber(element.points)
        ? element.points
        : null;
    const floor = element.scoring.floor_points ?? null;
    const maxDed = element.scoring.max_deduction ?? null;
    const rules = element.scoring.rules;

    let invalidScores = 0;
    let missingScores = base === null ? 1 : 0;
    if (floor !== null && (!isValidNumber(floor) || (base !== null && floor > base))) invalidScores++;
    if (maxDed !== null && (!isValidNumber(maxDed) || (base !== null && maxDed > base))) invalidScores++;
    for (const r of rules) {
      if (r.deduction === null) missingScores++;
      else if (!isValidNumber(r.deduction)) invalidScores++;
    }

    let min: number | null = null;
    if (base !== null) {
      const floorVal = isValidNumber(floor) ? floor : 0;
      if (isValidNumber(maxDed)) {
        min = round(Math.max(floorVal, Math.max(0, base - maxDed)));
      } else if (rules.length > 0 && rules.every((r) => r.unit === "고정" && isValidNumber(r.deduction))) {
        const fixedTotal = rules.reduce((sum, r) => sum + (r.deduction ?? 0), 0);
        min = round(Math.max(floorVal, Math.max(0, base - fixedTotal)));
      } else {
        min = round(Math.min(base, floorVal));
      }
    }

    return {
      mode,
      max: base,
      min,
      missingScores,
      invalidScores,
      maxMismatch: base !== null && isValidNumber(element.points) && !close(base, element.points),
    };
  }

  if (mode === "cumulative" && element.scoring?.mode === "cumulative") {
    const criteria = element.scoring.criteria;
    const missingScores = criteria.filter((c) => c.points === null).length;
    const invalidScores = criteria.filter((c) => c.points !== null && !isValidNumber(c.points)).length;
    const sum = criteria.length > 0 && missingScores === 0 && invalidScores === 0
      ? round(criteria.reduce((acc, c) => acc + (c.points ?? 0), 0))
      : null;
    const effectiveMax = sum ?? (isValidNumber(element.points) ? element.points : null);
    return {
      mode,
      max: effectiveMax,
      min: criteria.length > 0 ? 0 : null,
      missingScores,
      invalidScores,
      maxMismatch: sum !== null && isValidNumber(element.points) && !close(sum, element.points),
    };
  }

  if (mode === "free" && element.scoring?.mode === "free") {
    const max = isValidNumber(element.scoring.max_points)
      ? element.scoring.max_points
      : isValidNumber(element.points)
        ? element.points
        : null;
    const min = isValidNumber(element.scoring.min_points) ? element.scoring.min_points : null;
    let missingScores = 0;
    let invalidScores = 0;
    if (max === null) missingScores++;
    if (min === null) missingScores++;
    if (max !== null && min !== null && min > max) invalidScores++;
    return {
      mode,
      max,
      min,
      missingScores,
      invalidScores,
      maxMismatch: max !== null && isValidNumber(element.points) && !close(max, element.points),
    };
  }

  // Default: levels mode
  const scores = element.levels.map((l) => l.points);
  const complete = scores.length > 0 && scores.every(isValidNumber);
  const max = complete ? Math.max(...(scores as number[])) : null;
  const min = complete ? Math.min(...(scores as number[])) : null;
  return {
    mode: "levels",
    max,
    min,
    missingScores: scores.filter((x) => x === null).length,
    invalidScores: scores.filter(
      (x) => x !== null && (!isValidNumber(x) || (isValidNumber(element.points) && x > element.points)),
    ).length,
    maxMismatch: max !== null && isValidNumber(element.points) && !close(max, element.points),
  };
}

/** Human-readable text summary of non-level scoring criteria for Print / HWPX / Reader views. */
export function describeRubricScoring(element: RubricElement, weighted: boolean): string {
  const mode = getRubricScoringMode(element);
  if (mode === "deduction" && element.scoring?.mode === "deduction") {
    const base = element.scoring.base_points ?? element.points;
    const header = weighted && base != null ? `[감점형 · 기본 배점 ${base}점]` : "[감점형]";
    const lines = element.scoring.rules
      .filter((r) => r.condition.trim() || r.deduction != null)
      .map((r) => {
        const ded = r.deduction != null ? ` (-${r.deduction}점 / ${r.unit})` : ` (${r.unit})`;
        return `• ${r.condition.trim() || "감점 조건"}${ded}`;
      });
    const limits: string[] = [];
    if (element.scoring.max_deduction != null) limits.push(`최대 감점 ${element.scoring.max_deduction}점`);
    if (element.scoring.floor_points != null) limits.push(`최저점 ${element.scoring.floor_points}점`);
    return [header, ...lines, limits.length ? `※ ${limits.join(" · ")}` : ""].filter(Boolean).join("\n");
  }
  if (mode === "cumulative" && element.scoring?.mode === "cumulative") {
    const header = "[충족 기준 누적형]";
    const lines = element.scoring.criteria
      .filter((c) => c.condition.trim() || c.points != null)
      .map((c) => `• ${c.condition.trim() || "충족 기준"}${weighted && c.points != null ? ` (+${c.points}점)` : ""}`);
    return [header, ...lines].join("\n");
  }
  if (mode === "free" && element.scoring?.mode === "free") {
    const range =
      weighted && (element.scoring.max_points != null || element.scoring.min_points != null)
        ? ` (최고 ${element.scoring.max_points ?? "—"}점 / 최저 ${element.scoring.min_points ?? "—"}점)`
        : "";
    return [`[자유 입력형${range}]`, element.scoring.content.trim()].filter(Boolean).join("\n");
  }
  return "";
}
