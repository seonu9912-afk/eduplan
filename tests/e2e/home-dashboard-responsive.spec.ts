import { test, expect } from "@playwright/test";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";

for (const width of [1280, 1440, 1600]) {
  test(`desktop home lesson widget keeps equal cell heights and opens lesson details at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/recovery-preview/operations");
    const home = page.locator(".personal-day");
    await expect(home).toBeVisible();

    const lessonCard = home.locator('.hw-card[data-widget-type="today-lessons"]');
    await expect(lessonCard).toBeVisible();
    const before = await lessonCard.evaluate((el) => el.getBoundingClientRect().height);

    const cells = lessonCard.locator(".hw-lesson-cell");
    const count = await cells.count();
    expect(count).toBeGreaterThan(0);
    const heights = await cells.evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().height)),
    );
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);

    const first = lessonCard.locator("button.hw-lesson-cell-btn").first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    expect(
      await lessonCard.evaluate((el) => el.getBoundingClientRect().height),
    ).toBeCloseTo(before, 0);
  });
}

for (const width of [800, 1024, 1280, 1440, 1600, 1920]) {
  test(`home weekly calendar widget keeps 7 columns, navigates weeks cleanly, and avoids overlap at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/operations");
    const home = page.locator(".personal-day");
    const weekly = home.locator(".hw-weekly");
    const grid = weekly.locator(".hw-weekly-grid");
    await expect(grid).toBeVisible();
    await expect(grid.locator(".hw-weekly-wd")).toHaveText([
      "일",
      "월",
      "화",
      "수",
      "목",
      "금",
      "토",
    ]);
    await expect(grid.locator(".hw-weekly-date")).toHaveCount(7);
    await expect(weekly.getByRole("button", { name: "주말 표시" })).toHaveCount(0);

    const checkBounds = async () => {
      const geometry = await grid.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        const bars = Array.from(el.querySelectorAll(".hw-weekly-bar")).map((bar) => ({
          bottom: bar.getBoundingClientRect().bottom,
          right: bar.getBoundingClientRect().right,
        }));
        return { bottom: bounds.bottom, right: bounds.right, bars };
      });
      expect(
        geometry.bars.every(
          (b) => b.bottom <= geometry.bottom + 2 && b.right <= geometry.right + 2,
        ),
      ).toBe(true);
    };

    await checkBounds();
    await weekly.getByRole("button", { name: "다음 주", exact: true }).click();
    await checkBounds();
    await weekly.getByRole("button", { name: "오늘", exact: true }).click();
    await checkBounds();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  });
}

