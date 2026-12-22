import { test, expect } from "@playwright/test";

const base = "/recovery-preview/mobile-access";

const primaryLabels = ["교육과정", "학사일정", "업무계획", "나의 할 일", "시간표", "수업·평가"];
const assignedLabels = ["교육과정 편성", "학사일정 편성", "교직원 관리", "시간표 편성", "수업 운영", "수업·평가 관리"];

for (const width of [1920, 1600, 1440, 1280, 1024, 768]) {
  test(`unified single-row PC header fits horizontally without Home, MenuFinder, pill backgrounds, or overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/home`);
    await page.evaluate(() => document.fonts.ready);

    // No legacy second-row nav bar and no MenuFinder trigger.
    await expect(page.locator(".app-shell > .main-nav")).toHaveCount(0);
    await expect(page.locator(".menu-finder-trigger")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "메뉴 찾기" })).toHaveCount(0);

    const header = page.locator(".app-header");
    await expect(header).toBeVisible();
    const headerBox = (await header.boundingBox())!;
    if (width >= 1600) {
      expect(headerBox.height).toBeGreaterThanOrEqual(82);
      expect(headerBox.height).toBeLessThanOrEqual(92);
    } else {
      expect(headerBox.height).toBeGreaterThanOrEqual(66);
      expect(headerBox.height).toBeLessThanOrEqual(86);
    }

    // Brand logo links home with accessible label and tooltip.
    const brand = header.getByRole("link", { name: "에듀플랜 홈으로 이동", exact: true });
    await expect(brand).toBeVisible();
    await expect(brand).toHaveAttribute("title", "에듀플랜 홈으로 이동");
    await expect(brand).toHaveAttribute("href", /\/home(\?|$)/);

    const nav = page.getByRole("navigation", { name: "주요 메뉴" });
    await expect(nav).toBeVisible();

    // Home item is removed from PC navigation, and home screen leaves all service items inactive.
    await expect(nav.getByRole("link", { name: "홈", exact: true })).toHaveCount(0);
    await expect(nav.locator(".nav-item.active")).toHaveCount(0);

    // All visible service links + dropdown triggers stay on one horizontal row without icon-only collapse.
    const items = nav.locator(".header-nav-list > a, .header-nav-list > .header-nav-dropdown > button");
    if (width >= 1024) {
      expect(await items.count()).toBe(7);
      for (const label of primaryLabels) {
        const link = nav.getByRole("link", { name: label, exact: true });
        await expect(link).toBeVisible();
        await expect(link.locator(".nav-item-label")).toBeVisible();
        // Horizontal icon + text (same vertical center, icon left of label) and transparent background.
        const style = await link.evaluate((el) => {
          const icon = el.querySelector("svg")!.getBoundingClientRect();
          const text = el.querySelector(".nav-item-label")!.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {
            iconRight: icon.right,
            textLeft: text.left,
            midDiff: Math.abs((icon.top + icon.bottom) / 2 - (text.top + text.bottom) / 2),
            bg: cs.backgroundColor,
            fontSize: parseFloat(cs.fontSize),
          };
        });
        expect(style.iconRight).toBeLessThanOrEqual(style.textLeft + 1);
        expect(style.midDiff).toBeLessThanOrEqual(3);
        expect(style.bg).toBe("rgba(0, 0, 0, 0)");
        if (width >= 1600) expect(style.fontSize).toBeGreaterThanOrEqual(18);
      }
    } else {
      // Narrow tablet widths still keep every visible menu item horizontal icon+text (via "더보기" safety net).
      expect(await items.count()).toBeGreaterThanOrEqual(2);
      for (const labelEl of await nav.locator(".header-nav-list > a .nav-item-label").all()) {
        await expect(labelEl).toBeVisible();
      }
    }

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

    // No horizontal page scroll at any PC width.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("assigned-work dropdown overlays content without shifting layout and keeps transparent active trigger", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/curriculum/manage`, { waitUntil: "networkidle" });
  await expect(page.getByRole("navigation", { name: "교육과정 편성 단계" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const main = page.locator("#main-content");
  const assignedGroup = page.getByRole("group", { name: "담당 업무" });
  const trigger = assignedGroup.getByRole("button");
  await expect(trigger).toHaveClass(/\bactive\b/);
  await expect(trigger).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(trigger).toHaveCSS("font-weight", "700");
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

test("header utilities, active states, and mobile Home transition work cleanly", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [path, activeLabel, isAssigned] of [
    ["home", null, false],
    ["plans", "업무계획", false],
    ["timetable", "시간표", false],
    ["curriculum/manage", "교육과정 편성", true],
    ["teachers", "교직원 관리", true],
  ] as const) {
    await page.goto(`${base}/${path}`);
    await expect(page.locator(".app-shell > .main-nav")).toHaveCount(0);
    const nav = page.getByRole("navigation", { name: "주요 메뉴" });
    if (isAssigned) {
      const assigned = page.getByRole("group", { name: "담당 업무" });
      await expect(assigned.getByRole("button")).toHaveClass(/\bactive\b/);
    } else if (activeLabel) {
      const activeLink = nav.getByRole("link", { name: activeLabel, exact: true });
      await expect(activeLink).toHaveAttribute("aria-current", "page");
      await expect(activeLink).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(activeLink).toHaveCSS("font-weight", "700");
    } else {
      await expect(nav.locator(".nav-item.active")).toHaveCount(0);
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

  // Transition to mobile preserves existing mobile header & bottom nav including Home.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator(".header-nav")).toBeHidden();
    const mobileNav = page.getByRole("navigation", { name: "모바일 주요 메뉴" });
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole("link", { name: "홈", exact: true })).toBeVisible();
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
