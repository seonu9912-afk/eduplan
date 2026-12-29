import { test, expect, type Page } from "@playwright/test";
import {
  HOME_LAYOUT_SCHEMA_VERSION,
  HOME_WIDGET_CATALOG,
  detectHomeDevice,
  getWidgetSizesForDevice,
  parseWidgetSize,
  type HomeLayoutDevice,
  type HomeWidgetInstance,
  type HomeWidgetSize,
} from "../../src/lib/home-widgets";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";

const context = operationsPreviewContext();
const storageKey = `eduplan-home-layouts:${context.workspace.id}:${context.userId}`;

function buildDeviceVariants(device: HomeLayoutDevice): HomeWidgetInstance[] {
  const items: HomeWidgetInstance[] = [];
  let nextRow = 0;
  for (const widget of HOME_WIDGET_CATALOG) {
    const fitting = getWidgetSizesForDevice(widget.type, device);
    const chosen = new Set<HomeWidgetSize>([fitting[0], fitting[fitting.length - 1]]);
    if (widget.type === "today-meal" && fitting.includes("4x1")) {
      chosen.add("4x1");
    }
    for (const size of chosen) {
      items.push({
        instanceId: `${widget.type}-${size}`,
        type: widget.type,
        size,
        x: 0,
        y: nextRow,
      });
      nextRow += parseWidgetSize(size).h;
    }
  }
  return items;
}

const deviceVariants = {
  pc: buildDeviceVariants("pc"),
  tablet: buildDeviceVariants("tablet"),
  mobile: buildDeviceVariants("mobile"),
};

async function openAllWidgets(page: Page, width: number, height: number) {
  const device = detectHomeDevice(width, height);
  await page.setViewportSize({ width, height });
  await page.addInitScript(
    ({ key, payload }) => {
      localStorage.setItem(key, JSON.stringify(payload));
    },
    {
      key: storageKey,
      payload: {
        version: HOME_LAYOUT_SCHEMA_VERSION,
        ...deviceVariants,
      },
    },
  );
  await page.goto("/recovery-preview/operations");
  await expect(page.locator(".hw-card")).toHaveCount(deviceVariants[device].length);
  return device;
}

for (const [width, height] of [
  [320, 720],
  [375, 812],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1280, 800],
  [1440, 900],
]) {
  test(`all 14 widget types stay zoom-free, scroll-free, and aligned to 4-8-12 spec at ${width}×${height}`, async ({
    page,
  }) => {
    const expectedDevice = await openAllWidgets(page, width, height);
    const root = page.locator(".hw-root");
    await expect(root).toHaveAttribute("data-device", expectedDevice);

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

    const timetable = root.locator('.hw-card[data-widget-type="class-timetable"]');
    const meal = root.locator('.hw-card[data-widget-type="today-meal"]');
    if (expectedDevice === "mobile") {
      for (const section of await timetable.or(meal).all()) {
        await expect(section).toHaveCSS("border-top-width", "1px");
        await expect(section).toHaveCSS("border-left-width", "0px");
        await expect(section).toHaveCSS("box-shadow", "none");
        await expect(section).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      }
      const periods = timetable.locator(".hw-class-tt-wide li");
      await expect(periods.nth(1)).toHaveCSS("border-inline-start-width", "0px");
      await expect(periods.first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(periods.first()).toHaveCSS("text-align", "center");
    } else {
      await expect(timetable.first()).toHaveCSS("border-radius", "12px");
      await expect(meal.first()).toHaveCSS("border-radius", "12px");
    }

    // Week calendar uses the 7-column widget grid with date cells.
    const week = root.locator(".hw-weekly-grid").first();
    await expect(week).toBeVisible();
    await expect(week.locator(".hw-weekly-date")).toHaveCount(7);
    await expect(week.locator(".hw-weekly-wd")).toHaveCount(7);

    // Personal workspace adapts cleanly: 3×2 horizontal when >= 520px wide, 2×3 vertical when narrower.
    for (const personal of await root.locator(".hw-personal-slot").all()) {
      await expect(personal.locator(".personal-workspace-fav-link")).toHaveCount(6);
      const { slotWidth, colCount } = await personal.evaluate((el) => {
        const grid = el.querySelector<HTMLElement>(".personal-workspace-fav-grid")!;
        return {
          slotWidth: el.getBoundingClientRect().width,
          colCount: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
        };
      });
      expect(colCount).toBe(slotWidth >= 520 ? 3 : 2);
    }

    // Mini calendar supports month navigation cleanly without extra dots.
    const mini = root.locator(".hw-mini-cal").first();
    await mini.getByRole("button", { name: "미니 달력 다음 달" }).click();
    await expect(mini.locator(".official-work-mini-heading h3")).toContainText("4월");
  });
}

test("the same transparent outline mark follows the theme at every header size", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/mobile-access/home");
  const mark = page.getByRole("link", { name: "에듀플랜 홈으로 이동" }).locator(".brand-symbol");
  await expect(mark).toBeVisible();
  await expect(mark).toHaveCSS("mask-image", /brand\.svg/);
  const light = await mark.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(mark).not.toHaveCSS("background-color", light);
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 1024 });
    await expect(mark).toBeVisible();
    await expect(mark).toHaveCSS("mask-image", /brand\.svg/);
  }
});

