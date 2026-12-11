import { describe, expect, it } from "vitest";
import { Workbook } from "exceljs";
import { recoveryPreviewContext } from "../../src/app/recovery-preview/fixture";
import {
  initializeDesign,
  withFreeSemesters,
  withScenarioHours,
  withTermWeeks,
  withWeeklyHours,
  withCreativeActivityGroup,
} from "../../src/lib/curriculum-design";
import {
  classifyCurriculumArea,
  curriculumStandardFor,
  orderedCurriculumSubjectsV3,
} from "../../src/lib/curriculum-standards";
import {
  analyzeCurriculumValidation,
  buildCurriculumTableModel,
  curriculumDisplaySections,
  worksheetActivityLabel,
} from "../../src/lib/curriculum-engine";
import { exportCurriculumWorkbook } from "../../src/lib/curriculum-export";
import { publishedSubjectCount } from "../../src/lib/published-curriculum-table";
import type { Context } from "../../src/lib/models";

function makeMiddleContext(): Context {
  const base = recoveryPreviewContext();
  const wsId = base.workspace.id;
  const groups = [
    { id: "g-kor", workspace_id: wsId, school_id: null, name: "국어" },
    { id: "g-soc", workspace_id: wsId, school_id: null, name: "사회(역사포함)/도덕" },
    { id: "g-pe", workspace_id: wsId, school_id: null, name: "체육" },
    { id: "g-elec", workspace_id: wsId, school_id: null, name: "선택" },
    { id: "g-auto", workspace_id: wsId, school_id: null, name: "학교자율시간" },
    { id: "g-cre", workspace_id: wsId, school_id: null, name: "창의적 체험활동" },
    { id: "g-free", workspace_id: wsId, school_id: null, name: "자유학기 활동" },
  ];
  const subjects = [
    { id: "s-kor", workspace_id: wsId, school_id: null, group_id: "g-kor", name: "국어" },
    // Intentionally out of order to verify standard curriculum sorting
    { id: "s-eth", workspace_id: wsId, school_id: null, group_id: "g-soc", name: "도덕" },
    { id: "s-his", workspace_id: wsId, school_id: null, group_id: "g-soc", name: "역사" },
    { id: "s-soc", workspace_id: wsId, school_id: null, group_id: "g-soc", name: "사회" },
    { id: "s-pe", workspace_id: wsId, school_id: null, group_id: "g-pe", name: "체육" },
    { id: "s-han", workspace_id: wsId, school_id: null, group_id: "g-elec", name: "한문" },
    { id: "s-jpn", workspace_id: wsId, school_id: null, group_id: "g-elec", name: "생활 일본어" },
    { id: "s-auto", workspace_id: wsId, school_id: null, group_id: "g-auto", name: "지역 탐구" },
    { id: "s-car", workspace_id: wsId, school_id: null, group_id: "g-cre", name: "진로활동" },
    { id: "s-aut", workspace_id: wsId, school_id: null, group_id: "g-cre", name: "자율·자치활동" },
    { id: "s-clu", workspace_id: wsId, school_id: null, group_id: "g-cre", name: "동아리활동" },
    { id: "s-fr1", workspace_id: wsId, school_id: null, group_id: "g-free", name: "주제선택활동" },
    { id: "s-fr2", workspace_id: wsId, school_id: null, group_id: "g-free", name: "진로탐색활동" },
  ];
  return {
    ...base,
    schoolType: "중학교",
    grades: [1, 2, 3],
    groups,
    subjects,
    hours: [],
  };
}

