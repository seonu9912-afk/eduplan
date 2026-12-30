import { expect,test,type Page } from "@playwright/test";
import { workbookAction,workbookCell,workbookCanvas } from "./workbook-helpers";
import type { DynamicTable } from "../../src/lib/dynamic-table";

const saved=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem("eduplan-editor-verification-v1")!).payload.table as DynamicTable);
async function save(page:Page,version:number){
 await page.getByRole("button",{name:"저장",exact:true}).click();
 await expect(page.getByText("저장 v"+version,{exact:false})).toBeVisible();
 return saved(page);
}
async function personalize(page:Page){
 const table=await save(page,1);
 await page.evaluate(()=>{
   const key="eduplan-editor-verification-v1";
   const state=JSON.parse(localStorage.getItem(key)!);
   state.payload.source=null;
   localStorage.setItem(key,JSON.stringify(state));
 });
 await page.reload();
 await expect(workbookCanvas(page)).toBeVisible();
 return table;
}
test("grouped headers span two rows and can be reassigned in a personal table",async({page})=>{
 await page.goto("/recovery-preview/editor-verification");
 const address=page.getByLabel("선택 범위",{exact:true});
 await expect(address).toHaveText("A3");
 await page.getByRole("tab",{name:"업무",exact:true}).click();
 await expect(page.getByRole("button",{name:"상위 헤더",exact:true})).toHaveCount(0);
 const source=await personalize(page);
 const groups=(table:DynamicTable)=>table.columns.map(c=>c.options.appearance?.group).filter(Boolean);
 expect(groups(source)).toEqual(Array(4).fill("수업-평가 계획"));
 const start=source.columns.findIndex(c=>c.options.appearance?.group);
 async function group(label:string){
   await workbookAction(page,"상위 헤더");
   const dialog=page.getByRole("dialog",{name:"상위 헤더"});
   await dialog.getByLabel("시작 열").selectOption(String(start));
   await dialog.getByLabel("끝 열").selectOption(String(start+3));
   await dialog.getByLabel("상위 헤더 이름").fill(label);
   await dialog.getByRole("button",{name:"적용",exact:true}).click();
   await expect(dialog).toBeHidden();
   await expect(workbookCanvas(page)).toBeVisible();
 }
 await group("수업·평가 계획");
 await workbookCell(page,start);
 await expect(page.getByLabel("선택한 셀 내용")).toContainText("수업·평가 계획");
 expect(groups(await save(page,2))).toEqual(Array(4).fill("수업·평가 계획"));
 await group("");
 await expect(address).toHaveText("A2");
 const updated=await save(page,3);
 expect(groups(updated)).toEqual([]);
 expect(updated.rows).toEqual(source.rows);
});

for(const width of [390,1440]) test("teacher document navigation keeps editing tabs local at "+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/teaching");
 const steps=page.getByRole("navigation",{name:"교수학습·평가계획 작성 단계",exact:true});
 const navigation=page.getByRole("navigation",{name:"수업·평가 문서 전환",exact:true});
 await expect(steps).toHaveCount(0);
 await expect(navigation).toHaveCount(0);
 await page.locator(".teaching-course-card").first().click();
 await expect(steps).toHaveCount(0);
 await expect(navigation.getByRole("button")).toHaveText(["연간 평가계획","교수학습계획","평가계획"]);
 const bar=page.locator(".course-detail-bar");
 await expect(bar).toBeVisible();
 for(const label of ["연간 평가계획","평가계획","교수학습계획"]){
   const control=navigation.getByRole("button",{name:label,exact:true});
   await expect(control).toBeEnabled();
   await control.click({timeout:20000});
   await expect(control).toHaveAttribute("aria-current","page");
   await expect(bar.getByRole("button",{name:"저장",exact:true})).toBeVisible();
   await expect(bar.getByRole("button",{name:"인쇄·출력",exact:true})).toBeVisible();
   await expect(bar.getByRole("button",{name:"문서 더보기"})).toBeVisible();
   if(label==="평가계획"){
     await expect(page.locator(".assessment-doc-paper")).toBeVisible();
   }else if(label==="연간 평가계획"){
     await expect(page.locator(".annual-assessment-plan")).toBeVisible();
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
 const more=bar.getByRole("button",{name:"문서 더보기"});
 const formatAction=page.getByRole("button",{name:"양식 관리 및 기본 정보"});
 await more.press("Enter");
 await expect(formatAction).toBeVisible();
 await formatAction.press("Escape");
 await expect(more).toBeFocused();
 await expect(more).toHaveAttribute("aria-expanded","false");
 await more.click();
 await bar.locator(".course-detail-title").click();
 await expect(formatAction).toBeHidden();
 await more.click();
 await page.getByRole("button",{name:/^제출 및 점검/}).click();
 await expect(page.getByRole("dialog",{name:"제출 및 점검"})).toBeVisible();
 await page.keyboard.press("Escape");
 await bar.locator(".course-detail-back").click();
 await expect(page.locator(".teaching-course-card").first()).toBeVisible();
 await expect(steps).toHaveCount(0);
 await expect(navigation).toHaveCount(0);
 await expect(bar).toHaveCount(0);
});

test("spreadsheet selection, column permissions and on-demand standards",async({page})=>{
 await page.goto("/recovery-preview/editor-verification");
 const canvas=workbookCanvas(page);
 await expect(canvas).toBeVisible();
 await canvas.press("Shift+ArrowRight");
 await expect(page.getByLabel("선택 범위",{exact:true})).toHaveText("A3:B3");
 await page.getByRole("tab",{name:"업무",exact:true}).click();
 await expect(page.getByRole("button",{name:"열 설정",exact:true})).toHaveCount(0);
 await workbookCell(page,"성취기준");
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await workbookAction(page,"셀 상세");
 await page.getByRole("button",{name:"성취기준 선택",exact:true}).click();
 const picker=page.getByRole("dialog",{name:"성취기준 선택",exact:true});
 await expect(picker.getByLabel("성취기준 검색")).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(picker).toHaveCount(0);
 await page.keyboard.press("Escape");
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await personalize(page);
 await workbookAction(page,"열 설정");
 const dialog=page.getByRole("dialog",{name:"열 설정"});
 await dialog.getByLabel("열 이름").fill("월별");
 await dialog.getByRole("button",{name:"적용",exact:true}).click();
 await expect(page.getByLabel("선택한 셀 내용")).toContainText("월별");
 const table=await save(page,2);
 expect(table.columns[0].name).toBe("월별");
});
