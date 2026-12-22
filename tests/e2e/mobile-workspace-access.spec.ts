import {test,expect} from "@playwright/test";
const route="/recovery-preview/mobile-access";
test("mobile menu keeps readers and daily work but hides desktop-only management",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto(route+"/curriculum/manage");
 await expect(page.getByRole("region",{name:"PC 전용 기능"})).toBeVisible();
 await expect(page.getByRole("link",{name:"조회 화면으로 이동"})).toHaveAttribute("href",/\/curriculum\?year=/);
 await page.getByRole("button",{name:"전체 메뉴"}).click();
 const nav=page.getByRole("navigation",{name:"추가 기능"});
 for(const name of ["교육과정 편성","학사일정 편성","시간표 편성","수업·평가 관리","학교 설정","교직원 관리","수업 운영"])await expect(nav.getByRole("link",{name,exact:true})).toHaveCount(0);
 for(const name of ["교육과정","수업·평가"])await expect(nav.getByRole("link",{name,exact:true})).toBeVisible();
});
for(const section of ["calendar/manage","timetable/manage","teaching/manage","settings","teachers","lesson-operations/manage"])test("mobile direct access is limited: "+section,async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto(route+"/"+section);
 await expect(page.getByRole("region",{name:"PC 전용 기능"})).toBeVisible();
});
test("desktop retains planning navigation and mobile retains personal teaching reader",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto(route+"/curriculum/manage");
 await expect(page.getByRole("region",{name:"PC 전용 기능"})).toHaveCount(0);
 await expect(page.getByRole("navigation",{name:"교육과정 편성 단계"})).toBeVisible();
 const assignedTrigger=page.getByRole("group",{name:"담당 업무"}).getByRole("button");
 await expect(assignedTrigger).toHaveClass(/\bactive\b/);
 await assignedTrigger.click();
 await expect(page.getByRole("link",{name:"교직원 관리",exact:true})).toBeVisible();
 await expect(page.getByRole("link",{name:"수업 운영",exact:true})).toBeVisible();
 await page.keyboard.press("Escape");
 await page.setViewportSize({width:390,height:844});
 await page.goto(route+"/teaching");
 await expect(page.getByText("모바일에서는 문서를 조회할 수 있습니다. 작성 및 수정은 PC에서 이용해 주세요.",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"계획 작성",exact:true})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"계획 더보기",exact:true})).toHaveCount(0);
});

test("crossing the desktop breakpoint preserves an unsaved calendar draft", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(route + "/calendar/manage");
  const sidebar = page.getByRole("complementary", { name: "기본 학사일정 및 수업일수" });
  const from = sidebar.getByRole("textbox", { name: "겨울방학 시작일", exact: true });
  const to = sidebar.getByRole("textbox", { name: "겨울방학 종료일", exact: true });
  const save = sidebar.getByRole("button", { name: "저장", exact: true });
  await expect(from).toBeEditable();
  await from.fill("1230");
  await from.press("Tab");
  await to.fill("1.31");
  await to.press("Enter");
  await expect(save).toBeEnabled();

  await page.getByRole("button", { name: "메뉴 찾기" }).click();
  const search = page.getByRole("combobox", { name: "메뉴 이름" });
  await search.fill("시간표 편성");
  let promptMessage = "";
  page.once("dialog", async prompt => {
    promptMessage = prompt.message();
    await prompt.dismiss();
  });
  await search.press("Enter");
  expect(promptMessage).toContain("저장하지 않은 변경사항");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(from).toHaveValue("12.30");

  await page.setViewportSize({ width: 767, height: 950 });
  const notice = page.getByRole("region", { name: "PC 전용 기능" });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("link", { name: "조회 화면으로 이동" })).toHaveAttribute("href", /\/calendar\?year=2027$/);
  await expect(sidebar).toBeHidden();

  await page.setViewportSize({ width: 768, height: 950 });
  await expect(notice).toHaveCount(0);
  await expect(sidebar).toBeVisible();
  await expect(from).toHaveValue("12.30");
  await expect(to).toHaveValue("01.31");
  await expect(save).toBeEnabled();
  await sidebar.getByRole("button", { name: "취소", exact: true }).click();
  await expect(from).toHaveValue("");
  await expect(to).toHaveValue("");
});

