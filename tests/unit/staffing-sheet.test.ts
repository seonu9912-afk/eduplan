import { describe, expect, it } from "vitest";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";
import {
  applySupportCellEdit,
  computeAnnualStaffingSummary,
  computeStaffingSheet,
  demandKey,
  emptyScenario,
  formatWeeklyAverage,
  parseSupportCell,
  scenarioSchema,
  semesterSubjectKey,
  staffingReport,
  type StaffingScenario,
} from "../../src/lib/staffing";
import type { Context } from "../../src/lib/models";

function makeWorkedExampleContext(): {
  ctx: Context;
  ids: Record<"kor" | "art" | "garden" | "pe" | "tech" | "info", string>;
} {
  const base = operationsPreviewContext();
  const kor = base.subjects.find((s) => s.name === "국어")!;
  const groupId = kor.group_id;

  const ids = {
    kor: kor.id,
    art: "11111111-1111-4111-8111-111111111111",
    garden: "22222222-2222-4222-8222-222222222222",
    pe: "33333333-3333-4333-8333-333333333333",
    tech: "44444444-4444-4444-8444-444444444444",
    info: "55555555-5555-4555-8555-555555555555",
  };

  base.subjects = [
    { ...kor, id: ids.kor, name: "국어" },
    { ...kor, id: ids.art, group_id: groupId, name: "문화예술" },
    { ...kor, id: ids.garden, group_id: groupId, name: "노작원예" },
    { ...kor, id: ids.pe, group_id: groupId, name: "체육" },
    { ...kor, id: ids.tech, group_id: groupId, name: "기술" },
    { ...kor, id: ids.info, group_id: groupId, name: "정보" },
  ];
  // 1 grade × 2 classes so weekly × 2 = exact course demand (e.g., 9 × 2 = 18)
  base.grades = [1];
  base.classes = [
    { ...base.classes[0], id: "cls-1", grade: 1, class_number: 1 },
    { ...base.classes[0], id: "cls-2", grade: 1, class_number: 2 },
  ];
  const plan = base.plans.find((p) => p.cohort_year === base.year!.year)!;
  base.operations!.designs[plan.id] = {
    format: "eduplan-curriculum-v2",
    cohortYear: base.year!.year,
    weeks: { [String(base.year!.year)]: { count: 16, status: "confirmed" } },
    cells: [
      { subjectId: ids.kor, grade: 1, semester: 1, weekly: 9, adjustments: [], manual: 0 }, // 9 * 2 = 18
      { subjectId: ids.art, grade: 1, semester: 1, weekly: 3, adjustments: [], manual: 0 }, // 3 * 2 = 6
      { subjectId: ids.garden, grade: 1, semester: 1, weekly: 6, adjustments: [], manual: 0 }, // 6 * 2 = 12
      { subjectId: ids.pe, grade: 1, semester: 1, weekly: 8, adjustments: [], manual: 0 }, // 8 * 2 = 16
      { subjectId: ids.tech, grade: 1, semester: 1, weekly: 5, adjustments: [], manual: 0 }, // 5 * 2 = 10
      { subjectId: ids.info, grade: 1, semester: 1, weekly: 4, adjustments: [], manual: 0 }, // 4 * 2 = 8
      // Semester 2 demands
      { subjectId: ids.kor, grade: 1, semester: 2, weekly: 10, adjustments: [], manual: 0 }, // 20
      { subjectId: ids.art, grade: 1, semester: 2, weekly: 2, adjustments: [], manual: 0 }, // 4
    ],
  };
  base.operations!.staff = [];
  return { ctx: base, ids };
}

