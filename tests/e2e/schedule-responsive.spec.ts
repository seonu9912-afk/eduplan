import {test,expect} from "@playwright/test";
for(const width of [320,390,430,1440]){
 test(`schedule management controls at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/operations");
  const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
  await nav.getByRole("button",{name:"학사일정",exact:true}).click();
  await expect(page.locator(".schedule-management")).toBeVisible();
  if(width<768) await expect(page.locator(".mobile-calendar-management-nav")).toBeVisible();
  await nav.getByRole("button",{name:"월중·주간",exact:true}).click();
  const toolbar=page.locator(".schedule-management-toolbar");
  await expect(toolbar).toBeVisible();
  const geometry=await toolbar.evaluate(el=>({right:el.getBoundingClientRect().right,width:document.documentElement.clientWidth,scroll:el.scrollWidth,client:el.clientWidth}));
  expect(geometry.right).toBeLessThanOrEqual(geometry.width+1);
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.client+1);
  await toolbar.getByRole("button",{name:"월중계획",exact:true}).click();
  await expect(toolbar.getByRole("button",{name:"월중계획",exact:true})).toHaveAttribute("aria-pressed","true");
 });
}

for(const width of [320,390,430,1440])test(`public calendar compact controls at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const c=operationsPreviewContext();
 c.schoolPublications=[{id:"calendar-test",workspace_id:c.workspace.id,academic_year_id:c.year!.id,domain:"calendar",source_version:1,
   starts_on:"2027-03-01",published_at:"2027-03-01",published_by:null,change_note:"",payload:{document:c.annual!.document,semesters:c.semesters,events:[],classes:c.classes}}];
 await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
 await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(c));
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"공개 학사일정",exact:true}).click();
 const reader=page.locator(".schedule-surface[data-calendar-view]");
 await expect(reader).toBeVisible();
 const toolbar=reader.locator(".schedule-reader-toolbar");
 const date=toolbar.locator('input[type="date"]');
 if(width<768){
  await expect(date).toBeHidden();
  await expect(toolbar.getByRole("button",{name:"학사일정 관리"})).toBeHidden();
  await expect(toolbar.getByRole("searchbox",{name:"일정 검색어"})).toBeHidden();
  await toolbar.getByRole("button",{name:"검색 열기"}).click();
  await expect(toolbar.getByRole("searchbox",{name:"일정 검색어"})).toBeVisible();
  await toolbar.getByRole("button",{name:"검색 닫기"}).click();
  const more=toolbar.getByRole("button",{name:"일정 더보기"});
  await more.click();
  await expect(date).toBeHidden();
  await expect(toolbar.getByRole("button",{name:"학사일정 관리"})).toBeVisible();
  await more.click();
  const geometry=await toolbar.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth,right:el.getBoundingClientRect().right,viewport:document.documentElement.clientWidth}));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.client+1);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewport+1);
  const emptyWeek=reader.locator('.mobile-calendar-span-week[data-lanes="0"]').first();
  await expect(emptyWeek).toBeVisible();
  expect((await emptyWeek.boundingBox())!.height).toBeLessThanOrEqual(48);
  const compactGrid=reader.locator(".mobile-calendar-span-grid");
  await expect(compactGrid).toHaveCSS("row-gap","0px");
  await expect(compactGrid.locator(".mobile-calendar-span-week").nth(1)).toHaveCSS("border-top-width","1px");
  await expect(compactGrid.locator(".mobile-calendar-span-day").first()).toHaveCSS("border-inline-end-width","1px");
 }else{
  await expect(date).toBeHidden();
  await toolbar.getByRole("button",{name:"일정 더보기"}).click();
  await expect(date).toBeVisible();
  await toolbar.getByRole("button",{name:"일정 더보기"}).click();
  const sidebar=reader.locator(".calendar-reader-sidebar");
  await expect(sidebar).toBeVisible();
  const calendar=reader.locator(".school-calendar-desktop");
  expect((await sidebar.boundingBox())!.x).toBeLessThan((await calendar.boundingBox())!.x);
  await expect(reader.locator(".calendar-reader-mobile-agenda")).toBeHidden();
  const day=calendar.locator("button.calendar-desktop-day:not(:disabled)").first();
  await day.click();
  await expect(day).toHaveAttribute("aria-pressed","true");
  const agenda=page.getByRole("dialog").filter({has:page.locator(".calendar-reader-agenda-dialog")});
  await expect(agenda).toBeVisible();
  await expect(agenda.locator(".school-calendar-agenda > section")).toHaveAttribute("id","agenda-"+(await day.getAttribute("aria-label"))!.slice(0,10));
  await agenda.getByRole("button",{name:"닫기"}).click();
  const before=(await calendar.boundingBox())!.width;
  await toolbar.getByRole("button",{name:"사이드바 접기"}).click();
  await expect(sidebar).toBeHidden();
  expect((await calendar.boundingBox())!.width).toBeGreaterThan(before);
  await toolbar.getByRole("button",{name:"사이드바 펼치기"}).click();
  await expect(sidebar).toBeVisible();
 }
});

