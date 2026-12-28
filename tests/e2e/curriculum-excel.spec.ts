import { expect, test, type Page } from "@playwright/test";
import { curriculumPreviewContext, readCurriculumPreview, type PreviewSaved } from "../../src/app/recovery-preview/curriculum-fixture";
import { withScenarioHours } from "../../src/lib/curriculum-design";

const key="eduplan-curriculum-rehearsal-v1:중학교";
const context=curriculumPreviewContext("중학교");
const korean=context.subjects.find(s=>s.name==="국어")!.id;
const path="/recovery-preview/curriculum";
const canvas=(page:Page)=>page.locator('canvas[id^="univer-sheet-main-canvas"]').first();
const address=(page:Page)=>page.locator(".curriculum-excel-tools output");
const tools=(page:Page,name:string)=>page.locator(".curriculum-excel-tools").getByRole("button",{name,exact:true});
const saved=(page:Page)=>page.evaluate(key=>(JSON.parse(localStorage.getItem(key)??"null") as PreviewSaved|null)?.document,key);
const weekly=async(page:Page)=>(await saved(page))?.cells.find(c=>c.subjectId===korean&&c.grade===1&&c.semester===1)?.weekly;

async function open(page:Page,seeded=true){
  await page.setViewportSize({width:1600,height:960});
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  if(seeded){
    const seed=readCurriculumPreview(context,null);
    seed.document=withScenarioHours(seed.document,korean,1,1,"weekly",3);
    await page.addInitScript(({key,seed})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(seed));
    },{key,seed});
  }
  await page.goto(path);
  await expect(canvas(page)).toBeVisible();
}

async function select(page:Page,x:number,cell:string){
  await canvas(page).click({position:{x,y:94}});
  await expect(address(page)).toHaveText(cell);
}
async function paste(page:Page,value:string){
  await page.evaluate(value=>navigator.clipboard.writeText(value),value);
  await page.keyboard.press("Control+v");
}

test("real keyboard editing, atomic paste and undo use one curriculum history",async({page})=>{
  await open(page);
  const toolbar=page.locator(".curriculum-excel-tools");
  const before=await toolbar.evaluate(el=>el.getBoundingClientRect().height);
  await select(page,1110,"J2");
  await expect(tools(page,"시수 조정")).toBeVisible();
  expect(await toolbar.evaluate(el=>el.getBoundingClientRect().height)).toBeLessThanOrEqual(before+4);
  await page.keyboard.press("4");
  await page.keyboard.press("Enter");
  await expect(address(page)).toHaveText("J3");
  await expect.poll(()=>weekly(page)).toBe(4);
  await select(page,1000,"I2");
  await paste(page,"80\t5\n32\t6");
  await expect(page.locator(".curriculum-excel-error")).toContainText("16주");
  await select(page,1000,"I2");
  await paste(page,"80\t5\n32\t2");
  await expect.poll(()=>weekly(page)).toBe(5);
  await page.keyboard.press("Control+z");
  await expect.poll(()=>weekly(page)).toBe(4);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await page.getByRole("button",{name:"기본 표",exact:true}).click();
  await expect(page.getByRole("cell",{name:"국어 1학년 1학기 최종 시수",exact:true}).locator(".dt-display-value")).toHaveText("64");
});

test("memo values stay with a subject on keyboard move, full-row sort and reload",async({page})=>{
  await open(page);
  await select(page,356,"C2");
  await tools(page,"열 추가").click();
  await expect.poll(async()=>(await saved(page))?.sheet?.layout?.extras.length).toBe(1);
  await select(page,543,"D2");
  await paste(page,"교과 협의");
  const memo=async()=>(await saved(page))?.sheet?.layout?.extras[0].cells[korean];
  await expect.poll(memo).toBe("교과 협의");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(address(page)).toHaveText("D3");
  const order=async()=>(await saved(page))?.sheet?.order;
  await expect.poll(async()=>(await order())?.[1]).toBe(korean);
  await tools(page,"전체 행 내림차순").click();
  await expect.poll(async()=>(await order())?.[0]).toBe(korean);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  expect(await memo()).toBe("교과 협의");
  expect(await weekly(page)).toBe(3);
});

