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

test("home renders confirmed PC 12-col (2:7:3), Tablet 8-col, and Mobile 4-col defaults", async ({
  page,
}) => {
  // PC (1440×900): 5 widgets in 2:7:3 ratio, vertical 2×3 personal workspace
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  const root = page.locator(".hw-root");
  await expect(root).toHaveAttribute("data-device", "pc");
  await expect(root.locator(".hw-card")).toHaveCount(5);

  const lessons = root.locator('.hw-card[data-widget-type="today-lessons"]');
  const weekly = root.locator('.hw-card[data-widget-type="weekly-agenda"]');
  const agenda = root.locator(".hw-today-agenda");
  await expect(weekly.locator(".hw-today-agenda")).toHaveCount(1);
  const personal = root.locator('.hw-card[data-widget-type="personal-workspace"]');
  const tasks = root.locator('.hw-card[data-widget-type="my-tasks"]');
  const meal = root.locator('.hw-card[data-widget-type="today-meal"]');

  await expect(personal).toContainText("선생님");
  await expect(personal).toContainText("국어 · 교무지원부");
  await expect(personal.locator(".personal-workspace-fav-item")).toHaveCount(6);
  const pcFavCols = await personal
    .locator(".personal-workspace-fav-grid")
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(pcFavCols).toBe(2);

  const [pcL, pcW, pcA, pcP, pcT, pcM] = await Promise.all([
    lessons.boundingBox(),
    weekly.boundingBox(),
    agenda.boundingBox(),
    personal.boundingBox(),
    tasks.boundingBox(),
    meal.boundingBox(),
  ]);
  expect(pcW!.x).toBeGreaterThanOrEqual(pcL!.x + pcL!.width);
  expect(pcL!.y+pcL!.height).toBeCloseTo(pcW!.y+pcW!.height,0);
  expect(pcL!.y+pcL!.height).toBeCloseTo(pcM!.y+pcM!.height,0);
  expect(pcA!.y).toBeGreaterThan(pcW!.y);
  expect(pcA!.y + pcA!.height).toBeLessThanOrEqual(pcW!.y + pcW!.height);
  expect(pcP!.x).toBeGreaterThanOrEqual(pcW!.x + pcW!.width);
  expect(pcT!.y).toBeGreaterThanOrEqual(pcP!.y + pcP!.height);
  expect(pcM!.y).toBeGreaterThanOrEqual(pcT!.y + pcT!.height);
  // 2 : 7 : 3 visual width proportions
  expect(pcW!.width).toBeGreaterThan(pcP!.width * 1.8);
  expect(pcP!.width).toBeGreaterThan(pcL!.width * 1.2);
  // Combined schedule and the last right-column widget end on the same row.
  expect(Math.abs(pcW!.y + pcW!.height - (pcM!.y + pcM!.height))).toBeLessThanOrEqual(2);

  // Tablet (1024×768 and 820×1180): 8-col, 6 widgets, horizontal 3×2 personal workspace at top
  for (const [tw, th] of [
    [1024, 768],
    [820, 1180],
  ] as const) {
    await page.setViewportSize({ width: tw, height: th });
    await expect(root).toHaveAttribute("data-device", "tablet");
    await expect(root.locator(".hw-card")).toHaveCount(6);
    const tabCols = await personal
      .locator(".personal-workspace-fav-grid")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(tabCols).toBe(3);
    const [tabP, tabL, tabA, tabW] = await Promise.all([
      personal.boundingBox(),
      lessons.boundingBox(),
      agenda.boundingBox(),
      weekly.boundingBox(),
    ]);
    expect(tabL!.y).toBeGreaterThanOrEqual(tabP!.y + tabP!.height - 1);
    expect(tabA!.x).toBeGreaterThanOrEqual(tabL!.x + tabL!.width - 1);
    expect(tabA!.width).toBeGreaterThan(tabL!.width * 1.3);
    expect(tabW!.y).toBeGreaterThanOrEqual(tabL!.y + tabL!.height - 1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(tw + 1);
  }

  // Mobile (390×844): 4-col, 4 widgets (excludes weekly-agenda & my-tasks), vertical 2×3 personal workspace
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(root).toHaveAttribute("data-device", "mobile");
  await expect(root.locator(".hw-card")).toHaveCount(4);
  await expect(weekly).toHaveCount(0);
  await expect(tasks).toHaveCount(0);
  await expect(lessons).toBeVisible();
  await expect(agenda).toBeVisible();
  await expect(meal).toBeVisible();
  await expect(meal).toHaveAttribute("data-widget-size", "4x1");
  const mobCols = await personal
    .locator(".personal-workspace-fav-grid")
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
  expect(mobCols).toBe(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
});

for (const width of [320, 390, 1440]) {
  test(`home slim today-lessons renders HH:mm start times and current-time badge without overlap at ${width}px`, async ({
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
      const firstLabel = card.querySelector(".hw-lesson-cell-label")!;
      const timeCells = Array.from(card.querySelectorAll<HTMLElement>(".hw-lesson-cell-time"));
      return {
        left: el.getBoundingClientRect().left,
        right: el.getBoundingClientRect().right,
        parentLeft: el.parentElement!.getBoundingClientRect().left,
        parentRight: el.parentElement!.getBoundingClientRect().right,
        firstLabelLeft: firstLabel.getBoundingClientRect().left,
        times: timeCells.map((t) => ({
          text: t.textContent?.trim() ?? "",
          overflow: t.scrollWidth > t.clientWidth + 1,
        })),
      };
    });
    expect(geometry.left).toBeGreaterThanOrEqual(geometry.parentLeft - 1);
    expect(geometry.right).toBeLessThanOrEqual(geometry.parentRight + 1);
    // Red time badge aligns over the left start-time column without intruding on the period badge column
    expect(geometry.right).toBeLessThanOrEqual(geometry.firstLabelLeft + 1);
    expect(geometry.times.length).toBeGreaterThan(0);
    for (const item of geometry.times) {
      expect(item.text).toMatch(/^\d{2}:\d{2}$/);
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
      if (width >= 768) {
        await expect(home.locator(".hw-my-tasks")).toHaveCount(tasks ? 1 : 0);
        await expect(home.locator(".hw-weekly")).toHaveCount(agenda ? 1 : 0);
      } else {
        await expect(home.locator(".hw-my-tasks")).toHaveCount(0);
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
  test(`mobile home pairs borderless lessons beside today agenda with department dots and detail modal at ${width}px`, async ({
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

    // Mobile lightness: lessons & agenda strip card background, border, and shadow
    await expect(lessons).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(lessons).toHaveCSS("box-shadow", "none");
    await expect(agenda).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(agenda).toHaveCSS("box-shadow", "none");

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

test("meal widget uses lunch/dinner tabs on PC and tablet and 1-line expandable accordion on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  const meal = page.locator(".hw-meal-inner");
  await expect(meal).toBeVisible();
  const toggle = meal.locator(".hw-head .hw-meal-toggle");
  await expect(meal.locator("time")).toHaveCount(0);
  await expect(toggle).toBeVisible();
  await expect(meal).toContainText("잡곡밥");
  await expect(meal).not.toContainText("(5.6)");
  await toggle.getByRole("button", { name: "석식" }).click();
  await expect(toggle.getByRole("button", { name: "석식" })).toHaveAttribute("aria-pressed", "true");
  await expect(meal).toContainText("닭갈비");

  // Tablet (1024×768) also uses tabs
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(meal.locator(".hw-meal-toggle")).toBeVisible();

  // Mobile (390×844) uses 1-line summary accordion that expands cleanly
  await page.setViewportSize({ width: 390, height: 844 });
  const accordion = page.locator(".hw-meal-accordion");
  await expect(accordion).toBeVisible();
  await expect(accordion).toHaveAttribute("data-expanded", "false");
  const trigger = accordion.locator(".hw-meal-acc-trigger");
  await expect(trigger).toContainText("오늘의 급식");
  await expect(trigger).toContainText("중식");
  await trigger.click();
  await expect(accordion).toHaveAttribute("data-expanded", "true");
  await accordion.getByRole("button", { name: "석식" }).click();
  await expect(accordion).toContainText("닭갈비");
});

test("my-tasks empty state renders inline quick-add bar and edit mode keeps dedicated non-overlapping header bar", async ({
  page,
}) => {
  // Seed zero tasks to verify 0-task inline input bar density
  const c = operationsPreviewContext();
  c.myTasks = { tasks: [], recipients: [], directory: [], lists: [], listsSupported: true };
  await page.addInitScript(
    (data) => localStorage.setItem("eduplan-operations-rehearsal-v1", data),
    JSON.stringify(c),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");

  const tasksCard = page.locator('.hw-card[data-widget-type="my-tasks"]');
  await expect(tasksCard).toContainText("등록된 할 일이 없습니다.");
  const inlineInput = tasksCard.getByLabel("할 일 추가");
  await expect(inlineInput).toBeVisible();
  await inlineInput.fill("새 학기 안내문 점검");
  await expect(inlineInput).toHaveCSS("outline-style", "none");
  await expect(inlineInput).toHaveCSS("box-shadow", "none");
  await inlineInput.press("Enter");
  await expect(inlineInput).toHaveValue("");
  await expect(inlineInput).toBeFocused();
  await inlineInput.fill("두 번째 할 일");
  await inlineInput.press("Enter");
  await expect(inlineInput).toHaveValue("");
  await inlineInput.press("Escape");
  await expect(tasksCard).toContainText("새 학기 안내문 점검");
  await expect(tasksCard).toContainText("두 번째 할 일");

  // Edit Mode across PC (12열), Tablet (8열), and Mobile (4열): zero overlap between .hw-edit-bar and card content
  for (const [w, h, badgeLabel] of [
    [1440, 900, "PC (12열)"],
    [1024, 768, "태블릿 (8열)"],
    [390, 844, "모바일 (4열)"],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await expect(page.locator(".hw-root")).toHaveAttribute(
      "data-device", w >= 1280 ? "pc" : w >= 768 ? "tablet" : "mobile",
    );
    await page.evaluate(() => window.dispatchEvent(new Event("eduplan-home-edit")));
    const toolbar = page.locator(".hw-edit-toolbar");
    await expect(toolbar).toBeVisible();
    await expect(toolbar).toContainText(badgeLabel);

    const overlaps = await page.locator(".hw-card").evaluateAll((cards) =>
      cards.flatMap((card) => {
        const bar = card.querySelector<HTMLElement>(".hw-edit-bar");
        const content = card.querySelector<HTMLElement>(".hw-card-content");
        if (!bar || !content) return ["missing edit bar or content"];
        const barRect = bar.getBoundingClientRect();
        const contentRect = content.getBoundingClientRect();
        return barRect.bottom > contentRect.top + 1
          ? [`${(card as HTMLElement).dataset.widgetType}: bar bottom ${barRect.bottom} > content top ${contentRect.top}`]
          : [];
      }),
    );
    expect(overlaps).toEqual([]);

    const guidesOverflow = await page.evaluate(() => {
      const grid = document.querySelector<HTMLElement>(".hw-grid");
      const guides = document.querySelector<HTMLElement>(".hw-grid-guides");
      if (!grid || !guides) return true;
      return guides.getBoundingClientRect().bottom > grid.getBoundingClientRect().bottom + 2;
    });
    expect(guidesOverflow).toBe(false);

    if (w === 1440) {
      const lessonCard = page.locator('.hw-card[data-widget-type="today-lessons"]');
      await lessonCard.getByRole("button", { name: "오늘 수업 옵션" }).click();
      await expect(lessonCard.getByRole("menuitemradio", { name: "2×5" })).toBeVisible();
      await expect(lessonCard.getByRole("menuitemradio", { name: "7×2" })).toBeVisible();
      await page.keyboard.press("Escape");
    }

    await toolbar.getByRole("button", { name: "취소", exact: true }).click();
    await expect(toolbar).toHaveCount(0);
  }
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

test("PC weekly selection, overflow and keyboard navigation keep the calendar fixed", async ({ page }) => {
  const c = operationsPreviewContext();
  for (let i = 0; i < 12; i++) {
    c.events.push({
      ...c.events[0],
      id: `e2400000-0000-4000-8000-${String(9000 + i).padStart(12, "0")}`,
      title: `교무 협의 ${i + 1}`,
      start_date: "2027-03-03",
      end_date: "2027-03-03",
    });
  }
  await page.addInitScript(
    data => localStorage.setItem("eduplan-operations-rehearsal-v1", data),
    JSON.stringify(c),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/recovery-preview/operations");
  const week = page.locator(".hw-weekly");
  const daily = week.locator(".hw-today-agenda");
  const nav = week.locator(".hw-weekly-nav-btn");
  const positions = () => nav.evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().x));
  await expect(daily.locator("h2")).toHaveText("오늘 일정");
  for (const large of [false, true]) {
    if (large) await page.getByRole("button", { name: "큰 글자", exact: true }).click();
    const start = await positions();
    await nav.last().click();
    await nav.last().click();
    expect(await positions()).toEqual(start);
    await week.locator(".hw-weekly-today-btn").click();
    await expect(week.locator(".hw-weekly-bar").filter({ hasText: "교무 협의" })).toHaveCount(5);
    await expect(week.locator(".hw-weekly-overflow")).toHaveText("+7");
    await week.locator(".hw-weekly-overflow").click();
    await expect(daily.locator("h2")).toContainText("3월 3일");
    const list = daily.locator(".hw-agenda-list");
    await expect(list.locator("li")).toHaveCount(12);
    const grid = week.locator(".hw-weekly-grid");
    const before = await grid.boundingBox();
    await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect(await grid.boundingBox()).toEqual(before);
    await list.locator("button").last().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    const days = week.locator("button.hw-weekly-col-bg");
    await days.nth(4).click({ position: { x: 10, y: 12 } });
    await expect(daily).toContainText("진로 체험의 날");
    await days.nth(3).press("Enter");
    expect(await list.evaluate(el => el.scrollTop)).toBe(0);
    await week.locator(".hw-weekly-today-btn").click();
    await expect(daily.locator("h2")).toHaveText("오늘 일정");
  }
});

test("sidebar icons stay aligned through desktop toggles with either text size", async ({ page }) => {
  await page.goto("/recovery-preview/operations");
  await page.getByRole("navigation", { name: "통합 운영 실습 단계" })
    .getByRole("button", { name: "학사일정", exact: true }).click();
  const sidebar = page.locator(".ep-work-sidebar");
  const toggle = sidebar.locator(".ep-work-sidebar-toggle");
  const coords = () => sidebar.locator(".ep-work-sidebar-toggle, .ep-work-sidebar-icon")
    .evaluateAll(nodes => nodes.map(n => {
      const { x, y } = n.getBoundingClientRect();
      return [x, y];
    }));
  for (const large of [false, true]) {
    if (large) {
      await page.getByRole("button", { name: "큰 글자", exact: true }).click();
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
    await sidebar.scrollIntoViewIfNeeded();
    const initial = await coords();
    expect(initial.length).toBeGreaterThan(1);
    const expanded = await sidebar.evaluate(el => el.clientWidth);
    await toggle.click();
    await expect.poll(() => sidebar.evaluate(el => el.clientWidth)).toBeLessThan(60);
    expect(await coords()).toEqual(initial);
    await toggle.press("Enter");
    await expect.poll(() => sidebar.evaluate(el => el.clientWidth)).toBe(expanded);
    expect(await coords()).toEqual(initial);
  }
  await page.emulateMedia({ media: "print" });
  await expect(sidebar).toBeHidden();
});
