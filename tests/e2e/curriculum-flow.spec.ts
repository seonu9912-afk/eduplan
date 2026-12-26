import {test,expect,type Page} from "@playwright/test";
import {Workbook} from "exceljs";

async function openSubjectCatalog(page: Page) {
  await page.getByRole("button", { name: "편성 설정", exact: true }).click();
  await page.getByRole("button", { name: "전체 과목 및 교과군 관리", exact: true }).click();
  await expect(page.getByRole("region", { name: "교과 과목 선택" })).toBeVisible();
}

test("select and add subjects, allocate weekly hours, then produce only those rows",async({page})=>{
  await page.goto("/recovery-preview/curriculum");
  const next=page.getByRole("button",{name:"교육과정표 보기",exact:true});
  await expect(page.getByRole("heading",{name:"과목 및 시수 편성"})).toBeVisible();
  await expect(next).toBeDisabled();
  const table = page.getByRole("region", { name: "교육과정 통합 시수 편성표" });
  await expect(table.getByRole("textbox", { name: /주당 시수$/ })).toHaveCount(0);
  await expect(page.getByRole("button",{name:"현대화 엑셀",exact:true})).toHaveCount(0);
  await page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true}).check();
  await page.getByRole("checkbox",{name:"수학 편성 과목 선택",exact:true}).check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const group=page.getByRole("region",{name:"선택 교과군",exact:true});
  await group.getByRole("button",{name:"표 입력",exact:true}).click();
  await group.locator("td[data-dt-row]").first().click();
  await group.getByLabel("교과목·활동",{exact:true}).fill("학교 텃밭 연구");
  await next.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("입력 중인 과목·교과군 내용이 있습니다");
  await expect(group.locator("td[data-dt-row]").first()).toContainText("학교 텃밭 연구");
  await page.getByRole("button", { name: "오류 닫기" }).click();
  await group.getByRole("button",{name:"입력 저장",exact:true}).click();
  const customChoice=page.getByRole("checkbox",{name:"학교 텃밭 연구 편성 과목 선택",exact:true});
  await expect(customChoice).toBeVisible();
  await expect(customChoice).not.toBeChecked();
  await customChoice.check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(next).toBeEnabled();
  await expect(page.getByRole("group",{name:"학년별 편성 보기"})).toBeVisible();
  await expect(page.getByRole("button",{name:"현대화 엑셀",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"확정·공개",exact:true})).toHaveCount(0);
  const korean=page.getByRole("textbox",{name:"국어 1학년 1학기 주당 시수",exact:true});
  await expect(page.getByRole("textbox",{name:"영어 1학년 1학기 주당 시수",exact:true})).toHaveCount(0);
  await korean.fill("4");await korean.press("Tab");
  const custom=page.getByRole("textbox",{name:"학교 텃밭 연구 1학년 1학기 주당 시수",exact:true});
  await custom.fill("2");await custom.press("Tab");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await next.click();
  await expect(table.getByRole("table")).toHaveAttribute("data-readonly", "");
  await expect(page.getByRole("button", { name: "편성 설정", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "교과 과목 선택" })).toHaveCount(0);
  await expect(page.getByRole("button",{name:"현대화 엑셀",exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"교육과정표 인쇄",exact:true})).toBeVisible();
  await expect(table.getByRole("textbox")).toHaveCount(0);
  await expect(table.getByRole("row").filter({has:page.getByRole("rowheader",{name:"국어",exact:true})})).toContainText("64");
  await expect(table.getByRole("row").filter({has:page.getByRole("rowheader",{name:"학교 텃밭 연구",exact:true})})).toContainText("32");
  const grandTotal = table.getByRole("row", { name: /^전체 합계/ });
  // The first three-year allocation column is the normal-semester aggregate.
  await expect(grandTotal.locator("td:not([data-grade])").nth(1)).toHaveText("96");
  await expect(grandTotal.locator('td[data-grade="1"][data-hour-kind="total"]')).toHaveText(["96", "0"]);
  await expect(table.getByRole("rowheader", { name: "영어", exact: true })).toHaveCount(0);
  const downloaded=page.waitForEvent("download");
  await page.getByRole("button",{name:"현대화 엑셀",exact:true}).click();
  const workbook=new Workbook();await workbook.xlsx.readFile((await (await downloaded).path())!);
  const sheet = workbook.getWorksheet("학기별 시수")!;
  const names = sheet.getColumn(2).values;
  expect(sheet.rowCount).toBe(4);
  expect(sheet.getCell(names.indexOf("국어"), 6).value).toBe(64);
  expect(sheet.getCell(names.indexOf("학교 텃밭 연구"), 6).value).toBe(32);
  expect(names).toContain("학교 텃밭 연구");expect(names).toContain("수학");expect(names).not.toContain("영어");
  await page.reload();
  await openSubjectCatalog(page);
  await expect(page.getByRole("checkbox",{name:"학교 텃밭 연구 편성 과목 선택",exact:true})).toBeChecked();
  await expect(page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true})).toBeDisabled();
  await page.getByRole("checkbox",{name:"수학 편성 과목 선택",exact:true}).uncheck();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(korean).toHaveValue("4");await expect(custom).toHaveValue("2");
  await expect(page.getByRole("textbox",{name:"수학 1학년 1학기 주당 시수",exact:true})).toHaveCount(0);
});

