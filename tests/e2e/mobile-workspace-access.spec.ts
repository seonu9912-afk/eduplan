import { test, expect } from "@playwright/test";
const route = "/recovery-preview/mobile-access";

test("mobile full menu mirrors school menu groups in split sheet while direct desktop-only routes show PC notice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "/curriculum/manage");
  await expect(page.getByRole("region", { name: "PC 전용 기능" })).toBeVisible();
  await expect(page.getByRole("link", { name: "조회 화면으로 이동" })).toHaveAttribute("href", /\/curriculum\?year=/);

  await page.getByRole("navigation", { name: "모바일 주요 메뉴" }).getByRole("button", { name: "메뉴", exact: true }).click();
  const rail = page.getByRole("tablist", { name: "학교 상위 메뉴" });
  for (const name of ["교무·학사", "교육과정", "수업·평가", "학교 업무"]) {
    await expect(rail.getByRole("tab", { name, exact: true })).toBeVisible();
  }
  const pane = page.getByRole("tabpanel");
  await expect(pane.getByRole("link", { name: "교육과정", exact: true })).toBeVisible();
  await rail.getByRole("tab", { name: "수업·평가", exact: true }).click();
  await expect(pane.getByRole("link", { name: "수업·평가", exact: true })).toBeVisible();
});

for (const section of ["calendar/manage", "timetable/manage", "teaching/manage", "settings", "teachers", "lesson-operations/manage"]) {
  test("mobile direct access is limited: " + section, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route + "/" + section);
    await expect(page.getByRole("region", { name: "PC 전용 기능" })).toBeVisible();
  });
}

test("desktop retains integrated assigned menus in top dropdowns and mobile retains personal teaching reader", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route + "/curriculum/manage");
  await expect(page.getByRole("region", { name: "PC 전용 기능" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "교육과정 편성 단계" })).toBeVisible();

  const headerNav = page.getByRole("navigation", { name: "학교 메뉴" });
  const curriculumTrigger = headerNav.getByRole("button", { name: "교육과정", exact: true });
  await expect(curriculumTrigger).toHaveClass(/\bactive\b/);
  await curriculumTrigger.click();
  await expect(headerNav.getByRole("link", { name: /수업 운영/ })).toBeVisible();
  await page.keyboard.press("Escape");

  const academicTrigger = headerNav.getByRole("button", { name: "교무·학사", exact: true });
  await academicTrigger.click();
  await expect(headerNav.getByRole("link", { name: /교직원 관리/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route + "/teaching");
  await expect(page.getByText("모바일에서는 문서를 조회할 수 있습니다. 작성 및 수정은 PC에서 이용해 주세요.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "계획 작성", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "계획 더보기", exact: true })).toHaveCount(0);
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

  const headerNav = page.getByRole("navigation", { name: "학교 메뉴" });
  await headerNav.getByRole("button", { name: "교육과정", exact: true }).click();
  await headerNav.getByRole("link", { name: /시간표 편성/ }).click();
  const confirm1 = page.getByRole("alertdialog");
  await expect(confirm1).toBeVisible();
  await expect(confirm1).toContainText(/저장하지 않은 변경/);
  await confirm1.locator('[data-slot="alert-dialog-cancel"]').click();
  await expect(confirm1).toBeHidden();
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
  await notice.getByRole("link", { name: "조회 화면으로 이동" }).click();
  const confirm2 = page.getByRole("alertdialog");
  await expect(confirm2).toBeVisible();
  await expect(confirm2).toContainText(/저장하지 않은 변경/);
  await confirm2.locator('[data-slot="alert-dialog-cancel"]').click();
  await expect(confirm2).toBeHidden();
  await expect(page).toHaveURL(/\/calendar\/manage$/);
  await page.setViewportSize({ width: 1440, height: 950 });
  await expect(dialog).toBeVisible();
  await expect(name).toHaveValue("목요일 진로 탐색");
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  const confirm3 = page.getByRole("alertdialog");
  await expect(confirm3).toBeVisible();
  await confirm3.locator('[data-slot="alert-dialog-action"]').click();
  await expect(confirm3).toBeHidden();
  await expect(dialog).toBeHidden();
});

test("school dropdown menus and profile controls fit the tablet in large type", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("eduplan-text-size", "large");
    localStorage.setItem("eduplan-theme", "dark");
  });
  await page.setViewportSize({ width: 768, height: 600 });
  await page.goto(route + "/home");
  const headerNav = page.getByRole("navigation", { name: "학교 메뉴" });
  const teachingTrigger = headerNav.getByRole("button", { name: "수업·평가", exact: true });
  await expect(teachingTrigger).toHaveAttribute("aria-expanded", "false");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await teachingTrigger.click();
  await expect(teachingTrigger).toHaveAttribute("aria-expanded", "true");
  await expect(headerNav.getByRole("link", { name: /수업·평가 관리/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await teachingTrigger.click();
  await expect(teachingTrigger).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "내 프로필" }).click();
  const account = page.getByRole("dialog", { name: "계정 메뉴" });
  await expect(account.getByRole("button", {name:"로그아웃"})).toBeVisible();
  await account.getByRole("button", { name: "내 프로필" }).click();
  const dialog = page.getByRole("dialog", { name: "내 프로필" });
  await expect(dialog).toBeVisible();
  const controls = dialog.locator(".field > :is(input,select)");
  await expect(controls).toHaveCount(3);
  const heights = await controls.evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).offsetHeight));
  expect(heights).toEqual([44, 44, 44]);
  await expect(dialog.getByRole("button", { name: "로그아웃" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "닫기" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("compact navigation keeps the school switcher and split full menu readable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(route + "/tasks");
  await expect(page.locator(".workspace-route-content")).toContainText("할 일");
  const switcher = page.locator("#workspace-picker");
  await expect(switcher).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole("navigation", { name: "모바일 주요 메뉴" }).getByRole("button", { name: "메뉴", exact: true }).click();
  const rail = page.getByRole("tablist", { name: "학교 상위 메뉴" });
  await expect(rail.getByRole("tab")).toHaveCount(5);
  const paneLinks = page.getByRole("tabpanel").getByRole("link");
  await expect(paneLinks.first()).toHaveAttribute("aria-current", "page");
  await rail.getByRole("tab", { name: "실험실", exact: true }).click();
  await expect(page.getByRole("tabpanel").getByRole("link", { name: "교직원 관리", exact: true }))
    .toHaveAttribute("href", /\/lab-staff(?:\?|$)/);
  await expect(page.getByRole("dialog").locator(".theme-preference")).toHaveCount(0);
});

test("a short reader does not scroll past the viewport", async ({ page }) => {
  await page.goto(route + "/curriculum");
  await expect(page.locator("main .empty-state")).toBeVisible();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(840);
  }
});

test("desktop header omits global menu finder while preserving horizontal school menus and page search", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route + "/teaching");
  await expect(page.getByRole("button", { name: "메뉴 찾기" })).toHaveCount(0);
  await expect(page.locator(".menu-finder-trigger")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const nav = page.getByRole("navigation", { name: "학교 메뉴" });
  const positions = await nav.locator(".header-top-trigger").evaluateAll((btns) => btns.map((btn) => btn.getBoundingClientRect().top));
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(3);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("combobox", { name: "메뉴 이름" })).toHaveCount(0);
  const search = page.locator("main input[type=search]").first();
  await expect(search).toBeVisible();
  await search.fill("국어");
  await expect(search).toHaveValue("국어");
});

