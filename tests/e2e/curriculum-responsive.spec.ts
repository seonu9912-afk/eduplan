import {test,expect,type Page} from "@playwright/test";
import {curriculumPreviewContext,readCurriculumPreview,type PreviewSaved} from "../../src/app/recovery-preview/curriculum-fixture";
import {getCell,semesterScenarios,weekRule,withScenarioHours} from "../../src/lib/curriculum-design";
import {workbookCanvas} from "./workbook-helpers";

const context=curriculumPreviewContext("중학교");
const korean=context.subjects.find(s=>s.name==="국어")!.id;
const key="eduplan-curriculum-rehearsal-v1:중학교";
const saved=(page:Page)=>page.evaluate(k=>(JSON.parse(localStorage.getItem(k)!) as PreviewSaved).document,key);
const address=(page:Page)=>page.getByLabel("선택 범위",{exact:true});
async function openSheet(page:Page){
  const seed=readCurriculumPreview(context,null);
  seed.document=withScenarioHours(seed.document,korean,1,1,"weekly",3);
  await page.addInitScript(({key,seed})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));
  },{key,seed});
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  await page.goto("/recovery-preview/curriculum");
  await expect(workbookCanvas(page)).toBeVisible();
}
async function action(page:Page,name:string){
  const bar=page.locator(".curriculum-excel-host");
  await bar.getByRole("tab",{name:"교육과정",exact:true}).click();
  await bar.getByRole("button",{name,exact:true}).click();
}
async function freeSemester(page:Page,grade:number,semester:number){
  await action(page,"자유학기 설정");
  const panel=page.getByRole("dialog",{name:"자유학기 운영 학기"});
  await panel.getByLabel("자유학기 학년").fill(String(grade));
  await panel.getByLabel("자유학기 학기").fill(String(semester));
  await panel.getByRole("button",{name:"적용",exact:true}).click();
  await expect(panel).toBeHidden();
  await expect.poll(async()=>(await saved(page)).freeSemesters).toEqual([grade+":"+semester]);
}
async function scenario(page:Page,grade:number,semester:number){
  const doc=await saved(page);
  return semesterScenarios(doc,getCell(doc,korean,grade,semester)!);
}
async function paste(page:Page,text:string){
  await page.evaluate(t=>navigator.clipboard.writeText(t),text);
  await page.keyboard.press("Control+v");
}

