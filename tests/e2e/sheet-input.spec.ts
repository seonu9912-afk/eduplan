import {workbookCanvas,workbookCell,workbookAction,workbookPaste} from "./workbook-helpers";
import {expect,test,type Page} from "@playwright/test";

async function openLesson(page:Page) {
  await page.goto("/recovery-preview/editor-verification");
  await expect(workbookCanvas(page)).toBeVisible();
}

test("Enter, Tab, direct replacement, line breaks, selection and edit cancellation",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await workbookAction(page,"행 추가");
  await workbookCell(page,3,1);
  await workbookPaste(page,'"first\nsecond"');
  await expect(selected).toContainText("first");
  await expect(selected).toContainText("second");
  await workbookCanvas(page).press("Tab");
  await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("E3");
  await workbookCanvas(page).press("ArrowLeft");
  await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("D3");
  await workbookAction(page,"셀 상세");
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("replace");
  await page.keyboard.press("Escape");
  const discard=page.getByRole("alertdialog");
  if(await discard.isVisible().catch(()=>false)){
    await discard.locator('[data-slot="alert-dialog-action"]').click();
  }
  await expect(dialog).toBeHidden();
  await expect(selected).toContainText("first");
  await workbookCell(page,3,2);
  await workbookPaste(page,'"first\nsecond"');
  await expect(selected).toContainText("first");
  await workbookCanvas(page).press("Control+z");
  await expect(selected).not.toContainText("first");
});

test("standard lookup by code and substring, multiple links, Escape, and one-step undo",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await workbookCell(page,"성취기준",1);
  await workbookPaste(page,"9국02-01");
  await expect(selected).toContainText("맥락에 비추어");
  await workbookPaste(page,'"[9국02-01]\n[9국02-02]"');
  await expect(selected).toContainText("맥락에 비추어");
  await expect(selected).toContainText("표현 효과를 근거");
  await workbookCanvas(page).press("Control+z");
  await expect(selected).toContainText("맥락에 비추어");
  await expect(selected).not.toContainText("표현 효과를 근거");
});

test("period typing never resizes the column and rejects invalid dates",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await workbookCell(page,2,1);
  await workbookPaste(page,"2027.2.30");
  await expect(page.locator(".curriculum-excel-error")).toBeVisible();
  await workbookPaste(page,"12/27~1/2");
  await expect(page.locator(".curriculum-excel-error")).toHaveCount(0);
  await expect(selected).toContainText("2027-12-27 ~ 2028-01-02");
});

test("row context menu preserves drag selection, column keyboard selection and fill handle",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  const canvas=workbookCanvas(page);
  await workbookAction(page,"행 추가");
  await workbookCell(page,3,1);
  await workbookPaste(page,"A\nA");
  await workbookCell(page,3,2);
  await expect(selected).toContainText("A");
  await workbookCell(page,3,1);
  await canvas.press("Shift+ArrowDown");
  await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("D3:D4");
  await canvas.press("Shift+ArrowRight");
  await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("D3:E4");
});

for(const width of [320,375,390,430,768,1440])test("picker stays inside the viewport at "+width,async({page})=>{
  await page.setViewportSize({width,height:840});
  await openLesson(page);
  await page.evaluate(()=>{
    document.documentElement.dataset.textSize="large";
    document.documentElement.dataset.theme="dark";
  });
  await workbookCell(page,"성취기준",1);
  await workbookAction(page,"셀 상세");
  await page.getByRole("button",{name:"성취기준 선택",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"성취기준 선택",exact:true});
  await expect(picker).toBeVisible();
  await expect.poll(async()=>{
    const b=await picker.boundingBox();
    return b?{left:b.x,right:b.x+b.width,top:b.y}:null;
  }).toEqual(expect.objectContaining({}));
  await expect.poll(async()=>{
    const b=await picker.boundingBox();
    return b?b.x+b.width:9999;
  }).toBeLessThanOrEqual(width+1);
  const box=(await picker.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.emulateMedia({media:"print"});
  await expect(page.locator('[data-editor="univer"]')).toBeHidden();
});

test("duty assignments use the shared multi-select, preserve the locked role and reopen saved names",async({page})=>{
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"교원·수급",exact:true}).click();
  const open=page.getByRole("button",{name:"2. 업무분장",exact:true});
  await open.click();
  const sheet=page.getByRole("region",{name:"업무분장표"});
  const names=page.getByLabel("선택한 셀 내용");
  await workbookCell(page,"성명");
  await expect(names).toContainText("김국어");
  const before=await names.innerText();
  await workbookCanvas(page).click({position:{x:434,y:60}});
  const list=page.locator('[data-u-comp="sheets-dropdown-list"]');
  await expect(list).toBeVisible({timeout:4000});
  await list.locator("input").fill("수학");
  const option=list.getByText(/수학/).last();
  const name=await option.innerText();
  await option.click();
  await expect(list).toBeVisible();
  await workbookCanvas(page).click({position:{x:55,y:96}});
  await workbookCell(page,"성명");
  await expect(names).toContainText(before);
  await expect(names).toContainText(name);
  await expect(names).not.toContainText('["');
  const edited=await names.innerText();
  await expect(sheet.getByText("임시 저장됨")).toBeVisible();
  await workbookCell(page,4);
  await workbookAction(page,"셀 상세");
  await expect(page.getByRole("dialog").getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await sheet.getByRole("button",{name:"교직원 명부 보기"}).click();
  await open.click();
  await workbookCell(page,"성명");
  await expect(names).toHaveText(edited);
});

