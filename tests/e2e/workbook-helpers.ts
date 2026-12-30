import {expect,type Page} from "@playwright/test";

export const workbookCanvas=(page:Page)=>page.locator('canvas[id^="univer-sheet-main-canvas"]').first();
export async function workbookAction(page:Page,label:string){
  const stage=page.locator(".curriculum-excel-stage");
  await expect(workbookCanvas(page)).toBeVisible();
  await stage.getByRole("tab",{name:"업무",exact:true}).click();
  await stage.getByRole("button",{name:label,exact:true}).click();
}
export async function workbookCell(page:Page,column:string|number,row=1){
  await workbookAction(page,"셀 이동");
  const dialog=page.getByRole("dialog",{name:"셀 이동"});
  await dialog.getByLabel("자료 행 번호").fill(String(row));
  const options=dialog.getByLabel("이동할 열");
  if(typeof column==="number")await options.selectOption(String(column));
  else await options.selectOption({label:column});
  const selectedLabel=await options.evaluate((el)=>{
    const select=el as HTMLSelectElement;
    return select.selectedOptions[0]?.textContent?.trim()??"";
  });
  await dialog.getByRole("button",{name:"이동",exact:true}).click();
  await expect(dialog).toBeHidden();
  if(selectedLabel)await expect(page.getByLabel("선택한 셀 내용")).toContainText(selectedLabel);
  await page.evaluate(()=>new Promise<void>((resolve)=>{
    const fallback=setTimeout(resolve,150);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(fallback);resolve();}));
  }));
}
export async function workbookPaste(page:Page,text:string){
  const canvas=workbookCanvas(page);
  await expect(canvas).toBeVisible();
  await canvas.evaluate((el,value)=>{
    const data=new DataTransfer();
    data.setData("text/plain",value);
    el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}));
  },text);
}
