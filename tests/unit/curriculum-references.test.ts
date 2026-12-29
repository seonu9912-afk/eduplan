import { describe, expect, it } from "vitest";
import {
  matchCurriculumSubjectName,
  normalizeSearchName,
  reconcileReferenceLinks,
  resolveCurriculumReferences,
} from "../../src/lib/curriculum-references";
import {
  allocations,
  allocationReferenceDeltas,
  composeJoint,
  reconcileAllocationDraftLabels,
  syncAllocationRowIdentity,
} from "../../src/lib/allocation-sheet";
import { type CurriculumDocument } from "../../src/lib/curriculum-design";
import { emptyOperations } from "../../src/lib/staffing";
import type { Context } from "../../src/lib/models";

function mockContext(overrides?: Partial<Context>): Context {
  const plan2026 = {
    id: "plan-2026",
    workspace_id: "ws-1",
    cohort_year: 2026,
    revision: "2022",
    status: "draft" as const,
    unit: "hours" as const,
    source: null,
    version: 3,
    created_at: "2026-03-01T00:00:00Z",
    updated_at: "2026-03-01T00:00:00Z",
  };
  const doc: CurriculumDocument = {
    format: "eduplan-curriculum-v2",
    cohortYear: 2026,
    weeks: { "2026": { count: 16, status: "confirmed" } },
    cells: [
      { subjectId: "sub-kor", grade: 1, semester: 1, weekly: 4, adjustments: [], manual: 0 },
      { subjectId: "sub-club", grade: 1, semester: 1, weekly: 2, adjustments: [], manual: 0 },
    ],
    subjectMeta: {
      "sub-kor": { area: "subject", group: "국어", name: "국어(작업본)" },
      "sub-club": { area: "creative", group: "동아리활동", name: "동아리활동" },
    },
    inputBasis: { "sub-kor|1|1": "weekly", "sub-club|1|1": "weekly" },
  };

  return {
    userId: "user-1",
    email: "planner@school.test",
    role: "admin",
    schoolType: "중학교",
    workspace: {
      id: "ws-1",
      name: "테스트중학교",
      school_type: "중학교",
      created_by: "user-1",
      created_at: "2026-03-01T00:00:00Z",
      updated_at: "2026-03-01T00:00:00Z",
    },
    workspaces: [],
    members: [],
    years: [{ id: "yr-2026", workspace_id: "ws-1", year: 2026, status: "active", created_at: "" }],
    year: { id: "yr-2026", workspace_id: "ws-1", year: 2026, status: "active", created_at: "" },
    grades: [1, 2, 3],
    semesters: [1, 2],
    classes: [
      { id: "c-1-1", workspace_id: "ws-1", academic_year_id: "yr-2026", grade: 1, class_number: 1, homeroom_teacher_id: null, created_at: "" },
      { id: "c-1-2", workspace_id: "ws-1", academic_year_id: "yr-2026", grade: 1, class_number: 2, homeroom_teacher_id: null, created_at: "" },
    ],
    groups: [
      { id: "grp-kor", workspace_id: "ws-1", name: "국어", sort_order: 1, created_at: "" },
      { id: "grp-club", workspace_id: "ws-1", name: "동아리활동", sort_order: 2, created_at: "" },
    ],
    subjects: [
      { id: "sub-kor", workspace_id: "ws-1", group_id: "grp-kor", area: "subject", name: "국어", archived: false, created_at: "" },
      { id: "sub-club", workspace_id: "ws-1", group_id: "grp-club", area: "creative", name: "동아리활동", archived: false, created_at: "" },
    ],
    plans: [plan2026],
    hours: [],
    events: [],
    annual: null,
    workPlans: [],
    workReviews: [],
    workTemplates: [],
    teaching: [],
    teachingTemplates: [],
    standards: [],
    todos: [],
    bookmarks: [],
    notices: [],
    curriculumPublications: [
      {
        id: "pub-2026",
        cohort_year: 2026,
        revision: "2022",
        unit: "hours" as const,
        version: 1,
        starts_on: "2026-03-01",
        confirmed_at: "2026-03-01T00:00:00Z",
        hours: [{ subject_id: "sub-kor", grade: 1, semester: 1, hours: 64 }],
        design: {
          format: "eduplan-curriculum-v2",
          weeks: { "2026": { count: 16 } },
          cells: [{ subjectId: "sub-kor", grade: 1, semester: 1, weekly: 4, adjustments: [], manual: 0 }],
          subjectMeta: { "sub-kor": { area: "subject" as const, group: "국어", name: "국어" } },
          inputBasis: { "sub-kor|1|1": "weekly" as const },
        },
        subject_names: { "sub-kor": "국어" },
      },
    ],
    operations: {
      ...emptyOperations(),
      designs: { "plan-2026": doc },
    },
    ...overrides,
  } as unknown as Context;
}