test("recurring activity drafts stay protected when the desktop dialog is hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(route + "/calendar/manage");
  await page.getByRole("button", { name: "2. 교육활동 편성", exact: true }).click();
  await page.getByRole("button", { name: "교육활동 등록", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "교육활동 등록" });
  await dialog.getByRole("button", { name: "정기 활동", exact: true }).click();
  const name = dialog.getByLabel("활동명", { exact: true });
  await name.fill("목요일 진로 탐색");

  await page.setViewportSize({ width: 390, height: 844 });
  const notice = page.getByRole("region", { name: "PC 전용 기능" });
  await expect(notice).toBeVisible();
  await expect(dialog).toBeHidden();
  let warning = "";
  page.once("dialog", async prompt => {
    warning = prompt.message();
    await prompt.dismiss();
  });
  await notice.getByRole("link", { name: "조회 화면으로 이동" }).click();
  expect(warning).toContain("저장하지 않은 변경사항");
  await expect(page).toHaveURL(/\/calendar\/manage$/);
  await page.setViewportSize({ width: 1440, height: 950 });
  await expect(dialog).toBeVisible();
  await expect(name).toHaveValue("목요일 진로 탐색");
  page.once("dialog", prompt => prompt.accept());
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("assigned navigation and profile controls fit the tablet in large type", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("eduplan-text-size", "large");
    localStorage.setItem("eduplan-theme", "dark");
  });
  await page.setViewportSize({ width: 768, height: 600 });
  await page.goto(route + "/home");
  const assigned = page.getByRole("group", { name: "담당 업무" });
  const trigger = assigned.getByRole("button");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(assigned.getByRole("link", { name: "수업·평가 관리" })).toBeHidden();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(assigned.getByRole("link", { name: "수업·평가 관리" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await trigger.click();
  await expect(assigned.getByRole("link", { name: "수업·평가 관리" })).toBeHidden();
  await page.getByRole("button", { name: "내 프로필" }).click();
  const dialog = page.getByRole("dialog", { name: "내 프로필" });
  await expect(dialog).toBeVisible();
  const controls = dialog.locator(".field > :is(input,select)");
  await expect(controls).toHaveCount(3);
  const heights = await controls.evaluateAll(nodes => nodes.map(node => (node as HTMLElement).offsetHeight));
  expect(heights).toEqual([44, 44, 44]);
  await dialog.getByRole("button", { name: "로그아웃" }).scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "닫기" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("compact navigation keeps the school and all four menu items readable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(route + "/tasks");
  await expect(page.locator(".workspace-route-content")).toContainText("할 일");
  const title = page.locator(".mobile-school-title > span");
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await title.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "전체 메뉴" }).click();
  const links = page.getByRole("navigation", { name: "추가 기능" }).getByRole("link");
  await expect(links).toHaveCount(4);
  const rows = await links.evaluateAll(nodes => nodes.map(node => {
    const el = node as HTMLElement;
    return { x: el.offsetLeft, top: el.offsetTop, height: el.offsetHeight };
  }));
  for (const [i, row] of rows.entries()) {
    expect(row.x).toBe(rows[0].x);
    expect(row.height).toBeGreaterThanOrEqual(44);
    if (i) expect(row.top).toBeGreaterThanOrEqual(rows[i-1].top + rows[i-1].height);
  }
  await expect(links.first()).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("dialog").locator(".theme-preference")).toHaveCount(0);
  for (const link of await links.all()) await expect(link).toBeInViewport({ ratio: 1 });
});

test("a short reader does not scroll past the viewport", async ({ page }) => {
  await page.goto(route + "/curriculum");
  await expect(page.locator("main .empty-state")).toBeVisible();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(840);
  }
});

