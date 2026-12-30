import {
  curriculumAddress,
  curriculumCanvas,
  curriculumCommand,
  curriculumGoto,
  curriculumPaste,
  readSavedCurriculum,
} from "./curriculum-sheet-helpers";
import { test, expect, type Page } from "@playwright/test";
import { Workbook } from "exceljs";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { type CurriculumDocument, evaluateCell, weekRule, withCell, withScenarioHours } from "../../src/lib/curriculum-design";
import { buildCurriculumTableModel } from "../../src/lib/curriculum-engine";
import { curriculumSheet } from "../../src/lib/curriculum-sheet";

const middleCtx = curriculumPreviewContext("중학교");
const koreanId = middleCtx.subjects.find((s) => s.name === "국어")!.id;

function coordsOf(
  doc: CurriculumDocument,
  subjectName: string,
  colId: string,
  school: "초등학교" | "중학교" | "고등학교" = "중학교",
) {
  const ctx = curriculumPreviewContext(school);
  const plan = ctx.plans[0];
  const credits = school === "고등학교";
  const model = buildCurriculumTableModel({
    context: ctx,
    view: "cohort",
    cohort: plan.cohort_year,
    currentYear: ctx.year?.year ?? plan.cohort_year,
    displayGrades: ctx.grades,
    plans: [plan],
    documents: { [plan.id]: doc },
    credits,
    paired: !credits,
    viewMode: "semester",
  });
  const sheet = curriculumSheet(model, doc, credits, new Set());
  const subjectId = ctx.subjects.find((s) => s.name === subjectName)?.id;
  const row = sheet.rows.findIndex((r) => r.id === subjectId);
  const col = sheet.columns.findIndex((c) => c.id === colId);
  if (row < 0 || col < 0) throw new Error(`Coords not found: ${school} ${subjectName} ${colId}`);
  return { col, row };
}

function rowOf(doc: CurriculumDocument, subjectName: string, school: "초등학교" | "중학교" | "고등학교" = "중학교") {
  return coordsOf(doc, subjectName, "1:1:weekly", school).row;
}

async function openHours(page: Page) {
  await expect(curriculumCanvas(page)).toBeVisible();
}

async function setTermWeeks(page: Page, termLabel: string, value: string) {
  await curriculumCommand(page, "교육과정", "편성 설정");
  const drawer = page.getByRole("dialog", { name: "편성 설정" });
  await expect(drawer).toBeVisible();
  const btn = drawer.getByRole("button", { name: `${termLabel} 편성 주수 수정`, exact: true });
  await btn.click();
  const input = drawer.getByLabel(`${termLabel} 편성 주수`, { exact: true });
  await input.fill(value);
  await input.press("Enter");
  await expect(btn).toHaveText(`${value}주`);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
}

// This route only exists in Preview/local rehearsal mode and uses synthetic
// browser storage. Never authenticate against or write to a school backend.
test.beforeEach(async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const saved = Object.fromEntries(
    (["초등학교", "중학교", "고등학교"] as const).map((school) => {
      const c = curriculumPreviewContext(school);
      const seed = readCurriculumPreview(c, null);
      if (school === "중학교") {
        const korean = c.subjects.find((subject) => subject.name === "국어")!;
        seed.document = withScenarioHours(seed.document, korean.id, 1, 1, "weekly", 3);
      }
      return [school, { ...seed, planVersion: 3, documentVersion: 2 }];
    }),
  );
  await context.addInitScript((seeds) => {
    for (const [school, document] of Object.entries(seeds)) {
      const key = "eduplan-curriculum-rehearsal-v1:" + school;
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(document));
    }
  }, saved);
  await page.goto("/recovery-preview/curriculum");
  await expect(page.getByRole("heading", { name: "교육과정 편성 실습" })).toBeVisible();
  await openHours(page);
});

