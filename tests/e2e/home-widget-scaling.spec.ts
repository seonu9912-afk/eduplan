import { test, expect, type Page } from "@playwright/test";
import {
  HOME_WIDGET_CATALOG,
  parseWidgetSize,
  type HomeWidgetInstance,
} from "../../src/lib/home-widgets";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";

const context = operationsPreviewContext();
const storageKey = `eduplan-home-layouts:${context.workspace.id}:${context.userId}`;
const variants: HomeWidgetInstance[] = [];
let nextRow = 0;
for (const widget of HOME_WIDGET_CATALOG) {
  for (const size of widget.sizes) {
    variants.push({ instanceId: `${widget.type}-${size}`, type: widget.type, size, x: 0, y: nextRow });
    nextRow += parseWidgetSize(size).h;
  }
}

async function openAllWidgets(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ key, items }) => {
    localStorage.setItem(key, JSON.stringify({
      pc: items, mobile: items, tablet_landscape: items, tablet_portrait: items,
    }));
  }, { key: storageKey, items: variants });
  await page.goto("/recovery-preview/operations");
  await expect(page.locator(".hw-card")).toHaveCount(22);
}

for (const [width, height] of [[320, 720], [375, 812], [390, 844], [430, 932], [844, 390], [768, 1024], [1440, 900]]) {
  test(`all 22 widget variants fit or expose scrollable content at ${width}×${height}`, async ({ page }) => {
    await openAllWidgets(page, width, height);
    const root = page.locator(".hw-root");
    await expect(root).toHaveAttribute("data-device", width >= 1200 ? "pc" : width < 768 ? "mobile" : width >= height ? "tablet_landscape" : "tablet_portrait");
    const violations = await root.locator(".hw-card").evaluateAll(cards => cards.flatMap(card => {
      const issues: string[] = [];
      const bounds = card.getBoundingClientRect();
      const content = card.querySelector<HTMLElement>(".hw-card-content")!;
      const inner = content.getBoundingClientRect();
      if (Math.abs(bounds.width - inner.width) > 4 || Math.abs(bounds.height - inner.height) > 4) issues.push("scaled container does not fill card");
      for (const item of content.querySelectorAll<HTMLElement>(".hw-head, .hw-body, .hw-agenda-list, .hw-task-list, .hw-change-list, .hw-status-metrics, .hw-meal-dishes, .personal-workspace-favorites, .hw-lessons-scroll")) {
        // A scrollable ancestor can expose overflowing rows; clipped layout containers cannot.
        if (item.clientHeight && item.scrollHeight > item.clientHeight + 3 && ["hidden", "clip"].includes(getComputedStyle(item).overflowY)) issues.push(`clipped: ${item.className}`);
      }
      return issues.map(issue => `${(card as HTMLElement).dataset.widgetType}/${(card as HTMLElement).dataset.widgetSize}: ${issue}`);
    }));
    expect(violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);

    // Week calendar stays the seven-column view even on mobile, including day titles.
    const week = root.locator(".hw-weekly-slot .home-week-grid");
    await expect(week).toBeVisible();
    await expect(week.locator(".home-week-date")).toHaveCount(7);
    // All six favorites exist in both shape variants, and can be reached.
    for (const personal of await root.locator(".hw-personal-slot").all()) {
      await expect(personal.locator(".personal-workspace-fav-link")).toHaveCount(6);
      await personal.locator(".personal-workspace-fav-link").last().scrollIntoViewIfNeeded();
    }
    const mini = root.locator(".hw-mini-cal");
    await mini.getByRole("button", { name: "미니 달력 다음 달" }).click();
    await expect(mini.locator(".official-work-mini-heading h3")).toContainText("4월");
  });
}

test("actual rendered text, icon, radius and padding follow the same widget scale", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  const card = page.locator('.hw-card[data-widget-type="today-lessons"]');
  await expect(page.locator(".hw-root")).toHaveAttribute("data-device", "mobile");
  const measure = () => card.evaluate(el => {
    const scale = Number(getComputedStyle(el).getPropertyValue("--hw-content-scale"));
    const header = el.querySelector<HTMLElement>(".hw-head h2")!;
    const icon = header.querySelector("svg")!;
    const body = el.querySelector<HTMLElement>(".hw-body")!;
    return {
      scale,
      font: parseFloat(getComputedStyle(header).fontSize) * scale,
      icon: icon.getBoundingClientRect().width,
      pad: parseFloat(getComputedStyle(body).paddingLeft) * scale,
      radius: parseFloat(getComputedStyle(el).borderRadius),
    };
  });
  const small = await measure();
  await page.setViewportSize({ width: 430, height: 932 });
  await expect.poll(async () => (await measure()).scale).toBeGreaterThan(small.scale);
  const big = await measure();
  for (const key of ["font", "icon", "pad", "radius"] as const) {
    expect(big[key] / small[key]).toBeCloseTo(big.scale / small.scale, 1);
  }
  await page.getByRole("button", { name: "어둡게", exact: true }).click();
  await page.getByRole("button", { name: "큰 글자", exact: true }).click();
  await expect.poll(async () => (await measure()).font).toBeGreaterThan(big.font);
  await card.locator(".hw-lesson-cell-btn").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("resizing, moving and saving a widget keeps edit controls independent of content scale", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  await expect(page.locator(".hw-root")).toHaveAttribute("data-device", "mobile");
  const card = page.locator('.hw-card[data-widget-type="personal-workspace"]');
  await page.evaluate(() => window.dispatchEvent(new Event("eduplan-home-edit")));
  await expect(card.locator(".hw-card-content")).toHaveAttribute("inert", "");
  await card.getByRole("button", { name: "개인 업무 공간 옵션" }).click();
  await card.getByRole("menuitemradio", { name: "2×2" }).click();
  await expect(card).toHaveAttribute("data-widget-size", "2x2");
  await card.getByRole("button", { name: "개인 업무 공간 옵션" }).click();
  await card.getByRole("button", { name: "오른쪽으로 이동" }).click();
  await page.getByRole("button", { name: "완료", exact: true }).click();
  await expect(card.locator(".hw-card-content")).not.toHaveAttribute("inert", "");
  await page.reload();
  await expect(card).toHaveAttribute("data-widget-size", "2x2");
  await expect(card.locator(".personal-workspace-fav-link")).toHaveCount(6);
});
