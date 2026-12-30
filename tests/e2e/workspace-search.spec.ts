import { expect, test } from "@playwright/test";

test("an empty permission search can be reset without changing a member's grants", async ({page}) => {
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", {name:"교원·수급", exact:true}).click();
  await page.getByRole("button", {name:/계정·권한/}).click();
  await page.getByText("업무별 편집 권한", {exact:true}).first().click();
  const permissions = page.getByRole("region", {name:"업무별 편집 권한", exact:true});
  const search = permissions.getByRole("searchbox", {name:"구성원 검색"});
  await search.fill("김 국어");
  await expect(permissions.getByRole("status")).toHaveText("1/1명");
  await permissions.getByLabel("업무 권한 필터").selectOption("assigned");
  await expect(permissions.getByRole("status")).toHaveText("0/1명");
  await permissions.getByRole("button", {name:"검색 조건 초기화"}).click();
  await expect(search).toHaveValue("");
  await expect(permissions.getByLabel("업무 권한 필터")).toHaveValue("all");
  await expect(permissions.getByRole("checkbox")).toHaveCount(6);
  await expect(permissions.locator("input:checked")).toHaveCount(0);
});

for (const width of [390,1440]) test(`teaching search clears a mismatched filter and query at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/mobile-access/teaching");
  const query = page.getByRole("searchbox", {name:"교과·담당 교사 검색"});
  await page.getByRole("button", {name:"검색 필터", exact:true}).click();
  await page.getByRole("button", {name:"1학년", exact:true}).click();
  await page.getByRole("button", {name:"필터 닫기"}).click();
  await query.fill("없는교과");
  await page.getByRole("button", {name:"검색 조건 초기화"}).click();
  await expect(query).toHaveValue("");
  await expect(page.getByLabel("학년별 교과목 목록").getByRole("button", {name:/국어/})).toBeVisible();
  if (width < 768) await expect(page.getByRole("button", {name:"계획 작성"})).toHaveCount(0);
});

for (const [width, height] of [[320, 568], [390, 850], [667, 375]]) {
  test(`large text filters stay clear of the mobile menu at ${width}×${height}`, async ({page}) => {
    await page.setViewportSize({width, height});
    await page.addInitScript(() => {
      localStorage.setItem("eduplan-theme", "dark");
      localStorage.setItem("eduplan-text-size", "large");
    });
    await page.goto("/recovery-preview/mobile-access/teaching");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("html")).toHaveCSS("--visible-height", height + "px");
    const toggle = page.getByRole("button", {name:"검색 필터", exact:true});
    await toggle.click();
    const panel = page.getByRole("group", {name:"검색 필터 조건"});
    const nav = page.getByRole("navigation", {name:"모바일 주요 메뉴"});
    await expect(panel).toBeInViewport({ratio: 1});
    const menuTop = await nav.evaluate(el => el.getBoundingClientRect().top);
    expect(await panel.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(menuTop);
    const close = panel.getByRole("button", {name:"필터 닫기", exact:true});
    const reset = panel.getByRole("button", {name:"초기화", exact:true});
    const options = panel.locator(".ep-search-filter-body");
    const closeY = (await close.boundingBox())!.y;
    const resetY = (await reset.boundingBox())!.y;
    await options.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(close).toBeInViewport({ratio:1});
    await expect(reset).toBeInViewport({ratio:1});
    expect((await close.boundingBox())!.y).toBeCloseTo(closeY, 0);
    expect((await reset.boundingBox())!.y).toBeCloseTo(resetY, 0);
    const subject = panel.getByRole("button", {name:"국어", exact:true});
    await subject.click();
    await expect(subject).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveAccessibleDescription("1개 조건 적용 중");
    await expect(page.getByRole("button", {name:/국어 필터 해제/})).toHaveCSS("min-height","44px");
    await reset.click();
    await expect(subject).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await toggle.press("Enter");
    const first = panel.getByRole("button", {name:"전체", exact:true}).first();
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport({ratio:1});
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
  });
}

test("tablet filters stay inside the viewport while the directory scrolls", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("eduplan-text-size", "large"));
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "교원·수급", exact: true }).click();
  const directory = page.locator(".staffing-directory");
  const toggle = directory.getByRole("button", { name: "검색 필터", exact: true });
  await directory.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await toggle.click();
  const panel = directory.getByRole("group", { name: "검색 필터 조건" });
  await expect(panel).toBeInViewport({ ratio: 1 });
  await panel.getByRole("button", { name: "계정 연결", exact: true }).click();
  await expect(directory.locator(".staffing-result-count")).toHaveText("1명 / 19명");
  await expect(panel).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 768, height: 640 });
  await toggle.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(panel).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
});
