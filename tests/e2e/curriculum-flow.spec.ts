import { useClassicEditor, enterHours, pasteRows } from "./curriculum-sheet-helpers";
import {test,expect} from "@playwright/test";
import {Workbook} from "exceljs";

test.beforeEach(async ({page})=>useClassicEditor(page));

test("select and add subjects, allocate weekly hours, then produce only those rows",async({page})=>{
  await page.goto("/recovery-preview/curriculum");
  const next=page.getByRole("button",{name:"2. 교육과정표",exact:true});
  await expect(page.getByRole("heading",{name:"과목 및 시수 편성"})).toBeVisible();
  await expect(page.locator(".c5-stage-footer")).toHaveCount(0);
  const table = page.getByRole("region", { name: "교육과정 통합 시수 편성표" });
  await expect(table.getByRole("cell", { name: /주당 시수$/ })).toHaveCount(0);
  await expect(page.getByRole("button",{name:"현대화 엑셀",exact:true})).toHaveCount(0);
  await expect(table.locator(".dt-grid")).toHaveCount(1);
  await expect(page.locator("#cv2-catalog-panel")).toHaveCount(0);
  await pasteRows(page,"교과\t국어\t국어\n교과\t수학\t수학\n교과\t선택\t학교 텃밭 연구");
  await expect(next).toBeEnabled();
  await expect(page.getByRole("group",{name:"학년별 편성 보기"})).toBeVisible();
  await expect(page.getByRole("button",{name:"현대화 엑셀",exact:true})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"확정·공개",exact:true})).toHaveCount(0);
  const korean=page.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true});
  await expect(page.getByRole("cell",{name:"영어 1학년 1학기 주당 시수",exact:true})).toHaveCount(0);
  await enterHours(korean,"4","Tab");
  const custom=page.getByRole("cell",{name:"학교 텃밭 연구 1학년 1학기 주당 시수",exact:true});
  await enterHours(custom,"2","Tab");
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
  await expect(korean.locator(".dt-display-value")).toHaveText("4");
  await expect(custom.locator(".dt-display-value")).toHaveText("2");
  await expect(page.getByRole("cell", { name: "수학 1학년 1학기 주당 시수", exact: true })).toBeVisible();
  const mathRow = page.locator(".curriculum-sheet tbody tr").filter({ hasText: "수학" }).first();
  await mathRow.locator("button[aria-label$='행 선택']").click({ button: "right" });
  await page.getByRole("button", { name: "행 삭제", exact: true }).click();
  const confirm = page.getByRole("alertdialog");
  if (await confirm.isVisible().catch(() => false)) {
    await confirm.locator('[data-slot="alert-dialog-action"]').click();
  }
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await expect(korean.locator(".dt-display-value")).toHaveText("4");
  await expect(custom.locator(".dt-display-value")).toHaveText("2");
  await expect(page.getByRole("cell", { name: "수학 1학년 1학기 주당 시수", exact: true })).toHaveCount(0);
});

test("cohort selection is isolated and unselected new plans cannot skip to review",async({page})=>{
  await page.goto("/recovery-preview/curriculum");
  await pasteRows(page,"교과\t국어\t국어");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.getByRole("button",{name:"입학년도 대상 변경",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"입학년도 대상 선택"});
  await picker.getByRole("button",{name:/새 입학년도/}).click();
  await picker.getByRole("spinbutton").fill("2028");
  await picker.getByRole("button",{name:/추가|선택|시작/}).last().click();
  await page.getByRole("button",{name:"편성 시작",exact:true}).click();
  await expect(page.getByRole("button", { name: "입학년도 대상 변경", exact: true })).toContainText("2028학년도 입학생");
  await expect(page.locator(".curriculum-sheet tbody tr[id]")).toHaveCount(0);
  await expect(page.locator(".c5-stage-footer")).toHaveCount(0);
  await expect(page.getByRole("cell", { name: /주당 시수$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "2. 교육과정표", exact: true }).click();
  await expect(page.getByText("먼저 편성할 과목을 한 개 이상 입력해 주세요", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "과목 및 시수 편성" })).toBeVisible();
  await pasteRows(page,"교과\t영어\t영어");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await expect(page.getByRole("cell", { name: "영어 1학년 1학기 주당 시수", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "국어 1학년 1학기 주당 시수", exact: true })).toHaveCount(0);
  await page.getByRole("button",{name:"입학년도 대상 변경",exact:true}).click();
  await page.getByRole("dialog",{name:"입학년도 대상 선택"}).getByRole("button",{name:/2027학년도 입학생/}).click();
  await expect(page.getByRole("cell", { name: "국어 1학년 1학기 주당 시수", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "영어 1학년 1학기 주당 시수", exact: true })).toHaveCount(0);
});

test.describe("narrow subject editor", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("touch and cancel a subject without changing the catalogue", async ({ page }) => {
    await page.goto("/recovery-preview/curriculum");
    const sheet=page.locator(".curriculum-sheet");
    await sheet.getByRole("button",{name:"행 추가",exact:true}).tap();
    const cell=sheet.locator("td[data-column-id=subject]").last();
    await cell.tap();
    const input=cell.getByRole("textbox");
    await input.fill("미저장 탐구");
    await input.press("Escape");
    await expect(cell).toHaveText("");
    await expect(sheet.getByRole("button",{name:/입력 행 반영/})).toHaveCount(0);
    await cell.tap();
    await expect(page.getByRole("listbox")).toBeVisible();
    await expect(page.getByRole("listbox").getByText("미저장 탐구")).toHaveCount(0);
  });
});
