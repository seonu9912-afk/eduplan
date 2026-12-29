import { useClassicEditor, enterHours, pasteRows } from "./curriculum-sheet-helpers";
import {test,expect,type Page} from "@playwright/test";

test.beforeEach(async ({page})=>useClassicEditor(page));
async function setFreeSemester(page:Page,grade:string,semester:string){
  await page.getByRole("button",{name:"편성 설정",exact:true}).click();
  await page.getByRole("button",{name:"학기 지정·변경",exact:true}).click();
  await page.getByRole("textbox",{name:"자유학기 학년",exact:true}).fill(grade);
  await page.getByRole("textbox",{name:"자유학기 학기",exact:true}).fill(semester);
  await page.getByRole("button",{name:"적용",exact:true}).click();
  await expect(page.getByRole("button",{name:new RegExp("자유학기:\\s*"+grade+"학년 "+semester+"학기")})).toBeVisible();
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
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/curriculum");
  await pasteRows(page,"교과\t국어\t국어");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await setFreeSemester(page,"2","2");
  const normal=page.getByRole("cell",{name:"국어 2학년 2학기 주당 시수",exact:true});
  const adjustment=page.getByRole("cell",{name:"국어 2학년 2학기 자유학기 조정 시수",exact:true});
  const adjusted=page.getByRole("cell",{name:"국어 2학년 2학기 자유학기 총시수",exact:true});
  await enterHours(normal,"3","Tab");
  await enterHours(adjustment,"-16","Tab");
  await expect(normal.locator(".dt-display-value")).toHaveText("3");
  await expect(adjusted.locator(".dt-display-value")).toHaveText("32");
  await expect(page.getByRole("cell",{name:"국어 1학년 1학기 자유학기 총시수",exact:true})).toHaveCount(0);
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();
  await expect(adjusted.locator(".dt-display-value")).toHaveText("32");
});

test("curriculum keyboard commits, skips unavailable cells, and traverses free and creative columns",async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto("/recovery-preview/curriculum");
  await pasteRows(page,"교과\t국어\t국어\n교과\t수학\t수학\n창의적 체험활동\t창의적 체험활동\t동아리활동");
  await setFreeSemester(page,"2","2");
  const korean=page.getByRole("cell",{name:"국어 2학년 2학기 주당 시수",exact:true});
  const freeTotal=page.getByRole("cell",{name:"국어 2학년 2학기 자유학기 총시수",exact:true});
  const adjustment=page.getByRole("cell",{name:"국어 2학년 2학기 자유학기 조정 시수",exact:true});
  const freeWeekly=page.getByRole("cell",{name:"국어 2학년 2학기 자유학기 주당 시수",exact:true});
  const math=page.getByRole("cell",{name:"수학 2학년 2학기 자유학기 조정 시수",exact:true});
  await enterHours(korean,"3","ArrowRight");
  await expect(freeTotal).toBeFocused();
  await expect(freeTotal.locator(".dt-display-value")).toHaveText("48");
  await freeTotal.press("ArrowRight");
  await expect(adjustment).toBeFocused();
  await enterHours(adjustment,"-16","ArrowRight");
  await expect(freeWeekly).toBeFocused();
  await expect(freeWeekly.locator(".dt-display-value")).toHaveText("2");
  await freeWeekly.press("ArrowLeft");
  await expect(adjustment).toBeFocused();
  await enterHours(adjustment,"-8","Escape");
  await expect(adjustment.locator(".dt-display-value")).toHaveText("-16");
  await adjustment.press("ArrowDown");
  await expect(math).toBeFocused();
  await math.press("ArrowDown");
  await expect(page.getByRole("cell",{name:"동아리활동 2학년 2학기 자유학기 조정 시수",exact:true})).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(math).toBeFocused();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
});

test("worksheet weeks are direct inputs with independent term calculations",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/curriculum");
  await pasteRows(page,"교과\t국어\t국어");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const grid=page.getByRole("region",{name:"교육과정 통합 시수 편성표"});
  await expect(grid.getByText("기준 및 편성 결과",{exact:true})).toBeVisible();
  const one=grid.getByRole("textbox",{name:"1학년 1학기 편성 주수",exact:true});
  const edit=grid.getByRole("button",{name:"1학년 1학기 편성 주수 수정",exact:true});
  const two=grid.getByRole("button",{name:"1학년 2학기 편성 주수 수정",exact:true});
  const second=await two.innerText();
  const weekly=grid.getByRole("cell",{name:"국어 1학년 1학기 주당 시수",exact:true});
  const total=grid.getByRole("cell",{name:"국어 1학년 1학기 최종 시수",exact:true});
  await enterHours(weekly,"3","Tab");
  await edit.click();await one.fill("19");await one.press("Enter");
  await expect(edit).toHaveText("19주");
  await expect(two).toHaveText(second);
  await expect(total.locator(".dt-display-value")).toHaveText("57");
  await edit.click();await one.fill("0");await one.press("Enter");
  await expect(edit).toHaveText("19주");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();
  await expect(edit).toHaveText("19주");
  await expect(total.locator(".dt-display-value")).toHaveText("57");
});

for(const width of [390,1440])test("the shared spreadsheet keeps its own scroll and fixed columns at "+width,async({page})=>{
  await page.setViewportSize({width,height:800});
  await page.goto("/recovery-preview/curriculum");
  const sheet=page.locator(".curriculum-sheet");
  await expect(sheet.locator(".dt-axis-row th").nth(1)).toHaveText("A");
  await expect(sheet.getByRole("button",{name:"열 추가",exact:true})).toHaveCount(0);
  await expect(sheet.getByLabel("표 보기 배율")).toHaveValue("100");
  await expect(sheet.locator("thead tr")).toHaveCount(4);
  const g=await sheet.locator(".dt-scroll").evaluate(el=>({viewport:innerWidth,right:el.getBoundingClientRect().right,scroll:el.scrollWidth,width:el.clientWidth}));
  expect(g.right).toBeLessThanOrEqual(g.viewport+1);
  expect(g.scroll).toBeGreaterThan(g.width);
  await sheet.getByRole("button",{name:"전체 화면",exact:true}).click();
  await expect(sheet.locator("[data-expanded]")).toBeVisible();
  await sheet.getByRole("button",{name:"전체 화면 닫기"}).click();
});

test("page scrolling keeps the read-only curriculum header visible",async({page})=>{
  await page.setViewportSize({width:1440,height:500});
  await page.goto("/recovery-preview/curriculum");
  await pasteRows(page,"교과\t국어\t국어");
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