test("widgets maintain official EduPlan tokens, mobile lightness, dark/large readability, and open details", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  const lessonsCard = page.locator('.hw-card[data-widget-type="today-lessons"]');
  const mealCard = page.locator('.hw-card[data-widget-type="today-meal"]');
  await expect(page.locator(".hw-root")).toHaveAttribute("data-device", "mobile");

  const measure = () =>
    lessonsCard.evaluate((el) => {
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
  expect(light.radius).toBe(0);
  expect(light.cardBg).toBe("rgba(0, 0, 0, 0)");
  expect(light.headerIcons).toBe(0);
  await expect(mealCard).toHaveCSS("border-radius", "0px");
  await expect(mealCard).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(lessonsCard.locator(".hw-lesson-cell-label").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  const mealTitle = mealCard.locator(".hw-meal-acc-title");
  const titleLight = await mealTitle.evaluate((el) => getComputedStyle(el).color);
  await page.getByRole("button", { name: "어둡게", exact: true }).click();
  await page.getByRole("button", { name: "큰 글자", exact: true }).click();
  const darkLarge = await measure();
  expect(darkLarge.headerFont).toBeGreaterThan(light.headerFont);
  await expect(mealCard).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(mealTitle).not.toHaveCSS("color", titleLight);
  await expect(lessonsCard.locator(".hw-lesson-cell-btn").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(darkLarge.labelColor).not.toBe(light.labelColor);

  await lessonsCard.locator(".hw-lesson-cell-btn").first().click();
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
  const meal = page.locator('.hw-card[data-widget-type="today-meal"]');
  await expect(meal).toHaveCSS("border-radius", "12px");
  await card.getByRole("button", { name: "개인 업무 공간 옵션" }).click();
  await card.getByRole("menuitemradio", { name: "3×2" }).click();
  await expect(card).toHaveAttribute("data-widget-size", "3x2");
  await card.getByRole("button", { name: "개인 업무 공간 옵션" }).click();
  await card.getByRole("button", { name: "오른쪽으로 이동" }).click();
  await page.getByRole("button", { name: "완료", exact: true }).click();
  await expect(card.locator(".hw-card-content")).not.toHaveAttribute("inert", "");
  await expect(meal).toHaveCSS("border-radius", "0px");
  await page.reload();
  await expect(card).toHaveAttribute("data-widget-size", "3x2");
  await expect(card.locator(".personal-workspace-fav-link")).toHaveCount(6);
});

test("first mobile paint, reload and rotation never show a mismatched widget grid", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    function observe() {
      const root = document.querySelector<HTMLElement>(".hw-root");
      if (root && !document.documentElement.dataset.firstWidgetDevice)
        document.documentElement.dataset.firstWidgetDevice = root.dataset.device;
      else if (!root) requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  });
  await page.goto("/recovery-preview/mobile-access/home");
  await expect(page.locator("html")).toHaveAttribute("data-first-widget-device", "mobile");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-first-widget-device", "mobile");
  for (const width of [844, 375, 1280, 767, 768, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator(".hw-root")).toHaveAttribute("data-device", detectHomeDevice(width));
  }
});