test("menu finder follows permitted navigation, keyboard selection and editing focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route + "/teaching");
  const trigger = page.getByRole("button", { name: "메뉴 찾기", exact: true });
  await expect(trigger).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const nav = page.getByRole("navigation", { name: "주요 메뉴" });
  const positions = await nav.getByRole("link").evaluateAll(links => links.map(link => link.getBoundingClientRect().top));
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(3);
  await page.setViewportSize({ width: 768, height: 760 });
  const assigned = nav.getByRole("group", { name: "담당 업무" });
  expect(await assigned.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "메뉴 이름" });
  await expect(input).toBeFocused();
  const menuList = page.getByRole("listbox", {name:"이동할 메뉴"});
  await expect(menuList.getByRole("group", {name:"일반 업무"})).toBeVisible();
  await expect(menuList.getByRole("group", {name:"담당 업무"})).toBeVisible();
  await input.press("ArrowUp");
  await expect(menuList.getByRole("option").last()).toHaveAttribute("aria-selected", "true");
  await expect(menuList.getByRole("option").last()).toBeInViewport({ratio:1});
  await input.fill("시간 표");
  const options = page.getByRole("option");
  await expect(options).toHaveCount(2);
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await input.press("ArrowDown");
  await expect(options.last()).toContainText("시간표 편성");
  await expect(options.last()).toHaveAttribute("aria-selected", "true");
  await input.fill("없는 화면");
  await expect(page.getByText("일치하는 메뉴가 없습니다.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input).toBeHidden();
  await trigger.click();
  await expect(input).toHaveValue("");
  await input.fill("수업평가");
  await expect(options.first()).toContainText("현재 화면");
  await input.press("Enter");
  await expect(input).toBeHidden();
  const search = page.locator("main input[type=search]").first();
  await search.press("Control+k");
  await expect(input).toBeHidden();
});

test("large text menu leaves both account actions above navigation on short phones", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("eduplan-text-size", "large"));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(route + "/teaching");
  await page.getByRole("button", { name: "전체 메뉴" }).click();
  const dialog = page.getByRole("dialog");
  await expect(page.locator(".menu-finder-trigger")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  for (const button of ["내 프로필", "학교 만들기"]) {
    await expect(dialog.getByRole("button", { name: button })).toBeInViewport({ ratio: 1 });
  }
  await dialog.getByRole("button", { name: "내 프로필" }).click();
  const profile = page.getByRole("dialog", { name: "내 프로필" });
  await expect(profile).toBeVisible();
  const fields = profile.locator(".profile-form :is(input,select)");
  const heights = await fields.evaluateAll(nodes => nodes.map(n => (n as HTMLElement).offsetHeight));
  expect(heights).toEqual([44, 44, 44]);
  await profile.getByRole("button", { name: "어둡게" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await profile.getByRole("button", { name: "기본", exact: true }).click();
  await expect(profile.getByRole("button", { name: "기본", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(profile.getByRole("button", { name: "로그아웃" })).toBeVisible();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`sheet grip follows the pointer and preserves unsaved edits (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion });
    await page.goto(route + "/tasks");
    const trigger = page.getByRole("button", { name: "전체 메뉴" });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    const grip = dialog.locator(".sheet-handle");
    const drag = async (distance: number) => {
      await grip.hover();
      const box = (await grip.boundingBox())!;
      const x = box.x + box.width / 2;
      await page.mouse.down();
      await page.mouse.move(x, box.y + box.height / 2 + distance, { steps: 4 });
      expect(Math.abs((await grip.boundingBox())!.y - box.y - distance)).toBeLessThan(2);
      await page.mouse.up();
      return box.y;
    };

    const start = await drag(24);
    await expect.poll(async () => Math.abs((await grip.boundingBox())!.y - start)).toBeLessThan(1);
    await drag(190);
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await dialog.getByRole("button", { name: "내 프로필" }).click();
    const name = dialog.getByLabel("이름", { exact: true });
    await name.fill("입력 보존 확인");
    let prompt = "";
    page.once("dialog", async confirmation => {
      prompt = confirmation.message();
      await confirmation.dismiss();
    });
    const profileTop = await drag(210);
    await expect.poll(() => prompt).toContain("저장하지 않은 입력");
    await expect.poll(async () => Math.abs((await grip.boundingBox())!.y - profileTop)).toBeLessThan(1);
    await expect(name).toHaveValue("입력 보존 확인");
    page.once("dialog", confirmation => confirmation.accept());
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}