describe("curriculum-references shared resolver", () => {
  it("resolves draft for staffing planners and published (+ optional draftComparison) for timetable planners", () => {
    const ctx = mockContext();

    const staffingBundle = resolveCurriculumReferences(ctx, { purpose: "staffing" });
    expect(staffingBundle.source).toBe("draft");
    expect(staffingBundle.items.find((i) => i.subjectId === "sub-kor")?.name).toBe("국어(작업본)");
    expect(staffingBundle.items.find((i) => i.subjectId === "sub-kor")?.cohortYear).toBe(2026);
    expect(staffingBundle.items.find((i) => i.subjectId === "sub-kor")?.weeklyRaw).toBe(4);

    const timetableBundle = resolveCurriculumReferences(ctx, { purpose: "timetable" });
    expect(timetableBundle.source).toBe("published");
    expect(timetableBundle.items.find((i) => i.subjectId === "sub-kor")?.name).toBe("국어");
    expect(timetableBundle.draftComparison?.find((i) => i.subjectId === "sub-kor")?.name).toBe("국어(작업본)");
  });

  it("never fabricates 0-hour rows when no curriculum exists and supports certificate mapping", () => {
    const emptyCtx = mockContext({
      curriculumPublications: [],
      operations: emptyOperations(),
    });
    const noneBundle = resolveCurriculumReferences(emptyCtx, { purpose: "timetable" });
    expect(noneBundle.source).toBe("none");
    expect(noneBundle.items).toEqual([]);

    const ctx = mockContext();
    const mapped = resolveCurriculumReferences(ctx, {
      purpose: "staffing",
      certificateMap: {
        "sub-kor": { certificateId: "cert-kor", certificateName: "국어" },
      },
    });
    const kor = mapped.items.find((i) => i.subjectId === "sub-kor");
    expect(kor?.certificateSubjectId).toBe("cert-kor");
    expect(kor?.certificateSubjectName).toBe("국어");
  });

  it("uses whitespace normalization strictly for search and flags ambiguous homonyms", () => {
    expect(normalizeSearchName("동아리 활동")).toBe("동아리활동");
    const items = [
      { subjectId: "s1", name: "동아리 활동" },
      { subjectId: "s2", name: "진로 활동" },
      { subjectId: "s3", name: "체육" },
      { subjectId: "s4", name: "체육" },
    ];
    expect(matchCurriculumSubjectName("동아리활동", items)).toEqual({
      exact: items[0],
      candidates: [items[0]],
      ambiguous: false,
    });
    expect(matchCurriculumSubjectName("체육", items)).toMatchObject({
      exact: null,
      ambiguous: true,
    });
  });

  it("marks vanished subjects as recheck without zeroing unresolved links and flags renames", () => {
    const ctx = mockContext();
    const bundle = resolveCurriculumReferences(ctx, { purpose: "staffing" });
    const links = reconcileReferenceLinks(
      [
        { subjectId: "sub-kor", name: "국어", grade: 1, semester: 1, sourceVersion: 1 },
        { subjectId: "sub-deleted", name: "동아리 활동", grade: 1, semester: 1 },
      ],
      bundle,
    );
    expect(links[0]).toMatchObject({
      subjectId: "sub-kor",
      status: "renamed",
      currentName: "국어(작업본)",
      versionChanged: true,
    });
    expect(links[1]).toMatchObject({
      subjectId: "sub-deleted",
      status: "recheck",
    });
    expect(links[1].candidates.map((c) => c.subjectId)).toEqual(["sub-club"]);
  });
});

