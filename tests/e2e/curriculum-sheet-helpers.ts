import { expect, type Locator, type Page } from "@playwright/test";

export async function enterHours(cell:Locator,value:string,key="Tab"){
  await cell.dblclick();
  const input=cell.getByRole("spinbutton");
  await input.fill(value);
  await input.press(key);
}

export async function pasteRows(page:Page,tsv:string){
  const sheet=page.locator(".curriculum-sheet");
  await sheet.getByRole("button",{name:"행 추가",exact:true}).click();
  const first=sheet.locator("tbody tr").last().locator("td").first();
  await first.focus();
  await first.evaluate((cell,text)=>{
    const clipboardData=new DataTransfer();
    clipboardData.setData("text/plain",text);
    cell.dispatchEvent(new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true}));
  },tsv);
  const apply=sheet.getByRole("button",{name:/입력 행 반영/});
  await expect(apply).toBeVisible();
  await apply.click();
  await expect(apply).toBeHidden();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
}

// Exercise the accessible HTML editor explicitly. The default canvas has a separate suite.
export async function useClassicEditor(page:Page){
  await page.addInitScript(()=>localStorage.setItem("eduplan:curriculum-editor","classic"));
}