test("large text mobile header gives direct access to profile and school creation", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("eduplan-text-size", "large"));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(route + "/teaching");
  await page.locator("#workspace-picker").click();
  await expect(page.getByRole("menuitem", { name: "학교 만들기" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "내 프로필" }).click();
  const account = page.getByRole("dialog", { name: "계정 메뉴" });
  await expect(account.getByRole("button", {name:"로그아웃"})).toBeVisible();
  await account.getByRole("button", { name: "내 프로필" }).click();
  const profile = page.getByRole("dialog", { name: "내 프로필" });
  await expect(profile).toBeVisible();
  const fields = profile.locator(".profile-form :is(input,select)");
  await expect(fields).toHaveCount(3); // ProfileForm loads separately from the dialog shell.
  const heights = await fields.evaluateAll((nodes) => nodes.map((n) => (n as HTMLElement).offsetHeight));
  expect(heights).toEqual([44, 44, 44]);
  await page.keyboard.press("Escape");
  await expect(profile).toBeHidden();
  await page.getByRole("button", { name: "내 프로필" }).click();
  await account.getByRole("button",{name:"개인 설정"}).click();
  const preferences = page.getByRole("dialog",{name:"개인 설정"});
  await preferences.getByRole("button", { name: "어둡게" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await preferences.getByRole("button", { name: "기본", exact: true }).click();
  await expect(preferences.getByRole("button", { name: "기본", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(preferences.getByRole("button", { name: "알림 설정" })).toBeVisible();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`sheet grip follows the pointer and preserves unsaved edits (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion });
    await page.goto(route + "/tasks");
    const trigger = page.getByRole("navigation", { name: "모바일 주요 메뉴" }).getByRole("button", { name: "메뉴", exact: true });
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

    await page.getByRole("button", { name: "내 프로필" }).click();
    const account = page.getByRole("dialog", { name: "계정 메뉴" });
    await expect(account.getByRole("button", {name:"로그아웃"})).toBeVisible();
    await account.getByRole("button", { name: "내 프로필" }).click();
    const profileDialog = page.getByRole("dialog", { name: "내 프로필" });
    const profileGrip = profileDialog.locator(".sheet-handle");
    const dragProfile = async (distance: number) => {
      await profileGrip.hover();
      const box = (await profileGrip.boundingBox())!;
      const x = box.x + box.width / 2;
      await page.mouse.down();
      await page.mouse.move(x, box.y + box.height / 2 + distance, { steps: 4 });
      await page.mouse.up();
      return box.y;
    };
    const name = profileDialog.getByLabel("이름", { exact: true });
    await name.fill("입력 보존 확인");
    const profileTop = await dragProfile(210);
    const sheetConfirm1 = page.getByRole("alertdialog");
    await expect(sheetConfirm1).toBeVisible();
    await expect(sheetConfirm1).toContainText(/저장하지 않은 입력/);
    await sheetConfirm1.locator('[data-slot="alert-dialog-cancel"]').click();
    await expect(sheetConfirm1).toBeHidden();
    await expect.poll(async () => Math.abs((await profileGrip.boundingBox())!.y - profileTop)).toBeLessThan(1);
    await expect(name).toHaveValue("입력 보존 확인");
    await page.keyboard.press("Escape");
    const sheetConfirm2 = page.getByRole("alertdialog");
    await expect(sheetConfirm2).toBeVisible();
    await sheetConfirm2.locator('[data-slot="alert-dialog-action"]').click();
    await expect(sheetConfirm2).toBeHidden();
    await expect(profileDialog).toBeHidden();
  });
}
