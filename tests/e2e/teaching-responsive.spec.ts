import { test, expect } from "@playwright/test";

for (const width of [320, 375, 390, 430, 1440]) {
  test(`teaching list and document editor stay within the viewport at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/operations");
    await page.getByRole("button", { name: "수업 연계", exact: true }).click();
    const teaching = page.locator(".teaching-module");
    await teaching.getByRole("button", { name: "학교 문서", exact: true }).click();
    const courses = teaching.getByLabel("문서 목록", { exact: true });
    await expect(courses.getByRole("button").first()).toBeVisible();
    for (const surface of [teaching.getByRole("navigation", { name: "문서 목록 범위" }), courses]) {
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
    expect(bounds.length).toBeGreaterThan(1);
    expect(bounds.every(Boolean)).toBe(true);
    await page.keyboard.press("Escape");
  }
});
