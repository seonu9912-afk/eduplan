import { describe, expect, it } from "vitest";
import {
  parseTSV,
  pasteRectangle,
  pasteTarget,
  quoteTSV,
} from "../../src/lib/dynamic-table-clipboard";
import { emptyTable, type DynamicTable } from "../../src/lib/dynamic-table";
import {
  aggregateDutyAssignments,
  classifyDutyPeople,
  DUTY_RECHECK_PREFIX,
  isDutyRecheckToken,
} from "../../src/lib/duty-confirmation";
import type { StaffAppointment } from "../../src/lib/staffing";
import {
  emptyAssessment,
  emptyRubric,
  emptyTeachingDocument,
  reviewTeaching,
} from "../../src/lib/teaching";
import { copyAssessment } from "../../src/lib/teaching-authoring";

describe("dynamic-table clipboard improvements", () => {
  it("quotes TSV cells containing tabs, quotes, or newlines cleanly", () => {
    expect(quoteTSV("일반")).toBe("일반");
    expect(quoteTSV("a\tb")).toBe('"a\tb"');
    expect(quoteTSV('say "hi"')).toBe('"say ""hi"""');
    expect(quoteTSV("line1\nline2")).toBe('"line1\nline2"');
  });

  it("normalizes ragged TSV rows in pasteTarget and strips 시간/차시 units on hours columns", () => {
    const ragged = parseTSV("국어\t34시간\n수학");
    const target = pasteTarget({ top: 0, left: 0, bottom: 0, right: 0 }, ragged, false);
    expect(target.values).toEqual([
      ["국어", "34시간"],
      ["수학", ""],
    ]);

    const table: DynamicTable = {
      ...emptyTable(),
      columns: [
        { id: "title", name: "과목", type: "text", typeVersion: 1, width: 120, options: {} },
        { id: "hours", name: "시수", type: "hours", typeVersion: 1, width: 80, options: {} },
      ],
      rows: [
        { id: "r1", cells: {} },
        { id: "r2", cells: {} },
      ],
    };
    const pasted = pasteRectangle(
      table,
      { row: 0, column: 0 },
      [
        ["국어", "34시간"],
        ["수학", "17차시"],
      ],
    );
    expect(pasted.rows[0].cells).toEqual({ title: "국어", hours: 34 });
    expect(pasted.rows[1].cells).toEqual({ title: "수학", hours: 17 });
  });
});

describe("duty-book confirmation guards and roster aggregation", () => {
  const existingStaff = [
    {
      id: "p1",
      display_name: "김교사",
      status: "재직",
      department: "교무부",
      primary_subject_id: null,
      duties: "",
    },
    {
      id: "p2",
      display_name: "이휴직",
      status: "휴직",
      department: "연구부",
      primary_subject_id: null,
      duties: "",
    },
  ] as unknown as StaffAppointment[];

  it("separates unresolved recheck sentinel tokens instead of treating them as new hires", () => {
    const token = `${DUTY_RECHECK_PREFIX}김교사`;
    expect(isDutyRecheckToken(token)).toBe(true);
    expect(isDutyRecheckToken("홍길동")).toBe(false);

    const diff = classifyDutyPeople(
      [
        {
          department: "교무부",
          title: "교육과정",
          rawPeople: ["김교사(교과 미지정)", token, "신규교사"],
        },
      ],
      existingStaff,
      new Map([["김교사(교과 미지정)", "p1"]]),
      new Map(),
    );
    expect(diff.unresolvedTokens).toEqual([token]);
    expect([...diff.resolvedIds]).toEqual(["p1"]);
    expect(diff.newOrAmbiguous.map((n) => n.displayName)).toEqual(["신규교사"]);
  });

  it("aggregates department and multi-row duties per assigned staff member without clobbering concurrent departments", () => {
    const aggregated = aggregateDutyAssignments([
      {
        department: "교무부",
        title: "교육과정",
        peopleIds: ["p1", "p2"],
      },
      {
        department: "연구부",
        title: "수업·평가",
        peopleIds: ["p1"],
      },
    ]);
    expect(aggregated.get("p1")).toEqual({
      department: "교무부 · 연구부",
      departments: ["교무부", "연구부"],
      duties: "교육과정, 수업·평가",
    });
    expect(aggregated.get("p2")).toEqual({
      department: "교무부",
      departments: ["교무부"],
      duties: "교육과정",
    });
  });
});