describe("Curriculum 3.0 standards and 4-area ordering", () => {
  it("classifies subjects into 4 areas and sorts by Korean national curriculum standard order", () => {
    const c = makeMiddleContext();
    expect(classifyCurriculumArea("국어", "국어")).toBe("subject");
    expect(classifyCurriculumArea("학교자율시간", "지역 탐구")).toBe("autonomy");
    expect(classifyCurriculumArea("창의적 체험활동", "자율·자치활동")).toBe("creative");
    expect(classifyCurriculumArea("자유학기 활동", "주제선택활동")).toBe("free");

    const ordered = orderedCurriculumSubjectsV3(c.subjects, c.groups);
    const socNames = ordered.filter((s) => s.group_id === "g-soc").map((s) => s.name);
    expect(socNames).toEqual(["사회", "역사", "도덕"]);

    const creNames = ordered.filter((s) => s.group_id === "g-cre").map((s) => s.name);
    expect(creNames).toEqual(["자율·자치활동", "동아리활동", "진로활동"]);

    expect(curriculumStandardFor("중학교", 2026, false)?.version).toBe("2022");
    expect(curriculumStandardFor("중학교", 2024, false)?.version).toBe("2015");
    expect(curriculumStandardFor("중학교", 2026, false)?.grandTotal).toBe(3366);
  });
});

