import {workbookCanvas,workbookCell,workbookAction} from "./workbook-helpers";
import {expect,test,type Page} from "@playwright/test";

async function lesson(page:Page) {
  await page.goto("/recovery-preview/editor-verification");
  const grid=page.locator(".dt-grid");
  const cell=(i:number,j:number)=>grid.locator('td[data-dt-row="'+i+'"][data-dt-column="'+j+'"]');
  await cell(0,3).click();
  await page.keyboard.press("Control+Enter");
  await expect(cell(1,3)).toBeFocused();
  return cell;
}

test("Enter, Tab, direct replacement, line breaks, selection and edit cancellation",async({page})=>{
  const cell=await lesson(page);
  await page.keyboard.press("Shift+Enter");
  await expect(cell(0,3)).toBeFocused();
  await page.keyboard.type("first");
  await page.keyboard.press("Alt+Enter");
  await page.keyboard.type("second");
  await page.keyboard.press("Enter");
  await expect(cell(0,3)).toHaveText("first\nsecond");
  await expect(cell(1,3)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cell(1,4)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("replace");
  await expect(cell(0,3).getByRole("textbox")).toHaveValue("replace");
  await page.keyboard.press("Escape");
  await expect(cell(0,3)).toHaveText("first\nsecond");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Control+d");
  await expect(cell(1,3)).toHaveText("first\nsecond");
  await page.keyboard.press("Control+z");
  await expect(cell(1,3)).toHaveText("");
});

test("standard lookup by code and substring, multiple links, Escape, and one-step undo",async({page})=>{
  const cell=await lesson(page);
  const list=page.getByRole("listbox");
  await cell(0,4).click();
  await expect(list).toHaveCount(0);
  await page.keyboard.type("9");
  await page.keyboard.insertText("국02-01");
  await expect(list.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(cell(1,4)).toBeFocused();
  await expect(cell(0,4)).toContainText("맥락에 비추어");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.press("Alt+ArrowDown");
  const query=cell(0,4).getByRole("textbox");
  await query.fill("효과를 근거");
  await expect(list.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(list.getByRole("option",{selected:true})).toHaveCount(2);
  await page.keyboard.press("Tab");
  await expect(cell(0,5)).toBeFocused();
  await expect(cell(0,4).locator(".dt-pill")).toHaveCount(2);
  await cell(0,4).getByRole("button").click();
  await list.getByRole("option").first().click();
  await page.keyboard.press("Escape");
  await expect(cell(0,4).locator(".dt-pill")).toHaveCount(2);
  await page.keyboard.press("Control+z");
  await expect(cell(0,4).locator(".dt-pill")).toHaveCount(1);
});

test("period typing never resizes the column and rejects invalid dates",async({page})=>{
  const cell=await lesson(page);
  const period=cell(0,2);
  const width=(await period.boundingBox())!.width;
  await period.dblclick();
  await period.getByRole("textbox").fill("2027.2.30");
  await page.keyboard.press("Enter");
  await expect(page.locator(".dt-flyout [role=alert]")).toBeVisible();
  expect((await period.boundingBox())!.width).toBe(width);
  await period.getByRole("textbox").fill("12/27~1/2");
  await page.keyboard.press("Enter");
  await expect(cell(1,2)).toBeFocused();
  await expect(period).toHaveAttribute("title","2027-12-27 ~ 2028-01-02");
});

test("row context menu preserves drag selection, column keyboard selection and fill handle",async({page})=>{
  const cell=await lesson(page);
  await cell(0,3).click();
  await page.keyboard.type("A");
  await page.keyboard.press("Shift+Enter");
  await cell(0,3).locator(".dt-fill-handle").dragTo(cell(1,3));
  await expect(cell(1,3)).toHaveText("A");
  await page.keyboard.press("Control+Space");
  await expect(page.locator(".dt-axis-row [aria-pressed=true]")).toHaveCount(1);
  await page.getByRole("button",{name:"1행 선택"}).dragTo(page.getByRole("button",{name:"2행 선택"}));
  await page.getByRole("button",{name:"1행 선택"}).click({button:"right"});
  await expect(page.locator(".dt-row-select[aria-pressed=true]")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator(".dt-cell--range")).toHaveCount(20);
});

for(const width of [320,375,390,430,768,1440])test("picker stays inside the viewport at "+width,async({page})=>{
  await page.setViewportSize({width,height:840});
  await page.goto("/recovery-preview/editor-verification");
  await page.evaluate(()=>{
    document.documentElement.dataset.textSize="large";
    document.documentElement.dataset.theme="dark";
  });
  const cell=page.locator('td[data-dt-kind="standards"]').first();
  await cell.getByRole("button").click();
  const menu=page.locator(".dt-flyout");
  await expect(menu).toBeVisible();
  const box=(await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x+box.width).toBeLessThanOrEqual(width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  await menu.getByRole("option").first().click();
  await page.keyboard.press("Enter");
  await expect(cell.locator(".dt-pill")).toHaveCount(1);
  await page.emulateMedia({media:"print"});
  await expect(cell.locator(".dt-picker-trigger")).toBeHidden();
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
  const cell=await lesson(page);
  const target=cell(0,4);
  await target.click();
  await target.evaluate(el=>el.dispatchEvent(new KeyboardEvent("keydown",{key:"Process",keyCode:229,bubbles:true})));
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition",{text:"표현",selectionStart:2,selectionEnd:2});
  await target.getByRole("textbox").evaluate(el=>el.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",isComposing:true,bubbles:true})));
  await cdp.send("Input.insertText",{text:"표현"});
  await expect(target.getByRole("textbox")).toHaveValue("표현");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(target).toContainText("표현 효과를");
  await expect(cell(1,4)).toBeFocused();
});

test("a personal dropdown can accept typing, multiple values and new options after entry",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
  await page.evaluate(()=>{
    const key="eduplan-editor-verification-v1";
    const saved=JSON.parse(localStorage.getItem(key)!);
    saved.payload.source=null;
    localStorage.setItem(key,JSON.stringify(saved));
  });
  await page.reload();
  await page.getByRole("button",{name:"열 추가",exact:true}).click();
  const heading=page.getByLabel("열 이름 수정");
  await heading.fill("진행 상태");
  await heading.press("Enter");
  const header=page.getByRole("button",{name:"진행 상태",exact:true});
  await header.click({button:"right"});
  await page.getByRole("button",{name:/열 유형 수정/}).click();
  await page.getByRole("button",{name:"드롭다운",exact:true}).click();
  const panel=page.getByRole("complementary",{name:"데이터·출력 설정"});
  const choices=panel.getByLabel(/선택지/);
  await expect(panel.getByLabel("목록 외 입력 허용")).toBeChecked();
  await panel.getByLabel("복수 선택").check();
  await choices.fill("계획\n진행");
  await panel.getByRole("button",{name:"선택지 적용"}).click();
  await panel.getByRole("button",{name:"데이터 설정 닫기"}).click();
  const cell=page.locator('td[data-dt-row="0"][data-dt-kind="select"]').last();
  await cell.getByRole("button").click();
  await page.getByRole("option",{name:"계획",exact:true}).click();
  const input=cell.getByRole("textbox");
  await input.fill("검토 중");
  await input.press("Enter");
  await expect(page.locator('td[data-dt-row="1"][data-dt-kind="select"]').last()).toBeFocused();
  await expect(cell.locator(".dt-pill")).toHaveText(["계획","검토 중"]);
  await header.click({button:"right"});
  await page.getByRole("button",{name:"데이터·출력 설정"}).click();
  await choices.fill("계획\n진행\n검토 중\n완료");
  await panel.getByRole("button",{name:"선택지 적용"}).click();
  await panel.getByLabel("목록 외 입력 허용").uncheck();
  await panel.getByRole("button",{name:"데이터 설정 닫기"}).click();
  await cell.getByRole("button").click();
  await expect(page.getByRole("listbox").getByRole("option",{selected:true})).toHaveCount(2);
  await page.getByRole("option",{name:"완료",exact:true}).click();
  await page.keyboard.press("Enter");
  await expect(cell.locator(".dt-pill")).toHaveText(["계획","검토 중","완료"]);
});

async function sample(page:Page){
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  const cell=await lesson(page);
  const paste=async(text:string)=>{
    await page.evaluate(v=>navigator.clipboard.writeText(v),text);
    await page.keyboard.press("Control+v");
  };
  await cell(0,3).click();
  await paste("A\nB\nC\nD");
  await expect(cell(3,3)).toHaveText("D");
  const titles=page.locator('td[data-dt-column="3"]');
  return {cell,titles,paste};
}

test("a selected block moves with its rows by shortcut, menu and grip",async({page})=>{
  const {cell,titles}=await sample(page);
  await cell(0,3).click();
  await page.keyboard.press("Shift+Space");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(titles).toHaveText(["C","A","B","D"]);
  await page.getByRole("button",{name:"2행 선택",exact:true}).click({button:"right"});
  await page.getByRole("button",{name:"위로 이동",exact:true}).click();
  await expect(titles).toHaveText(["A","B","C","D"]);
  await page.locator(".dt-row-grip").first().dragTo(cell(3,3),{targetPosition:{x:12,y:5}});
  await expect(titles).toHaveText(["C","A","B","D"]);
  await page.keyboard.press("Control+z");
  await expect(titles).toHaveText(["A","B","C","D"]);
});

test("paste tiles, cut can be canceled, rejected or undone as one move",async({page})=>{
  const {cell,titles,paste}=await sample(page);
  await paste("가\n나");
  await expect(titles).toHaveText(["가","나","가","나"]);
  await page.keyboard.press("Control+z");
  await cell(0,3).click();
  await page.keyboard.press("Control+x");
  await expect(cell(0,3)).toHaveAttribute("data-dt-cut","true");
  await page.keyboard.press("Escape");
  await expect(cell(0,3)).not.toHaveAttribute("data-dt-cut","true");
  await page.keyboard.press("Control+x");
  await cell(0,0).click();
  await page.keyboard.press("Control+v");
  await expect(page.locator(".dt-editor [role=alert]")).toContainText("숫자");
  await expect(titles).toHaveText(["A","B","C","D"]);
  await cell(1,3).click();
  await page.keyboard.press("Control+v");
  await expect(titles).toHaveText(["","A","C","D"]);
  await page.keyboard.press("Control+z");
  await expect(titles).toHaveText(["A","B","C","D"]);
});

test("filling only after typing and undo when the first character is unchanged",async({page})=>{
  const {cell,titles}=await sample(page);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+Enter");
  await expect(titles).toHaveText(["A","B","C","D"]);
  await cell(0,3).click();
  await page.keyboard.type("AB");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+z");
  await expect(titles).toHaveText(["A","B","C","D"]);
  await cell(0,3).dragTo(cell(2,3));
  await page.keyboard.type("abc");
  await page.keyboard.press("Control+Enter");
  await expect(titles).toHaveText(["abc","abc","abc","D"]);
  await page.keyboard.press("Control+z");
  await expect(titles).toHaveText(["A","B","C","D"]);
  await cell(0,3).click();
  await cell(2,3).click({modifiers:["Control"]});
  await cell(0,3).click({button:"right"});
  await page.getByRole("button",{name:"선택 데이터 지우기"}).click();
  await expect(titles).toHaveText(["","B","","D"]);
});

test("an exact standard code links on blur, browsing and clearing a search keep existing picks",async({page})=>{
  const cell=await lesson(page);
  const t=cell(0,4);
  const input=t.getByRole("textbox");
  await t.getByRole("button").click();
  await input.fill("9국02-01");
  await cell(0,3).click();
  await expect(t.locator(".dt-pill")).toHaveCount(1);
  await t.getByRole("button").click();
  await input.fill("표현");
  await input.press("ArrowDown");
  await cell(0,3).click();
  await expect(t.locator(".dt-pill")).toHaveCount(1);
  await t.getByRole("button").click();
  await input.fill("표");
  await input.press("Backspace");
  await input.press("Backspace");
  await input.press("Enter");
  await expect(t.locator(".dt-pill")).toHaveCount(1);
});