test("term weeks, direct totals, clipboard and reload keep the same values", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "4");
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly)
    .toBe(4);
  await setTermWeeks(page, "1학년 1학기", "17");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page))?.document;
      return doc ? weekRule(doc, 1, 1).count : undefined;
    })
    .toBe(17);
  await curriculumGoto(page, 8, 0);
  await curriculumPaste(page, "55");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page))?.document;
      const cell = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1);
      return doc && cell ? evaluateCell(doc, cell).total : undefined;
    })
    .toBe(55);
  await page.reload();
  await openHours(page);
  const afterReload = (await readSavedCurriculum(page))?.document;
  expect(afterReload ? weekRule(afterReload, 1, 1).count : undefined).toBe(17);
  const reloadedTerm1 = afterReload?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1);
  expect(afterReload && reloadedTerm1 ? evaluateCell(afterReload, reloadedTerm1).total : undefined).toBe(55);
  await curriculumGoto(page, 8, 0);
  await curriculumPaste(page, "60\t3.53\t0");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page))?.document;
      const cell1 = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1);
      const cell2 = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 2);
      return doc && cell1 && cell2 ? [evaluateCell(doc, cell1).total, evaluateCell(doc, cell2).total] : undefined;
    })
    .toEqual([60, 0]);
  await page.reload();
  await openHours(page);
  const finalDoc = (await readSavedCurriculum(page))?.document;
  const term1 = finalDoc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1);
  const term2 = finalDoc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 2);
  expect(finalDoc && term1 ? evaluateCell(finalDoc, term1).total : undefined).toBe(60);
  expect(finalDoc && term2 ? evaluateCell(finalDoc, term2).total : undefined).toBe(0);
  expect(errors).toEqual([]);
});

test("failed saves retain edits and allow retry", async ({ page }) => {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("eduplan-curriculum-rehearsal")) {
        Storage.prototype.setItem = original;
        throw new Error("simulated storage failure");
      }
      return original.call(this, key, value);
    };
  });
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "5");
  await expect(page.getByText("입력 내용은 유지됩니다", { exact: false })).toBeVisible();
  await curriculumCommand(page, "홈", "저장");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await openHours(page);
  expect((await readSavedCurriculum(page))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly).toBe(5);
});

test("edits made while saving are saved in the next revision", async ({ page }) => {
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "4");
  await curriculumCommand(page, "홈", "저장");
  await curriculumGoto(page, 11, 0);
  await curriculumPaste(page, "5");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem("eduplan-curriculum-rehearsal-v1:중학교") || "{}");
        const hours = saved.document?.cells
          .filter((c: { subjectId: string; grade: number }) => c.grade === 1 && c.subjectId === "d1500000-0000-4000-8000-000000000033")
          .map((c: { weekly: number }) => c.weekly);
        return { version: saved.documentVersion, hours };
      }),
    )
    .toEqual({ version: 4, hours: [4, 5] });
  await page.reload();
  await openHours(page);
  const cells = (await readSavedCurriculum(page))?.document.cells.filter((c) => c.subjectId === koreanId && c.grade === 1) ?? [];
  expect(cells.map((c) => c.weekly)).toEqual([4, 5]);
});

test("elementary grade six and high-school credits remain editable without middle-school checks", async ({ page }) => {
  await page.getByLabel("실습 학교급").selectOption("초등학교");
  await openHours(page);
  const elemCtx = curriculumPreviewContext("초등학교");
  const elemKoreanId = elemCtx.subjects.find((s) => s.name === "국어")!.id;
  const elemDoc0 = (await readSavedCurriculum(page, "초등학교"))!.document;
  const elemPos = coordsOf(elemDoc0, "국어", "6:2:weekly", "초등학교");
  await curriculumGoto(page, elemPos.col, elemPos.row);
  await curriculumPaste(page, "2");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "국가 기준 비교", exact: true })).toHaveCount(0);
  expect((await readSavedCurriculum(page, "초등학교"))?.document.cells.find((c) => c.subjectId === elemKoreanId && c.grade === 6 && c.semester === 2)?.weekly).toBe(2);

  await page.getByLabel("실습 학교급").selectOption("고등학교");
  await openHours(page);
  const highCtx = curriculumPreviewContext("고등학교");
  const highKoreanId = highCtx.subjects.find((s) => s.name === "국어")!.id;
  const integratedSciId = highCtx.subjects.find((s) => s.name === "통합과학")!.id;
  const highDoc0 = (await readSavedCurriculum(page, "고등학교"))!.document;
  const highPos = coordsOf(highDoc0, "국어", "1:1:total", "고등학교");
  await curriculumGoto(page, highPos.col, highPos.row);
  await curriculumPaste(page, "5");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page, "고등학교"))?.document;
      const cell = doc?.cells.find((c) => c.subjectId === highKoreanId && c.grade === 1 && c.semester === 1);
      return doc && cell ? evaluateCell(doc, cell).total : undefined;
    })
    .toBe(5);
  const highDoc = (await readSavedCurriculum(page, "고등학교"))?.document;
  const sciCell = highDoc?.cells.find((c) => c.subjectId === integratedSciId && c.grade === 1 && c.semester === 1);
  expect(highDoc && sciCell ? evaluateCell(highDoc, sciCell).total : undefined).toBe(4);
  await expect(page.getByRole("button", { name: "주당시수 편집", exact: true })).toHaveCount(0);
  await expect(page.locator(".cv5-weeks-settings")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "국가 기준 비교", exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(curriculumCanvas(page)).toBeVisible();
  await curriculumGoto(page, highPos.col, highPos.row);
  await curriculumPaste(page, "6");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page, "고등학교"))?.document;
      const cell = doc?.cells.find((c) => c.subjectId === highKoreanId && c.grade === 1 && c.semester === 1);
      return doc && cell ? evaluateCell(doc, cell).total : undefined;
    })
    .toBe(6);
  await page.goto("/recovery-preview/mobile-access/curriculum/manage");
  await expect(page.getByRole("region", { name: "PC 전용 기능" })).toBeVisible();
});

