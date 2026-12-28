import {test,expect} from "@playwright/test";
for(const width of [320,390,430,1440]){
 test(`schedule management controls at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  // The operations lab mounts modules directly. Check access in the workspace first.
  await page.goto("/recovery-preview/mobile-access/calendar/manage");
  const notice=page.getByRole("region",{name:"PC 전용 기능"});
  if(width<768){
   await expect(notice).toBeVisible();
   await expect(notice.getByRole("link",{name:"조회 화면으로 이동"})).toHaveAttribute("href",/\/calendar\?year=2027$/);
   await expect(page.locator(".schedule-management")).toHaveCount(0);
  }else{
   await expect(notice).toHaveCount(0);
   await expect(page.locator(".schedule-management")).toBeVisible();
   await expect(page.getByRole("button",{name:"2. 교육활동 편성",exact:true})).toBeVisible();
  }
  await page.goto("/recovery-preview/operations");
  const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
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
  await expect(date).toHaveCount(0);
  await toolbar.getByRole("button",{name:"일정 더보기"}).click();
  await toolbar.locator(".reader-period-picker").click();
  const months=page.getByRole("dialog",{name:"월간 이동"});
  await expect(months.locator('[data-period="month"] button')).toHaveCount(12);
  await page.keyboard.press("Escape");
  await expect(months).toBeHidden();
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
  await expect(toolbar.getByRole("button",{name:/사이드바 (접기|펼치기)/})).toHaveCount(0);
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
   await expect(toolbar.getByRole("button",{name:/^(목록|달력)으로 보기$/})).toHaveCount(0);
   await expect(toolbar.getByRole("button",{name:"일정 등록",exact:true})).toHaveCount(0);
   const controls=toolbar.locator(".ep-toolbar-trailing");
   const leading=toolbar.locator(".ep-toolbar-leading");
   const [trailingBox, leadingBox]=await Promise.all([controls.boundingBox(), leading.boundingBox()]);
   expect(trailingBox!.y).toBeGreaterThanOrEqual(leadingBox!.y+leadingBox!.height-1);
   const geometry=await controls.evaluate(el=>{
     const items=Array.from(el.querySelectorAll(":scope > .ep-toolbar-slot")).map(node=>node.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
     const bounds=el.getBoundingClientRect();
     return {nonOverlap:items.slice(1).every((r,i)=>r.top>=items[i].bottom-1||r.left>=items[i].right-1),fits:items.every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1)};
   });
   expect(geometry).toEqual({nonOverlap:true,fits:true});
   await expect(toolbar.locator('input[type="date"]')).toBeHidden();
   await expect(toolbar.getByRole("button",{name:"업무계획 관리"})).toBeHidden();
   await expect(main).toBeVisible();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
   await expect(toolbar.getByRole("group",{name:"일정 표시 방식"})).toBeHidden();
   await expect(toolbar.getByRole("button",{name:/^(목록|달력)으로 보기$/})).toHaveCount(0);
   await expect(toolbar.getByRole("button",{name:"주말 표시"})).toHaveCount(0);
   await expect(toolbar.locator('input[type="date"]')).toBeHidden();
   await expect(toolbar.getByRole("button",{name:"업무계획 관리"})).toBeVisible();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
 }else{
   await expect(toolbar.getByRole("button",{name:"목록으로 보기"})).toHaveCount(0);
   await expect(main).toBeVisible();
   await expect(toolbar.getByRole("group",{name:"일정 표시 방식"})).toBeHidden();
   await toolbar.getByRole("button",{name:"일정 더보기"}).click();
   await expect(toolbar.getByRole("button",{name:"인쇄",exact:true})).toBeVisible();
   await expect(toolbar.getByRole("button",{name:"주말 표시"})).toHaveCount(0);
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
   const geometry=await controls.evaluate(el=>({
     scroll:el.scrollWidth,client:el.clientWidth,background:getComputedStyle(el).backgroundColor,
   }));
   await expect(controls).toBeInViewport({ratio:1});
   expect(geometry.client).toBeGreaterThan(180);
   expect(geometry.background).not.toBe("rgba(0, 0, 0, 0)");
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
    activatedAt:"2027-03-01",version:1,departments:["교무부","학생부"],operations:["당직"],changes:[],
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
  await cards.filter({hasText:"교직원 전체 회의 및 교육과정 운영 협의"}).getByRole("button").click();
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
  await reader.getByRole("button",{name: /날짜 선택$/}).click();
  const picker=page.getByRole("dialog");
  await expect(picker).toBeVisible();
  await expect(reader.locator(".schedule-secondary-controls")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(more).toHaveAttribute("aria-expanded","false");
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

for(const width of [320,390,430,1440]) test(`work reader fill follows the selected button at ${width}px`,async({page})=>{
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
    return active.borderBottomWidth==="0px"&&active.backgroundColor!==inactive.backgroundColor&&(pseudo.content==="none"||pseudo.content==="normal");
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
  const actions=toolbar.locator(width<768?'[data-toolbar-slot="icons"]':'[data-toolbar-slot="more"]');
  await expect(actions.getByRole("button",{name:width<768?"검색 열기":"일정 더보기"})).toBeVisible();
  await expect(toolbar.getByRole("button",{name:/사이드바 (접기|펼치기)|목록으로 보기/})).toHaveCount(0);
  await expect(dates).toBeVisible();
  await expect(actions).toBeVisible();
  for(const group of [dates,actions]){
   const geometry=await group.evaluate(el=>{
    const buttons=Array.from(el.querySelectorAll("button")).filter(b=>b.getBoundingClientRect().width>0).map(b=>b.getBoundingClientRect());
    const gap=el.classList.contains("reader-date-actions")?parseFloat(getComputedStyle(el).getPropertyValue("--ui-tool-group-gap")):0;
    return {gap:buttons.slice(1).every((b,i)=>Math.abs(b.left-buttons[i].right-gap)<=1),height:buttons.every(b=>Math.abs(b.height-buttons[0].height)<=1),touch:buttons.every(b=>b.width>=43&&b.height>=43)};
   });
   expect(geometry.gap&&geometry.height).toBe(true);
   if(width<768)expect(geometry.touch).toBe(true);
  }
  expect(await toolbar.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  const more=toolbar.locator('[data-toolbar-slot="more"]').getByRole("button",{name:"일정 더보기"});
  await more.click();await expect(more).toHaveAttribute("aria-expanded","true");
  await more.click();await expect(more).toHaveAttribute("aria-expanded","false");
 }
});


test("calendar date index and next event follow the visible period", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "공개 학사일정", exact: true }).click();
  const reader = page.locator(".calendar-reader-shell");
  const index = reader.getByRole("region", { name: "일정 있는 날" });
  await expect(index.getByRole("button")).toHaveCount(3);
  await expect(reader.locator(".official-work-mini-grid [data-has-schedule]")).toHaveCount(0);
  await index.getByRole("button", { name: /3월 1일/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("삼일절");
  await page.setViewportSize({ width: 320, height: 700 });
  await dialog.getByRole("button", { name: "다음 일정" }).click();
  await expect(dialog).toContainText("진로 체험의 날");
  await page.keyboard.press("Escape");
  await expect(index).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(index).toBeVisible();
  await reader.getByRole("button", { name: "미니 달력 다음 달" }).click();
  await expect(index).toBeHidden();
});

test("weekdays sit above dates and calendar space adapts to the viewport",async ({page})=>{
 await page.clock.setFixedTime(new Date("2027-03-23T01:00:00Z"));
 await page.setViewportSize({width:844,height:540});
 await page.goto("/recovery-preview/operations");
 await page.evaluate(()=>{document.documentElement.dataset.textSize="large";});
 const testWeek=async (selector:string, widths: readonly number[] = [320,375,390,430,768,844,1024,1440])=>{
  for (const width of widths){
   await page.setViewportSize({width,height:700});
   const buttons=page.locator(selector).locator(":is(.home-week-date,.calendar-desktop-day,.mobile-calendar-span-day):visible");
   await expect(buttons).toHaveCount(7);
   const labels=page.locator(selector).locator(":is(.home-week-date > span,.school-reader-calendar thead th,.mobile-calendar-weekdays > span):visible");
   await expect(labels).toHaveText(["일","월","화","수","목","금","토"]);
   const weekdays=await labels.evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
   const aligned=await buttons.evaluateAll((nodes,days)=>nodes.every((el,index)=>{
    const weekday=days[index];
    const date=el.querySelector("time")!.getBoundingClientRect();
    return weekday.bottom<=date.top+1
     && Math.abs(weekday.left+weekday.width/2-date.left-date.width/2)<2
     && el.getBoundingClientRect().height>=44;
   }),weekdays);
   expect(aligned,selector+" "+width).toBe(true);
  }
 };
 const home=page.locator(".hw-weekly");
 for (let i=0;i<3;i++) await home.getByRole("button",{name:"다음 주",exact:true}).click();
 await expect(home.locator(".hw-weekly-date time").first()).toHaveText("21");
 for (const width of [768,844,1024,1440]){
  await page.setViewportSize({width,height:700});
  await expect(home.locator(".hw-weekly-wd")).toHaveText(["일","월","화","수","목","금","토"]);
  await expect(home.locator(".hw-weekly-date")).toHaveCount(7);
 }
 await page.setViewportSize({width:844,height:540});
 await page.getByRole("button",{name:"공개 학사일정",exact:true}).click();
 const reader=page.locator(".calendar-reader-shell");
 const sidebar=reader.locator(".calendar-reader-sidebar");
 await expect(sidebar).toBeVisible();
 await expect(reader.locator(".school-calendar-desktop")).toBeVisible();
 const row=reader.locator(".school-calendar-date-row").first();
 await row.hover();
 await expect(row).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
 const board=(await reader.locator(".school-calendar-desktop").boundingBox())!;
 const mini=(await sidebar.boundingBox())!;
 const container=(await reader.boundingBox())!;
 expect(board.x).toBeGreaterThanOrEqual(mini.x+mini.width-1);
 expect(board.x+board.width).toBeLessThanOrEqual(container.x+container.width+1);
 await reader.getByRole("button",{name:"주간",exact:true}).click();
 for (let i=0;i<3;i++) await reader.getByRole("button",{name:"다음 기간",exact:true}).click();
 await expect(reader.locator(".calendar-desktop-day").first()).toHaveText("21");
 await testWeek(".calendar-reader-shell");
 await expect(sidebar).toBeVisible();
 await page.setViewportSize({width:844,height:540});
 await expect(reader.getByRole("button",{name:/사이드바 (접기|펼치기)/})).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(845);
 const selected=reader.locator('.calendar-desktop-day[aria-pressed="true"]');
 await selected.press("Enter");
 await expect(page.getByRole("dialog")).toBeVisible();
 await page.keyboard.press("Escape");
});

for (const [label, targetDate, expected] of [
  ["cross month", null, "2월 28일 – 3월 6일"],
  ["same month", "2027-12-22", "12월 19일 – 12월 25일"],
  ["cross year", "2027-12-30", "12월 26일 – 1월 1일"],
] as const) {
  test(`weekly work plan toolbar keeps ${label} date range on a single line across PC widths`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/recovery-preview/mobile-access/plans");
    const toolbar = page.locator(".calendar-reader-shell .schedule-reader-toolbar");
    const picker = toolbar.locator(".reader-period-picker");
    if (targetDate) {
      await picker.click();
      const weeks=page.getByRole("dialog",{name:"주간 이동"});
      const month=weeks.locator(".reader-week-picker-heading h3");
      const wanted=targetDate.slice(0,4)+"년 "+Number(targetDate.slice(5,7))+"월";
      for (let i=0;i<12 && await month.innerText()!==wanted;i++)
        await weeks.getByRole("button",{name:"다음 달",exact:true}).click();
      await expect(month).toHaveText(wanted);
      await weeks.locator(".reader-week-choice").filter({has:page.locator("span:not([data-adjacent])").filter({hasText:new RegExp("^"+Number(targetDate.slice(-2))+"$")})}).click();
      await expect(weeks).toBeHidden();
    }
    await expect(picker).toHaveText(expected);
    for (const width of [1920, 1600, 1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      const metrics = await toolbar.evaluate((el) => {
        const title = el.querySelector(".reader-period-picker")!;
        const range = document.createRange();
        range.selectNodeContents(title.firstChild!);
        const lines = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.y))).size;
        const nav = el.querySelector(".reader-period-nav")!.getBoundingClientRect();
        const search = el.querySelector('[data-toolbar-slot="search"]')!.getBoundingClientRect();
        return {
          lines,
          navRight: nav.right,
          searchLeft: search.left,
          searchWidth: search.width,
          overflow: el.scrollWidth - el.clientWidth,
        };
      });
      expect(metrics.lines, `${label} @ ${width}px`).toBe(1);
      expect(metrics.searchWidth, `${label} @ ${width}px`).toBeGreaterThanOrEqual(120);
      expect(metrics.overflow, `${label} @ ${width}px`).toBeLessThanOrEqual(1);
    }
  });
}

test("mobile work plan places full-width 일정 추가 below selected day agenda in week and month views and hides legacy notices", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const c = operationsPreviewContext();
  c.schoolPublications = [];
  c.sharedWork = {
    activatedAt: "2027-03-01",
    version: 1,
    departments: ["교무부", "연구부"],
    operations: ["당직"],
    changes: [],
    entries: [
      { item: { id: "duty-1", date: "2027-03-02", department: "교무부", kind: "당직", text: "김교사" }, owner: c.userId, version: 1, deleted: false },
      { item: { id: "trip-1", date: "2027-03-02", department: "연구부", kind: "출장", text: "교육청 연수", participants: "이교사" }, owner: c.userId, version: 1, deleted: false },
      { item: { id: "work-1", date: "2027-03-02", department: "교무부", kind: "업무", text: "교직원 협의회" }, owner: c.userId, version: 1, deleted: false },
      { item: { id: "legacy-notice", date: "2027-03-02", department: "교무부", kind: "협의사항", text: "구 공지 항목" }, owner: c.userId, version: 1, deleted: false },
    ],
  };
  await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
  await page.addInitScript((data) => localStorage.setItem("eduplan-operations-rehearsal-v1", data), JSON.stringify(c));
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "공개 주간계획", exact: true }).click();
  const reader = page.locator(".schedule-surface[data-work-plan]");
  await expect(reader.getByText("구 공지 항목")).toHaveCount(0);
  await expect(reader.getByText(/공지·협의사항/)).toHaveCount(0);

  const weekSection = reader.locator("#mobile-agenda-2027-03-02");
  await expect(weekSection).toBeVisible();
  const orderOk = await weekSection.evaluate((sec) => {
    const h3 = sec.querySelector("h3")!.getBoundingClientRect();
    const duty = sec.querySelector('[data-operation="당직"]')!.getBoundingClientRect();
    const trip = sec.querySelector('[data-operation="출장"]')!.getBoundingClientRect();
    const list = sec.querySelector("ul")!.getBoundingClientRect();
    const add = sec.querySelector(".work-agenda-add-button")!.getBoundingClientRect();
    const addStyle = getComputedStyle(sec.querySelector(".work-agenda-add-button")!);
    return {
      order: h3.bottom <= duty.top + 2 && duty.bottom <= trip.top + 2 && trip.bottom <= list.top + 2 && list.bottom <= add.top + 2,
      fullWidth: add.width >= sec.getBoundingClientRect().width - 4,
      nonFixed: addStyle.position === "static" || addStyle.position === "relative",
      hasGrayBg: addStyle.backgroundColor !== "rgba(0, 0, 0, 0)" && addStyle.backgroundColor !== "rgb(255, 255, 255)",
    };
  });
  expect(orderOk).toEqual({ order: true, fullWidth: true, nonFixed: true, hasGrayBg: true });

  // Empty day still shows bottom 일정 추가 and pre-fills that selected date.
  await reader.locator('.mobile-calendar-span-day[data-date="2027-03-03"]').click();
  const emptySection = reader.locator("#mobile-agenda-2027-03-03");
  const emptyAdd = emptySection.getByRole("button", { name: "일정 추가", exact: true });
  await expect(emptyAdd).toBeVisible();
  await emptyAdd.click();
  const form = page.getByRole("dialog", { name: "업무 일정 등록" });
  await expect(form.getByLabel("업무 날짜")).toHaveValue("2027-03-03");
  await form.getByRole("button", { name: "닫기" }).click();

  // Month view sheet shares the exact same bottom 일정 추가 placement.
  await reader.getByRole("button", { name: "월중계획", exact: true }).click();
  await reader.locator('.mobile-calendar-span-day[data-date="2027-03-02"]').click();
  const sheet = page.getByRole("dialog").filter({ has: page.locator(".calendar-reader-agenda-dialog") });
  await expect(sheet.getByRole("button", { name: "선택 날짜 일정 등록" })).toHaveCount(0);
  await expect(sheet.locator("#agenda-2027-03-02").getByRole("button", { name: "일정 추가", exact: true })).toBeVisible();
});