describe("Phase 4 editable teacher staffing sheet engine", () => {
  it("matches the exact Plan worked example (18 + 8 = 26, 26 / 2 = 13), deletion, edit, and quota=0 review", () => {
    const { ctx, ids } = makeWorkedExampleContext();
    const subjectLookup = ctx.subjects.map((s) => ({ id: s.id, name: s.name }));

    let scenario: StaffingScenario = {
      ...emptyScenario(),
      quota: {
        [ids.kor]: { existing: 2, vacancy: 0, delta: 0 },
        [ids.art]: { existing: 0, vacancy: 0, delta: 0 },
        [ids.garden]: { existing: 0, vacancy: 0, delta: 0 },
        [ids.pe]: { existing: 2, vacancy: 0, delta: 0 },
        [ids.tech]: { existing: 1, vacancy: 0, delta: 0 },
        [ids.info]: { existing: 1, vacancy: 0, delta: 0 },
      },
    };

    // Input ONLY on receiving subjects: 문화예술 <- 국어(4), 체육(2); 노작원예 <- 국어(4), 기술(2), 체육(4), 정보(2)
    scenario = applySupportCellEdit(scenario, 1, ids.art, "국어(4), 체육(2)", subjectLookup).scenario;
    scenario = applySupportCellEdit(
      scenario,
      1,
      ids.garden,
      "국어(4), 기술(2), 체육(4), 정보(2)",
      subjectLookup,
    ).scenario;

    const sheet1 = computeStaffingSheet(ctx, 1, scenario);
    const korCol = sheet1.columns.find((c) => c.id === ids.kor)!;
    const artCol = sheet1.columns.find((c) => c.id === ids.art)!;
    const gardenCol = sheet1.columns.find((c) => c.id === ids.garden)!;

    // 국어 auto-displays reverse projection 문화예술(4), 노작원예(4) and sum 8
    expect(korCol.courseDemand).toBe(18);
    expect(korCol.intraGivenText).toBe("문화예술(4), 노작원예(4)");
    expect(korCol.intraGivenHours).toBe(8);
    expect(korCol.intraReceivedHours).toBe(0);
    expect(korCol.assignedLoad).toBe(26);
    expect(korCol.requestedQuota).toBe(2);
    expect(korCol.weeklyAverage).toBe(13);

    // 문화예술 and 노작원예 fully covered (assignedLoad = 0, quota = 0 => average null -> "—" on screen, "0" on print)
    expect(artCol.intraReceivedHours).toBe(6);
    expect(artCol.assignedLoad).toBe(0);
    expect(artCol.weeklyAverage).toBeNull();
    expect(formatWeeklyAverage(artCol.weeklyAverage, "screen")).toBe("—");
    expect(formatWeeklyAverage(artCol.weeklyAverage, "original")).toBe("0");

    expect(gardenCol.intraReceivedHours).toBe(12);
    expect(gardenCol.assignedLoad).toBe(0);
    // Invariant: total intra-school given === total intra-school received
    expect(sheet1.totalIntraGiven).toBe(18);
    expect(sheet1.totalIntraReceived).toBe(18);
    expect(sheet1.reviewItems).toEqual([]);

    // Case A: Delete one 4-hour support (문화예술 removes 국어(4), keeps 체육(2)) => 국어 avg drops 13 -> 11
    const afterDelete = applySupportCellEdit(scenario, 1, ids.art, "체육(2)", subjectLookup).scenario;
    const sheetAfterDelete = computeStaffingSheet(ctx, 1, afterDelete);
    const korAfterDelete = sheetAfterDelete.columns.find((c) => c.id === ids.kor)!;
    expect(korAfterDelete.intraGivenHours).toBe(4);
    expect(korAfterDelete.assignedLoad).toBe(22);
    expect(korAfterDelete.weeklyAverage).toBe(11);
    expect(sheetAfterDelete.totalIntraGiven).toBe(sheetAfterDelete.totalIntraReceived);

    // Case B: Edit 노작원예's 국어(4) -> 국어(2)
    // 노작원예 receives 10, remaining assignedLoad = 2 while quota = 0 => flagged in reviewItems!
    // 국어 gives 6, assignedLoad = 24, avg = 12
    const afterEdit = applySupportCellEdit(
      scenario,
      1,
      ids.garden,
      "국어(2), 기술(2), 체육(4), 정보(2)",
      subjectLookup,
    ).scenario;
    const sheetAfterEdit = computeStaffingSheet(ctx, 1, afterEdit);
    const gardenEdited = sheetAfterEdit.columns.find((c) => c.id === ids.garden)!;
    const korEdited = sheetAfterEdit.columns.find((c) => c.id === ids.kor)!;
    expect(gardenEdited.intraReceivedHours).toBe(10);
    expect(gardenEdited.assignedLoad).toBe(2);
    expect(gardenEdited.weeklyAverage).toBeNull();
    expect(korEdited.intraGivenHours).toBe(6);
    expect(korEdited.assignedLoad).toBe(24);
    expect(korEdited.weeklyAverage).toBe(12);
    expect(sheetAfterEdit.totalIntraGiven).toBe(16);
    expect(sheetAfterEdit.totalIntraReceived).toBe(16);
    expect(
      sheetAfterEdit.reviewItems.some(
        (item) => item.subjectId === ids.garden && item.message.includes("요청정원이 0"),
      ),
    ).toBe(true);
  });

  it("checks excludedSubjectIds BEFORE old scenario.weekly override while preserving the old override and distinguishing explicit virtual courses", () => {
    const { ctx, ids } = makeWorkedExampleContext();
    const plan = ctx.plans.find((p) => p.cohort_year === ctx.year!.year)!;
    ctx.operations!.designs[plan.id].excludedSubjectIds = [ids.art];

    const key = demandKey(ids.art, 1, 1);
    const scenario: StaffingScenario = {
      ...emptyScenario(),
      weekly: { [key]: 5 }, // Old manual override before exclusion
    };

    const report = staffingReport(ctx, 1, scenario);
    const detail = report.details.find((d) => d.subjectId === ids.art && d.grade === 1)!;
    expect(detail.weekly).toBe(0);
    expect(detail.source).toContain("선택 제외");
    // Old override value stays intact inside scenario.weekly (never deleted silently)
    expect(scenario.weekly[key]).toBe(5);
    expect(report.rows.find((r) => r.subjectId === ids.art)).toBeUndefined();

    // Explicit virtual course IS counted separately from excluded curriculum override
    const withVirtual: StaffingScenario = {
      ...scenario,
      virtualCourses: [
        {
          id: "vc-1",
          semester: 1,
          subjectId: ids.art,
          name: "가상 예술 심화",
          weekly: 2,
          sections: 3,
        },
      ],
    };
    const reportWithVirtual = staffingReport(ctx, 1, withVirtual);
    expect(reportWithVirtual.rows.find((r) => r.subjectId === ids.art)?.totalWeekly).toBe(6);
  });

  it("shares annual quota across 1학기/2학기/수급 통계표, does not double-count future candidates, supports column reorder, and computes external in/out", () => {
    const { ctx, ids } = makeWorkedExampleContext();
    const scenario: StaffingScenario = {
      ...emptyScenario(),
      subjectOrder: [ids.garden, ids.art, ids.kor],
      externalIn: { [semesterSubjectKey(1, ids.kor)]: 2 },
      externalOut: { [semesterSubjectKey(1, ids.kor)]: 4 },
      quota: {
        [ids.kor]: {
          existing: 3,
          vacancy: 1,
          delta: -1,
          master: 1,
          reduceRank1: true,
          reduceRank2: false,
          increaseCandidate: true,
        },
      },
    };

    // Validated by backward-compatible scenarioSchema
    expect(scenarioSchema.safeParse(scenario).success).toBe(true);

    const summary = computeAnnualStaffingSummary(ctx, scenario);
    // Column ordering respected on sem1, sem2, and annual summary
    expect(summary.sem1.columns.slice(0, 3).map((c) => c.id)).toEqual([
      ids.garden,
      ids.art,
      ids.kor,
    ]);
    expect(summary.rows.slice(0, 3).map((r) => r.id)).toEqual([
      ids.garden,
      ids.art,
      ids.kor,
    ]);

    const korRow = summary.rows.find((r) => r.id === ids.kor)!;
    // 현원 = 기존 정원(3) - 결원(1) = 2
    expect(korRow.currentStaff).toBe(2);
    // 요청정원 = 기존 정원(3) + 증감(-1) = 2 (reduceRank1 / increaseCandidate NEVER double-counted!)
    expect(korRow.requestedQuota).toBe(2);
    expect(korRow.masterCount).toBe(1);
    expect(korRow.reduceRank1).toBe(true);
    expect(korRow.increaseCandidate).toBe(true);

    // 1학기 담당시수 = 18 - externalIn(2) + externalOut(4) = 20 => avg = 20 / 2 = 10
    expect(korRow.sem1Load).toBe(20);
    expect(korRow.sem1Avg).toBe(10);
    // 2학기 담당시수 = 20 => shares exact same requestedQuota = 2 => avg = 10
    expect(korRow.sem2Load).toBe(20);
    expect(korRow.sem2Avg).toBe(10);
    expect(korRow.annualAvg).toBe(10);
  });

  it("flags self-support, negative/zero hours, duplicates, and unlinked subjects without crashing", () => {
    const subjects = [
      { id: "s-kor", name: "국어" },
      { id: "s-art", name: "문화예술" },
    ];
    const parsed = parseSupportCell(
      "문화예술(2), 국어(-3), 국어(4), 국어(2), 없는과목(1)",
      "s-art",
      1,
      subjects,
    );
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toMatchObject({
      fromSubjectId: "s-kor",
      toSubjectId: "s-art",
      hours: 4,
    });
    expect(parsed.warnings.some((w) => w.includes("자기 자신"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("0보다 큰"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("중복"))).toBe(true);
    expect(parsed.warnings.some((w) => w.includes("찾을 수 없습니다"))).toBe(true);
  });
});
