import { describe, expect, it } from "vitest";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { getCell, semesterScenarios, withCell, withFreeSemesters } from "../../src/lib/curriculum-design";
import { buildCurriculumTableModel } from "../../src/lib/curriculum-engine";
import { applyWorksheetEdits, parseWorksheetPaste } from "../../src/lib/curriculum-worksheet-input";

const context = curriculumPreviewContext("중학교");
const plan = context.plans[0];
const doc = withFreeSemesters(readCurriculumPreview(context, null).document, ["1:1"]);
const { allRows, columns } = buildCurriculumTableModel({
  context, view: "cohort", cohort: plan.cohort_year, currentYear: plan.cohort_year,
  displayGrades: [1], plans: [plan], documents: { [plan.id]: doc },
  credits: false, paired: true, viewMode: "weekly",
});
const subject = allRows[0].subject.id;
const parse = (text: string, start = 0) => parseWorksheetPaste(text, 0, start, allRows, columns);
const input = (text: string, start = 0) => applyWorksheetEdits(doc, plan.id, "scenario", parse(text, start)!);

describe("curriculum worksheet input", () => {
  it("rejects a complete range if a later linked cell cannot be applied", () => {
    const before = structuredClone(doc);
    expect(input("4\t48\t-65", 1)).toBeNull();
    expect(input("64\r\n48.5\r\n")).toBeNull();
    expect(doc).toEqual(before);
  });

  it("applies linked values as one change without touching the source", () => {
    const result = input("4\t48\t-16", 1)!;
    expect(semesterScenarios(result, getCell(result, subject, 1, 1)!))
      .toMatchObject({ normal: 64, adjusted: 48, adjustment: -16 });
    expect(result).not.toBe(doc);
    const thousands = input("1,024\r")!;
    expect(semesterScenarios(thousands, getCell(thousands, subject, 1, 1)!).normal).toBe(1024);
    expect(parse("32\t")?.map(edit => edit.value)).toEqual([32, 0]);
  });

  it("rejects unavailable cells, malformed ranges and mismatched plans", () => {
    expect(parse("2\n3\t4")).toBeNull();
    expect(parse("3\t5", columns.length - 1)).toBeNull();
    expect(parse("1,2")).toBeNull();
    expect(parse("101", 1)).toBeNull();
    expect(parseWorksheetPaste("5", 0, 0, [{ ...allRows[0], values: [null] }], columns)).toBeNull();
    expect(applyWorksheetEdits(doc, "another-plan", "scenario", parse("2")!)).toBeNull();
    expect(input("5\tnan")).toBeNull();
  });

  it("detects a rejected free-semester delta even if the document was cloned", () => {
    const full = withCell(doc, subject, 1, 1, cell => ({
      ...cell,
      adjustments: Array.from({ length: 20 }, (_, i) => ({ id: String(i), kind: "일반 편성 조정", hours: 0 })),
    }));
    expect(applyWorksheetEdits(full, plan.id, "scenario", parse("1", 3)!)).toBeNull();
  });

  it("preserves weekly and total inputs in elementary and credit worksheets", () => {
    const paired = applyWorksheetEdits(doc, plan.id, "paired", parse("5", 1)!)!;
    expect(getCell(paired, subject, 1, 1)?.weekly).toBe(5);
    const direct = applyWorksheetEdits(doc, plan.id, "direct", parse("4")!)!;
    expect(semesterScenarios(direct, getCell(direct, subject, 1, 1)!).normal).toBe(4);
  });
});
