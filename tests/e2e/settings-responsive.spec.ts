import { test, expect } from "@playwright/test";
for(const width of [320,390,430,1440])test(`school settings navigation at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학교 설정",exact:true}).click();
 const hub=page.locator(".school-settings-hub");
 const nav=hub.getByRole("navigation",{name:"학교 설정 분류"});
 const body=hub.locator(".settings-hub-content");
 await expect(nav).toBeVisible();
 await expect(nav.getByRole("link")).toHaveCount(4);
 if(width<768){
  await expect(body).toBeHidden();
  await expect(nav.getByRole("link")).toHaveCount(4);
  await nav.getByRole("link",{name:/학교 정보/}).click();
  await expect(nav).toBeHidden();
  await expect(body).toBeVisible();
  await expect(hub.getByLabel("학교급",{exact:true})).toBeVisible();
  await hub.getByRole("link",{name:"학교 설정",exact:true}).click();
  await expect(nav).toBeVisible();
  await expect(body).toBeHidden();
  await page.goBack();
  await expect(hub.getByLabel("학교급",{exact:true})).toBeVisible();
  await page.goBack();
  await expect(nav).toBeVisible();
  await nav.getByRole("link",{name:/학교 운영/}).click();
  await expect(body.getByRole("heading",{name:"학교 운영",exact:true})).toBeVisible();
  await expect(hub.getByLabel("1학년 학급 수")).toBeVisible();
  await expect(hub.getByLabel("학교급",{exact:true})).toBeHidden();
  await hub.getByRole("link",{name:"학교 설정",exact:true}).click();
  await nav.getByRole("link",{name:/메뉴 관리/}).click();
  await expect(body.getByRole("heading",{name:"메뉴 관리",exact:true})).toBeVisible();
  await expect(hub.locator("#school-links")).toBeVisible();
  await hub.getByRole("link",{name:"학교 설정",exact:true}).click();
  await nav.getByRole("link",{name:/학교 정보/}).click();
  await expect(body.getByRole("heading",{name:"학교 정보",exact:true})).toBeVisible();
  await expect(hub.locator("#school-information")).toBeVisible();
 }else{
  await expect(body).toBeVisible();
  await expect(hub.getByLabel("학교급",{exact:true})).toBeVisible();
  await nav.getByRole("link",{name:/메뉴 관리/}).click();
  await expect(hub.locator("#school-links")).toBeVisible();
  await nav.getByRole("link",{name:/학교 운영/}).click();
  await expect(nav).toBeVisible();
  await expect(hub.getByLabel("1학년 학급 수")).toBeVisible();
  await page.goBack();
  await expect(hub.locator("#school-links")).toBeVisible();
 }
});

for(const width of [320,390,430,1440])test(`external settings search remains usable at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학교 설정",exact:true}).click();
 const hub=page.locator(".school-settings-hub");
 await hub.getByRole("link",{name:/학교 정보/}).click();
 const connection=hub.locator("#school-information");
 const toggle=connection.locator(".school-neis-search-toggle");
 const input=connection.getByLabel("나이스 학교명",{exact:true});
 if(await toggle.count()){
   await expect(input).toBeHidden();
   await toggle.click();
   await expect(input).toBeVisible();
 }else await expect(input).toBeVisible();
 const form=connection.locator(".school-neis-search-form");
 const bounds=await form.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth}));
 expect(bounds.scroll).toBeLessThanOrEqual(bounds.client+1);
 await expect(connection.getByRole("button",{name:"학교 검색"})).toBeVisible();
});

for(const width of [390,1440])test(`legacy settings anchors retain correct category at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학교 설정",exact:true}).click();
 const hub=page.locator(".school-settings-hub");
 for(const [hash,title,target] of [["#school-links","메뉴 관리","#school-links"],["#settings-menus","메뉴 관리","#settings-menus"],["#school-information","학교 정보","#school-information"],["#settings-connections","학교 정보","#settings-connections"],["#settings-year","학교 운영","#settings-year"],["#settings-overview","시스템 관리","#settings-overview"]]){
  await page.evaluate(hash=>{location.hash=hash},hash);
  await expect(hub.locator(".settings-hub-heading h2")).toHaveText(title);
  await expect(hub.locator(target)).toBeVisible();
 }
});

for(const width of [320,390,1440])test(`academic year management shows the selected year and scoped class settings at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학교 설정",exact:true}).click();
 const hub=page.locator(".school-settings-hub");
 await hub.getByRole("link",{name:/학교 운영/}).click();
 const selector=hub.getByLabel("관리할 학년도",{exact:true});
 await expect(selector).toBeVisible();
 const year=await selector.inputValue();
 await expect(hub.locator(".academic-year-settings")).toHaveAttribute("data-edit-year",year);
 await expect(hub.locator(".academic-year-range")).toContainText(year+". 3. 1.");
 await expect(hub.getByRole("button",{name:"학급 구성 저장"})).toBeVisible();
 await expect(hub.getByRole("heading",{name:"이전 학년도 자료 가져오기"})).toBeVisible();
 await expect(hub.getByRole("link",{name:/학기·방학·수업일/})).toHaveAttribute("href",new RegExp("year="+year+"&view=manage"));
 const controls=hub.locator(".academic-year-selector");
 expect(await controls.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
});

