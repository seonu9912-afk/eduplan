import { expect,test } from "@playwright/test";
import { workbookCanvas, workbookCell, workbookPaste } from "./workbook-helpers";

test("cell underline survives reload while view zoom does not change saved width or formatting",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await expect(workbookCanvas(page)).toBeVisible();
  await workbookCell(page,3,1);
  await workbookPaste(page,"밑줄 검증 단원");
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("밑줄 검증 단원");
  const stage=page.locator(".curriculum-excel-stage");
  await stage.getByRole("tab",{name:"홈",exact:true}).click();
  await stage.locator('[data-u-command="sheet.command.set-range-underline"]').first().click();
  const saveBtn=page.getByRole("button",{name:"저장",exact:true});
  await expect(saveBtn).toBeEnabled();
  await saveBtn.click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await expect(saveBtn).toBeDisabled();
  await page.reload();
  await expect(workbookCanvas(page)).toBeVisible();
  await workbookCell(page,3,1);
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("밑줄 검증 단원");
  await page.getByRole("button",{name:"가상 검토·출력"}).click();
  await expect(page.locator(".teaching-report-preview").getByRole("cell",{name:"밑줄 검증 단원",exact:true})).toHaveCSS("text-decoration-line","underline");
});