import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";

for(const width of [320,390,430,1440])test(`weekly reader controls without embedded tasks at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const c=operationsPreviewContext();
 c.schoolPublications=[{id:"work-test",workspace_id:c.workspace.id,academic_year_id:c.year!.id,domain:"plans",source_version:1,
   starts_on:"2027-03-01",published_at:"2027-03-01",published_by:null,change_note:"",payload:{business:[],workSettings:{dutyEnabled:true}}}];
 await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
 await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(c));
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"공개 주간계획",exact:true}).click();
 const reader=page.locator(".schedule-surface[data-work-plan]");
 const toolbar=reader.locator(".schedule-reader-toolbar");
 const tasks=reader.locator(".my-tasks");
 await expect(tasks).toHaveCount(0);
 const main=reader.locator(".official-schedule-main");
 if(width<768){
   await expect(toolbar.getByRole("group",{name:"일정 표시 방식"})).toBeHidden();
   await expect(toolbar.getByRole("button",{name:"주말 표시"})).toBeHidden();
   const toggle=toolbar.locator('[data-toolbar-slot="icons"]').getByRole("button",{name:/^(목록|달력)으로 보기$/});
   await expect(toggle).toBeVisible();
   const controls=toolbar.locator(".ep-toolbar-trailing");
   const geometry=await controls.evaluate(el=>{
     const items=Array.from(el.querySelectorAll(":scope > .ep-toolbar-slot")).map(node=>node.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
     const bounds=el.getBoundingClientRect();
     return {nonOverlap:items.slice(1).every((r,i)=>r.top>=items[i].bottom-1||r.left>=items[i].right-1),fits:items.every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1)};
   });
   expect(geometry).toEqual({nonOverlap:true,fits:true});
   await expect(toggle).toHaveAttribute("aria-label","목록으로 보기");
   await toggle.click();
   await expect(toggle).toHaveAttribute("aria-label","달력으로 보기");
   await expect(reader.locator(".calendar-reader-layout")).toHaveAttribute("data-list","");
   await toggle.click();
   await expect(toggle).toHaveAttribute("aria-label","목록으로 보기");
   await expect(toolbar.locator('input[type="date"]')).toBeHidden();
   await expect(toolbar.getByRole("button",{name:"업무계획 관리"})).toBeHidden();
   await expect(main).toBeVisible();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
   await expect(toolbar.getByRole("group",{name:"일정 표시 방식"})).toBeHidden();
   await expect(toolbar.getByRole("button",{name:"주말 표시"})).toBeVisible();
   const weekend=toolbar.getByRole("button",{name:"주말 표시"});
   const pressed=await weekend.getAttribute("aria-pressed");
   await weekend.click();
   await expect(weekend).toHaveAttribute("aria-pressed",pressed==="true"?"false":"true");
   await weekend.click();
   await expect(toolbar.locator('input[type="date"]')).toBeHidden();
   await expect(toolbar.getByRole("button",{name:"업무계획 관리"})).toBeVisible();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
 }else{
   await expect(toolbar.locator('[data-toolbar-slot="icons"]').getByRole("button",{name:"목록으로 보기"})).toBeVisible();
   await expect(main).toBeVisible();
   await expect(toolbar.getByRole("group",{name:"일정 표시 방식"})).toBeHidden();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
   await expect(toolbar.getByRole("group",{name:"일정 표시 방식"})).toBeVisible();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
   for(const mode of ["월중계획","주간계획"]){
     await toolbar.getByRole("button",{name:mode,exact:true}).click();
     await expect(tasks).toHaveCount(0);
     const calendar=reader.locator(".school-calendar-desktop");
     await expect(reader.locator(".calendar-reader-sidebar .official-work-mini")).toBeVisible();
     await expect(reader.locator(".calendar-reader-mobile-agenda")).toBeHidden();
     const day=calendar.locator("button.calendar-desktop-day:not(:disabled)").first();
     await day.click();
     await expect(day).toHaveAttribute("aria-pressed","true");
     const agenda=page.getByRole("dialog").filter({has:page.locator(".calendar-reader-agenda-dialog")});
     await expect(agenda).toBeVisible();
     await expect(agenda.locator(".school-calendar-agenda > section")).toHaveAttribute("id","agenda-"+(await day.getAttribute("aria-label"))!.slice(0,10));
     await agenda.getByRole("button",{name:"닫기"}).click();
   }
   await expect(reader.locator(".weekly-operation-row td h4").first()).toBeVisible();
   await toolbar.locator(".reader-period-picker").click();
   const picker=page.getByRole("dialog",{name:"주간 이동"});
   await expect(picker).toBeVisible();
   await picker.locator(".reader-week-choice:not(:disabled)").first().click();
   await expect(picker).toBeHidden();
 }
 const geometry=await toolbar.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth}));
 expect(geometry.scroll).toBeLessThanOrEqual(geometry.client+1);
});


for(const width of [320,375,390,430]) test(`date navigation is independent of schedule actions at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 for(const tab of ["공개 학사일정","공개 주간계획"]){
  await page.getByRole("button",{name:tab,exact:true}).click();
  const reader=page.locator(".calendar-reader-shell");
  const modes=tab==="공개 학사일정"?["월간","주간","연간"]:["월중계획","주간계획"];
  for(const mode of modes){
   await reader.getByRole("button",{name:mode,exact:true}).click();
   const more=reader.getByRole("button",{name:"일정 더보기"});
   await more.click();
   const controls=reader.locator(".schedule-secondary-controls");
   await expect(controls.locator('input[type="date"]')).toBeHidden();
   await expect(controls.getByRole("button",{name:"인쇄",exact:true})).toBeVisible();
   const geometry=await controls.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth}));
   expect(geometry.scroll).toBeLessThanOrEqual(geometry.client+1);
   await reader.locator(".reader-period-picker").click();
   const picker=page.getByRole("dialog",{name:mode==="연간"?"학년도 이동":mode==="월간"||mode==="월중계획"?"월간 이동":"주간 이동"});
   await expect(picker).toBeVisible();
   if(mode==="연간")await picker.locator('[data-period="year"] button[aria-pressed="true"]').click();
   else if(mode==="월간"||mode==="월중계획"){await expect(picker.locator('[data-period="month"] button')).toHaveCount(12);await picker.locator('[data-period="month"] button').first().click();}
   else await picker.locator(".reader-week-choice:not(:disabled)").first().click();
   await expect(picker).toBeHidden();
   await expect(more).toHaveAttribute("aria-expanded","false");
  }
 }
});

