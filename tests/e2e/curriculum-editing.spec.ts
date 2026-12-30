import {
  curriculumCanvas,
  curriculumCommand,
  curriculumGoto,
  curriculumPaste,
  readSavedCurriculum,
} from "./curriculum-sheet-helpers";
import { expect, test } from "@playwright/test";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { evaluateCell, withScenarioHours } from "../../src/lib/curriculum-design";

const ctx = curriculumPreviewContext("중학교");
const koreanId = ctx.subjects.find((s) => s.name === "국어")!.id;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const seed = readCurriculumPreview(ctx, null);
  seed.document = withScenarioHours(seed.document, koreanId, 1, 1, "weekly", 3);
  await page.addInitScript((data) => {
    const key = "eduplan-curriculum-rehearsal-v1:중학교";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
  }, seed);
  await page.goto("/recovery-preview/curriculum");
  await expect(curriculumCanvas(page)).toBeVisible();
});

test("worksheet undo restores the displayed hours without reapplying a stale input on blur", async ({ page }) => {
  // Middle school: col 9 (J) = 1학년 1학기 주당 시수, bodyRow 0 = 국어
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "4");
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly)
    .toBe(4);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly)
    .toBe(3);
  await page.keyboard.press("Tab");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await expect(curriculumCanvas(page)).toBeVisible();
  expect((await readSavedCurriculum(page))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly).toBe(3);
});

test("a rejected clipboard range never autosaves partial values and a valid range undoes together", async ({ page }) => {
  const initialDoc = (await readSavedCurriculum(page))?.document;
  const initialT2 = initialDoc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 2);
  const originalTerm2 = initialDoc && initialT2 ? evaluateCell(initialDoc, initialT2).total : 0;
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "5\t47.5");
  await expect(
    page.locator("[data-toast-tone], [role=status], [role=alert]").filter({ hasText: /시수|입력|보존|정수|범위/ }).first(),
  ).toBeVisible();
  await curriculumGoto(page, 9, 0);
  await curriculumPaste(page, "5\t43");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page))?.document;
      const t1 = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly;
      const t2Cell = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 2);
      const t2 = doc && t2Cell ? evaluateCell(doc, t2Cell).total : 0;
      return [t1, t2];
    })
    .toEqual([5, 43]);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => {
      const doc = (await readSavedCurriculum(page))?.document;
      const t1 = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly;
      const t2Cell = doc?.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 2);
      const t2 = doc && t2Cell ? evaluateCell(doc, t2Cell).total : 0;
      return [t1, t2];
    })
    .toEqual([3, originalTerm2]);
});

test("semester adjustments keep focus, retain edits on Escape and never leak onto mobile", async ({ page }) => {
  await curriculumGoto(page, 8, 0);
  await curriculumCommand(page, "교육과정", "시수 조정");
  const dialog = page.getByRole("dialog", { name: "학기 시수 조정" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(/국어 · 1학년 1학기/);
  await dialog.getByRole("combobox", { name: "조정 유형" }).selectOption("일반 편성 조정");
  await dialog.getByRole("button", { name: "조정 유형 추가" }).click();
  const hours = dialog.getByRole("spinbutton", { name: "1. 일반 편성 조정" });
  await hours.fill("2");
  await expect(dialog.getByRole("status")).toContainText("50시간");
  await hours.press("Escape");
  await expect(dialog).toHaveCount(0);
  await curriculumCommand(page, "교육과정", "시수 조정");
  await expect(hours).toHaveValue("2");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(hours).toHaveValue("2");
  await dialog.getByRole("button", { name: "1. 일반 편성 조정 삭제" }).click();
  await expect(hours).toHaveCount(0);
  await expect(dialog.getByRole("status")).toContainText("48시간");
  await dialog.getByRole("button", { name: "완료", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("deleting a course row requires confirmation and undo restores the hours", async ({ page }) => {
  await curriculumGoto(page, 8, 0);
  await curriculumCommand(page, "삽입", "행 삭제");
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-cancel"]').click();
  expect((await readSavedCurriculum(page))?.document.cells.find((c) => c.subjectId === koreanId && c.grade === 1 && c.semester === 1)?.weekly).toBe(3);
  await curriculumGoto(page, 8, 0);
  await curriculumCommand(page, "삽입", "행 삭제");
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.excludedSubjectIds?.includes(koreanId) ?? false)
    .toBe(true);
  await curriculumGoto(page, 0, 0);
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => (await readSavedCurriculum(page))?.document.excludedSubjectIds?.includes(koreanId) ?? false)
    .toBe(false);
});