test("a stale tab retains its edits and requires consent before discarding them", async ({ page, context }) => {
  const second = await context.newPage();
  await second.setViewportSize({ width: 1440, height: 900 });
  await second.goto("/recovery-preview/curriculum");
  await openHours(second);
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "4");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await curriculumGoto(second, 9, 0);
  await curriculumPaste(second, "5");
  const conflictDialog = second.getByRole("dialog", { name: "다른 곳에서 저장된 최신본이 있습니다" });
  await expect(conflictDialog).toBeVisible();
  await conflictDialog.getByRole("button", { name: "취소 (입력 유지)", exact: true }).click();
  await expect(conflictDialog).toBeHidden();
  await curriculumCommand(second, "홈", "저장");
  await expect(conflictDialog).toBeVisible();
  await conflictDialog.getByRole("button", { name: "다시 불러오기", exact: true }).click();
  await expect(conflictDialog).toBeHidden();
  expect((await readSavedCurriculum(second))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly).toBe(4);
  await second.close();
});

async function loadMiddleDraft(page: Page, document: CurriculumDocument) {
  await page.evaluate(
    (data) => {
      localStorage.setItem("eduplan-curriculum-rehearsal-v1:중학교", JSON.stringify(data));
    },
    { document, planVersion: 3, documentVersion: 2 },
  );
  await page.reload();
  await openHours(page);
}

function worksheet(page: Page) {
  return page.getByRole("region", { name: "교육과정 통합 시수 편성표" });
}

async function reviewCurriculum(page: Page) {
  await page.getByRole("button", { name: "2. 교육과정표", exact: true }).click();
  await expect(worksheet(page).getByRole("table")).toHaveAttribute("data-readonly", "");
}

async function editCurriculum(page: Page) {
  await page.getByRole("button", { name: "편성 화면으로", exact: true }).click();
  await openHours(page);
}

async function downloadCurriculum(page: Page, layout: "현대화 엑셀" | "원본형 엑셀") {
  await reviewCurriculum(page);
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: layout, exact: true }).click();
  const workbook = new Workbook();
  await workbook.xlsx.readFile(await (await downloaded).path());
  return workbook;
}

test("the full school curriculum remains editable and appears in the Excel download", async ({ page }) => {
  const initialDoc = (await readSavedCurriculum(page))!.document;
  const scienceRow = rowOf(initialDoc, "과학");
  // Middle school: col 13 (N) = 2학년 1학기 주당 시수
  await curriculumGoto(page, 13, scienceRow);
  await curriculumPaste(page, "5");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await openHours(page);
  const workbook = await downloadCurriculum(page, "현대화 엑셀");
  const sheet = workbook.getWorksheet("학기별 시수")!;
  const names = sheet.getColumn(2).values;
  for (const name of ["사회", "과학", "체육", "영어", "합창실기", "학교스포츠클럽"]) expect(names).toContain(name);
  const excelScienceRow = names.indexOf("과학");
  expect(sheet.getCell(excelScienceRow, 11).value).toBe(5);
  expect(sheet.getCell(excelScienceRow, 14).value).toBe(80);

  const unified = workbook.getWorksheet("통합 편성표 (3.0)")!;
  const unifiedScience = unified.getColumn(3).values.indexOf("과학");
  expect(unified.getCell(unifiedScience, 13).value).toBe(80);
  expect(unified.getCell(unifiedScience, 14).value).toBe(5);
});