test("mobile work month opens selected day immediately; week keeps inline agenda", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const c=operationsPreviewContext();
  c.schoolPublications=[{id:"work-mobile-agenda",workspace_id:c.workspace.id,academic_year_id:c.year!.id,domain:"plans",source_version:1,
    starts_on:"2027-03-01",published_at:"2027-03-01",published_by:null,change_note:"",payload:{business:[],workSettings:{dutyEnabled:true}}}];
  await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
  await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(c));
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"공개 주간계획",exact:true}).click();
  const reader=page.locator(".schedule-surface[data-work-plan]");
  await reader.getByRole("button",{name:"월중계획",exact:true}).click();
  await expect(reader.locator(".calendar-reader-mobile-agenda")).toHaveCount(0);
  await reader.locator('.mobile-calendar-span-day[data-date="2027-03-02"]').click();
  const dialog=page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#agenda-2027-03-02")).toBeVisible();
  await dialog.getByRole("button",{name:"다음 날짜"}).click();
  await expect(dialog.locator("#agenda-2027-03-03")).toBeVisible();
  await dialog.getByRole("button",{name:"닫기"}).click();
  await reader.getByRole("button",{name:"주간계획",exact:true}).click();
  await reader.locator('.mobile-calendar-span-day[data-date="2027-03-02"]').click();
  await expect(dialog).toHaveCount(0);
  await expect(reader.locator("#mobile-agenda-2027-03-02")).toBeVisible();
  await expect(reader.locator(".calendar-reader-mobile-agenda").getByRole("button",{name:"+ 일정 등록",exact:true})).toHaveCount(0);
});

