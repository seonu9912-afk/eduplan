import { test, expect } from "@playwright/test";
import { workbookAction, workbookCanvas, workbookCell } from "./workbook-helpers";

for (const width of [320, 375, 390, 430, 1440]) {
  test(`teaching list and document editor stay within the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/mobile-access/teaching");
    const teaching = page.locator(".teaching-module");
    const views = teaching.getByRole("searchbox", { name: "교과·담당 교사 검색" });
    const courses = teaching.getByLabel("학년별 교과목 목록", { exact: true });
    await views.fill("국어");
    await expect(courses.getByRole("button", { name: /국어/ })).toBeVisible();
    if (width < 768) {
      await expect(teaching.getByRole("button", {name:/계획 작성|교과목 추가/})).toHaveCount(0);
    }
    for (const surface of [views, courses]) {
      const rect = await surface.evaluate(el => ({
        left: el.getBoundingClientRect().left,
        right: el.getBoundingClientRect().right,
        viewport: document.documentElement.clientWidth,
      }));
      expect(rect.left).toBeGreaterThanOrEqual(-1);
      expect(rect.right).toBeLessThanOrEqual(rect.viewport + 1);
    }

    await page.goto("/recovery-preview/editor-verification");
    const stage = page.locator(".curriculum-excel-stage");
    await expect(workbookCanvas(page)).toBeVisible();
    const size = await stage.evaluate(el => ({
      left: el.getBoundingClientRect().left,
      right: el.getBoundingClientRect().right,
      viewport: document.documentElement.clientWidth,
      body: document.documentElement.scrollWidth,
      width: el.clientWidth,
    }));
    expect(size.left).toBeGreaterThanOrEqual(-1);
    expect(size.right).toBeLessThanOrEqual(size.viewport + 1);
    expect(size.body).toBeLessThanOrEqual(size.viewport + 1);
    expect(size.width).toBeGreaterThan(240);
  });
}

test("the document cells keep compact dates and editing controls inside the column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/recovery-preview/editor-verification");
  await expect(workbookCanvas(page)).toBeVisible();
  await workbookAction(page, "셀 이동");
  const gotoDialog = page.getByRole("dialog", { name: "셀 이동" });
  const columnNames = await gotoDialog.getByLabel("이동할 열").locator("option").allTextContents();
  expect(columnNames).toHaveLength(10);
  expect(columnNames).not.toContain("차시·구분");
  expect(columnNames.some(name => name.includes("계획 차시"))).toBe(false);
  await page.keyboard.press("Escape");
  await expect(gotoDialog).toBeHidden();
  for (const column of [3, 6]) {
    await workbookCell(page, column, 1);
    await workbookAction(page, "셀 상세");
    const dialog = page.getByRole("dialog");
    const editor = dialog.getByRole("textbox");
    await expect(editor).toBeVisible();
    await editor.fill('자동 줄바꿈이 유지되어야 하는 긴 입력입니다.\n두 번째 줄에는 "인용"과 추가 설명이 들어갑니다.');
    const box = (await editor.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    await page.keyboard.press("Escape");
    const discard = page.getByRole("alertdialog");
    if (await discard.isVisible().catch(() => false)) {
      await discard.locator('[data-slot="alert-dialog-action"]').click();
    }
    await expect(dialog).toBeHidden();
  }
});

test("mobile reading guidance follows the current content once and stays out of print", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/recovery-preview/mobile-access/teaching");
  const teaching = page.locator(".teaching-module");
  const note = teaching.getByText(/PC에서 이용해 주세요/);
  const checkNote = async (selector: string) => {
    await expect(note).toHaveCount(1);
    await expect(note).toBeVisible();
    await expect(note).toHaveCSS("position", "static");
    const contentBottom = await teaching.locator(selector).evaluate(el => el.getBoundingClientRect().bottom);
    const noteTop = await note.evaluate(el => el.getBoundingClientRect().top);
    expect(noteTop).toBeGreaterThanOrEqual(contentBottom);
  };

  const course = teaching.getByRole("button", { name: /국어/ });
  await expect(course).toBeVisible();
  await checkNote(".teaching-overview");
  const search = teaching.getByRole("searchbox", { name: "교과·담당 교사 검색" });
  await search.fill("검색 결과 없음");
  await checkNote(".empty-state");
  await search.clear();
  await course.click();
  await checkNote('[data-work-stage="annual"]');
  await teaching.getByRole("button", { name: "교수학습계획", exact: true }).click();
  await checkNote('[data-work-stage="lesson"]');
  await teaching.getByRole("button", { name: "평가계획", exact: true }).click();
  await checkNote('[data-work-stage="assessment"]');
  await teaching.locator(".assessment-read-item > summary").first().click();
  await expect(teaching.locator(".assessment-reader-detail")).toBeVisible();
  const name = teaching.locator(".assessment-item-name").filter({ hasText: "경험을 담은 글 쓰기" });
  await expect(name).toBeVisible();
  expect(await name.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await checkNote('[data-work-stage="assessment"]');
  await page.emulateMedia({ media: "print" });
  await expect(note).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(note).toHaveCount(0);
});