test("cohort selection is isolated and unselected new plans cannot skip to review",async({page})=>{
  await page.goto("/recovery-preview/curriculum");
  await page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true}).check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"새 입학년도 선택"}).click();
  await page.getByRole("spinbutton",{name:"새 입학년도",exact:true}).fill("2028");
  await page.getByRole("button",{name:"선택",exact:true}).click();
  await page.getByRole("button",{name:"편성 시작",exact:true}).click();
  await expect(page.getByRole("button", { name: "입학년도", exact: true })).toHaveText("2028학년도 입학생");
  await expect(page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true})).not.toBeChecked();
  await expect(page.getByRole("button",{name:"교육과정표 보기",exact:true})).toBeDisabled();
  await expect(page.getByRole("textbox", { name: /주당 시수$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "2. 교육과정표", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("먼저 편성할 과목을 한 개 이상 선택해 주세요");
  await page.getByRole("checkbox",{name:"영어 편성 과목 선택",exact:true}).check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(page.getByRole("textbox", { name: "영어 1학년 1학기 주당 시수", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "국어 1학년 1학기 주당 시수", exact: true })).toHaveCount(0);
  await page.getByRole("button",{name:"입학년도",exact:true}).click();
  await page.getByRole("dialog",{name:"입학년도 선택"}).getByRole("button",{name:"2027학년도 입학생",exact:true}).click();
  await expect(page.getByRole("textbox", { name: "국어 1학년 1학기 주당 시수", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "영어 1학년 1학기 주당 시수", exact: true })).toHaveCount(0);
  await openSubjectCatalog(page);
  await expect(page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true})).toBeChecked();
  await expect(page.getByRole("checkbox",{name:"영어 편성 과목 선택",exact:true})).not.toBeChecked();
});

test.describe("narrow subject editor", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("touch and cancel a subject without changing the catalogue", async ({ page }) => {
    await page.goto("/recovery-preview/curriculum");
    const group = page.getByRole("region", { name: "선택 교과군", exact: true });
    await group.getByRole("button", { name: "표 입력", exact: true }).tap();
    const cell = group.locator("td[data-dt-row]").first();
    await cell.tap();
    const input = group.getByLabel("교과목·활동", { exact: true });
    await input.fill("미저장 탐구");
    await expect(group.getByRole("button", { name: "입력 저장" })).toBeEnabled();
    await group.getByRole("button", { name: "취소", exact: true }).tap();
    await expect(cell).toHaveCount(0);
    await expect(group.getByText("미저장 탐구")).toHaveCount(0);
    await expect(group.getByRole("button", { name: "표 입력", exact: true })).toBeVisible();
  });
});
