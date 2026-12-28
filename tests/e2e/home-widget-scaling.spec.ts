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
    variants.push({
      instanceId: `${widget.type}-${size}`,
      type: widget.type,
      size,
      x: 0,
      y: nextRow,
    });
    nextRow += parseWidgetSize(size).h;
  }
}

async function openAllWidgets(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(
    ({ key, items }) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          pc: items,
          mobile: items,
          tablet_landscape: items,
          tablet_portrait: items,
        }),
      );
    },
    { key: storageKey, items: variants },
  );
  await page.goto("/recovery-preview/operations");
  await expect(page.locator(".hw-card")).toHaveCount(22);
}

for (const [width, height] of [
  [320, 720],
  [375, 812],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1440, 900],
]) {
  test(`all 22 widget variants stay zoom-free, scroll-free, and aligned to spec at ${width}×${height}`, async ({
    page,
  }) => {
    await openAllWidgets(page, width, height);
    const root = page.locator(".hw-root");
    await expect(root).toHaveAttribute(
      "data-device",
      width >= 1200
        ? "pc"
        : width < 768
          ? "mobile"
          : width >= height
            ? "tablet_landscape"
            : "tablet_portrait",
    );

    const violations = await root.locator(".hw-card").evaluateAll((cards) =>
      cards.flatMap((card) => {
        const issues: string[] = [];
        const bounds = card.getBoundingClientRect();
        const content = card.querySelector<HTMLElement>(".hw-card-content")!;
        const inner = content.getBoundingClientRect();
        const cs = getComputedStyle(content);

        if (cs.zoom && cs.zoom !== "1") {
          issues.push(`unexpected CSS zoom: ${cs.zoom}`);
        }
        if (["auto", "scroll"].includes(cs.overflowY)) {
          issues.push(`unexpected internal scroll container: ${cs.overflowY}`);
        }
        if (
          Math.abs(bounds.width - inner.width) > 4 ||
          Math.abs(bounds.height - inner.height) > 4
        ) {
          issues.push("card content does not fill card bounds");
        }
        return issues.map(
          (issue) =>
            `${(card as HTMLElement).dataset.widgetType}/${(card as HTMLElement).dataset.widgetSize}: ${issue}`,
        );
      }),
    );
    expect(violations).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);

    // Week calendar uses the 7-column widget grid with date cells.
    const week = root.locator(".hw-weekly-grid");
    await expect(week).toBeVisible();
    await expect(week.locator(".hw-weekly-date")).toHaveCount(7);
    await expect(week.locator(".hw-weekly-wd")).toHaveCount(7);

    // Personal workspace keeps 2 columns × 3 rows (6 links) in both 2×2 and 4×2 across all widths.
    for (const personal of await root.locator(".hw-personal-slot").all()) {
      await expect(personal.locator(".personal-workspace-fav-link")).toHaveCount(6);
      const colCount = await personal
        .locator(".personal-workspace-fav-grid")
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      expect(colCount).toBe(2);
    }

    // Mini calendar supports month navigation cleanly without extra dots.
    const mini = root.locator(".hw-mini-cal");
    await mini.getByRole("button", { name: "미니 달력 다음 달" }).click();
    await expect(mini.locator(".official-work-mini-heading h3")).toContainText("4월");
  });
}

test("widgets maintain official EduPlan tokens, crisp readability in dark and large text modes, and open details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  const card = page.locator('.hw-card[data-widget-type="today-lessons"]');
  await expect(page.locator(".hw-root")).toHaveAttribute("data-device", "mobile");

  const measure = () =>
    card.evaluate((el) => {
      const header = el.querySelector<HTMLElement>(".hw-head h2")!;
      const label = el.querySelector<HTMLElement>(".hw-lesson-cell-label")!;
      return {
        cardBg: getComputedStyle(el).backgroundColor,
        radius: parseFloat(getComputedStyle(el).borderRadius),
        headerFont: parseFloat(getComputedStyle(header).fontSize),
        labelColor: getComputedStyle(label).color,
        headerIcons: header.querySelectorAll("svg").length,
      };
    });

  const light = await measure();
  expect(light.radius).toBe(12);
  expect(light.headerIcons).toBe(0);
  expect(light.cardBg).not.toBe("rgba(0, 0, 0, 0)");

  await page.getByRole("button", { name: "어둡게", exact: true }).click();
  await page.getByRole("button", { name: "큰 글자", exact: true }).click();
  const darkLarge = await measure();
  expect(darkLarge.headerFont).toBeGreaterThan(light.headerFont);
  expect(darkLarge.cardBg).not.toBe(light.cardBg);
  expect(darkLarge.labelColor).not.toBe(light.labelColor);

  await card.locator(".hw-lesson-cell-btn").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("resizing, moving and saving a widget keeps edit controls responsive and persists across reload", async ({
  page,
}) => {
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