for(const width of [320,390,768,1440])test(`school name and level settings fit at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학교 설정",exact:true}).click();
 const hub=page.locator(".school-settings-hub");
 await hub.getByRole("link",{name:/학교 정보/}).click();
 const name=hub.getByLabel("학교명",{exact:true});
 const save=hub.getByRole("button",{name:"학교명 저장",exact:true});
 await expect(name).toBeVisible();
 await expect(save).toBeDisabled();
 const original=await name.inputValue();
 await name.fill(original+" 변경");
 await expect(save).toBeEnabled();
 await name.fill("   ");
 await expect(save).toBeDisabled();
 await name.fill(original);
 await expect(save).toBeDisabled();
 await expect(hub.getByRole("button",{name:"학교급 저장",exact:true})).toBeDisabled();
 const rows=hub.locator(".school-basic-field-row");
 await expect(rows).toHaveCount(2);
 for(const row of await rows.all()){
  expect(await row.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  const control=await row.locator("input, select").boundingBox();
  const button=await row.getByRole("button").boundingBox();
  expect(control!.y).toBeCloseTo(button!.y,0);
  expect(control!.height).toBeCloseTo(button!.height,0);
 }
 const school=await name.boundingBox();
 const type=await hub.getByLabel("학교급",{exact:true}).boundingBox();
 if(width===1440) expect(school!.y).toBeCloseTo(type!.y,0);
 else expect(school!.y+school!.height).toBeLessThan(type!.y);
});

for(const width of [320,390,1440])test(`weather location settings do not expose grid coordinates at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학교 설정",exact:true}).click();
 const hub=page.locator(".school-settings-hub");
 await hub.getByRole("link",{name:/학교 정보/}).click();
 const location=hub.locator(".school-weather-location-settings");
 await expect(location.getByRole("button",{name:"위치 변경"})).toBeVisible();
 await location.getByRole("button",{name:"위치 변경"}).click();
 await expect(location.getByLabel("학교명",{exact:true})).toBeVisible();
 await expect(location.getByLabel("지역·도로명 (선택)")).toBeVisible();
 await expect(location.getByRole("button",{name:"현재 위치 사용"})).toBeVisible();
 await expect(location.locator('input[name="nx"],input[name="ny"]')).toHaveCount(0);
 const form=location.locator(".weather-location-search-form");
 expect(await form.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
});

test("shared work sidebar collapse state persists across tabs, modules, and reload without auto-expanding",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 const topNav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
 await topNav.getByRole("button",{name:"학사일정",exact:true}).click();

 const shell=page.locator(".ep-work-shell");
 const sidebar=shell.locator(".ep-work-sidebar");
 const main=shell.locator(".ep-work-shell-main");
 await expect(shell).toHaveAttribute("data-sidebar-collapsed","false");
 const expandedSidebarWidth=(await sidebar.boundingBox())!.width;
 const expandedMainWidth=(await main.boundingBox())!.width;
 expect(expandedSidebarWidth).toBeGreaterThanOrEqual(190);

 // Collapse via hamburger toggle and confirm main content expands
 await page.getByRole("button",{name:"학사일정 편성 사이드바 접기"}).click();
 await expect(shell).toHaveAttribute("data-sidebar-collapsed","true");
 await expect.poll(async()=>(await sidebar.boundingBox())!.width).toBeLessThanOrEqual(60);
 const collapsedMainWidth=(await main.boundingBox())!.width;
 expect(collapsedMainWidth).toBeGreaterThan(expandedMainWidth+100);

 // Switching steps within same module must NOT auto-expand
 await page.getByRole("navigation",{name:"학사일정 편성 단계"}).getByRole("button",{name:"2. 교육활동 편성"}).click();
 await expect(shell).toHaveAttribute("data-sidebar-collapsed","true");

 // Navigating to another work screen (학교 설정) and selecting a section must NOT auto-expand
 await topNav.getByRole("button",{name:"학교 설정",exact:true}).click();
 await expect(page.locator(".ep-work-shell")).toHaveAttribute("data-sidebar-collapsed","true");
 await page.getByRole("navigation",{name:"학교 설정 분류"}).getByRole("link",{name:/학교 운영/}).click();
 await expect(page.locator(".ep-work-shell")).toHaveAttribute("data-sidebar-collapsed","true");

 // Reloading must keep sidebar collapsed
 await page.reload();
 await topNav.getByRole("button",{name:"교원·수급",exact:true}).click();
 await expect(page.locator(".ep-work-shell")).toHaveAttribute("data-sidebar-collapsed","true");
 expect(await page.evaluate(()=>localStorage.getItem("eduplan-sidebar-collapsed"))).toBe("1");

 // Mobile viewport must not break or hide navigation when PC state is collapsed
 await page.setViewportSize({width:390,height:844});
 await topNav.getByRole("button",{name:"학사일정",exact:true}).click();
 await expect(page.getByRole("navigation",{name:"학사일정 편성 단계"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
