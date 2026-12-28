import {test,expect} from "@playwright/test";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";

for(const width of [1280,1600]) test(`desktop home lesson cards keep equal heights at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 await expect(home).toBeVisible();
 const lessonCard=home.locator(".home-lessons-widget");
 const grid=home.locator(".home-period-grid");
 await expect(grid).toBeVisible();
 const before=await lessonCard.evaluate(el=>el.getBoundingClientRect().height);
 const cards=grid.locator(".home-period-card");
 expect(await cards.count()).toBeGreaterThan(0);
 const heights=await cards.evaluateAll(els=>els.map(el=>el.getBoundingClientRect().height));
 expect(heights.every(h=>h===44)).toBe(true);
 await expect(home.locator(".home-lesson-list-details")).toHaveCount(0);
 const first=grid.locator("button.home-period-card").first();
 if(await first.count()){
  await first.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
 }
 expect(await lessonCard.evaluate(el=>el.getBoundingClientRect().height)).toBe(before);
});

for (const width of [800,1024,1280,1440,1588,1600,1920]) test(`home weekly calendar cannot overlap day detail at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 const agenda=home.locator(".home-weekly-agenda");
 const grid=agenda.locator(".home-week-grid");
 const detail=home.locator(".home-week-detail");
 await expect(grid).toBeVisible();
 await expect(grid.locator(".home-week-date")).toHaveCount(7);
 // Home weekly calendar intentionally omits the weekend-hiding toggle.
 await expect(agenda.getByRole("button",{name:"주말 표시"})).toHaveCount(0);
 const check=async(expectDetailVisible:boolean)=>{
  const geometry=await grid.evaluate(el=>{
   const bounds=el.getBoundingClientRect();
   const section=el.closest(".home-calendar-stack")!;
   const detailEl=section.querySelector(".home-week-detail") as HTMLElement | null;
   const detailRect=detailEl ? detailEl.getBoundingClientRect() : null;
   const columns=Array.from(el.querySelectorAll(".home-week-column")).map(col=>col.getBoundingClientRect().bottom);
   const events=Array.from(el.querySelectorAll(".home-week-event")).map(event=>{const title=event.querySelector(".schedule-department-title")!;return {bottom:event.getBoundingClientRect().bottom,wrap:getComputedStyle(title).flexWrap}});
   return {height:bounds.height,bottom:bounds.bottom,detailTop:detailRect?.top ?? 0,detailHeight:detailRect?.height ?? 0,columns,events};
  });
  expect(geometry.height).toBeGreaterThanOrEqual(174);
  expect(geometry.height).toBeLessThan(210);
  if(expectDetailVisible){
   expect(geometry.detailHeight).toBeGreaterThan(0);
   expect(geometry.detailTop).toBeGreaterThanOrEqual(geometry.bottom);
  }
  expect(geometry.columns.every(y=>y<=geometry.bottom+1)).toBe(true);
  expect(geometry.events.every(event=>event.bottom<=geometry.bottom+1&&event.wrap==="nowrap")).toBe(true);
 };
 await check(width >= 1200);
 await agenda.getByRole("button",{name:"다음 주",exact:true}).click();
 await check(true);
 await agenda.getByRole("button",{name:"이전 주",exact:true}).click();
 await check(width >= 1200);
 const containers=home.locator(".home-weekly-agenda,.home-week-detail-list,.home-dashboard-side > .my-tasks,.home-week-and-tasks .task-dashboard-body,.home-today-grid > .personal-widget");
 const measurements=await containers.evaluateAll(elements=>elements.filter(el=>el.getBoundingClientRect().height>0).map(el=>({name:el.className,overflow:getComputedStyle(el).overflowY,scroll:el.scrollHeight,client:el.clientHeight})));
 for(const metric of measurements){
  expect(["scroll","auto","hidden","clip"],String(metric.name)).not.toContain(metric.overflow);
  expect(metric.scroll,String(metric.name)).toBeLessThanOrEqual(metric.client+2);
 }
 if(width >= 1200){
  const last=detail.locator(".home-week-detail-list > li").last();
  if(await last.count()){
   const sectionBox=await detail.boundingBox();
   const lastBox=await last.boundingBox();
   expect(lastBox!.y+lastBox!.height).toBeLessThanOrEqual(sectionBox!.y+sectionBox!.height);
  }
 }
});