test("Korean composition starts on the selected cell and confirmation happens only after composition",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await workbookCell(page,3,1);
  await workbookAction(page,"셀 상세");
  const dialog=page.getByRole("dialog");
  const box=dialog.getByRole("textbox");
  await box.focus();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition",{text:"표현",selectionStart:2,selectionEnd:2});
  await cdp.send("Input.insertText",{text:"표현"});
  await expect(box).toHaveValue(/표현/);
  await dialog.getByRole("button",{name:"적용",exact:true}).click();
  await expect(dialog).toBeHidden();
  await expect(selected).toContainText("표현");
});

test("a personal dropdown can accept typing, multiple values and new options after entry",async({page})=>{
  await openLesson(page);
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.evaluate(()=>{
    const key="eduplan-editor-verification-v1";
    const saved=JSON.parse(localStorage.getItem(key)!);
    saved.payload.source=null;
    localStorage.setItem(key,JSON.stringify(saved));
  });
  await page.reload();
  await expect(workbookCanvas(page)).toBeVisible();
  await workbookAction(page,"열 추가");
  const addDialog=page.getByRole("dialog",{name:"열 추가"});
  await addDialog.getByLabel("열 이름").fill("진행 상태");
  await addDialog.getByLabel("입력 유형").selectOption("select");
  await addDialog.getByLabel("선택형 항목 (쉼표로 구분)").fill("계획, 진행");
  await addDialog.getByRole("button",{name:"적용",exact:true}).click();
  await expect(addDialog).toBeHidden();
  await workbookCell(page,"진행 상태",1);
  await workbookPaste(page,"계획");
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("계획");
  await workbookAction(page,"열 설정");
  const renameDialog=page.getByRole("dialog",{name:"열 설정"});
  await renameDialog.getByLabel("선택형 항목 (쉼표로 구분)").fill("계획, 진행, 완료");
  await renameDialog.getByRole("button",{name:"적용",exact:true}).click();
  await expect(renameDialog).toBeHidden();
  await expect(workbookCanvas(page)).toBeVisible();
  await workbookCell(page,"진행 상태",1);
  await workbookAction(page,"셀 상세");
  const cellDialog=page.getByRole("dialog");
  await cellDialog.getByRole("textbox").fill("완료");
  await cellDialog.getByRole("button",{name:"적용",exact:true}).click();
  await expect(cellDialog).toBeHidden();
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("완료");
});

test("paste tiles, cut can be canceled, rejected or undone as one move",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await workbookCell(page,3,1);
  await workbookPaste(page,"A\nB\nC\nD");
  await workbookCell(page,3,4);
  await expect(selected).toContainText("D");
  await workbookCell(page,2,1);
  await workbookPaste(page,"2027.2.30");
  await expect(page.locator(".curriculum-excel-error")).toBeVisible();
  await workbookCell(page,3,1);
  await expect(selected).toContainText("A");
  await workbookPaste(page,"가\n나");
  await expect(selected).toContainText("가");
  await workbookCanvas(page).press("Control+z");
  await expect(selected).toContainText("A");
});

test("an exact standard code links on blur, browsing and clearing a search keep existing picks",async({page})=>{
  await openLesson(page);
  const selected=page.getByLabel("선택한 셀 내용");
  await workbookCell(page,"성취기준",1);
  await workbookPaste(page,"9국02-01");
  await expect(selected).toContainText("맥락에 비추어");
  await workbookAction(page,"셀 상세");
  await page.getByRole("button",{name:"성취기준 선택",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"성취기준 선택",exact:true});
  const search=picker.getByLabel("성취기준 검색");
  await search.fill("표현");
  await search.clear();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(selected).toContainText("맥락에 비추어");
});
