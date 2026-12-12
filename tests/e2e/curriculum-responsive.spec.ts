import {test,expect,type Page} from "@playwright/test";
async function setFreeSemester(page:Page,grade:string,semester:string){
  await page.getByRole("button",{name:"자유학기 설정",exact:true}).click();
  await page.getByRole("textbox",{name:"자유학기 학년",exact:true}).fill(grade);
  await page.getByRole("textbox",{name:"자유학기 학기",exact:true}).fill(semester);
  await page.getByRole("button",{name:"적용",exact:true}).click();
  await expect(page.getByRole("button",{name:"자유학기 설정",exact:true})).toContainText(grade+"학년 "+semester+"학기");
}
for(const width of [320,375,390,430,1440]){
 test(`curriculum stage controls at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/curriculum");
  const stages=page.getByRole("navigation",{name:"교육과정 편성 단계"});
  await expect(stages).toBeVisible();
  const geometry=await stages.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1);
  const selector=page.locator(".c5-year-control");
  await expect(selector).toBeVisible();
  const g=await selector.evaluate(el=>({right:el.getBoundingClientRect().right,viewport:document.documentElement.clientWidth}));
  expect(g.right).toBeLessThanOrEqual(g.viewport+1);
 });
}

test("free semester settings move scenario columns to the chosen grade and survive reload",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/curriculum");
  const subject=page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true});
  if(!(await subject.isChecked()))await subject.check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await setFreeSemester(page,"2","2");
  const normal=page.getByRole("textbox",{name:"국어 2학년 2학기 주당 시수",exact:true});
  const adjustment=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 조정 시수",exact:true});
  const adjusted=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 총시수",exact:true});
  await normal.fill("3");await normal.press("Tab");
  await adjustment.fill("-16");await adjustment.press("Tab");
  await expect(normal).toHaveValue("3");
  await expect(adjusted).toHaveValue("32");
  await expect(page.getByRole("textbox",{name:"국어 1학년 1학기 자유학기 총시수",exact:true})).toHaveCount(0);
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();
  await expect(adjusted).toHaveValue("32");
});

test("curriculum keyboard commits, skips unavailable cells, and traverses free and creative columns",async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto("/recovery-preview/curriculum");
  const catalog=page.locator("#cv2-catalog-panel");
  async function openCatalog(){
    if(await catalog.isVisible() && await catalog.getAttribute("open")!==null)return;
    const settings=page.getByRole("button",{name:"편성 설정",exact:true});
    if(await settings.getAttribute("aria-expanded")!=="true")await settings.click();
    await page.getByRole("button",{name:"전체 과목 및 교과군 관리",exact:true}).click();
    await expect(catalog).toBeVisible();
  }
  for(const name of ["국어","수학"]){
    await openCatalog();
    const choice=page.getByRole("checkbox",{name:name+" 편성 과목 선택",exact:true});
    await expect(choice).toBeVisible();
    if(!(await choice.isChecked())){
      await choice.check();
      await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
    }
  }
  await openCatalog();
  const creative=page.getByRole("region",{name:"창의적 체험활동 선택"}).getByRole("checkbox",{name:/편성 과목 선택/}).first();
  await expect(creative).toBeVisible();
  if(!(await creative.isChecked()))await creative.check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  if(await catalog.isVisible()&&await catalog.getAttribute("open")!==null)await catalog.locator(":scope > summary").click();
  await setFreeSemester(page,"2","2");
  const korean=page.getByRole("textbox",{name:"국어 2학년 2학기 주당 시수",exact:true});
  const freeTotal=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 총시수",exact:true});
  const adjustment=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 조정 시수",exact:true});
  const freeWeekly=page.getByRole("textbox",{name:"국어 2학년 2학기 자유학기 주당 시수",exact:true});
  const math=page.getByRole("textbox",{name:"수학 2학년 2학기 자유학기 조정 시수",exact:true});
  await korean.fill("3");
  await korean.press("ArrowRight");
  await expect(freeTotal).toBeFocused();
  await expect(freeTotal).toHaveValue("48");
  await freeTotal.press("ArrowRight");
  await expect(adjustment).toBeFocused();
  await adjustment.fill("-16");
  await adjustment.press("ArrowRight");
  await expect(freeWeekly).toBeFocused();
  await expect(freeWeekly).toHaveValue("2");
  await freeWeekly.press("ArrowLeft");
  await expect(adjustment).toBeFocused();
  await adjustment.fill("-8");
  await adjustment.press("Escape");
  await expect(adjustment).toHaveValue("-16");
  await adjustment.press("Enter");
  await expect(math).toBeFocused();
  await math.press("Shift+Enter");
  await expect(adjustment).toBeFocused();
  await adjustment.press("ArrowDown");
  await expect(math).toBeFocused();
  // Temporarily mark a destination unavailable, as for a locked cohort.
  await math.evaluate(el=>(el as HTMLInputElement).disabled=true);
  await adjustment.press("ArrowDown");
  const unifiedGrid=page.getByRole("region",{name:"교육과정 통합 시수 편성표"});
  await expect(unifiedGrid.locator('tbody[data-area="creative"] input[aria-label$="2학년 2학기 자유학기 조정 시수"]').first()).toBeFocused();
  await math.evaluate(el=>(el as HTMLInputElement).disabled=false);
  await page.keyboard.press("ArrowUp");
  await expect(math).toBeFocused();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
});

test("worksheet weeks are direct inputs with independent term calculations",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/curriculum");
  const subject=page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true});
  if(!(await subject.isChecked()))await subject.check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const grid=page.getByRole("region",{name:"교육과정 통합 시수 편성표"});
  await expect(grid.getByText("기준 및 편성 결과",{exact:true})).toBeVisible();
  const one=grid.getByRole("textbox",{name:"1학년 1학기 편성 주수",exact:true});
  const two=grid.getByRole("textbox",{name:"1학년 2학기 편성 주수",exact:true});
  const second=await two.inputValue();
  const weekly=grid.getByRole("textbox",{name:"국어 1학년 1학기 주당 시수",exact:true});
  const total=grid.getByRole("textbox",{name:"국어 1학년 1학기 최종 시수",exact:true});
  await weekly.fill("3");await weekly.press("Tab");
  await one.fill("19");await one.press("Enter");
  await expect(one).toHaveValue("19");
  await expect(two).toHaveValue(second);
  await expect(total).toHaveValue("57");
  await one.fill("0");await one.press("Enter");
  await expect(one).toHaveValue("19");
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  await page.reload();
  await expect(one).toHaveValue("19");
  await expect(total).toHaveValue("57");
});

test("mobile curriculum worksheet switches grade and semester without cards or overflow", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/recovery-preview/curriculum");
  const subject = page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true});
  if (!(await subject.isChecked())) await subject.check();
  await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
  const sheet = page.getByRole("region",{name:"모바일 교육과정 편성표"});
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("columnheader",{name:"교과군"})).toBeVisible();
  await expect(sheet.getByRole("columnheader",{name:"과목",exact:true})).toBeVisible();
  await page.getByRole("group",{name:"모바일 학년 선택"}).getByRole("button",{name:"2학년"}).click();
  await page.getByRole("group",{name:"모바일 학기 선택"}).getByRole("button",{name:"2학기"}).click();
  const weekly=sheet.getByRole("textbox",{name:"국어 2학년 2학기 주당 시수",exact:true});
  await expect(weekly).toBeVisible();
  await weekly.fill("3"); await weekly.press("Tab");
  await expect(weekly).toHaveValue("3");
  const geometry=await sheet.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1);
  await expect(page.locator(".cv3-desktop-grade")).toBeHidden();
  await expect(page.locator(".cv3-mobile-sheet")).toHaveAttribute("data-grade","2");
});

test("mobile step two reviews both semesters and groups export options",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/curriculum");
 const subject=page.getByRole("checkbox",{name:"국어 편성 과목 선택",exact:true});
 if(!(await subject.isChecked())) await subject.check();
 await expect(page.getByText("자동 저장 완료",{exact:false})).toBeVisible();
 await page.getByRole("navigation",{name:"교육과정 편성 단계"}).getByRole("button",{name:/2.*교육과정표/}).click();
 const table=page.getByRole("table",{name:"1학년 교육과정 검토표"});
 await expect(table).toBeVisible();
 await expect(table.getByRole("columnheader",{name:"1학기",exact:true})).toBeVisible();
 await expect(table.getByRole("columnheader",{name:"2학기",exact:true})).toBeVisible();
 await expect(table.getByRole("columnheader",{name:"합계",exact:true})).toBeVisible();
 await expect(table.getByRole("textbox")).toHaveCount(0);
 await page.getByRole("button",{name:"주당시수",exact:true}).click();
 await expect(table.getByRole("columnheader",{name:"평균",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"엑셀",exact:true}).click();
 await expect(page.getByRole("group",{name:"엑셀 출력 형식"}).getByRole("button",{name:"원본형 엑셀"})).toBeVisible();
 await expect(page.getByRole("group",{name:"엑셀 출력 형식"}).getByRole("button",{name:"현대화 엑셀"})).toBeVisible();
 await expect(page.getByRole("button",{name:"확정·공개",exact:true})).toBeVisible();
});


test("curriculum worksheet has no nested vertical scroll and uses square header bands",async({page})=>{
  await page.setViewportSize({width:1440,height:640});
  await page.goto("/recovery-preview/curriculum");
  async function checkGrid(){
    const grid=page.getByRole("region",{name:"교육과정 통합 시수 편성표"});
    await expect(grid).toBeVisible();
    const geometry=await grid.evaluate(el=>{
      const style=getComputedStyle(el);
      return {height:el.clientHeight,scrollHeight:el.scrollHeight,maxHeight:style.maxHeight,
        overflowX:style.overflowX,gutter:style.scrollbarGutter,
        cornerRadii:[...el.querySelectorAll("thead th")].map(th=>getComputedStyle(th).borderRadius)};
    });
    expect(geometry.maxHeight).toBe("none");
    expect(geometry.scrollHeight).toBeLessThanOrEqual(geometry.height+2);
    expect(geometry.overflowX).toBe("auto");
    expect(geometry.gutter).toBe("auto");
    expect(geometry.cornerRadii.length).toBeGreaterThan(0);
    expect(geometry.cornerRadii.every(r=>r==="0px")).toBe(true);
  }
  await checkGrid();
  await page.getByRole("navigation",{name:"교육과정 편성 단계"}).getByRole("button",{name:/2.*교육과정표/}).click();
  await checkGrid();
});


test("page scrolling keeps the real curriculum header visible without a vertical table scroller",async({page})=>{
  await page.setViewportSize({width:1440,height:500});
  await page.goto("/recovery-preview/curriculum");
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