test("home preserves PC 3-col layout, Tablet horizontal workspace + 4:6 lessons/agenda, and Mobile focused layout",async({page})=>{
 // PC (1440px): Left Lessons | Center Weekly+Detail | Right Personal Workspace + Tasks + Standalone Meal
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 const workspaceCard=home.locator(".personal-workspace-card");
 const lessons=home.locator(".home-lessons-widget");
 const calendar=home.locator(".home-weekly-agenda");
 const detail=home.locator(".home-week-detail");
 const tasks=home.locator(".home-dashboard-side > .my-tasks");
 const meal=home.locator(".home-meal-widget");
 await expect(workspaceCard).toBeVisible();
 await expect(workspaceCard).toContainText("선생님");
 await expect(workspaceCard).toContainText("국어 · 교무지원부");
 await expect(workspaceCard.locator(".personal-workspace-fav-item")).toHaveCount(6);
 await expect(calendar).toBeVisible();
 await expect(detail).toBeVisible();
 await expect(tasks).toBeVisible();
 await expect(meal).toBeVisible();
 await expect(home.locator(".home-mobile-today-agenda")).toBeHidden();
 await expect(home.locator(".home-shortcuts")).toHaveCount(0);

 const [pcLessons, pcCal, pcDay, pcWs, pcTask, pcMeal] = await Promise.all([
  lessons.boundingBox(), calendar.boundingBox(), detail.boundingBox(),
  workspaceCard.boundingBox(), tasks.boundingBox(), meal.boundingBox(),
 ]);
 expect(pcCal!.x).toBeGreaterThanOrEqual(pcLessons!.x + pcLessons!.width);
 expect(pcDay!.y).toBeGreaterThanOrEqual(pcCal!.y + pcCal!.height);
 expect(pcWs!.x).toBeGreaterThanOrEqual(pcCal!.x + pcCal!.width);
 expect(pcTask!.y).toBeGreaterThanOrEqual(pcWs!.y + pcWs!.height);
 expect(pcMeal!.y).toBeGreaterThanOrEqual(pcTask!.y + pcTask!.height);

 // Tablet (900px): Horizontal Personal Workspace (4:6, 3x2) -> 4:6 Lessons + Today Agenda -> Weekly -> Tasks -> Meal
 await page.setViewportSize({width:900,height:900});
 const todayAgenda=home.locator(".home-mobile-today-agenda");
 await expect(todayAgenda).toBeVisible();
 await expect(calendar).toBeVisible();
 await expect(tasks).toBeVisible();
 await expect(meal).toBeVisible();
 const [tWs, tLessons, tAgenda, tCal, tTask, tMeal] = await Promise.all([
  workspaceCard.boundingBox(), lessons.boundingBox(), todayAgenda.boundingBox(),
  calendar.boundingBox(), tasks.boundingBox(), meal.boundingBox(),
 ]);
 // Horizontal personal workspace: profile on left, favorites on right
 const [tProf, tFav] = await Promise.all([
  workspaceCard.locator(".personal-workspace-profile").boundingBox(),
  workspaceCard.locator(".personal-workspace-favorites").boundingBox(),
 ]);
 expect(tFav!.x).toBeGreaterThanOrEqual(tProf!.x + tProf!.width - 1);
 expect(tLessons!.y).toBeGreaterThanOrEqual(tWs!.y + tWs!.height);
 expect(tAgenda!.x).toBeGreaterThanOrEqual(tLessons!.x + tLessons!.width);
 expect(Math.abs(tAgenda!.y - tLessons!.y)).toBeLessThanOrEqual(2);
 expect(tAgenda!.width).toBeGreaterThan(tLessons!.width);
 expect(tCal!.y).toBeGreaterThanOrEqual(Math.max(tLessons!.y + tLessons!.height, tAgenda!.y + tAgenda!.height) - 1);
 expect(tTask!.y).toBeGreaterThanOrEqual(tCal!.y + tCal!.height - 1);
 expect(tMeal!.y).toBeGreaterThanOrEqual(tTask!.y + tTask!.height - 1);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(900);

 // Mobile (390px): Personal Workspace -> 2-col Lessons + Today Agenda -> 1-line Meal (NO Weekly, NO Tasks)
 await page.setViewportSize({width:390,height:844});
 await expect(workspaceCard).toBeVisible();
 await expect(lessons).toBeVisible();
 await expect(todayAgenda).toBeVisible();
 await expect(meal).toBeVisible();
 await expect(calendar).toHaveCount(0);
 await expect(tasks).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for(const width of [320,390,1440]) test(`home time line includes minutes without overflow at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const clock=page.locator(".home-current-time time");
 await expect(clock).toHaveText("08:57");
 await expect(clock).toHaveCSS("font-variant-numeric","tabular-nums");
 const geometry=await clock.evaluate(el=>({right:el.getBoundingClientRect().right,parentRight:el.parentElement!.getBoundingClientRect().right}));
 expect(geometry.right).toBeLessThanOrEqual(geometry.parentRight+1);
});

for (const width of [320,360,375,390,414,430,800]) test(`home lesson overview is compact and details remain accessible at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 const grid=home.locator(".home-period-grid");
 await expect(grid).toBeVisible();
 await expect(home.locator(".home-lesson-list-details")).toHaveCount(0);
 await expect(home.locator(".home-next-action")).toHaveCount(0);
 await expect(home.locator(".home-clock-time")).toBeVisible();
 await expect(home.locator(".home-clock-time")).toHaveText("08:57:00");
 await expect(home.locator(".daily-clock")).toHaveCount(0);
 await expect(home.locator(".home-operation-notice")).toHaveCount(0);
 const cards=grid.locator("button.home-period-card");
 expect(await cards.count()).toBeGreaterThan(0);
 const expectedRowHeight = width < 768 ? 36 : 44;
 const geometry=await grid.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,cardHeights:[...el.querySelectorAll(".home-period-card")].map(c=>c.getBoundingClientRect().height)}));
 expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1);
 expect(geometry.cardHeights.every(h=>h===expectedRowHeight)).toBe(true);
 const slots = await grid.locator(".home-period-card").evaluateAll(nodes => nodes.map(n => {
   const { width: w, top } = n.getBoundingClientRect();
   return { width: w, top };
 }));
 expect(slots.every(slot => slot.width >= 44)).toBe(true);
 expect(new Set(slots.map(slot => slot.top)).size).toBe(slots.length);
 const rowGeometry=await grid.locator(":scope > li").evaluateAll(rows=>rows.map(row=>{
   const a=row.querySelector(".home-period-number")!.getBoundingClientRect();
   const b=row.querySelector(".home-period-card")?.getBoundingClientRect();
   return {h:a.height,w:a.width,cardW:b?.width ?? null,sameRow:!b||(a.height===b.height&&a.top===b.top)};
 }));
 // All period labels share a uniform width across rows; on mobile period label stays compact to give lesson cards room.
 const labelWidths = rowGeometry.map(r => Math.round(r.w));
 expect(Math.max(...labelWidths) - Math.min(...labelWidths)).toBeLessThanOrEqual(1);
 expect(rowGeometry.every(row => row.sameRow && row.h === expectedRowHeight)).toBe(true);
 if (width < 768) {
   expect(rowGeometry.every(row => row.cardW === null || row.cardW > row.w)).toBe(true);
   const lunchShort = grid.locator(".home-period-label-short");
   if (await lunchShort.count()) {
     await expect(lunchShort.first()).toBeVisible();
     await expect(lunchShort.first()).toHaveText("점심");
     await expect(grid.locator(".home-period-label-full").first()).toBeHidden();
   }
 } else {
   expect(rowGeometry.every(row => row.cardW === null || Math.abs(row.w - row.cardW) < 1)).toBe(true);
 }
 await cards.first().click();
 const dialog=page.getByRole("dialog");
 await expect(dialog).toHaveAttribute("data-presentation","sheet");
 await expect(dialog.locator(".home-period-detail-list > li").first()).toBeVisible();
 await page.keyboard.press("Escape");

 await expect(home.locator(".home-meal-widget")).toHaveCount(1);
 if (width >= 768) {
   await expect(home.locator(".home-weekly-agenda")).toBeVisible();
 } else {
   await expect(home.locator(".home-weekly-agenda")).toHaveCount(0);
 }
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

