import { test, expect } from "@playwright/test";

for (const width of [320, 375, 390, 430, 1440]) {
  test(`teaching list and document editor stay within the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/mobile-access/teaching");
    const teaching = page.locator(".teaching-module");
    const views = teaching.getByRole("group", { name: "과목 보기 방식" });
    const courses = teaching.getByLabel("학년별 교과목 목록", { exact: true });
    await teaching.getByLabel("수업 학기 필터").selectOption("");
    await views.getByRole("button", { name: "목록형" }).click();
    await expect(courses.getByRole("button", { name: /국어/ })).toBeVisible();
    if (width < 768) {
      await expect(teaching.getByRole("button", {name:"계획 작성"})).toHaveCount(0);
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
    const scroll = page.locator(".dt-scroll--frameless");
    await expect(scroll).toBeVisible();
    const size = await scroll.evaluate(el => ({
      left: el.getBoundingClientRect().left,
      right: el.getBoundingClientRect().right,
      viewport: document.documentElement.clientWidth,
      body: document.documentElement.scrollWidth,
      width: el.clientWidth,
      scroll: el.scrollWidth,
    }));
    expect(size.left).toBeGreaterThanOrEqual(-1);
    expect(size.right).toBeLessThanOrEqual(size.viewport + 1);
    expect(size.body).toBeLessThanOrEqual(size.viewport + 1);
    if (width < 768) {
      expect(size.scroll).toBeGreaterThan(size.width);
      await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      const rowHead = scroll.locator("tbody th[scope=row]").first();
      const sticky = await rowHead.evaluate(el => ({
        left: el.getBoundingClientRect().left,
        scrollLeft: el.closest(".dt-scroll")!.getBoundingClientRect().left,
      }));
      expect(Math.abs(sticky.left - sticky.scrollLeft)).toBeLessThanOrEqual(1);
    }
  });
}

test("the document cells keep compact dates and editing controls inside the column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/recovery-preview/editor-verification");
  const grid = page.locator(".dt-grid");
  const row = grid.locator("tbody tr").first();
  const cells = row.locator("td");
  await expect(cells).toHaveCount(10);
  await expect(grid.getByText("차시·구분", { exact: true })).toHaveCount(0);
  await expect(grid.getByLabel(/계획 차시/)).toHaveCount(0);
  const widths = await cells.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().width));
  expect(widths[0]).toBeLessThanOrEqual(49);
  expect(widths[1]).toBeLessThanOrEqual(49);
  expect(widths[2]).toBeLessThanOrEqual(105);
  expect(widths[4]).toBeGreaterThanOrEqual(155);
  for (const column of [3, 6]) {
    const cell = cells.nth(column);
    await cell.focus();
    await page.keyboard.press("Enter");
    const editor = cell.getByRole("textbox");
    await expect(editor).toBeFocused();
    await editor.fill('자동 줄바꿈이 유지되어야 하는 긴 입력입니다.\n두 번째 줄에는 "인용"과 추가 설명이 들어갑니다.');
    const bounds = await cell.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll("textarea, input, button")).map(control => {
        const child = control.getBoundingClientRect();
        return child.left >= rect.left - 1 && child.right <= rect.right + 1;
      });
    });
    expect(bounds.length).toBeGreaterThanOrEqual(1);
    expect(bounds.every(Boolean)).toBe(true);
    await page.keyboard.press("Escape");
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

  await teaching.getByLabel("수업 학기 필터").selectOption("");
  const course = teaching.getByRole("button", { name: /국어/ });
  await expect(course).toBeVisible();
  await checkNote(".teaching-overview");
  const search = teaching.getByRole("searchbox", { name: "교과·담당 교사 검색" });
  await search.fill("검색 결과 없음");
  await checkNote(".empty-state");
  await search.clear();
  await course.click();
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
