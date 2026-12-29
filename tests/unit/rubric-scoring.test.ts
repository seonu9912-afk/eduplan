import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { XMLValidator } from "fast-xml-parser";
import {
  assessmentMethodPresets,
  describeRubricScoring,
  formatCheckboxLine,
  formatPresetSelections,
  getRubricScoringMode,
  hasScoringContent,
  parsePresetSelections,
  rubricElementBounds,
  subjectCompetencyPresets,
  switchRubricScoringMode,
} from "../../src/lib/rubric-scoring";
import { minimumLevelTotal, rubricSummary } from "../../src/lib/rubric-authoring";
import {
  emptyAssessment,
  emptyTeachingDocument,
  teachingDocumentSchema,
  type RubricElement,
} from "../../src/lib/teaching";
import { buildTeachingReport } from "../../src/lib/teaching-report";
import { exportTeachingHwpx } from "../../src/lib/teaching-hwpx";
import { teachingPrintHtml } from "../../src/lib/teaching-print-html";
import type { Context, Row } from "../../src/lib/models";

const uid = (n: number) => `88880000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("multi-mode rubric scoring and checkbox helpers", () => {
  it("computes bounds and totals across mixed levels, deduction, cumulative, and free elements", () => {
    const levelEl: RubricElement = {
      id: uid(1),
      element: "개념 이해",
      points: 25,
      note: "",
      levels: [
        { id: uid(11), label: "수준 1", description: "정확히 이해", points: 25 },
        { id: uid(12), label: "수준 2", description: "대체로 이해", points: 20 },
        { id: uid(13), label: "수준 3", description: "일부 이해", points: 15 },
        { id: uid(14), label: "수준 4", description: "미흡", points: 10 },
      ],
    };

    const deductionEl: RubricElement = {
      id: uid(2),
      element: "맞춤법 및 형식",
      points: 25,
      note: "",
      levels: [],
      scoring: {
        mode: "deduction",
        base_points: 25,
        floor_points: 10,
        max_deduction: 15,
        rules: [
          { id: uid(21), condition: "맞춤법 오류", deduction: 1, unit: "건당" },
          { id: uid(22), condition: "분량 미달", deduction: 5, unit: "고정" },
        ],
      },
    };

    const cumulativeEl: RubricElement = {
      id: uid(3),
      element: "자료 조사 충족",
      points: 25,
      note: "",
      levels: [],
      scoring: {
        mode: "cumulative",
        criteria: [
          { id: uid(31), condition: "출처 2건 이상 표기", points: 10 },
          { id: uid(32), condition: "핵심 근거 정리", points: 15 },
        ],
      },
    };

    const freeEl: RubricElement = {
      id: uid(4),
      element: "종합 발표 태도",
      points: 25,
      note: "",
      levels: [],
      scoring: {
        mode: "free",
        content: "발표 전달력과 질의응답 성실도를 종합 평가",
        max_points: 25,
        min_points: 5,
      },
    };

    const elements = [levelEl, deductionEl, cumulativeEl, freeEl];
    expect(rubricElementBounds(levelEl, true)).toMatchObject({ mode: "levels", max: 25, min: 10, maxMismatch: false });
    expect(rubricElementBounds(deductionEl, true)).toMatchObject({ mode: "deduction", max: 25, min: 10, maxMismatch: false });
    expect(rubricElementBounds(cumulativeEl, true)).toMatchObject({ mode: "cumulative", max: 25, min: 0, maxMismatch: false });
    expect(rubricElementBounds(freeEl, true)).toMatchObject({ mode: "free", max: 25, min: 5, maxMismatch: false });

    const summary = rubricSummary(elements, 100, true);
    expect(summary.total).toBe(100);
    expect(summary.state).toBe("complete");
    expect(minimumLevelTotal(elements)).toBe(25); // 10 + 10 + 0 + 5

    // Deduction with only fixed rules calculates base - fixedTotal clamped by floor
    const fixedOnly: RubricElement = {
      ...deductionEl,
      scoring: {
        mode: "deduction",
        base_points: 25,
        floor_points: 5,
        max_deduction: null,
        rules: [
          { id: uid(23), condition: "제목 누락", deduction: 3, unit: "고정" },
          { id: uid(24), condition: "출처 누락", deduction: 4, unit: "고정" },
        ],
      },
    };
    expect(rubricElementBounds(fixedOnly, true).min).toBe(18);
  });

  it("switches scoring modes cleanly and omits scoring property when returning to default levels", () => {
    const base: RubricElement = {
      id: uid(5),
      element: "요소",
      points: 30,
      note: "",
      levels: [{ id: uid(51), label: "상", description: "우수", points: 30 }],
    };
    expect(getRubricScoringMode(base)).toBe("levels");
    expect(hasScoringContent(base)).toBe(true);

    const ded = switchRubricScoringMode(base, "deduction", () => uid(52));
    expect(ded.scoring?.mode).toBe("deduction");
    expect(ded.levels).toEqual([]);

    const cum = switchRubricScoringMode(ded, "cumulative", () => uid(53));
    expect(cum.scoring?.mode).toBe("cumulative");

    const free = switchRubricScoringMode(cum, "free", () => uid(54));
    expect(free.scoring?.mode).toBe("free");

    const back = switchRubricScoringMode(free, "levels", () => uid(55));
    expect(back.scoring).toBeUndefined();
    expect(back.levels).toHaveLength(4);
    expect(back.levels[0].points).toBe(30);
  });

  it("parses and formats checkbox presets without losing custom selections", () => {
    const parsed = parsePresetSelections("프로젝트, 서술·논술, 독서 감상문", assessmentMethodPresets);
    expect(parsed.selected).toEqual(["프로젝트", "서술·논술"]);
    expect(parsed.custom).toEqual(["독서 감상문"]);
    expect(formatPresetSelections(parsed.selected, parsed.custom)).toBe("프로젝트, 서술·논술, 독서 감상문");

    const line = formatCheckboxLine("프로젝트, 독서 감상문", assessmentMethodPresets);
    expect(line).toContain("☑ 프로젝트");
    expect(line).toContain("□ 실험·실습");
    expect(line).toContain("☑ 독서 감상문");

    const compLine = formatCheckboxLine("창의적 사고력", subjectCompetencyPresets);
    expect(compLine).toContain("☑ 창의적 사고력");
    expect(compLine).toContain("□ 비판적 사고력");
  });

  it("validates annual report mode and exports horizontal merged multi-mode rubrics to valid HWPX & print HTML", async () => {
    const context = {
      year: { year: 2026 },
      workspace: { name: "한빛중학교" },
      classes: [],
      teaching: {
        classes: [],
        standards: [
          {
            id: uid(90),
            code: "[9국01-01]",
            content: "담화의 개념과 특성을 이해한다.",
            curriculum_version: "2022 개정",
          },
        ],
      },
    } as unknown as Context;
    const course = {
      id: uid(91),
      grade: 1,
      semester: 0,
      subject_name: "국어",
      teacher_name: "김선생",
      plan_scope: "grade",
    } as Row<"teaching_courses">;

    const doc = emptyTeachingDocument(0);
    const stage1 = { id: uid(60), title: "1단계", description: "개념 정리" };
    const item = {
      ...emptyAssessment(),
      id: uid(61),
      name: "품사 탐구 프로젝트",
      type: "수행평가" as const,
      period: "3~4월",
      ratio: 50,
      points: 100,
      standard_ids: [uid(90)],
      stages: [stage1],
      detail: {
        lessons: 4,
        unit_content: "품사의 갈래와 특성",
        methods: "프로젝트, 서술·논술",
        competencies: "창의적 사고력, 의사소통 및 협업 능력",
        standard_levels: [{ label: "A", description: "품사를 정확히 분류한다.", standard_id: uid(90) }],
      },
      rubric: [
        {
          id: uid(70),
          stage_id: stage1.id,
          element: "개념 이해",
          points: 50,
          note: "",
          levels: [
            { id: uid(71), label: "수준 1", description: "모두 정확", points: 50 },
            { id: uid(72), label: "수준 2", description: "대체로 정확", points: 35 },
          ],
        },
        {
          id: uid(73),
          stage_id: stage1.id,
          element: "형식 준수",
          points: 50,
          note: "",
          levels: [],
          scoring: {
            mode: "deduction" as const,
            base_points: 50,
            floor_points: 20,
            max_deduction: 30,
            rules: [{ id: uid(74), condition: "오탈자", deduction: 2, unit: "건당" as const }],
          },
        },
      ],
    };
    doc.evaluations[0].items = [item];
    doc.evaluations[1].items = [
      { ...emptyAssessment(), id: uid(62), name: "한 학기 한 권 읽기", type: "수행평가", period: "수시", ratio: 100, points: 100 },
    ];

    // Schema must accept multi-mode scoring
    expect(teachingDocumentSchema.safeParse(doc).success).toBe(true);
    expect(describeRubricScoring(item.rubric[1], true)).toContain("[감점형");

    // 1) Annual report mode
    const annualReport = buildTeachingReport(context, course, doc, "annual");
    expect(annualReport.title).toContain("연간 평가계획");
    expect(annualReport.sections).toHaveLength(1);
    const annualJson = JSON.stringify(annualReport);
    expect(annualJson).toContain("1학기 평가계획");
    expect(annualJson).toContain("2학기 평가계획");
    expect(annualJson).toContain("품사 탐구 프로젝트");
    expect(annualJson).toContain("한 학기 한 권 읽기");

    // 2) Assessment report with horizontal merged multi-mode rubric & checkboxes
    const assessmentReport = buildTeachingReport(context, course, doc, "assessment");
    const html = teachingPrintHtml(assessmentReport);
    expect(html).toContain("☑ 프로젝트");
    expect(html).toContain("☑ 창의적 사고력");
    expect(html).toContain('rowspan="3"'); // 1단계 merges 2 rows of levelEl + 1 row of deductionEl
    expect(html).toContain('colspan="2"'); // deductionEl spans across 2 level columns
    expect(html).toContain("※ 평가과제별 평가요소 최하점 합계: ( 55점 )");

    // 3) Valid HWPX export for both annual and assessment
    for (const report of [annualReport, assessmentReport]) {
      const bytes = await exportTeachingHwpx(report);
      const zip = await JSZip.loadAsync(bytes);
      for (const file of Object.keys(zip.files).filter((n) => n.endsWith(".xml") || n.endsWith(".hpf"))) {
        const xml = await zip.file(file)!.async("string");
        expect(XMLValidator.validate(xml), file).toBe(true);
      }
    }
  });
});