for(const width of [390,1440]) test(`selective home usage can hide and restore widgets at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 const select=page.getByLabel("선택적 사용 실습",{exact:true});
 for(const [scenario,lessons,agenda,tasks] of [
  ["all",true,true,true],["calendar",false,true,false],["timetable",true,false,false],
  ["teaching",false,false,false],["none",false,false,false],["all",true,true,true],
 ] as const){
  await select.selectOption(scenario);
  await expect(home.locator(".home-lessons-widget")).toHaveCount(lessons?1:0);
  if (width >= 768) {
   await expect(home.locator(".home-weekly-agenda")).toHaveCount(agenda?1:0);
   await expect(home.locator(".home-week-detail")).toHaveCount(agenda?1:0);
   await expect(home.locator(".home-dashboard-side > .my-tasks")).toHaveCount(tasks?1:0);
  } else {
   await expect(home.locator(".home-weekly-agenda")).toHaveCount(0);
   await expect(home.locator(".home-dashboard-side > .my-tasks")).toHaveCount(0);
   await expect(home.locator(".home-mobile-today-agenda")).toHaveCount(agenda?1:0);
  }
  await expect(home.locator(".personal-workspace-card")).toHaveCount(1);
  await expect(home.locator(".home-meal-widget")).toHaveCount(1);
  await expect(home.locator(".home-live-clock")).toBeVisible();
  await expect(home.locator(".home-shortcuts")).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
});

test("home lessons omit top change banner while showing per-period badges and modal details",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/operations-large");
 await page.getByLabel("홈 검증 날짜",{exact:true}).selectOption("special");
 const home=page.locator(".personal-day");
 await expect(home.locator(".home-operation-notice")).toHaveCount(0);
 await expect(home.locator(".daily-clock")).toHaveCount(0);
 const changedCards=home.locator(".home-period-card[data-operation-badge]");
 const changedBadges=changedCards.locator(".home-period-badge").filter({hasText:/^(단축|시각 변경)$/});
 await expect(changedBadges).toHaveCount(2);
 await expect(changedBadges.nth(0)).toBeVisible();
 await expect(changedBadges.nth(1)).toBeVisible();
 await changedCards.first().click();
 const dialog=page.getByRole("dialog");
 await expect(dialog).toBeVisible();
 await expect(dialog).toContainText("시각 변경");
 await page.keyboard.press("Escape");
 await expect(home.locator(".home-lesson-actions > .widget-link")).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("home compact week uses grouped dates, distinguishes daily rows from period bars, and always shows 7 days",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 const agenda=page.locator(".home-weekly-agenda");
 const toolbar=agenda.locator(".reader-period-nav[data-grouped]");
 await expect(toolbar).toBeVisible();
 await expect(toolbar.getByRole("group",{name:"날짜 이동"})).toBeVisible();
 await expect(toolbar.getByRole("button",{name:"주말 표시"})).toHaveCount(0);
 const grid=agenda.locator(".home-week-grid");
 await expect(grid).toBeVisible();
 await expect(grid.locator(".home-week-date")).toHaveCount(7);
 const daily=grid.locator(".home-week-event:not([data-period])");
 if(await daily.count()){
  await expect(daily.first()).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
  await expect(daily.first()).toHaveCSS("border-bottom-width","0px");
  await daily.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
 }
 await agenda.getByRole("button",{name:"다음 주",exact:true}).click();
 await agenda.getByRole("button",{name:"오늘",exact:true}).click();
 await expect(page.locator(".home-week-detail")).toContainText("오늘의 일정");
});

test("standalone tasks use multi-list sidebar, global search, mobile picker and stay synced with the home widget",async({page})=>{
 await page.clock.setFixedTime(new Date("2027-03-02T03:00:00Z"));
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"할 일 화면 실습",exact:true}).click();
 const tasks=page.locator(".ep-tasks-page");
 const sidebar=tasks.locator(".ep-tasks-sidebar");
 const main=tasks.locator(".ep-tasks-main");
 await expect(sidebar).toBeVisible();
 await expect(tasks.getByRole("heading",{name:"나의 할 일",level:1})).toBeVisible();
 const side=await sidebar.boundingBox(), body=await main.boundingBox();
 expect(body!.x).toBeGreaterThanOrEqual(side!.x+side!.width);

 const listOrder=await sidebar.locator(".ep-task-nav-row .ep-task-nav-label").allInnerTexts();
 expect(listOrder).toEqual(["학교 배포","개인","수업 준비","담임 업무"]);
 await expect(main.locator(".ep-task-list-card")).toHaveCount(0);
 await expect(main.locator(".ep-task-section-name")).toHaveText(["긴급","일반","완료"]);
 await expect(main.getByText("개인 수업 자료 준비",{exact:true})).toBeVisible();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toBeVisible();
 await main.locator(".ep-task-section-summary").click();
 await expect(main.locator(".ep-task-completed-section").getByText("완료한 실습 업무",{exact:true})).toBeVisible();

 await sidebar.getByRole("button",{name:/^개인/}).click();
 await expect(main.getByText("개인 수업 자료 준비",{exact:true})).toBeVisible();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toHaveCount(0);
 await sidebar.getByRole("button",{name:/^학교 배포/}).click();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toBeVisible();

 await sidebar.getByRole("button",{name:/^전체/}).click();
 await tasks.getByRole("button",{name:"할 일 검색 열기"}).click();
 const searchBox=tasks.getByRole("searchbox",{name:"모든 목록 할 일 검색"});
 await expect(searchBox).toBeFocused();
 await searchBox.fill("활동지");
 await expect(main.getByText("1단원 활동지 인쇄",{exact:true})).toBeVisible();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toHaveCount(0);
 await tasks.getByRole("button",{name:"검색 닫기"}).click();

 await sidebar.getByRole("button",{name:/^완료 내역/}).click();
 await expect(main.getByText("완료한 실습 업무",{exact:true})).toBeVisible();
 await expect(main.getByText("30일 지난 완료 업무",{exact:true})).toHaveCount(0);
 await expect(main.getByText("개인 수업 자료 준비",{exact:true})).toHaveCount(0);

 await sidebar.getByRole("button",{name:/^전체/}).click();
 await tasks.getByRole("button",{name:"목록 사이드바 접기"}).click();
 await expect(sidebar).toHaveCount(0);
 await tasks.getByRole("button",{name:"목록 사이드바 펼치기"}).click();
 await expect(sidebar).toBeVisible();

 await page.setViewportSize({width:390,height:844});
 await expect(sidebar).toBeHidden();
 const picker=tasks.locator(".ep-tasks-mobile-picker");
 await expect(picker).toBeVisible();
 await picker.click();
 const sheet=page.getByRole("dialog",{name:"할 일 목록"});
 await expect(sheet).toBeVisible();
 await sheet.locator(".ep-task-nav-item",{hasText:"수업 준비"}).click();
 await expect(sheet).toBeHidden();
 await expect(main.getByText("1단원 활동지 인쇄",{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

 await page.setViewportSize({width:1440,height:900});
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"오늘",exact:true}).click();
 await expect(page.locator(".personal-day .my-tasks")).toBeVisible();
 await expect(page.locator(".personal-day .ep-tasks-sidebar")).toHaveCount(0);
 await expect(page.locator(".personal-day .my-tasks").getByText("완료한 실습 업무")).toHaveCount(0);
});

test("home task actions keep keyboard focus and open the distribution dialog on desktop and tablet", async ({ page }) => {
  const c = operationsPreviewContext();
  c.myTasks = {
    tasks: [], recipients: [],
    directory: [{ teacher_id: "preview-teacher", user_id: c.userId, display_name: "실습 교원", department: "교무부", grade: null }],
  };
  await page.addInitScript(data => localStorage.setItem("eduplan-operations-rehearsal-v1", data), JSON.stringify(c));
  await page.goto("/recovery-preview/operations");
  const home = page.locator(".personal-day");
  const more = home.getByRole("button", { name: "할 일 더보기" });
  const distribute = home.getByRole("button", { name: "업무 배포", exact: true });
  for (const width of [1440, 900]) {
    await page.setViewportSize({ width, height: 850 });
    await more.click();
    await expect(distribute).toBeVisible();
    const box = await distribute.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await distribute.press("Escape");
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute("aria-expanded", "false");
  }
  await more.click();
  await distribute.click();
  await expect(page.getByRole("dialog", { name: "업무 배포" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toHaveAttribute("aria-expanded", "false");
});

test("home shortcuts open the upcoming lesson and next event on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 840 });
  await page.goto("/recovery-preview/operations");
  const home = page.locator(".personal-day");
  await home.locator("button.home-period-card").first().click();
  await expect(page.getByRole("dialog", { name: "1교시 수업" })).toContainText("국어");
  await page.keyboard.press("Escape");
  const agenda = home.locator(".home-weekly-agenda");
  await agenda.locator(".reader-period-picker").click();
  await expect(page.getByRole("dialog").locator(".reader-week-choice").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await home.locator(".home-next-event").click();
  await expect(home.locator(".home-week-detail")).toContainText("진로 체험의 날");
  await agenda.getByRole("button", { name: "오늘", exact: true }).click();
  await expect(home.locator(".home-week-detail")).toContainText("오늘의 일정");
});

test("long week labels keep dates on one line without weekend toggle on tablet and desktop", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-12-15T00:00:00Z"));
  await page.setViewportSize({width: 768, height: 740});
  await page.goto("/recovery-preview/mobile-access/home");
  const toolbar = page.locator(".home-week-toolbar");
  const title = toolbar.locator(".reader-period-picker");
  await expect(title).toContainText("12월");
  await expect(toolbar.getByRole("button", { name: "주말 표시" })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    for (const size of ["default", "large"]) {
      await page.evaluate(value => { document.documentElement.dataset.textSize = value; }, size);
      const geometry = await toolbar.evaluate(el => {
        const picker = el.querySelector(".reader-period-picker")!;
        const range = document.createRange();
        range.selectNodeContents(picker.firstChild!);
        const midY = (selector: string) => {
          const rect = el.querySelector(selector)!.getBoundingClientRect();
          return rect.y + rect.height / 2;
        };
        return {
          lines: new Set(Array.from(range.getClientRects(), r => Math.round(r.y))).size,
          overflow: el.scrollWidth - el.clientWidth,
          rows: Math.abs(midY(".reader-period-picker") - midY('[aria-label="다음 주"]')),
        };
      });
      expect(geometry.lines, width + " " + size).toBe(1);
      if (size === "default") expect(geometry.rows).toBeLessThanOrEqual(1);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
    }
    await expect(page.locator(".home-week-grid .home-week-date")).toHaveCount(7);
  }
});

test("equal timeline rows and current time remain legible in desktop, dark and large text layouts", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto("/recovery-preview/operations");
  const home=page.locator(".personal-day");
  const lessons=home.locator(".home-lessons-widget");
  const agenda=home.locator(".home-calendar-stack");
  const line=home.locator(".home-current-time");
  await expect(line).toHaveAttribute("data-edge","before");
  const lessonBox=await lessons.boundingBox(), agendaBox=await agenda.boundingBox();
  expect(lessonBox!.x+lessonBox!.width).toBeLessThanOrEqual(agendaBox!.x);
  expect(Math.abs(lessonBox!.y-agendaBox!.y)).toBeLessThan(2);
  for (const width of [320,360,375,390,414,430,768,1440]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>{document.documentElement.dataset.theme="dark";document.documentElement.dataset.textSize="large";});
    await expect(line).toBeVisible();
    const expectedRowHeight = width < 768 ? 40 : 44;
    const bounds=await home.locator(".home-period-grid").evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,rows:[...el.querySelectorAll("li")].map(row=>row.getBoundingClientRect().height)}));
    expect(bounds.rows.every(h=>h===expectedRowHeight)).toBe(true);
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.width+1);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const first=home.locator("button.home-period-card").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.emulateMedia({media:"print"});
  await expect(home.locator(".home-lesson-print")).toBeVisible();
  await expect(home.locator(".home-current-time")).toBeHidden();
});

for (const width of [320, 360, 390, 430]) {
  test(`mobile home pairs lessons (left) beside actual-today agenda (right) with generous gap and department color dots at ${width}px`, async ({ page }) => {
    const c = operationsPreviewContext();
    c.events.push(
      {
        ...c.events[0],
        id: "e2400000-0000-4000-8000-000000009001",
        title: "오늘 교직원 협의회",
        start_date: "2027-03-02",
        end_date: "2027-03-02",
        department: "교무부",
      },
      {
        ...c.events[0],
        id: "e2400000-0000-4000-8000-000000009002",
        title: "신학기 생활지도 안내",
        start_date: "2027-03-02",
        end_date: "2027-03-02",
        department: "학생활동부",
      },
    );
    await page.addInitScript(data => localStorage.setItem("eduplan-operations-rehearsal-v1", data), JSON.stringify(c));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/recovery-preview/operations");
    const home = page.locator(".personal-day");
    const todayAgenda = home.locator(".home-mobile-today-agenda");
    const lessons = home.locator(".home-lessons-widget");
    const meal = home.locator(".home-meal-widget");
    await expect(lessons).toBeVisible();
    await expect(todayAgenda).toBeVisible();
    await expect(home.locator(".home-weekly-agenda")).toHaveCount(0);
    await expect(home.locator(".my-tasks")).toHaveCount(0);
    await expect(todayAgenda).toContainText("오늘 교직원 협의회");

    // Department badges are replaced by 5px circular color dots on Mobile Today's Agenda.
    await expect(todayAgenda.locator(".schedule-department-badge").first()).toBeHidden();
    const dot = todayAgenda.locator(".home-agenda-dept-dot").first();
    await expect(dot).toBeVisible();
    await expect(dot).toHaveCSS("border-radius", "50%");

    const lessonBox = (await lessons.boundingBox())!;
    const agendaBox = (await todayAgenda.boundingBox())!;
    const mealBox = (await meal.boundingBox())!;
    expect(lessonBox.x + lessonBox.width).toBeLessThanOrEqual(agendaBox.x + 1);
    expect(Math.abs(lessonBox.width - agendaBox.width)).toBeLessThanOrEqual(2);
    expect(agendaBox.x - (lessonBox.x + lessonBox.width)).toBeGreaterThanOrEqual(width >= 360 ? 23 : 15);
    expect(Math.abs(agendaBox.y - lessonBox.y)).toBeLessThanOrEqual(2);
    expect(mealBox.y).toBeGreaterThanOrEqual(Math.max(agendaBox.y + agendaBox.height, lessonBox.y + lessonBox.height) - 1);

    // Clicking an item in mobile today agenda opens the shared schedule detail modal.
    await todayAgenda.getByRole("button", { name: /오늘 교직원 협의회/ }).click();
    await expect(page.getByRole("dialog", { name: "일정 상세" })).toContainText("오늘 교직원 협의회");
    await page.keyboard.press("Escape");

    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // Desktop hides mobile-only today agenda and shows weekly calendar + detail.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(todayAgenda).toBeHidden();
    await expect(home.locator(".home-week-detail")).toBeVisible();
  });
}

test("mobile home 2-column layout stays stable with empty and crowded today agendas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  const home = page.locator(".personal-day");
  const todayAgenda = home.locator(".home-mobile-today-agenda");
  const lessons = home.locator(".home-lessons-widget");
  await expect(todayAgenda).toBeVisible();
  await expect(todayAgenda).toContainText("등록된 일정이 없습니다.");
  const emptyAgendaBox = (await todayAgenda.boundingBox())!;
  const emptyLessonBox = (await lessons.boundingBox())!;
  expect(emptyLessonBox.x + emptyLessonBox.width).toBeLessThanOrEqual(emptyAgendaBox.x + 1);
  expect(emptyLessonBox.height - emptyAgendaBox.height).toBeGreaterThan(100);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const crowded = operationsPreviewContext();
  for (let i = 1; i <= 8; i++) {
    crowded.events.push({
      ...crowded.events[0],
      id: `e2400000-0000-4000-8000-00000000910${i}`,
      title: `긴 일정 제목 확인 항목 ${i} 학년별 협의`,
      start_date: "2027-03-02",
      end_date: "2027-03-02",
      department: i % 2 === 0 ? "교육과정부" : "학생활동부",
    });
  }
  await page.evaluate(data => localStorage.setItem("eduplan-operations-rehearsal-v1", data), JSON.stringify(crowded));
  await page.reload();
  await expect(todayAgenda).toContainText("8건");
  const crowdedAgendaBox = (await todayAgenda.boundingBox())!;
  const crowdedLessonBox = (await lessons.boundingBox())!;
  expect(crowdedLessonBox.x + crowdedLessonBox.width).toBeLessThanOrEqual(crowdedAgendaBox.x + 1);
  expect(crowdedAgendaBox.height).toBeGreaterThan(crowdedLessonBox.height);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("PC and mobile home share a live HH:mm:ss seconds clock aligned right on the date row without showing on other screens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/home");
  await page.evaluate(() => document.fonts.ready);

  const row = page.locator(".home-live-clock");
  const dateEl = row.locator(".home-clock-date > time");
  const clockEl = row.locator(".home-clock-time");
  await expect(clockEl).toBeVisible();
  await expect(clockEl).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(clockEl).toHaveCSS("font-variant-numeric", "tabular-nums");
  await expect(clockEl).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(clockEl).toHaveCSS("border-top-width", "0px");
  await expect(clockEl).toHaveCSS("box-shadow", "none");
  await expect(clockEl.locator("svg")).toHaveCount(0);
  await expect(page.locator(".app-header .home-clock-time")).toHaveCount(0);

  const [rowBox, dateBox, clockBefore] = await Promise.all([
    row.boundingBox(),
    dateEl.boundingBox(),
    clockEl.boundingBox(),
  ]);
  expect(Math.abs((dateBox!.y + dateBox!.height / 2) - (clockBefore!.y + clockBefore!.height / 2))).toBeLessThanOrEqual(6);
  expect(clockBefore!.x).toBeGreaterThan(dateBox!.x + dateBox!.width);
  expect(Math.abs((rowBox!.x + rowBox!.width) - (clockBefore!.x + clockBefore!.width))).toBeLessThanOrEqual(4);

  const firstText = (await clockEl.textContent())!.trim();
  await expect.poll(async () => ((await clockEl.textContent()) ?? "").trim(), { timeout: 3000 }).not.toBe(firstText);
  const clockAfter = (await clockEl.boundingBox())!;
  expect(Math.abs(clockAfter.width - clockBefore!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(clockAfter.x - clockBefore!.x)).toBeLessThanOrEqual(1);

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(clockEl).toBeVisible();
    await expect(clockEl).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    const mobileClockSize = await clockEl.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(mobileClockSize).toBeGreaterThanOrEqual(15);
    expect(mobileClockSize).toBeLessThanOrEqual(18);
    const [mRow, mDate, mClock] = await Promise.all([
      row.boundingBox(),
      dateEl.boundingBox(),
      clockEl.boundingBox(),
    ]);
    expect(Math.abs((mDate!.y + mDate!.height / 2) - (mClock!.y + mClock!.height / 2))).toBeLessThanOrEqual(6);
    expect(mClock!.x).toBeGreaterThanOrEqual(mDate!.x + mDate!.width + 4);
    expect(Math.abs((mRow!.x + mRow!.width) - (mClock!.x + mClock!.width))).toBeLessThanOrEqual(4);
    expect(mClock!.x + mClock!.width).toBeLessThanOrEqual(width + 1);
  }
  const mobileFirst = (await clockEl.textContent())!.trim();
  await expect.poll(async () => ((await clockEl.textContent()) ?? "").trim(), { timeout: 3000 }).not.toBe(mobileFirst);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/plans");
  await expect(page.locator(".home-clock-time")).toHaveCount(0);
});

test("mobile meal collapses to 1-line lunch summary and expands in place while PC/tablet keep standalone white card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  const meal = page.locator(".home-meal-widget");
  await expect(meal).toBeVisible();
  await expect(meal).toHaveCSS("border-top-width", "1px");
  await expect(meal).toHaveCSS("border-left-width", "0px");
  await expect(meal).toHaveCSS("border-radius", "0px");
  await expect(meal).toHaveCSS("box-shadow", "none");
  await expect(meal).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  const toggle = meal.locator(".home-meal-mobile-trigger");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toContainText("오늘의 급식");
  await expect(toggle).toContainText("중식");
  await expect(meal.locator(".home-meal-mobile-preview")).toContainText("잡곡밥");

  // Expand in place to show meal selector tabs and full dishes (with allergy codes).
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const mealTabs = meal.locator(".home-meal-mobile-body .school-meal-tabs");
  await expect(mealTabs).toBeVisible();
  await expect(meal.locator(".home-meal-mobile-body .school-meal-menu")).toContainText("생선구이(5.6)");
  await mealTabs.getByRole("button", { name: "석식" }).click();
  await expect(mealTabs.getByRole("button", { name: "석식" })).toHaveAttribute("aria-pressed", "true");
  await expect(meal.locator(".home-meal-mobile-body .school-meal-menu")).toContainText("닭갈비");

  // Collapse back to 1-line summary.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(meal.locator(".home-meal-mobile-preview")).toContainText("닭갈비");

  // PC keeps standalone white card with visible tabs and dishes.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(meal).toHaveCSS("border-top-width", "1px");
  await expect(meal).not.toHaveCSS("border-radius", "0px");
  await expect(meal.locator(".home-meal-desktop")).toBeVisible();
  await expect(meal.locator(".home-meal-mobile")).toBeHidden();
});

test("personal workspace settings read staff information and update favorites and PC header uses 16px centered nav with downward dropdown", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/home");
  await page.evaluate(() => document.fonts.ready);

  // Verify PC top header nav typography (16px / 500 unselected), 64px gap, centered alignment, and downward dropdown animation.
  const nav = page.getByRole("navigation", { name: "학교 메뉴" });
  const firstMenu = nav.locator(".nav-item").first();
  await expect(firstMenu).toHaveCSS("font-size", "16px");
  await expect(firstMenu).toHaveCSS("font-weight", "500");
  await expect(nav.locator(".header-nav-list")).toHaveCSS("column-gap", "64px");

  await firstMenu.click();
  const panel = nav.locator(".header-dropdown-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("animation-name", "ep-header-drop-in");
  await page.keyboard.press("Escape");

  // The unlinked preview can edit favorites without introducing duplicate staff fields.
  const card = page.locator(".personal-workspace-card");
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "개인 업무 공간 설정" }).click();
  const dialog = page.getByRole("dialog", { name: "개인 업무 공간 설정" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("학교 소속 정보",{exact:true})).toBeVisible();
  await expect(dialog.getByRole("textbox",{name:/담당 교과|소속 부서/})).toHaveCount(0);
  await expect(dialog.getByText("연결된 현재 교직원 정보를 확인할 수 없습니다.")).toBeVisible();
  await dialog.getByRole("button", { name: "추가", exact: true }).click();
  await dialog.getByRole("radio", { name: "외부 링크" }).click();
  await dialog.getByLabel("외부 URL").fill("https://www.moe.go.kr");
  await dialog.getByLabel("표시 이름").fill("교육부");
  await dialog.getByRole("button", { name: "목록에 추가" }).click();
  await dialog.getByRole("button", { name: "저장", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).not.toContainText("영어 · 연구부");
  await expect(card.getByRole("link", { name: /교육부/ })).toHaveAttribute("target", "_blank");
});
