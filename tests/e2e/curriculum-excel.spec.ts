import { expect, test, type Page } from "@playwright/test";
import { curriculumPreviewContext, readCurriculumPreview, type PreviewSaved } from "../../src/app/recovery-preview/curriculum-fixture";
import { withScenarioHours } from "../../src/lib/curriculum-design";

const key="eduplan-curriculum-rehearsal-v1:중학교";
const context=curriculumPreviewContext("중학교");
const korean=context.subjects.find(s=>s.name==="국어")!.id;
const path="/recovery-preview/curriculum";
const canvas=(page:Page)=>page.locator('canvas[id^="univer-sheet-main-canvas"]').first();
const address=(page:Page)=>page.locator(".curriculum-excel-address");
async function command(page:Page,tab:string,label:string){
  const host=page.locator(".curriculum-excel-host");
  await host.getByRole("tab",{name:tab,exact:true}).click();
  await host.getByRole("button",{name:label,exact:true}).click();
}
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
  const toolbar=page.locator(".curriculum-excel-stage");
  const before=await toolbar.evaluate(el=>el.getBoundingClientRect().height);
  await select(page,1110,"J3");
  await expect(toolbar.getByRole("tab",{name:"교육과정",exact:true})).toBeVisible();
  expect(await toolbar.evaluate(el=>el.getBoundingClientRect().height)).toBeLessThanOrEqual(before+4);
  await page.keyboard.press("4");
  await page.keyboard.press("Enter");
  await expect(address(page)).toHaveText("J4");
  await expect.poll(()=>weekly(page)).toBe(4);
  await select(page,1000,"I3");
  await paste(page,"80\t5\n32\t6");
  await expect(page.locator(".curriculum-excel-error")).toContainText("16주");
  await select(page,1000,"I3");
  await paste(page,"80\t5\n32\t2");
  await expect.poll(()=>weekly(page)).toBe(5);
  await page.keyboard.press("Control+z");
  await expect.poll(()=>weekly(page)).toBe(4);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await command(page,"보기","기본 표");
  await expect(page.getByRole("cell",{name:"국어 1학년 1학기 최종 시수",exact:true}).locator(".dt-display-value")).toHaveText("64");
});

test("memo values stay with a subject on keyboard move, full-row sort and reload",async({page})=>{
  await open(page);
  await select(page,356,"C3");
  await command(page,"삽입","열 추가");
  await expect.poll(async()=>(await saved(page))?.sheet?.layout?.extras.length).toBe(1);
  await select(page,543,"D3");
  await paste(page,"교과 협의");
  const memo=async()=>(await saved(page))?.sheet?.layout?.extras[0].cells[korean];
  await expect.poll(memo).toBe("교과 협의");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(address(page)).toHaveText("D4");
  const order=async()=>(await saved(page))?.sheet?.order;
  await expect.poll(async()=>(await order())?.[1]).toBe(korean);
  await command(page,"데이터","전체 행 내림차순");
  await expect.poll(async()=>(await order())?.[0]).toBe(korean);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  expect(await memo()).toBe("교과 협의");
  expect(await weekly(page)).toBe(3);
});

test("a term keeps one hour column and core columns cannot be removed",async({page})=>{
  await open(page);
  await select(page,1000,"I3");
  await command(page,"삽입","열 삭제");
  const removed=async()=>(await saved(page))?.sheet?.layout?.removed;
  await expect.poll(removed).toEqual(["1:1:total"]);
  await command(page,"삽입","열 삭제");
  await expect(page.locator(".curriculum-excel-error")).toContainText("한 열");
  await command(page,"삽입","시수 열 복원");
  await expect.poll(removed).toEqual([]);
  await select(page,356,"C3");
  await command(page,"삽입","열 삭제");
  await expect(page.locator(".curriculum-excel-error")).toContainText("기본 열");
  expect(await weekly(page)).toBe(3);
});

test("paste into spare rows, apply to the catalogue and confirm removal before deletion",async({page})=>{
  await open(page,false);
  await select(page,51,"A3");
  await paste(page,"교과\t국어\t국어\n교과\t수학\t수학");
  const apply=page.getByRole("button",{name:"입력 행 반영 (2)"});
  await expect(apply).toBeVisible();
  await apply.click();
  await expect.poll(async()=>(await saved(page))?.sheet?.order[0]).toBe(korean);
  await select(page,356,"C3");
  await command(page,"삽입","행 삭제");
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
  await select(page,1110,"J3");
  await page.keyboard.press("5");
  await page.keyboard.press("Tab");
  await expect(address(page)).toHaveText("K3");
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
  await command(page,"보기","기본 표");
  await page.reload();
  await expect(mode.getByRole("button",{name:"기본 표"})).toHaveAttribute("aria-pressed","true");
  await expect(canvas(page)).toHaveCount(0);
});