test("creative hours keep term totals and grade filtering preserves worksheet subtotals", async ({ page }) => {
  const initialDoc = (await readSavedCurriculum(page))!.document;
  const sportsRow = rowOf(initialDoc, "학교스포츠클럽");
  await curriculumGoto(page, 8, sportsRow);
  await curriculumPaste(page, "20\t1.25\t22");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await openHours(page);
  // Switch explicitly to direct total before changing weeks
  await curriculumGoto(page, 8, sportsRow);
  await curriculumPaste(page, "21");
  await curriculumGoto(page, 8, sportsRow);
  await curriculumPaste(page, "20");
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "4");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await setTermWeeks(page, "1학년 1학기", "17");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await openHours(page);
  const workbook = await downloadCurriculum(page, "현대화 엑셀");
  const sheet = workbook.getWorksheet("학기별 시수")!;
  const names = sheet.getColumn(2).values;
  expect(sheet.getCell(names.indexOf("학교스포츠클럽"), 6).value).toBe(20);
  expect(sheet.getCell(names.indexOf("학교스포츠클럽"), 10).value).toBe(22);
  expect(sheet.getCell(names.indexOf("국어"), 6).value).toBe(68);
});

test("choice groups separate offered and student hours without guessing unequal paths", async ({ page }) => {
  const initialDoc = (await readSavedCurriculum(page))!.document;
  const choirRow = rowOf(initialDoc, "합창실기");
  const gardenRow = rowOf(initialDoc, "노작원예");
  await curriculumGoto(page, 9, choirRow);
  await curriculumPaste(page, "1");
  await curriculumGoto(page, 9, gardenRow);
  await curriculumPaste(page, "1");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await reviewCurriculum(page);
  const choices = page.getByRole("region", { name: "선택과목군 · 학생 선택 경로" });
  await choices.getByRole("button", { name: "선택과목군 추가" }).click();
  await choices.getByRole("textbox", { name: "선택과목군 이름" }).fill("가상 목공·재봉 대체 택1");
  await choices.getByRole("checkbox", { name: "합창실기", exact: true }).check();
  await choices.getByRole("checkbox", { name: "노작원예", exact: true }).check();
  await choices.getByRole("button", { name: "과목군 생성" }).click();
  await expect(choices.getByText("개설 합계: 32 시간", { exact: true })).toBeVisible();
  await expect(choices.getByText("학생 1인 이수: 16 시간", { exact: true })).toBeVisible();
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await openHours(page);
  await reviewCurriculum(page);
  await expect(choices.getByText("학생 1인 이수: 16 시간", { exact: true })).toBeVisible();
  await editCurriculum(page);
  await curriculumGoto(page, 9, gardenRow);
  await curriculumPaste(page, "2");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await reviewCurriculum(page);
  await expect(choices.getByText("개설 합계: 48 시간", { exact: true })).toBeVisible();
  await expect(choices.getByText("학생 1인 이수: 확인 필요", { exact: true })).toBeVisible();
});

test("the classic Excel download distinguishes free-semester and ordinary changes", async ({ page }) => {
  const school = curriculumPreviewContext("중학교");
  const seed = readCurriculumPreview(school, null);
  const korean = school.subjects.find((subject) => subject.name === "국어")!;
  const first = withCell(seed.document, korean.id, 1, 1, (cell) => ({
    ...cell,
    weekly: 3,
    manual: 4,
    adjustments: [
      { id: "b31d419d-2c80-4000-8000-00c832b1c001", kind: "일반 편성 조정", hours: 2 },
      { id: "b31d419d-2c80-4000-8000-00c832b1c002", kind: "자유학기제 시수 조정", hours: -16 },
    ],
  }));
  const document = withCell(first, korean.id, 1, 2, (cell) => ({ ...cell, weekly: 3, manual: 4, adjustments: [] }));
  await loadMiddleDraft(page, document);
  const workbook = await downloadCurriculum(page, "원본형 엑셀");
  const sheet = workbook.getWorksheet("원본형 편성표")!;
  const row = sheet.getColumn(3).values.indexOf("국어");
  expect(sheet.getCell(row, 9).value).toBe(54);
  expect(sheet.getCell(row, 13).value).toBe(38);
  expect(sheet.getCell(row, 14).value).toBe(-16);
  expect(sheet.getCell(row, 11).value).toBe(52);
  expect(sheet.getCell(row, 16).value).toBeNull();
  expect(sheet.getCell(row, 17).value).toBeNull();

  const details = workbook.getWorksheet("자유학기 상세")!;
  const koreanRow = details.getColumn(2).values.indexOf("국어");
  expect(details.getCell(koreanRow, 5).value).toBe(54);
  expect(details.getCell(koreanRow, 7).value).toBe(-16);
  expect(details.getCell(koreanRow, 8).value).toBe(38);
});

