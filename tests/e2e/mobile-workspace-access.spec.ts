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
 await expect(page.getByRole("link",{name:"교직원 관리",exact:true})).toBeVisible();
 await expect(page.getByRole("link",{name:"수업 운영",exact:true})).toBeVisible();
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