test("large school lists expand beyond spare rows and a range moves together",async({page})=>{
  await open(page,false);
  await select(page,51,"A3");
  const lines=Array.from({length:28},(_,i)=>"교과\t선택\t탐구 "+(i+1));
  await paste(page,lines.join("\r\n"));
  const drafts=async()=>(await saved(page))?.sheet?.drafts;
  await expect.poll(async()=>(await drafts())?.length).toBe(lines.length);
  expect((await drafts())?.at(-1)?.cells.subject).toBe("탐구 28");
  await select(page,1000,"I3");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(address(page)).toHaveText("I3:I4");
  await command(page,"삽입","행 아래로");
  await expect(address(page)).toHaveText("I4:I5");
  await expect.poll(async()=>(await drafts())?.slice(0,3).map(d=>d.cells.subject)).toEqual(["탐구 3","탐구 1","탐구 2"]);
  await page.keyboard.press("Control+z");
  await expect.poll(async()=>(await drafts())?.[0].cells.subject).toBe("탐구 1");
});

test("closing and reopening the same cohort retains hours, grade tabs and ribbon guards",async({page})=>{
  await open(page);
  const grades=page.getByRole("group",{name:"학년별 편성 보기"});
  await expect(grades).toBeVisible();
  const stage=page.locator(".curriculum-excel-stage");
  expect((await grades.boundingBox())!.y).toBeGreaterThanOrEqual((await stage.boundingBox())!.y+(await stage.boundingBox())!.height-1);
  await grades.getByRole("button",{name:"2학년"}).click();
  await expect(grades.getByRole("button",{name:"2학년"})).toHaveAttribute("aria-pressed","true");
  await select(page,1110,"J3");
  await page.keyboard.press("4");
  await page.keyboard.press("Enter");
  await expect.poll(async()=>(await saved(page))?.cells.find(c=>c.subjectId===korean&&c.grade===2&&c.semester===1)?.weekly).toBe(4);
  await grades.getByRole("button",{name:"전체"}).click();
  await expect(canvas(page)).toBeVisible();
  await command(page,"교육과정","마감");
  await page.getByRole("button",{name:"마감",exact:true}).last().click();
  await expect.poll(async()=>(await saved(page))?.closed).toBe(true);
  await page.reload();
  await expect(page.getByText("마감 · 읽기 전용")).toBeVisible();
  await expect(canvas(page)).toBeVisible();
  await canvas(page).click({position:{x:1110,y:94}});
  await page.keyboard.press("8");
  await page.keyboard.press("Enter");
  await command(page,"교육과정","마감 취소");
  await page.getByRole("button",{name:"마감 취소",exact:true}).last().click();
  await expect.poll(async()=>(await saved(page))?.closed).toBe(false);
  await select(page,1110,"J3");
  expect(await weekly(page)).toBe(3);
  await page.keyboard.press("5");
  await page.keyboard.press("Enter");
  await expect.poll(()=>weekly(page)).toBe(5);
});

test("native merge survives reload and unmerge leaves underlying subjects intact",async({page})=>{
  await open(page);
  const merge=page.locator('[data-u-command="sheet.command.add-worksheet-merge"]').first();
  const merges=async()=>(await saved(page))?.sheet?.layout?.merges;
  await select(page,51,"A3");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(address(page)).toHaveText("A3:A4");
  await merge.click();
  await page.getByText("전체 병합",{exact:true}).click();
  await expect.poll(merges).toHaveLength(1);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await select(page,51,"A3:A4");
  await merge.click();
  await page.getByText("병합 해제",{exact:true}).click();
  await expect.poll(merges).toEqual([]);
  expect(await weekly(page)).toBe(3);
});

test("header formatting and inserted rows persist independently from subject identities",async({page})=>{
  await open(page);
  await canvas(page).click({position:{x:1030,y:64}});
  await expect(address(page)).toHaveText("I2");
  const palette=page.locator('[data-u-command="sheet.command.set-background-color"]:visible .univer-toolbar-button-selector-trigger').first();
  await palette.click();
  const swatch=page.locator('button[style*="background-color"].univer-rounded-full:visible').nth(15);
  const color=await swatch.evaluate(el=>"#"+(getComputedStyle(el).backgroundColor.match(/\d+/g)??[]).map(n=>Number(n).toString(16).padStart(2,"0")).join(""));
  await swatch.click();
  await expect.poll(async()=>(await saved(page))?.sheet?.layout?.formats.find(f=>f.row==="header"&&f.column==="1:1:total")?.bg?.toLowerCase()).toBe(color);
  await canvas(page).click({position:{x:1030,y:64}});
  await page.keyboard.press("Control+b");
  await expect.poll(async()=>(await saved(page))?.sheet?.layout?.formats.find(f=>f.row==="header"&&f.column==="1:1:total")?.bold).toBe(false);
  await select(page,356,"C3");
  await command(page,"삽입","행 삽입");
  await expect.poll(async()=>(await saved(page))?.sheet?.order[1]).toBe(korean);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  expect(await weekly(page)).toBe(3);
});