test("home renders confirmed PC 10-col, Tablet Landscape 8-col, Tablet Portrait 6-col, and Mobile 4-col defaults", async ({
  page,
}) => {
  // PC (1440×900): 6 widgets in 3 visual columns (2 | 4 | 4), 2×3 personal workspace
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  const root = page.locator(".hw-root");
  await expect(root).toHaveAttribute("data-device", "pc");
  await expect(root.locator(".hw-card")).toHaveCount(6);

  const lessons = root.locator('.hw-card[data-widget-type="today-lessons"]');
  const weekly = root.locator('.hw-card[data-widget-type="weekly-agenda"]');
  const agenda = root.locator('.hw-card[data-widget-type="today-agenda"]');
  const personal = root.locator('.hw-card[data-widget-type="personal-workspace"]');
  const tasks = root.locator('.hw-card[data-widget-type="my-tasks"]');
  const meal = root.locator('.hw-card[data-widget-type="today-meal"]');

  await expect(personal).toContainText("선생님");
  await expect(personal).toContainText("국어 · 교무지원부");
  await expect(personal.locator(".personal-workspace-fav-item")).toHaveCount(6);

  const [pcL, pcW, pcA, pcP, pcT, pcM] = await Promise.all([
    lessons.boundingBox(),
    weekly.boundingBox(),
    agenda.boundingBox(),
    personal.boundingBox(),
    tasks.boundingBox(),
    meal.boundingBox(),
  ]);
  expect(pcW!.x).toBeGreaterThanOrEqual(pcL!.x + pcL!.width);
  expect(pcA!.y).toBeGreaterThanOrEqual(pcW!.y + pcW!.height);
  expect(pcP!.x).toBeGreaterThanOrEqual(pcW!.x + pcW!.width);
  expect(pcT!.y).toBeGreaterThanOrEqual(pcP!.y + pcP!.height);
  expect(pcM!.y).toBeGreaterThanOrEqual(pcT!.y + pcT!.height);
  // Bottom edge of all 3 PC columns aligns cleanly (6 rows total).
  expect(Math.abs(pcL!.y + pcL!.height - (pcA!.y + pcA!.height))).toBeLessThanOrEqual(2);
  expect(Math.abs(pcL!.y + pcL!.height - (pcM!.y + pcM!.height))).toBeLessThanOrEqual(2);

  // Tablet Landscape (1024×768): 8-col, 6 widgets, 2×3 personal workspace
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(root).toHaveAttribute("data-device", "tablet_landscape");
  await expect(root.locator(".hw-card")).toHaveCount(6);
  const tlCols = await personal
    .locator(".personal-workspace-fav-grid")
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(tlCols).toBe(2);

  // Tablet Portrait (820×1180): 6-col, 7 widgets (includes academic-status), 2×3 personal workspace
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(root).toHaveAttribute("data-device", "tablet_portrait");
  await expect(root.locator(".hw-card")).toHaveCount(7);
  await expect(root.locator('.hw-card[data-widget-type="academic-status"]')).toBeVisible();
  const tpCols = await personal
    .locator(".personal-workspace-fav-grid")
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(tpCols).toBe(2);

  // Mobile (390×844): 4-col, 5 widgets (excludes weekly-agenda)
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(root).toHaveAttribute("data-device", "mobile");
  await expect(root.locator(".hw-card")).toHaveCount(5);
  await expect(weekly).toHaveCount(0);
  await expect(lessons).toBeVisible();
  await expect(agenda).toBeVisible();
  await expect(meal).toBeVisible();
  await expect(tasks).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

for (const width of [320, 390, 1440]) {
  test(`home current-time badge renders HH:mm cleanly without overflow at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/operations");
    const badge = page.locator(".hw-time-badge");
    await expect(badge).toHaveText("08:57");
    await expect(badge).toHaveCSS("font-variant-numeric", "tabular-nums");
    await expect(badge).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(badge).toHaveCSS("border-radius", "4px");
    const geometry = await badge.evaluate((el) => {
      const card = el.closest(".hw-today-lessons")!;
      const firstCell = card.querySelector(".hw-lesson-cell")!;
      const timeCells = Array.from(card.querySelectorAll<HTMLElement>(".hw-lesson-cell-time"));
      return {
        left: el.getBoundingClientRect().left,
        right: el.getBoundingClientRect().right,
        parentLeft: el.parentElement!.getBoundingClientRect().left,
        parentRight: el.parentElement!.getBoundingClientRect().right,
        firstCellLeft: firstCell.getBoundingClientRect().left,
        times: timeCells.map((t) => ({
          text: t.textContent?.trim() ?? "",
          overflow: t.scrollWidth > t.clientWidth + 1,
        })),
      };
    });
    expect(geometry.left).toBeGreaterThanOrEqual(geometry.parentLeft - 1);
    expect(geometry.right).toBeLessThanOrEqual(geometry.parentRight + 1);
    expect(geometry.right).toBeLessThanOrEqual(geometry.firstCellLeft + 0.5);
    expect(geometry.times.length).toBeGreaterThan(0);
    for (const item of geometry.times) {
      expect(item.text).toMatch(/^\d{2}:\d{2}~\d{2}:\d{2}$/);
      expect(item.overflow).toBe(false);
    }
  });
}

for (const width of [390, 1440]) {
  test(`selective home usage hides and restores school module widgets at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/operations");
    const home = page.locator(".personal-day");
    const select = page.getByLabel("선택적 사용 실습", { exact: true });
    for (const [scenario, lessons, agenda, tasks] of [
      ["all", true, true, true],
      ["calendar", false, true, false],
      ["timetable", true, false, false],
      ["teaching", false, false, false],
      ["none", false, false, false],
      ["all", true, true, true],
    ] as const) {
      await select.selectOption(scenario);
      await expect(home.locator(".hw-today-lessons")).toHaveCount(lessons ? 1 : 0);
      await expect(home.locator(".hw-today-agenda")).toHaveCount(agenda ? 1 : 0);
      await expect(home.locator(".hw-my-tasks")).toHaveCount(tasks ? 1 : 0);
      if (width >= 768) {
        await expect(home.locator(".hw-weekly")).toHaveCount(agenda ? 1 : 0);
      } else {
        await expect(home.locator(".hw-weekly")).toHaveCount(0);
      }
      await expect(home.locator(".personal-workspace-card")).toHaveCount(1);
      await expect(home.locator(".hw-meal-inner")).toHaveCount(1);
      await expect(home.locator(".home-live-clock")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
    }
  });
}

test("home lessons show per-period badges and open detail modal on special bell schedule", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations-large");
  await page.getByLabel("홈 검증 날짜", { exact: true }).selectOption("special");
  const home = page.locator(".personal-day");
  const changedCards = home.locator(".hw-lesson-cell-btn[data-operation-badge]");
  const changedBadges = changedCards
    .locator(".hw-lesson-badge")
    .filter({ hasText: /^(단축|시각 변경)$/ });
  await expect(changedBadges).toHaveCount(2);
  await changedCards.first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("시각 변경");
  await page.keyboard.press("Escape");
  await expect(home.locator(".hw-today-lessons .hw-foot-link")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

test("home widget interactions stay legible in dark mode, large text, keyboard, and print", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  const home = page.locator(".personal-day");
  const line = home.locator(".hw-time-line");
  await expect(line).toBeVisible();

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => {
      document.documentElement.dataset.theme = "dark";
      document.documentElement.dataset.textSize = "large";
    });
    await expect(line).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  }

  const first = home.locator("button.hw-lesson-cell-btn").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.emulateMedia({ media: "print" });
  await expect(home.locator(".home-lesson-print")).toBeVisible();
  await expect(home.locator(".hw-time-line")).toBeHidden();
});

for (const width of [360, 390, 430]) {
  test(`mobile home pairs lessons beside today agenda with department dots and detail modal at ${width}px`, async ({
    page,
  }) => {
    const c = operationsPreviewContext();
    c.events.push(
      {
        ...c.events[0],
        id: "e2400000-0000-4000-8000-000000009001",
        title: "오늘 교직원 협의회",
        start_date: "2027-03-02",
        end_date: "2027-03-02",
        department: "교무부",
      },
      {
        ...c.events[0],
        id: "e2400000-0000-4000-8000-000000009002",
        title: "신학기 생활지도 안내",
        start_date: "2027-03-02",
        end_date: "2027-03-02",
        department: "학생활동부",
      },
    );
    await page.addInitScript(
      (data) => localStorage.setItem("eduplan-operations-rehearsal-v1", data),
      JSON.stringify(c),
    );
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/recovery-preview/operations");
    const home = page.locator(".personal-day");
    const lessons = home.locator('.hw-card[data-widget-type="today-lessons"]');
    const agenda = home.locator('.hw-card[data-widget-type="today-agenda"]');
    const meal = home.locator('.hw-card[data-widget-type="today-meal"]');

    await expect(lessons).toBeVisible();
    await expect(agenda).toBeVisible();
    await expect(agenda).toContainText("오늘 교직원 협의회");

    const dot = agenda.locator(".hw-dept-dot").first();
    await expect(dot).toBeVisible();
    await expect(dot).toHaveCSS("border-radius", "999px");

    const [lessonBox, agendaBox, mealBox] = await Promise.all([
      lessons.boundingBox(),
      agenda.boundingBox(),
      meal.boundingBox(),
    ]);
    expect(lessonBox!.x + lessonBox!.width).toBeLessThanOrEqual(agendaBox!.x + 1);
    expect(Math.abs(lessonBox!.width - agendaBox!.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(agendaBox!.y - lessonBox!.y)).toBeLessThanOrEqual(2);
    expect(mealBox!.y).toBeGreaterThanOrEqual(lessonBox!.y + lessonBox!.height - 1);

    await agenda.getByRole("button", { name: /오늘 교직원 협의회/ }).click();
    await expect(page.getByRole("dialog", { name: "일정 상세" })).toContainText(
      "오늘 교직원 협의회",
    );
    await page.keyboard.press("Escape");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width + 1);
  });
}

test("PC and mobile home share a live HH:mm:ss seconds clock aligned right on the date row without showing on other screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/home");
  await page.evaluate(() => document.fonts.ready);

  const row = page.locator(".home-live-clock");
  const dateEl = row.locator(".home-clock-date > time");
  const clockEl = row.locator(".home-clock-time");
  await expect(clockEl).toBeVisible();
  await expect(clockEl).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(clockEl).toHaveCSS("font-variant-numeric", "tabular-nums");
  await expect(clockEl).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".app-header .home-clock-time")).toHaveCount(0);

  const [rowBox, dateBox, clockBefore] = await Promise.all([
    row.boundingBox(),
    dateEl.boundingBox(),
    clockEl.boundingBox(),
  ]);
  expect(
    Math.abs(dateBox!.y + dateBox!.height / 2 - (clockBefore!.y + clockBefore!.height / 2)),
  ).toBeLessThanOrEqual(6);
  expect(clockBefore!.x).toBeGreaterThan(dateBox!.x + dateBox!.width);
  expect(
    Math.abs(rowBox!.x + rowBox!.width - (clockBefore!.x + clockBefore!.width)),
  ).toBeLessThanOrEqual(4);

  const firstText = (await clockEl.textContent())!.trim();
  await expect
    .poll(async () => ((await clockEl.textContent()) ?? "").trim(), { timeout: 3000 })
    .not.toBe(firstText);

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(clockEl).toBeVisible();
    await expect(clockEl).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    const [mRow, mDate, mClock] = await Promise.all([
      row.boundingBox(),
      dateEl.boundingBox(),
      clockEl.boundingBox(),
    ]);
    expect(mClock!.x).toBeGreaterThanOrEqual(mDate!.x + mDate!.width + 4);
    expect(
      Math.abs(mRow!.x + mRow!.width - (mClock!.x + mClock!.width)),
    ).toBeLessThanOrEqual(4);
    expect(mClock!.x + mClock!.width).toBeLessThanOrEqual(width + 1);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/plans");
  await expect(page.locator(".home-clock-time")).toHaveCount(0);
});