describe("allocation-sheet ID binding, draft reconciliation, and joint-aware deltas", () => {
  const basePlan = {
    teachers: [
      { id: "t1", label: "김교사" },
      { id: "t2", label: "이교사" },
      { id: "t3", label: "김교사" }, // homonym
    ],
    subjects: [
      { id: "s-math", label: "수학", kind: "subject" },
      { id: "s-kor", label: "국어", kind: "subject" },
      { id: "s-club", label: "동아리 활동", kind: "creative_club" },
    ],
    classes: [
      { id: "c1", grade: 1, label: "1-1" },
      { id: "c2", grade: 1, label: "1-2" },
    ],
    groups: [],
  };

  it("prioritizes curriculum-referenced subjects, keeps IDs across renames, and resolves whitespace on paste boundary", () => {
    const refs = [
      { grade: 1, semester: 1, subjectId: "s-kor", name: "국어", total: 64, unit: "hours" as const, weekly: 4, elective: false },
    ];
    const adapter = allocations(basePlan, { references: refs, semester: 1 });
    const table = adapter.sheet([
      {
        id: "r1",
        cells: {
          teacher: ["이교사"],
          subject: ["동아리활동"], // pasted without space!
          short: "동아리",
          "class-c1": 2,
        },
      },
    ]);

    // Curriculum-referenced "국어" comes before non-referenced "수학"
    const subjectChoices = table.columns.find((c) => c.id === "subject")?.options.choices ?? [];
    expect(subjectChoices[0]).toBe("국어");

    const decoded = adapter.decode(table);
    expect(decoded.regular).toEqual([
      {
        id: "r1-class-c1",
        rowId: "r1",
        scopeId: "c1",
        teacherId: "t2",
        subjectId: "s-club",
        short: "동아리",
        hours: 2,
      },
    ]);

    // Sync identity and verify external subject rename preserves draft edits by ID
    const syncedTable = {
      ...table,
      rows: table.rows.map((r) => syncAllocationRowIdentity(r, basePlan)),
    };
    const renamedPlan = {
      ...basePlan,
      subjects: basePlan.subjects.map((s) =>
        s.id === "s-club" ? { ...s, label: "창체 동아리" } : s,
      ),
    };
    const reconciled = reconcileAllocationDraftLabels(syncedTable, renamedPlan);
    expect(reconciled.rows[0].cells.subject).toEqual(["창체 동아리"]);
    expect(reconciled.rows[0].cells.__subjectId).toBe("s-club");
    expect(reconciled.rows[0].cells["class-c1"]).toBe(2);
  });

  it("rejects ambiguous homonym pasted without disambiguator", () => {
    const adapter = allocations(basePlan);
    const table = adapter.sheet([
      {
        id: "r1",
        cells: { teacher: ["김교사"], subject: ["국어"], short: "국어", "class-c1": 3 },
      },
    ]);
    expect(() => adapter.decode(table)).toThrow(/동명 교사/);
  });

  it("computes joint class deltas per class while counting teacher load and lesson demand once", () => {
    const { group, lesson } = composeJoint(
      [
        { id: "l1", scope: "class", scopeId: "c1", teacherId: "t1", subjectId: "s-kor", short: "국", hours: 2, block: 1, room: "", fixedDay: 0, fixedPeriod: 0, syncKey: "" },
        { id: "l2", scope: "class", scopeId: "c2", teacherId: "t2", subjectId: "s-kor", short: "국", hours: 2, block: 1, room: "", fixedDay: 0, fixedPeriod: 0, syncKey: "" },
      ],
      "joint-1",
      "합반 · 1-1, 1-2",
    );
    const planWithJoint = { ...basePlan, groups: [group] };
    const adapter = allocations(planWithJoint);
    const table = adapter.sheet([
      {
        id: "r1",
        cells: {
          teacher: ["이교사"],
          subject: ["국어"],
          __teacherId: "t2",
          __teacherLabel: "이교사",
          __subjectId: "s-kor",
          __subjectLabel: "국어",
          short: "국",
          "class-c1": 2,
          "class-c2": 1,
        },
      },
    ]);
    const refs = [
      { grade: 1, semester: 1, subjectId: "s-kor", name: "국어", total: 64, unit: "hours" as const, weekly: 4, elective: false },
    ];
    const report = allocationReferenceDeltas(
      table,
      planWithJoint,
      [lesson],
      new Set(),
      refs,
      1,
    );

    // Joint (2h) + regular (2h for c1, 1h for c2) => c1 gets 4h (delta 0), c2 gets 3h (delta -1)
    expect(report.byCellKey.get("s-kor|c1")).toMatchObject({ target: 4, actual: 4, delta: 0 });
    expect(report.byCellKey.get("s-kor|c2")).toMatchObject({ target: 4, actual: 3, delta: -1 });
    // Joint counts once per teacher (t1: 2h, t2: 2h joint + 3h regular = 5h)
    expect(report.teacherLoadByTeacherId.get("t1")).toBe(2);
    expect(report.teacherLoadByTeacherId.get("t2")).toBe(5);
    // Demand count: 1 joint + 2 regular class demands = 3
    expect(report.lessonDemandCount).toBe(3);
  });
});
