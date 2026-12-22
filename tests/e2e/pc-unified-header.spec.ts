import { test, expect } from "@playwright/test";

const base = "/recovery-preview/mobile-access";

const primaryLabels = ["홈", "교육과정", "학사일정", "업무계획", "나의 할 일", "시간표", "수업·평가"];
const assignedLabels = ["교육과정 편성", "학사일정 편성", "교직원 관리", "시간표 편성", "수업 운영", "수업·평가 관리"];

for (const width of [1920, 1440, 1280, 1024, 768]) {
  test(`unified single-row PC header fits without wrap, overlap, or overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/home`);
    await page.evaluate(() => document.fonts.ready);

    // No separate legacy second-row nav bar is rendered.
    await expect(page.locator(".app-shell > .main-nav")).toHaveCount(0);

    const header = page.locator(".app-header");
    await expect(header).toBeVisible();
    const headerBox = (await header.boundingBox())!;
    expect(headerBox.height).toBeLessThanOrEqual(66);

    const nav = page.getByRole("navigation", { name: "주요 메뉴" });
    await expect(nav).toBeVisible();

    // Verify all 7 primary links + assigned work button stay on one single horizontal row.
    const items = nav.locator(".header-nav-list > a, .header-nav-list > .header-nav-dropdown > button");
    expect(await items.count()).toBe(8);
    const rects = await items.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height };
      }),
    );
    const tops = rects.map((r) => r.top);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(2);
    for (let i = 1; i < rects.length; i++) {
      expect(rects[i].left).toBeGreaterThanOrEqual(rects[i - 1].right - 1);
    }

    // Verify left, center, and right header groups do not overlap each other.
    const [leftBox, navBox, utilBox] = await Promise.all([
      header.locator(".header-left").boundingBox(),
      nav.boundingBox(),
      header.locator(".header-utilities").boundingBox(),
    ]);
    expect(leftBox!.x + leftBox!.width).toBeLessThanOrEqual(navBox!.x + 1);
    expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(utilBox!.x + 1);

    // Responsive step checks: labeled menus at >= 1280px, icon-focused with tooltips at 1024px.
    const firstLabel = nav.locator(".nav-item-label").first();
    if (width >= 1280) {
      await expect(firstLabel).toBeVisible();
    } else {
      await expect(firstLabel).toBeHidden();
      for (const label of primaryLabels) {
        const link = nav.getByRole("link", { name: label, exact: true });
        await expect(link).toHaveAttribute("title", label);
      }
    }

    // Search trigger label visible at >= 1440px, icon-only at <= 1280px while staying accessible.
    const finder = header.getByRole("button", { name: "메뉴 찾기", exact: true });
    await expect(finder).toBeVisible();
    await expect(finder).toHaveAttribute("title", /메뉴 찾기/);

    // No horizontal page scroll at any PC width.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("assigned-work dropdown overlays content without shifting layout and keeps active state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/curriculum/manage`, { waitUntil: "networkidle" });
  await expect(page.getByRole("navigation", { name: "교육과정 편성 단계" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const main = page.locator("#main-content");
  const assignedGroup = page.getByRole("group", { name: "담당 업무" });
  const trigger = assignedGroup.getByRole("button");
  await expect(trigger).toHaveClass(/\bactive\b/);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toHaveAttribute("title", /교육과정 편성/);

  const mainBefore = (await main.boundingBox())!;

  // Open dropdown via click.
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const panel = assignedGroup.locator(".header-assigned-panel");
  await expect(panel).toBeVisible();

  // Dropdown overlays content without moving or resizing main.
  const mainAfter = (await main.boundingBox())!;
  expect(Math.abs(mainAfter.y - mainBefore.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(mainAfter.height - mainBefore.height)).toBeLessThanOrEqual(1);

  // All 6 assigned items are present and active item is marked.
  for (const label of assignedLabels) {
    await expect(panel.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expect(panel.getByRole("link", { name: "교육과정 편성", exact: true })).toHaveAttribute("aria-current", "page");

  // Keyboard ArrowDown moves into panel items and Escape closes + restores focus to trigger.
  await page.keyboard.press("ArrowDown");
  await expect(panel.getByRole("link", { name: "교육과정 편성", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  // Outside click also closes the dropdown.
  await trigger.click();
  await expect(panel).toBeVisible();
  await main.click({ position: { x: 20, y: 20 } });
  await expect(panel).toBeHidden();
});

test("header respects user role and planning domain permissions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });

  // Viewer: no assigned-work dropdown and no school settings button.
  await page.goto(`${base}/home?role=viewer`);
  await expect(page.getByRole("group", { name: "담당 업무" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "학교 설정", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "학교 만들기", exact: true })).toBeVisible();

  // Planner with curriculum + timetable domains only.
  await page.goto(`${base}/home?role=planner`);
  await expect(page.getByRole("button", { name: "학교 설정", exact: true })).toHaveCount(0);
  const assigned = page.getByRole("group", { name: "담당 업무" });
  await assigned.getByRole("button").click();
  for (const allowed of ["교육과정 편성", "시간표 편성", "수업 운영"]) {
    await expect(assigned.getByRole("link", { name: allowed, exact: true })).toBeVisible();
  }
  for (const forbidden of ["학사일정 편성", "교직원 관리", "수업·평가 관리"]) {
    await expect(assigned.getByRole("link", { name: forbidden, exact: true })).toHaveCount(0);
  }
});

test("header utilities and key PC pages render cleanly and switch safely to mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [path, activeLabel, isAssigned] of [
    ["home", "홈", false],
    ["plans", "업무계획", false],
    ["timetable", "시간표", false],
    ["curriculum/manage", "교육과정 편성", true],
    ["teachers", "교직원 관리", true],
  ] as const) {
    await page.goto(`${base}/${path}`);
    await expect(page.locator(".app-shell > .main-nav")).toHaveCount(0);
    if (isAssigned) {
      const assigned = page.getByRole("group", { name: "담당 업무" });
      await expect(assigned.getByRole("button")).toHaveClass(/\bactive\b/);
    } else {
      await expect(page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: activeLabel, exact: true })).toHaveAttribute("aria-current", "page");
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  }

  // Verify header utilities open their dialogs cleanly.
  await page.goto(`${base}/home`);
  await expect(page.locator("#workspace-picker")).toBeVisible();
  await page.getByRole("button", { name: "학교 만들기", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "학교 작업공간 만들기" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^알림/ }).click();
  await expect(page.getByRole("dialog", { name: "알림" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "내 프로필", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "내 프로필" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Transition to mobile preserves existing mobile header & bottom nav without overflow.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator(".header-nav")).toBeHidden();
    await expect(page.getByRole("navigation", { name: "모바일 주요 메뉴" })).toBeVisible();
    await expect(page.locator(".mobile-school-title")).toBeVisible();
    const header = page.locator(".app-header .header-inner");
    const center = await header.locator(".workspace-pickers").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    });
    expect(Math.abs(center - width / 2)).toBeLessThanOrEqual(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