test("a term keeps one hour column and core columns cannot be removed",async({page})=>{
  await open(page);
  await select(page,1000,"I2");
  await tools(page,"열 삭제").click();
  const removed=async()=>(await saved(page))?.sheet?.layout?.removed;
  await expect.poll(removed).toEqual(["1:1:total"]);
  await tools(page,"열 삭제").click();
  await expect(page.locator(".curriculum-excel-error")).toContainText("한 열");
  await tools(page,"시수 열 복원").click();
  await expect.poll(removed).toEqual([]);
  await select(page,356,"C2");
  await tools(page,"열 삭제").click();
  await expect(page.locator(".curriculum-excel-error")).toContainText("기본 열");
  expect(await weekly(page)).toBe(3);
});

test("paste into spare rows, apply to the catalogue and confirm removal before deletion",async({page})=>{
  await open(page,false);
  await select(page,51,"A2");
  await paste(page,"교과\t국어\t국어\n교과\t수학\t수학");
  const apply=page.getByRole("button",{name:"입력 행 반영 (2)"});
  await expect(apply).toBeVisible();
  await apply.click();
  await expect.poll(async()=>(await saved(page))?.sheet?.order[0]).toBe(korean);
  await select(page,356,"C2");
  await tools(page,"행 삭제").click();
  const dialog=page.getByText("1개 과목을 편성에서 삭제할까요?");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(canvas(page)).toBeVisible();
  expect((await saved(page))?.sheet?.order).toHaveLength(2);
});

test("saving errors keep the edited workbook available for retry",async({page})=>{
  await open(page);
  await page.evaluate(key=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,value){
      if(k===key){
        Storage.prototype.setItem=write;
        throw new Error("simulated storage failure");
      }
      return write.call(this,k,value);
    };
  },key);
  await select(page,1110,"J2");
  await page.keyboard.press("5");
  await page.keyboard.press("Tab");
  await expect(address(page)).toHaveText("K2");
  await expect(page.locator(".cv2-errors")).toContainText("입력 내용은 유지됩니다");
  expect(await weekly(page)).toBe(3);
  await page.getByRole("button",{name:"저장",exact:true}).click();
  await expect.poll(()=>weekly(page)).toBe(5);
});

test("compact devices start on the basic grid, large text and dark tablet keep the sheet in bounds",async({page})=>{
  await page.emulateMedia({colorScheme:"dark"});
  await page.setViewportSize({width:390,height:844});
  await page.goto(path);
  const mode=page.getByRole("group",{name:"편성표 편집 방식"});
  await expect(mode.getByRole("button",{name:"기본 표"})).toHaveAttribute("aria-pressed","true");
  await expect(canvas(page)).toHaveCount(0);
  await page.setViewportSize({width:768,height:1024});
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await page.addStyleTag({content:"html { font-size: 125% !important; }"});
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
  for(const width of [768,1024,1440]){
    await page.setViewportSize({width,height:940});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await expect.poll(()=>page.locator(".curriculum-excel-stage").evaluate(el=>el.getBoundingClientRect().right)).toBeLessThanOrEqual(width+1);
  }
  await mode.getByRole("button",{name:"기본 표"}).click();
  await page.reload();
  await expect(mode.getByRole("button",{name:"기본 표"})).toHaveAttribute("aria-pressed","true");
  await expect(canvas(page)).toHaveCount(0);
});

test("large school lists expand beyond spare rows and a range moves together",async({page})=>{
  await open(page,false);
  await select(page,51,"A2");
  const lines=Array.from({length:28},(_,i)=>"교과\t선택\t탐구 "+(i+1));
  await paste(page,lines.join("\r\n"));
  const drafts=async()=>(await saved(page))?.sheet?.drafts;
  await expect.poll(async()=>(await drafts())?.length).toBe(lines.length);
  expect((await drafts())?.at(-1)?.cells.subject).toBe("탐구 28");
  await select(page,1000,"I2");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(address(page)).toHaveText("I2:I3");
  await tools(page,"행 아래로").click();
  await expect(address(page)).toHaveText("I3:I4");
  await expect.poll(async()=>(await drafts())?.slice(0,3).map(d=>d.cells.subject)).toEqual(["탐구 3","탐구 1","탐구 2"]);
  await page.keyboard.press("Control+z");
  await expect.poll(async()=>(await drafts())?.[0].cells.subject).toBe("탐구 1");
});