describe("Curriculum 3.0 unified table engine", () => {
  it("builds a single 4-area unified model with dynamic free-semester columns, choice totals, and subject counts", () => {
    const c = makeMiddleContext();
    const plan = c.plans[0]!;
    let doc = initializeDesign(c, plan);
    // Configure free semester on 2학년 2학기 (not fixed to 1학년!)
    doc = withFreeSemesters(doc, ["2:2"]);
    // Set 1학년 1학기 weeks to 17
    doc = withTermWeeks(doc, plan.cohort_year, 1, { count: 17, status: "confirmed" });

    // Allocate hours across all 4 areas
    doc = withWeeklyHours(doc, "s-kor", 1, 1, 4); // 4 * 17 = 68
    doc = withWeeklyHours(doc, "s-kor", 2, 2, 3); // 3 * 16 = 48
    doc = withScenarioHours(doc, "s-kor", 2, 2, "freeAdjustment", -16); // 48 - 16 = 32
    doc = withWeeklyHours(doc, "s-han", 1, 1, 2); // 34
    doc = withWeeklyHours(doc, "s-jpn", 1, 1, 2); // 34
    doc = withWeeklyHours(doc, "s-auto", 1, 1, 1); // 17
    doc = withWeeklyHours(doc, "s-aut", 1, 1, 1); // 17 (creative)
    doc = withWeeklyHours(doc, "s-fr1", 2, 2, 2); // 32 (free activity)

    // Parallel elective choiceSet in 1-1: pick 1 of [한문, 생활 일본어]
    doc = {
      ...doc,
      choiceSets: [
        {
          id: "choice-1",
          grade: 1,
          semester: 1,
          name: "제2외국어·한문 택1",
          subjectIds: ["s-han", "s-jpn"],
          requiredCount: 1,
        },
      ],
    };

    const model = buildCurriculumTableModel({
      context: c,
      view: "cohort",
      cohort: plan.cohort_year,
      currentYear: plan.cohort_year,
      displayGrades: [1, 2, 3],
      plans: [plan],
      documents: { [plan.id]: doc },
      credits: false,
      paired: true,
      viewMode: "weekly",
    });

    // All 4 areas present in order
    expect(model.sections.map((s) => s.area)).toEqual([
      "subject",
      "autonomy",
      "creative",
      "free",
    ]);

    const display = curriculumDisplaySections(model.sections);
    expect(display.map(s=>s.area)).toEqual(["subject","creative","free"]);
    expect(display[0].subtotal.freeTotal).toBe(model.sections[0].subtotal.freeTotal+model.sections[1].subtotal.freeTotal);

    // Dynamic free-semester columns exist ONLY on 2학년 2학기
    const freeCols = model.columns.filter((col) => col.isFreeColumn);
    expect(freeCols.map((col) => `${col.grade}-${col.semester}-${col.field}`)).toEqual([
      "2-2-freeTotal",
      "2-2-freeAdjustment",
      "2-2-freeWeekly",
    ]);

    // Korean normal vs free-semester totals separated cleanly
    const korRow = model.allRows.find((r) => r.subject.id === "s-kor")!;
    expect(korRow.normalTotal).toBe(68 + 48); // 116
    expect(korRow.freeTotal).toBe(68 + 32); // 100

    // Offered grand total vs student 1-person total (no double-counting 한문 + 일본어)
    // 1-1 offered = 68(국어) + 34(한문) + 34(일본어) + 17(자율) + 17(창체) = 170
    // 1-1 student = 170 - 34 = 136
    const col11TotalIdx = model.columns.findIndex(
      (col) => col.grade === 1 && col.semester === 1 && col.field === "total",
    );
    expect(model.grandTotal.columnTotals[col11TotalIdx]).toBe(170);
    expect(model.studentTotal?.columnTotals[col11TotalIdx]).toBe(136);

    // Per-semester subject count in 1-1: 국어, 한문, 생활 일본어, 지역 탐구 (4 offered, 3 student; excludes 창체 & 자유학기 활동)
    const count11 = model.subjectCounts.columns[col11TotalIdx];
    expect(count11).toEqual({ offered: 4, student: 3, limited: 2 });
    expect(model.subjectCounts.hasChoiceDifference).toBe(true);
  });

  it("groups arbitrary creative programs by explicitly assigned parent without changing hours",()=>{
    const c=makeMiddleContext(),plan=c.plans[0]!;
    const club=c.subjects.find(s=>s.id==="s-clu")!;
    const sport={...club,id:"sport-alias",name:"스포츠동아리"};
    const book={...club,id:"book-club",name:"독서반"};
    const career={...club,id:"career-program",name:"직업 체험"};
    const context={...c,subjects:[...c.subjects,sport,book,career]};
    let doc=withWeeklyHours(initializeDesign(context,plan),sport.id,1,1,1);
    doc=withCreativeActivityGroup(doc,sport.id,"동아리활동");
    doc=withCreativeActivityGroup(doc,book.id,"동아리활동");
    doc=withCreativeActivityGroup(doc,career.id,"진로활동");
    const model=buildCurriculumTableModel({context,view:"cohort",cohort:plan.cohort_year,currentYear:plan.cohort_year,displayGrades:[1,2,3],plans:[plan],documents:{[plan.id]:doc},credits:false,paired:true,viewMode:"weekly"});
    const group=model.sections.find(s=>s.area==="creative")!.groups[0];
    const rows=group.rows;
    const base=rows.find(r=>r.subject.id===club.id)!;
    const child=rows.find(r=>r.subject.id===sport.id)!;
    expect(rows.filter(r=>r.activityGroup==="동아리활동").map(r=>r.subject.id).sort()).toEqual([club.id,sport.id,book.id].sort());
    expect(child.freeTotal).toBe(16);
    expect(worksheetActivityLabel(rows,base,group.groupName,"creative")).toMatchObject({groupStart:true,groupSpan:3,groupLabel:"동아리활동"});
    expect(worksheetActivityLabel(rows,child,group.groupName,"creative").groupStart).toBe(false);
    expect(rows.find(r=>r.subject.id===career.id)?.activityGroup).toBe("진로활동");
  });

  it("preserves explicitly named legacy sports hours but reviews a non-creative group",()=>{
    const c=makeMiddleContext(),plan=c.plans[0]!;
    const legacy={...c.subjects[0],id:"legacy-sports",name:"학교스포츠클럽"};
    const context={...c,subjects:[...c.subjects,legacy]};
    const doc=withWeeklyHours(initializeDesign(context,plan),legacy.id,1,1,1);
    expect(analyzeCurriculumValidation(context,doc).reviews.some(r=>r.id==="sports-group-"+legacy.id)).toBe(true);
  });

  it("does not substitute offered totals for unknown student totals and separates normal/free choice deductions",()=>{
    const c=makeMiddleContext(),plan=c.plans[0]!;
    let doc=withFreeSemesters(initializeDesign(c,plan),["1:1"]);
    doc=withWeeklyHours(doc,"s-han",1,1,2);
    doc=withWeeklyHours(doc,"s-jpn",1,1,2);
    doc={...doc,choiceSets:[{id:"choice",name:"택1",grade:1,semester:1,subjectIds:["s-han","s-jpn"],requiredCount:1}]};
    doc=withScenarioHours(doc,"s-han",1,1,"freeAdjustment",-16);
    const model=buildCurriculumTableModel({context:c,view:"cohort",cohort:plan.cohort_year,currentYear:plan.cohort_year,displayGrades:[1,2,3],plans:[plan],documents:{[plan.id]:doc},credits:false,paired:true,viewMode:"weekly"});
    const normal=model.columns.findIndex(col=>col.grade===1&&col.semester===1&&col.field==="total");
    const free=model.columns.findIndex(col=>col.grade===1&&col.semester===1&&col.field==="freeTotal");
    expect(model.studentTotal?.columnTotals[normal]).toBe(32);
    expect(model.studentTotal?.columnTotals[free]).toBeNull();
    expect(model.studentTotal?.freeTotal).toBeNull();
  });

  it("applies 3-tier validation: allows ±20% variance without warning, flags >20% and PE/Art reduction", () => {
    const c = makeMiddleContext();
    const plan = c.plans[0]!;
    let doc = initializeDesign(c, plan);

    // 국어 기준 442: 20% 이내 감축 (e.g. 400시간 = -42, within -88.4) -> should NOT be flagged as review
    // 1학년 1,2학기 4+4=8, 2학년 1,2학기 4+4=8, 3학년 1,2학기 4+5=9 -> 25 * 16 = 400
    doc = withWeeklyHours(doc, "s-kor", 1, 1, 4);
    doc = withWeeklyHours(doc, "s-kor", 1, 2, 4);
    doc = withWeeklyHours(doc, "s-kor", 2, 1, 4);
    doc = withWeeklyHours(doc, "s-kor", 2, 2, 4);
    doc = withWeeklyHours(doc, "s-kor", 3, 1, 4);
    doc = withWeeklyHours(doc, "s-kor", 3, 2, 5);

    // 체육 기준 272: cannotReduce! Even a small reduction (e.g. 256시간 = -16) MUST be flagged
    doc = withWeeklyHours(doc, "s-pe", 1, 1, 3);
    doc = withWeeklyHours(doc, "s-pe", 1, 2, 3);
    doc = withWeeklyHours(doc, "s-pe", 2, 1, 3);
    doc = withWeeklyHours(doc, "s-pe", 2, 2, 3);
    doc = withWeeklyHours(doc, "s-pe", 3, 1, 2);
    doc = withWeeklyHours(doc, "s-pe", 3, 2, 2); // 16 * 16 = 256 < 272

    const validation = analyzeCurriculumValidation(c, doc, false);
    expect(validation.errors).toHaveLength(0);
    // 국어 (-42 within ±20%) is NOT flagged as a review issue
    expect(validation.reviews.some((r) => r.message.includes("국어"))).toBe(false);
    // 체육 (감축 금지 교과군) IS flagged as a review issue
    expect(validation.reviews.some((r) => r.message.includes("체육"))).toBe(true);
  });

  it("composes operating-year view from multiple cohort plans cleanly", () => {
    const c = makeMiddleContext();
    const p2026 = { ...c.plans[0]!, id: "plan-2026", cohort_year: 2026 };
    const p2025 = { ...c.plans[0]!, id: "plan-2025", cohort_year: 2025 };
    const p2024 = { ...c.plans[0]!, id: "plan-2024", cohort_year: 2024 };
    const multiContext: Context = {
      ...c,
      year: c.year ? { ...c.year, year: 2026 } : null,
      plans: [p2026, p2025, p2024],
    };

    const doc2026 = withWeeklyHours(initializeDesign(multiContext, p2026), "s-kor", 1, 1, 4); // 64
    const doc2025 = withWeeklyHours(initializeDesign(multiContext, p2025), "s-kor", 2, 1, 5); // 80
    const doc2024 = withWeeklyHours(initializeDesign(multiContext, p2024), "s-kor", 3, 1, 3); // 48

    const model = buildCurriculumTableModel({
      context: multiContext,
      view: "operating",
      cohort: 2026,
      currentYear: 2026,
      displayGrades: [1, 2, 3],
      plans: [p2026, p2025, p2024],
      documents: {
        "plan-2026": doc2026,
        "plan-2025": doc2025,
        "plan-2024": doc2024,
      },
      credits: false,
      paired: true,
      viewMode: "weekly",
    });

    const kor = model.allRows.find((r) => r.subject.id === "s-kor")!;
    const g1Col = model.columns.findIndex((col) => col.grade === 1 && col.semester === 1 && col.field === "total");
    const g2Col = model.columns.findIndex((col) => col.grade === 2 && col.semester === 1 && col.field === "total");
    const g3Col = model.columns.findIndex((col) => col.grade === 3 && col.semester === 1 && col.field === "total");
    expect(kor.values[g1Col]).toBe(64);
    expect(kor.values[g2Col]).toBe(80);
    expect(kor.values[g3Col]).toBe(48);
  });

  it("exports Curriculum 3.0 Unified Sheet with F/H variance, merges, and subject counts matching engine", async () => {
    const c = makeMiddleContext();
    const plan = c.plans[0]!;
    let doc = initializeDesign(c, plan);
    doc = withFreeSemesters(doc, ["2:1"]);
    doc = withWeeklyHours(doc, "s-kor", 1, 1, 4);
    doc = withWeeklyHours(doc, "s-kor", 2, 1, 3);
    doc = withScenarioHours(doc, "s-kor", 2, 1, "freeAdjustment", -16);
    doc = withWeeklyHours(doc, "s-aut", 1, 1, 1);

    const bytes = await exportCurriculumWorkbook({
      context: c,
      view: "cohort",
      cohort: plan.cohort_year,
      documents: { [plan.id]: doc },
      layout: "classic",
    });
    const wb = new Workbook();
    await wb.xlsx.load(bytes as never);

    // Classic sheet preserves F & H variance values
    const classic = wb.getWorksheet("원본형 편성표")!;
    const korRowNum = (classic.getColumn(3).values ?? []).indexOf("국어");
    expect(classic.getCell(korRowNum, 4).value).toBe(442);
    expect(classic.getCell(korRowNum, 5).value).toBe(112); // 64 + 48
    expect(classic.getCell(korRowNum, 6).value).toBe(112 - 442);
    expect(classic.getCell(korRowNum, 7).value).toBe(96); // 64 + 32
    expect(classic.getCell(korRowNum, 8).value).toBe(96 - 442);

    // Unified 3.0 sheet exists with dynamic 2-1 free semester columns & subject count row
    const v3 = wb.getWorksheet("통합 편성표 (3.0)")!;
    expect(v3).toBeDefined();
    const row4Text = (v3.getRow(4).values as unknown[]).map(String);
    expect(row4Text).toContain("자유학기 1학기");
    const col1Text = (v3.getColumn(1).values ?? []).map(String);
    expect(col1Text).toContain("학기당 교과 과목 수");
  });

  it("counts published subject courses per semester excluding creative and free activities", () => {
    const rows = [
      { id: "a", name: "국어", group: "국어", category: "교과", values: [{ actual: 64, weekly: 4, free: 0, base: 64 }] },
      { id: "b", name: "한문", group: "선택", category: "교과", values: [{ actual: 32, weekly: 2, free: 0, base: 32 }] },
      { id: "c", name: "일본어", group: "선택", category: "교과", values: [{ actual: 32, weekly: 2, free: 0, base: 32 }] },
      { id: "d", name: "자율·자치활동", group: "창의적 체험활동", category: "창의적 체험활동", values: [{ actual: 16, weekly: 1, free: 0, base: 16 }] },
      { id: "e", name: "주제선택활동", group: "자유학기 활동", category: "자유학기활동", values: [{ actual: 32, weekly: 2, free: 32, base: 0 }] },
    ];
    const term = {
      grade: 1,
      semester: 1,
      plan: {
        id: "pub-1",
        cohort_year: 2026,
        confirmed_at: "2026-02-01",
        version: 1,
        hours: [],
        design: {
          choiceSets: [{ grade: 1, semester: 1, subjectIds: ["b", "c"], requiredCount: 1 }],
        },
      },
    };
    expect(publishedSubjectCount(rows, term, 0)).toEqual({ offered: 3, student: 2 });
  });
});
