import { test, expect } from "@playwright/test";

const base = "/recovery-preview/mobile-access";

const groups=["교무·학사","교육과정","수업·평가","학교 업무"];
for (const width of [1920, 1600, 1440, 1280, 1024, 768]) {
  test(`school menu groups and profile fit a single row without duplicate Home or overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/home`);
    await page.evaluate(() => document.fonts.ready);

    // No legacy second-row nav bar, no MenuFinder trigger, and no duplicate Korean brand label.
    await expect(page.locator(".app-shell > .main-nav")).toHaveCount(0);
    await expect(page.locator(".menu-finder-trigger")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "메뉴 찾기" })).toHaveCount(0);
    await expect(page.locator(".app-header .brand-korean")).toHaveCount(0);

    const header = page.locator(".app-header");
    await expect(header).toBeVisible();
    await expect(header).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(header).toHaveCSS("border-bottom-color", "rgb(226, 232, 240)");
    await expect(header).toHaveCSS("box-shadow", "none");
    const headerBox = (await header.boundingBox())!;
    expect(headerBox.height).toBeGreaterThanOrEqual(74);
    expect(headerBox.height).toBeLessThanOrEqual(90);
    const brand = header.getByRole("link", { name: "에듀플랜 홈으로 이동", exact: true });
    await expect(brand).toBeVisible();
    await expect(brand).toHaveAttribute("title", "에듀플랜 홈으로 이동");
    await expect(brand).toHaveAttribute("href", /\/home(\?|$)/);

    const nav=header.getByRole("navigation",{name:"학교 메뉴"});
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link",{name:"홈",exact:true})).toHaveCount(0);
    await expect(nav.locator(".nav-item.active")).toHaveCount(0);
    const triggers=nav.locator(".header-top-trigger");
    if(width>=1024)await expect(triggers).toHaveText(groups);
    const boxes=await triggers.evaluateAll(items=>items.map(el=>{
      const box=el.getBoundingClientRect();
      return {top:box.top,left:box.left,right:box.right,background:getComputedStyle(el).backgroundColor};
    }));
    expect(boxes.length).toBeGreaterThan(0);
    for(const [i,box] of boxes.entries()){
      expect(box.top).toBeCloseTo(boxes[0].top,0);
      if(i)expect(box.left).toBeGreaterThanOrEqual(boxes[i-1].right);
      expect(box.background).toBe("rgba(0, 0, 0, 0)");
    }
    const trigger=header.getByRole("button",{name:"내 프로필"});
    await trigger.click();
    const menu=page.getByRole("dialog",{name:"계정 메뉴"});
    await expect(menu).toBeInViewport({ratio:1});
    await expect(menu.getByRole("button",{name:"개인 설정"})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("school dropdown overlays content and indicates the active planning link",async({page})=>{
  await page.goto(base+"/curriculum/manage");
  await expect(page.getByRole("navigation",{name:"교육과정 편성 단계"})).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const nav=page.getByRole("navigation",{name:"학교 메뉴"});
  const trigger=nav.getByRole("button",{name:"교육과정",exact:true});
  await expect(trigger).toHaveAttribute("aria-current","true");
  const main=page.locator("#main-content");
  const before=(await main.boundingBox())!;
  await trigger.press("ArrowDown");
  await expect(trigger).toHaveAttribute("aria-expanded","true");
  await expect(nav.getByRole("link").first()).toBeFocused();
  for(const label of ["교육과정 편성","시간표 편성","수업 운영"]){
    await expect(nav.getByRole("link",{name:new RegExp(label)})).toBeVisible();
  }
  await expect(nav.getByRole("link",{name:/교육과정 편성/})).toHaveAttribute("aria-current","page");
  expect((await main.boundingBox())!.y).toBeCloseTo(before.y,0);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded","true");
  await main.click({position:{x:20,y:20}});
  await expect(trigger).toHaveAttribute("aria-expanded","false");
});

test("header respects user role and planning domain permissions",async({page})=>{
  for(const role of ["viewer","planner"]){
    await page.goto(base+"/home?role="+role);
    const nav=page.getByRole("navigation",{name:"학교 메뉴"});
    for(const [group,labels] of [["교무·학사",["학사일정 편성","교직원 관리"]],["교육과정",["교육과정 편성","시간표 편성","수업 운영"]],["수업·평가",["수업·평가 관리"]],["학교 업무",["학교 설정"]]] as const){
      await nav.getByRole("button",{name:group,exact:true}).click();
      for(const label of labels)await expect(nav.getByRole("link",{name:new RegExp(label)})).toHaveCount(role==="planner"&&group==="교육과정"?1:0);
      await page.keyboard.press("Escape");
    }
  }
});

test("header utilities, active states, and mobile Home transition work cleanly",async({page})=>{
  for(const [path,active] of [["plans","교무·학사"],["timetable","교육과정"],["curriculum/manage","교육과정"],["teachers","교무·학사"]]){
    await page.goto(base+"/"+path);
    await expect(page.locator(".header-nav .header-top-trigger.active")).toHaveText(active);
  }
  await page.goto(base+"/home");
  await page.locator("#workspace-picker").click();
  await expect(page.getByRole("menuitem",{name:"학교 만들기"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:/^알림/})).toBeVisible();
  await page.getByRole("button", { name: "내 프로필", exact: true }).click();
  const account = page.getByRole("dialog", { name: "계정 메뉴" });
  await expect(account.getByRole("button", {name:"로그아웃"})).toBeVisible();
  await account.getByRole("button", { name: "내 프로필" }).click();
  await expect(page.getByRole("dialog", { name: "내 프로필" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Transition to mobile preserves existing mobile header & bottom nav including Home.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator(".header-nav")).toBeHidden();
    const mobileNav = page.getByRole("navigation", { name: "모바일 주요 메뉴" });
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole("link", { name: "홈", exact: true })).toBeVisible();
    const switcher=page.locator("#workspace-picker");
    await expect(switcher).toBeInViewport({ratio:1});
    const bounds=(await switcher.boundingBox())!;
    const profile=(await page.getByRole("button",{name:"내 프로필"}).boundingBox())!;
    expect(bounds.x+bounds.width).toBeLessThanOrEqual(profile.x);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