for(const width of [1024,1440]){
 test(`curriculum stage controls at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/curriculum");
  const stages=page.getByRole("navigation",{name:"교육과정 편성 단계"});
  await expect(stages).toBeVisible();
  const geometry=await stages.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1);
  const selector=page.getByRole("button",{name:"입학년도 대상 변경",exact:true});
  await expect(selector).toBeVisible();
  const g=await selector.evaluate(el=>({right:el.getBoundingClientRect().right,viewport:document.documentElement.clientWidth}));
  expect(g.right).toBeLessThanOrEqual(g.viewport+1);
 });
}

test("free semester settings move scenario columns to the chosen grade and survive reload",async({page})=>{
  await page.setViewportSize({width:1600,height:900});
  await openSheet(page);
  await freeSemester(page,2,2);
  const canvas=workbookCanvas(page);
  await canvas.click({position:{x:1110,y:94}});
  await expect(address(page)).toHaveText("J3");
  for(let i=0;i<6;i++)await page.keyboard.press("ArrowRight");
  await expect(address(page)).toHaveText("P3");
  await paste(page,"3");
  await expect.poll(async()=>(await scenario(page,2,2)).normal).toBe(48);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(address(page)).toHaveText("R3");
  await paste(page,"-16");
  await expect.poll(async()=>(await scenario(page,2,2)).adjusted).toBe(32);
  await page.reload();
  await expect(canvas).toBeVisible();
  expect((await saved(page)).freeSemesters).toEqual(["2:2"]);
  expect(await scenario(page,2,2)).toMatchObject({normalWeekly:3,adjusted:32,adjustment:-16});
  expect((await scenario(page,1,1)).adjustment).toBe(0);
});

test("keyboard moves between ordinary, free semester and creative rows and Escape cancels edits",async({page})=>{
  await page.setViewportSize({width:1600,height:900});
  await openSheet(page);
  const canvas=workbookCanvas(page);
  await canvas.click({position:{x:51,y:94}});
  await paste(page,"교과\t국어\t국어\n교과\t수학\t수학\n창의적 체험활동\t동아리활동\t동아리활동");
  await expect.poll(async()=>Object.values((await saved(page)).subjectMeta??{}).some(m=>m.name==="동아리활동")).toBe(true);
  await freeSemester(page,1,1);
  await canvas.click({position:{x:1110,y:94}});
  await expect(address(page)).toHaveText("J3");
  const move=async(key:string,cell:string)=>{
    await page.keyboard.press(key);
    await expect(address(page)).toHaveText(cell);
  };
  await move("ArrowRight","K3");
  await move("ArrowRight","L3");
  await paste(page,"-16");
  await expect.poll(async()=>(await scenario(page,1,1)).adjustedWeekly).toBe(2);
  await move("ArrowRight","M3");
  await move("ArrowLeft","L3");
  await page.keyboard.press("F2");
  await page.keyboard.press("Control+a");
  await page.keyboard.type("-8");
  await page.keyboard.press("Escape");
  await move("ArrowDown","L4");
  await move("ArrowDown","L5");
  await move("ArrowUp","L4");
  expect((await scenario(page,1,1)).adjustment).toBe(-16);
});

test("worksheet weeks are direct inputs with independent term calculations",async({page})=>{
  await openSheet(page);
  await action(page,"편성 설정");
  const grid=page.getByRole("dialog",{name:"편성 설정"});
  const one=grid.getByRole("textbox",{name:"1학년 1학기 편성 주수",exact:true});
  const edit=grid.getByRole("button",{name:"1학년 1학기 편성 주수 수정",exact:true});
  const two=grid.getByRole("button",{name:"1학년 2학기 편성 주수 수정",exact:true});
  const second=await two.innerText();
  await edit.click();await one.fill("19");await one.press("Enter");
  await expect(edit).toHaveText("19주");
  await expect(two).toHaveText(second);
  await expect.poll(async()=>(await scenario(page,1,1)).normal).toBe(57);
  await edit.click();await one.fill("0");await one.press("Enter");
  await expect(edit).toHaveText("19주");
  await page.reload();
  await expect(workbookCanvas(page)).toBeVisible();
  expect(weekRule(await saved(page),1,1).count).toBe(19);
  expect((await scenario(page,1,1)).normal).toBe(57);
});

for(const width of [390,1440])test("the sheet scrolls independently at "+width,async({page})=>{
  await page.setViewportSize({width,height:800});
  await openSheet(page);
  const canvas=workbookCanvas(page);
  await canvas.click({position:{x:51,y:94}});
  await expect(address(page)).toHaveText("A3");
  const before=await canvas.boundingBox();
  for(let i=0;i<16;i++)await page.keyboard.press("ArrowRight");
  await expect(address(page)).toHaveText("Q3");
  expect((await canvas.boundingBox())!.x).toBe(before!.x);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  await page.keyboard.press("Control+Home");
  await expect(address(page)).toHaveText("A3");
});

test("page scrolling keeps the read-only curriculum header visible",async({page})=>{
  await page.setViewportSize({width:1440,height:500});
  await openSheet(page);
  await page.getByRole("button",{name:"2. 교육과정표",exact:true}).click();
  const grid=page.getByRole("region",{name:"교육과정 통합 시수 편성표"});
  const table=grid.locator("table");
  await expect(table).toHaveAttribute("data-page-sticky-header","");
  // Target the real scroll host directly; scrollIntoView can stop at the
  // document's lower limit or asynchronously scroll a different ancestor.
  await grid.evaluate(el=>{
    const table=el.querySelector("table")!;
    let host:Element=document.scrollingElement!;
    for(let p=el.parentElement;p&&p!==document.body&&p!==document.documentElement;p=p.parentElement){
      if(/^(auto|scroll)$/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+1){host=p;break;}
    }
    const root=host===document.scrollingElement;
    const top=root?0:host.getBoundingClientRect().top+host.clientTop;
    const desired=host.scrollTop+table.getBoundingClientRect().top-top+40;
    const spare=desired-(host.scrollHeight-host.clientHeight);
    // A short fixture can run out of page below the table. Add only the
    // missing room to exercise the page scroll rather than a nested scroller.
    if(spare>0){
      const spacer=document.createElement("div");
      spacer.style.cssText="height:"+Math.ceil(spare+80)+"px;flex:none;pointer-events:none";
      (root?document.body:host).append(spacer);
    }
    host.scrollTo({top:desired,behavior:"instant"});
  });
  await expect.poll(()=>table.evaluate(el=>parseFloat(el.style.getPropertyValue("--cv3-page-header-offset"))||0)).toBeGreaterThan(0);
  const position=await table.evaluate(el=>({table:el.getBoundingClientRect().top,header:el.querySelector("thead")!.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,headerBottom:el.querySelector("thead")!.getBoundingClientRect().bottom}));
  expect(position.header).toBeGreaterThan(position.table);
  expect(position.headerBottom).toBeLessThanOrEqual(position.bottom+1);
  expect(await grid.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2);
});
