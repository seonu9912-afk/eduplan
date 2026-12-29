import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`semantic toolbar uses common slots at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/design");
    const toolbar = page.getByTestId("shared-toolbar-preview");
    const slot = (name: string) => toolbar.locator(`[data-toolbar-slot="${name}"]`);
    await expect(toolbar).toBeVisible();
    expect(await toolbar.locator("[data-toolbar-slot]").evaluateAll(nodes => nodes.map(n => n.getAttribute("data-toolbar-slot")))).toEqual(["period","navigation","search","menu","icons","actions","more"]);
    const height = width < 768 ? "44px" : "36px";
    const previous = toolbar.getByRole("button", { name: "예시 이전 학년도" });
    const add = toolbar.getByRole("button", { name: "예시 추가" });
    await expect(previous).toHaveCSS("height", height);
    await expect(previous).toHaveCSS("border-top-width", "0px");
    await expect(add).toHaveCSS("height", height);
    await expect(add).toHaveCSS("border-top-width", "0px");
    const group = toolbar.getByRole("group", { name: "예시 기능 도구" });
    await expect(width < 768 ? slot("icons") : group).toHaveCSS("background-color", await slot("search").locator(".ep-search-field").evaluate(el => getComputedStyle(el).backgroundColor));
    const active = slot("menu").getByRole("button", { name: "월간" });
    await expect(active).toHaveCSS("border-bottom-width", "2px");
    await expect(active).toHaveAttribute("aria-pressed", "true");
    if (width >= 768) {
      const boxes = await Promise.all(["period","navigation","search","menu","icons","actions","more"].map(name => slot(name).boundingBox()));
      expect(boxes.every(box => box !== null)).toBeTruthy();
      for (let i=1;i<boxes.length;i++) expect(boxes[i]!.x).toBeGreaterThanOrEqual(boxes[i-1]!.x+boxes[i-1]!.width-1);
    }
    await previous.click();
    await expect(toolbar.getByRole("button", { name: "예시 학년도 선택" })).toHaveText("2025학년도");
    await toolbar.getByRole("button", { name: "예시 학년도 선택" }).click();
    await page.getByRole("button", { name: "2027학년도", exact: true }).click();
    await expect(toolbar.getByRole("button", { name: "예시 학년도 선택" })).toHaveText("2027학년도");
    await slot("menu").getByRole("button", { name: "주간" }).click();
    await expect(slot("menu").getByRole("button", { name: "주간" })).toHaveAttribute("aria-pressed", "true");
    const search = toolbar.getByRole("searchbox", { name: "툴바 예시 검색" });
    if (width < 768) {
      await expect(search).toBeHidden();
      await toolbar.getByRole("button", { name: "검색 열기" }).click();
      await expect(search).toBeVisible();
      await expect(search).toBeFocused();
    } else {
      await expect(toolbar.getByRole("button", { name: "검색 열기" })).toBeHidden();
    }
    await search.fill("국어");
    await toolbar.getByRole("button", { name: "툴바 예시 더보기" }).click();
    await toolbar.getByRole("button", { name: "검색 초기화" }).click();
    await expect(search).toHaveValue("");
    if (width < 768) {
      await toolbar.getByRole("button", { name: "검색 닫기" }).click();
      await expect(search).toBeHidden();
    }
    await add.click();
    await expect(page.getByText("툴바 추가 예시", { exact: true })).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  });
}

test("arrow keys preview a year or view and Enter commits the selection", async ({page}) => {
  await page.goto("/recovery-preview/design");
  const toolbar = page.getByTestId("shared-toolbar-preview");
  const year = toolbar.getByRole("button", {name:"예시 학년도 선택"});
  await year.click();
  const dialog = page.getByRole("dialog");
  const current = dialog.locator("button[aria-pressed=true]");
  await expect(current).toBeFocused();
  await expect(current).toHaveText("2026학년도");
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByRole("button", {name:"2027학년도"})).toBeFocused();
  await expect(current).toHaveText("2026학년도");
  await page.keyboard.press("Enter");
  await expect(year).toHaveText("2027학년도");
  await expect(year).toBeFocused();

  const month = toolbar.getByRole("button", {name:"월간"});
  await month.press("ArrowRight");
  const week = toolbar.getByRole("button", {name:"주간"});
  await expect(week).toBeFocused();
  await expect(month).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(week).toHaveAttribute("aria-pressed", "true");
});

test("leaving a filter closes the panel and Escape preserves a search query", async ({page}) => {
  await page.goto("/recovery-preview/mobile-access/teaching");
  const toggle = page.getByRole("button", {name:"검색 필터", exact:true});
  const query = page.getByRole("searchbox", {name:"교과·담당 교사 검색"});
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded","true");
  await query.fill("국어");
  await expect(query).toHaveValue("국어");
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded","false");
  await expect(query).toHaveValue("국어");
  await toggle.click();
  await page.getByRole("button", {name:"수업 학년도"}).focus();
  await expect(toggle).toHaveAttribute("aria-expanded","false");
});

test("the shared more panel opens with a keyboard arrow and returns focus on Escape", async ({page}) => {
  await page.goto("/recovery-preview/design");
  const toolbar = page.getByTestId("shared-toolbar-preview");
  const more = toolbar.getByRole("button", {name:"툴바 예시 더보기"});
  const action = toolbar.getByRole("button", {name:"검색 초기화"});
  await more.press("ArrowDown");
  await expect(action).toBeFocused();
  await expect(action).toBeInViewport({ratio:1});
  await action.press("Escape");
  await expect(more).toBeFocused();
  await expect(action).toBeHidden();
});

test("the work plan keeps its secondary actions in an anchored panel on tablet", async ({page}) => {
  await page.setViewportSize({width:768,height:600});
  await page.addInitScript(() => localStorage.setItem("eduplan-text-size", "large"));
  await page.goto("/recovery-preview/mobile-access/plans");
  const more = page.getByRole("button", {name:"일정 더보기"});
  await more.click();
  const panel = page.locator("#schedule-secondary-controls");
  await expect(panel).toHaveCSS("position", "absolute");
  await expect(panel).toBeInViewport({ratio:1});
  await expect(panel.getByRole("group", {name:"일정 표시 방식"})).toHaveCount(0);
  await expect(panel.getByRole("button", {name:"인쇄", exact:true})).toBeVisible();
});