describe("teaching non-level rubric validation & nested UUID cloning", () => {
  const mockStdId = crypto.randomUUID();
  const mockStandards = [
    {
      id: mockStdId,
      school_type: "중학교",
      subject: "국어",
      grade_band: "1~3학년",
    },
  ];

  function basePerformanceDoc() {
    const doc = emptyTeachingDocument(1);
    const item = {
      ...emptyAssessment(),
      type: "수행평가" as const,
      name: "탐구 보고서",
      element: "탐구 및 서술",
      method: "보고서",
      period: "5월",
      count: 1,
      ratio: 100,
      points: 100,
      standard_ids: [mockStdId],
    };
    doc.evaluations[0].items = [item];
    return { doc, item };
  }

  it("validates deduction, cumulative, and free rubric scoring modes accurately without false level errors", () => {
    const { doc, item } = basePerformanceDoc();
    const deductionRow = {
      ...emptyRubric(),
      element: "기한·형식",
      points: 40,
      scoring: {
        mode: "deduction" as const,
        base_points: 40,
        floor_points: 10,
        rules: [
          {
            id: crypto.randomUUID(),
            condition: "기한 미준수",
            unit: "건당" as const,
            deduction: 5,
          },
        ],
      },
    };
    const cumulativeRow = {
      ...emptyRubric(),
      element: "핵심 요건",
      points: 40,
      scoring: {
        mode: "cumulative" as const,
        criteria: [
          { id: crypto.randomUUID(), condition: "자료 출처 명시", points: 20 },
          { id: crypto.randomUUID(), condition: "핵심 결론 도출", points: 20 },
        ],
      },
    };
    const freeRow = {
      ...emptyRubric(),
      element: "종합 서술",
      points: 20,
      scoring: {
        mode: "free" as const,
        content: "독창성과 논리 전개에 따라 0~20점 부여",
        max_points: 20,
        min_points: 0,
      },
    };

    item.rubric = [deductionRow, cumulativeRow, freeRow];
    const issues = reviewTeaching(
      doc,
      { grade: 1, semester: 1, expected_hours: null },
      2026,
      [],
      mockStandards,
      "중학교",
    ).filter((i) => i.section === "평가계획");
    expect(issues).toEqual([]);

    freeRow.scoring.min_points = 25;
    const brokenIssues = reviewTeaching(
      doc,
      { grade: 1, semester: 1, expected_hours: null },
      2026,
      [],
      mockStandards,
      "중학교",
    );
    expect(
      brokenIssues.some((i) => i.message.includes("최저점이 최고점을 초과")),
    ).toBe(true);
  });

  it("regenerates nested deduction rule and cumulative criteria UUIDs when copying an assessment", () => {
    const { item } = basePerformanceDoc();
    const dedRuleId = crypto.randomUUID();
    const cumCritId = crypto.randomUUID();
    const ded = {
      ...emptyRubric(),
      element: "감점",
      scoring: {
        mode: "deduction" as const,
        base_points: 50,
        rules: [{ id: dedRuleId, condition: "미제출", unit: "건당" as const, deduction: 5 }],
      },
    };
    const cum = {
      ...emptyRubric(),
      element: "누적",
      scoring: {
        mode: "cumulative" as const,
        criteria: [{ id: cumCritId, condition: "조건 충족", points: 50 }],
      },
    };
    item.rubric = [ded, cum];
    const copied = copyAssessment(item);

    expect(copied.rubric[0].id).not.toBe(ded.id);
    expect(copied.rubric[1].id).not.toBe(cum.id);
    if (copied.rubric[0].scoring?.mode === "deduction") {
      expect(copied.rubric[0].scoring.rules[0].id).not.toBe(dedRuleId);
    }
    if (copied.rubric[1].scoring?.mode === "cumulative") {
      expect(copied.rubric[1].scoring.criteria[0].id).not.toBe(cumCritId);
    }
  });
});
