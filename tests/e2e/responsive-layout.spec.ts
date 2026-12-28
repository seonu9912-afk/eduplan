import { test, expect } from "@playwright/test";

const widths = [320, 375, 390, 430, 900, 1440];
for (const width of widths) {
  test(`home layout geometry at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/operations");
    await expect(page.locator(".personal-workspace-card")).toBeVisible();
    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(layout.scroll).toBeLessThanOrEqual(layout.viewport + 1);
    if (width < 768) {
      await expect(page.locator(".hw-weekly")).toHaveCount(0);
      await expect(page.locator(".hw-today-lessons")).toBeVisible();
      await expect(page.locator(".hw-today-agenda")).toBeVisible();
      const entries = page.locator(".hw-today-agenda .hw-agenda-btn");
      if (await entries.count()) {
        const entry = entries.first();
        await entry.click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
    } else {
      const agenda = page.locator(".hw-weekly");
      await expect(agenda).toBeVisible();
      await expect(agenda.locator(".hw-weekly-grid")).toBeVisible();
      await expect(agenda.locator(".hw-weekly-date")).toHaveCount(7);
    }
  });
}

test("mobile status bar safe area stays opaque while scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  await expect(page.locator(".personal-workspace-card")).toBeVisible();
  // Playwright desktop engines do not supply real iOS safe insets.
  await page.addStyleTag({ content: ":root { --ep-safe-top: 54px !important; }" });
  const metrics = await page.evaluate(() => {
    const cover = getComputedStyle(document.body, "::before");
    const body = getComputedStyle(document.body);
    return {
      padding: body.paddingTop,
      background: cover.backgroundColor,
      position: cover.position,
      top: cover.top,
      height: cover.height,
      pointer: cover.pointerEvents,
    };
  });
  expect(metrics).toEqual({
    padding: "54px",
    background: "rgb(255, 255, 255)",
    position: "fixed",
    top: "0px",
    height: "54px",
    pointer: "none",
  });
  await page.evaluate(() => window.scrollTo(0, 180));
  expect(
    await page.evaluate(() => getComputedStyle(document.body, "::before").position),
  ).toBe("fixed");
});