test("meal widget displays clean side-by-side lunch and dinner in 4x2 and switches meals in 2x2", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  const meal = page.locator(".hw-meal-inner");
  await expect(meal).toBeVisible();
  await expect(meal.locator(".hw-meal-dual")).toHaveAttribute("data-columns", "2");
  await expect(meal).toContainText("중식");
  await expect(meal).toContainText("석식");
  await expect(meal).toContainText("잡곡밥 · 된장국");
  await expect(meal).not.toContainText("(5.6)");

  // Tablet Portrait uses 2x2 meal widget with toggle buttons.
  await page.setViewportSize({ width: 820, height: 1180 });
  const toggle = meal.locator(".hw-meal-toggle");
  await expect(toggle).toBeVisible();
  await toggle.getByRole("button", { name: "석식" }).click();
  await expect(toggle.getByRole("button", { name: "석식" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(meal).toContainText("닭갈비");
});

test("personal workspace settings update favorites and PC header uses 16px bold nav", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/home");
  await page.evaluate(() => document.fonts.ready);

  const nav = page.getByRole("navigation", { name: "학교 메뉴" });
  const firstMenu = nav.locator(".nav-item").first();
  await expect(firstMenu).toHaveCSS("font-size", "16px");
  await expect(firstMenu).toHaveCSS("font-weight", "700");
  await expect(nav.locator(".header-nav-list")).toHaveCSS("column-gap", "64px");

  await firstMenu.click();
  const panel = nav.locator(".header-dropdown-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("animation-name", "ep-header-drop-in");
  await page.keyboard.press("Escape");

  const card = page.locator(".personal-workspace-card");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "개인 업무 공간 설정" }).click();
  const dialog = page.getByRole("dialog", { name: "개인 업무 공간 설정" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("학교 소속 정보", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: /담당 교과|소속 부서/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "추가", exact: true }).click();
  await dialog.getByRole("radio", { name: "외부 링크" }).click();
  await dialog.getByLabel("외부 URL").fill("https://www.moe.go.kr");
  await dialog.getByLabel("표시 이름").fill("교육부");
  await dialog.getByRole("button", { name: "목록에 추가" }).click();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole("link", { name: /교육부/ })).toHaveAttribute(
    "target",
    "_blank",
  );
});