test("school autonomy adjustments are shown separately without inventing planned hours", async ({ page }) => {
  const school = curriculumPreviewContext("중학교");
  const seed = readCurriculumPreview(school, null);
  const korean = school.subjects.find((subject) => subject.name === "국어")!;
  const document = withCell(seed.document, korean.id, 1, 1, (cell) => ({
    ...cell,
    adjustments: [{ id: "710e9b29-30ad-4f91-8c26-79fff7fc1974", kind: "학교자율시간 관련 조정", hours: -8 }],
  }));
  await loadMiddleDraft(page, document);
  await reviewCurriculum(page);
  await page.getByRole("button", { name: "교과군 기준·구성 확인" }).click();
  const review = page.getByRole("region", { name: "학교자율시간 편성 내역" });
  await expect(review.getByText("별도 편성 시수: 기록 없음", { exact: true })).toBeVisible();
  await expect(review.getByText("학교자율시간 관련 조정 순증감: -8시간", { exact: true })).toBeVisible();
});

test("the sports club plan shows both semesters and the yearly planned total", async ({ page }) => {
  const initialDoc = (await readSavedCurriculum(page))!.document;
  const sportsRow = rowOf(initialDoc, "학교스포츠클럽");
  await curriculumGoto(page, 8, sportsRow);
  await curriculumPaste(page, "20");
  await curriculumGoto(page, 10, sportsRow);
  await curriculumPaste(page, "24");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await reviewCurriculum(page);
  await page.getByRole("button", { name: "교과군 기준·구성 확인", exact: true }).click();
  const review = page.getByRole("region", { name: "학교스포츠클럽 계획 시수", exact: true });
  await expect(review.getByText("1학년 합계 44시간 (1학기 20시간 · 2학기 24시간)", { exact: true })).toBeVisible();
});

test("the curriculum review allows every advisory to be opened without blocking editing", async ({ page }) => {
  const school = curriculumPreviewContext("중학교");
  const seed = readCurriculumPreview(school, null);
  const subjectIds = ["합창실기", "노작원예"].map((name) => school.subjects.find((s) => s.name === name)!.id);
  const choiceSets = school.grades.flatMap((grade) =>
    [1, 2].map((semester) => ({
      id: `73be81fa-cc67-47e2-8406-0000000000${grade}${semester}`,
      grade,
      semester,
      name: `가상 검토 ${grade}-${semester}`,
      subjectIds,
      requiredCount: 1,
    })),
  );
  let document = { ...seed.document, choiceSets };
  for (const { grade, semester } of choiceSets) {
    for (const [i, id] of subjectIds.entries()) {
      document = { ...withCell(document, id, grade, semester, (cell) => ({ ...cell, weekly: i + 1, manual: 0, adjustments: [] })), choiceSets };
    }
  }
  await loadMiddleDraft(page, document);
  await reviewCurriculum(page);
  const review = page.getByRole("region", { name: "교육과정 편성 계산 및 기준 검토" });
  const lateWarning = review.getByText("가상 검토 3-2 선택과목군의 시수·교과군·선택 수를 확인해야 합니다.", { exact: true });
  await expect(lateWarning).toBeHidden();
  await review.getByText(/^나머지 검토 항목 \d+개$/).click();
  await expect(lateWarning).toBeVisible();
  for (const { name } of choiceSets) {
    await expect(review.getByText(name + " 선택과목군의 시수·교과군·선택 수를 확인해야 합니다.", { exact: true })).toBeVisible();
  }
  await editCurriculum(page);
  await expect(curriculumCanvas(page)).toBeVisible();
});

test("group hour merge and keyboard unmerge preserve all original inputs", async ({ page }) => {
  const beforeCells = (await readSavedCurriculum(page))?.document.cells;
  await curriculumGoto(page, 8, 0);
  await page.keyboard.press("Shift+ArrowDown");
  await expect(curriculumAddress(page)).toHaveText("I3:I4");
  const host = page.locator(".curriculum-excel-host");
  await host.getByRole("tab", { name: "홈", exact: true }).click();
  await host.locator('[data-u-command="eduplan.merge-toggle"]').first().click();
  const modal = page.getByRole("dialog");
  if (await modal.isVisible().catch(() => false)) {
    await modal.getByRole("button", { name: /합계 병합|일반 병합/ }).first().click();
    await expect(modal).toBeHidden();
  }
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.sheet?.layout?.merges?.length ?? 0)
    .toBeGreaterThan(0);
  await host.locator('[data-u-command="eduplan.merge-toggle"]').first().click();
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.sheet?.layout?.merges?.length ?? 0)
    .toBe(0);
  expect((await readSavedCurriculum(page))?.document.cells).toEqual(beforeCells);
});