for (const width of [320, 375, 390, 430, 1440]) test(`populated date agenda uses the full row at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:844});
  const c = operationsPreviewContext();
  c.schoolPublications = [];
  c.sharedWork = {
    activatedAt:"2027-03-01",version:1,departments:["교무부","학생부"],operations:["당직","출장"],changes:[],
    entries: [
      {item:{id:"full-row-1",date:"2027-03-02",department:"교무부",kind:"업무",text:"교직원 전체 회의 및 교육과정 운영 협의",time:"14:00",location:"회의실"},owner:c.userId,version:1,deleted:false},
      {item:{id:"full-row-2",date:"2027-03-02",department:"학생부",kind:"업무",text:"학생 자치 활동 및 생활교육 계획 점검"},owner:c.userId,version:1,deleted:false}
    ]
  };
  await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
  await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(c));
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"공개 주간계획",exact:true}).click();
  const reader=page.locator(".schedule-surface[data-work-plan]");
  await reader.getByRole("button",{name:"월중계획",exact:true}).click();
  const date=width<768 ? reader.locator('.mobile-calendar-span-day[data-date="2027-03-02"]') : reader.locator('button.calendar-desktop-day[aria-label^="2027-03-02"]');
  await date.click();
  const dialog=page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const cards=dialog.locator(".work-agenda-card");
  await expect(cards).toHaveCount(2);
  for(const theme of ["light","dark"]){
    await page.evaluate(theme=>{document.documentElement.dataset.theme=theme},theme);
    const geometry=await cards.first().evaluate(el=>{
      const card=el.getBoundingClientRect(), li=el.parentElement!.getBoundingClientRect();
      const title=el.querySelector(".schedule-detail-trigger")!.getBoundingClientRect();
      const info=el.querySelector(".work-agenda-info")!.getBoundingClientRect();
      const modal=el.closest(".edu-dialog")!.getBoundingClientRect();
      return {cardWidth:card.width,rowWidth:li.width,titleWidth:title.width,infoWidth:info.width,left:modal.left,right:modal.right,viewport:document.documentElement.clientWidth,scroll:el.scrollWidth,client:el.clientWidth};
    });
    expect(geometry.cardWidth).toBeGreaterThanOrEqual(geometry.rowWidth-1);
    expect(geometry.titleWidth).toBeGreaterThan(100);
    expect(geometry.infoWidth).toBeGreaterThan(100);
    expect(geometry.left).toBeGreaterThanOrEqual(-1);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewport+1);
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.client+1);
    if(width<768) { expect(geometry.left).toBeCloseTo(12,0); expect(geometry.viewport-geometry.right).toBeCloseTo(12,0); }
  }
  await cards.first().getByRole("button").click();
  const detail=page.getByRole("dialog",{name:"일정 상세"});
  await expect(detail.getByRole("heading",{name:"교직원 전체 회의 및 교육과정 운영 협의"})).toBeVisible();
  await expect(detail).toHaveAttribute("data-presentation","sheet");
  const box=await detail.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
  if(width<768) expect(box!.y+box!.height).toBeGreaterThanOrEqual(843);
});

for(const width of [320,390,1440]) test(`shared reader more controls close with Escape at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 for(const name of ["공개 학사일정","공개 주간계획"]){
  await page.getByRole("button",{name,exact:true}).click();
  const reader=page.locator(".reader-surface.schedule-surface");
  const more=reader.getByRole("button",{name:"일정 더보기"});
  await expect(more).toHaveAttribute("aria-expanded","false");
  await more.click();
  await expect(more).toHaveAttribute("aria-expanded","true");
  if(width<768) expect((await more.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Escape");
  await expect(more).toHaveAttribute("aria-expanded","false");
  await expect(more).toBeFocused();
  await more.click();
  await reader.locator(".reader-period-title").click();
  await expect(more).toHaveAttribute("aria-expanded","false");
  if(await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
 }
});

test("published monthly calendar and work dates share the mobile bottom sheet",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.goto("/recovery-preview/operations");
 for(const tab of ["공개 학사일정","공개 주간계획"]){
   await page.getByRole("button",{name:tab,exact:true}).click();
   const reader=page.locator(".calendar-reader-shell");
   if(tab==="공개 주간계획")await reader.getByRole("button",{name:"월중계획",exact:true}).click();
   await reader.locator('.mobile-calendar-span-day[data-date="2027-03-02"]').click();
   const dialog=page.getByRole("dialog").filter({has:page.locator(".calendar-reader-agenda-dialog")});
   await expect(dialog).toBeVisible();
   await expect(dialog).toHaveAttribute("data-presentation","sheet");
   await expect.poll(async()=>{const rect=await dialog.boundingBox();return rect?Math.round(rect.y+rect.height):0;}).toBe(832);
   await expect.poll(async()=>{const rect=await dialog.boundingBox();return rect?Math.round(rect.x):0;}).toBe(12);
   await expect.poll(async()=>{const rect=await dialog.boundingBox();return rect?Math.round(rect.width):0;}).toBe(366);
   await expect(dialog.locator(".edu-dialog-body")).toHaveCSS("padding-left","18px");
   await expect(dialog.locator("#agenda-2027-03-02")).toBeVisible();
   if(tab==="공개 학사일정")await expect(dialog.getByRole("button",{name:"선택 날짜 일정 등록"})).toHaveCount(0);
   await dialog.getByRole("button",{name:"다음 날짜"}).click();
   await expect(dialog.locator("#agenda-2027-03-03")).toBeVisible();
   await dialog.getByRole("button",{name:"닫기",exact:true}).click();
   await expect(dialog).toHaveCount(0);
 }
});

for(const width of [320,390,430,1440]) test(`work reader selection line belongs to the selected button at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"공개 주간계획",exact:true}).click();
 const tabs=page.locator('.calendar-reader-shell[data-work-plan] [data-toolbar-slot="menu"] > .reader-segments');
 for(const name of ["월중계획","주간계획","월중계획"]){
  await tabs.getByRole("button",{name,exact:true}).click();
  await expect(tabs.getByRole("button",{name,exact:true})).toHaveAttribute("aria-pressed","true");
  if(width<768){
   await expect.poll(()=>tabs.evaluate(el=>{
    const selected=el.querySelector('button[aria-pressed="true"]')!;
    const other=el.querySelector('button[aria-pressed="false"]')!;
    const active=getComputedStyle(selected),inactive=getComputedStyle(other);
    const pseudo=getComputedStyle(el,"::after");
    return active.borderBottomWidth==="2px"&&active.borderBottomColor!==inactive.borderBottomColor&&(pseudo.content==="none"||pseudo.content==="normal");
   })).toBe(true);
  }
  expect(await tabs.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 }
});

for(const width of [320,390,430,1440]) test(`minimal calendar action groups fit at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto("/recovery-preview/operations");
 for(const name of ["공개 학사일정","공개 주간계획"]){
  await page.getByRole("button",{name,exact:true}).click();
  const toolbar=page.locator(".calendar-reader-shell .schedule-reader-toolbar");
  const dates=toolbar.getByRole("group",{name:"날짜 이동"});
  const actions=toolbar.getByRole("group",{name:"일정 도구"});
  await expect(dates).toBeVisible();
  await expect(actions).toBeVisible();
  for(const group of [dates,actions]){
   const geometry=await group.evaluate(el=>{
    const buttons=Array.from(el.querySelectorAll("button")).filter(b=>b.getBoundingClientRect().width>0).map(b=>b.getBoundingClientRect());
    const gap=parseFloat(getComputedStyle(el).getPropertyValue("--ui-tool-group-gap"));
    return {gap:buttons.slice(1).every((b,i)=>Math.abs(b.left-buttons[i].right-gap)<=1),height:buttons.every(b=>Math.abs(b.height-buttons[0].height)<=1),touch:buttons.every(b=>b.width>=43&&b.height>=43)};
   });
   expect(geometry.gap&&geometry.height).toBe(true);
   if(width<768)expect(geometry.touch).toBe(true);
  }
  expect(await toolbar.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const more=actions.getByRole("button",{name:"일정 더보기"});
  await more.click();await expect(more).toHaveAttribute("aria-expanded","true");
  await more.click();await expect(more).toHaveAttribute("aria-expanded","false");
 }
});

for(const width of [390,1440]) test(`annual calendar uses the shared basic-schedule panel at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/operations");
  await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학사일정",exact:true}).click();
  const workbench=page.locator(".ar-annual-workbench");
  const rail=workbench.getByRole("complementary",{name:"기본 학사일정 및 수업일수"});
  const calendar=workbench.getByRole("region",{name:"연간 학사력",exact:true});
  await expect(calendar).toBeVisible();
  const toggle=page.getByRole("button",{name:"기본 학사일정",exact:true});
  if(width<768){
    await expect(rail).toBeHidden();
    await expect(toggle).toBeVisible();
    await toggle.click();
  }else await expect(toggle).toBeHidden();
  await expect(rail).toBeVisible();
  await expect(rail.getByRole("textbox",{name:"시업식/입학식",exact:true})).toBeVisible();
  await expect(rail.getByRole("textbox",{name:"겨울방학 시작일",exact:true})).toBeVisible();
  await expect(rail.locator(".ep-mini-chart")).toHaveCount(2);
  const tiles=rail.getByRole("region",{name:"월별 수업일수",exact:true});
  await expect(tiles.locator(":scope > div")).toHaveCount(12);
  await expect(tiles).toHaveAttribute("data-layout","tiles");
  await expect(page.locator(".ar-annual-combined-toolbar")).toHaveAttribute("data-toolbar-layout","slots");
  const left=(await rail.boundingBox())!;
  const right=(await calendar.boundingBox())!;
  if(width>=768) expect(left.x+left.width).toBeLessThan(right.x);
  else {expect(left.y+left.height).toBeLessThanOrEqual(right.y+1);await toggle.click();await expect(rail).toBeHidden();}
});

test("direct winter dates preview, save, cancel and clear the academic calendar",async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto("/recovery-preview/operations");
  await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학사일정",exact:true}).click();
  const rail=page.getByRole("complementary",{name:"기본 학사일정 및 수업일수"});
  const from=rail.getByRole("textbox",{name:"겨울방학 시작일",exact:true});
  const to=rail.getByRole("textbox",{name:"겨울방학 종료일",exact:true});
  const table=page.locator(".ar-annual");
  const cell=table.locator('button[aria-label^="2027-12-30 "]');
  const summary=page.getByRole("region",{name:"수업일수 요약"});
  const before=await summary.innerText();
  const enter=async()=>{await from.fill("1230");await from.press("Tab");await to.fill("1.31");await to.press("Enter");};
  await enter();
  await expect(cell.locator("..")).toHaveAttribute("data-basic-preview","add");
  await expect(cell).not.toHaveClass(/ar-day-vacation/);
  await expect(summary).not.toHaveText(before);
  await expect(from).toHaveValue("12.30");await expect(to).toHaveValue("01.31");
  await rail.getByRole("button",{name:"취소",exact:true}).click();
  await expect(cell.locator("..")).not.toHaveAttribute("data-basic-preview", "add");
  await expect(from).toHaveValue("");
  await expect(summary).toHaveText(before);
  await enter();
  const projected=await summary.innerText();
  await rail.getByRole("button",{name:"저장",exact:true}).click();
  await expect(cell).toHaveClass(/ar-day-vacation/);
  await expect(cell.locator("..")).not.toHaveAttribute("data-basic-preview","add");
  await expect(summary).toHaveText(projected);
  await from.fill("");await from.press("Tab");await to.fill("");await to.press("Enter");
  await expect(cell.locator("..")).toHaveAttribute("data-basic-preview","remove");
  await expect(cell).toHaveClass(/ar-day-vacation/);
  await rail.getByRole("button",{name:"저장",exact:true}).click();
  await expect(cell).not.toHaveClass(/ar-day-vacation/);
  await expect(cell.locator("..")).not.toHaveAttribute("data-basic-preview","remove");
  await expect(summary).toHaveText(before);
});

for(const width of [390,1440]) test(`annual calendar excludes detailed events at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/operations");
  await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학사일정",exact:true}).click();
  const toolbar=page.locator(".ar-annual-combined-toolbar");
  const calendar=page.getByRole("region",{name:"연간 학사력",exact:true});
  await expect(toolbar.getByText("전체 일정",{exact:true})).toHaveCount(0);
  await expect(toolbar.getByText("학사일만",{exact:true})).toHaveCount(0);
  await expect(calendar.getByText("진로 체험의 날",{exact:true})).toHaveCount(0);
  await expect(calendar.locator('.ar-annual button[aria-label^="2027-03-05 재량휴업일"]')).toHaveCount(1);
  await page.getByRole("navigation",{name:"학사일정 편성 단계"}).getByRole("button",{name:"2. 행사 편성",exact:true}).click();
  await expect(page.getByRole("button",{name:"행사 등록",exact:true})).toBeVisible();
});
