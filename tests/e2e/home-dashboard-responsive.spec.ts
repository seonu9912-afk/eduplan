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
 const check=async()=>{
  const geometry=await grid.evaluate(el=>{
   const bounds=el.getBoundingClientRect();
   const section=el.closest(".home-calendar-stack")!;
   const detail=section.querySelector(".home-week-detail")!.getBoundingClientRect();
   const columns=Array.from(el.querySelectorAll(".home-week-column")).map(col=>col.getBoundingClientRect().bottom);
   const events=Array.from(el.querySelectorAll(".home-week-event")).map(event=>{const title=event.querySelector(".schedule-department-title")!;return {bottom:event.getBoundingClientRect().bottom,wrap:getComputedStyle(title).flexWrap}});
   return {height:bounds.height,bottom:bounds.bottom,detailTop:detail.top,columns,events};
  });
  expect(geometry.height).toBeGreaterThanOrEqual(174);
  expect(geometry.height).toBeLessThan(210);
  expect(geometry.detailTop).toBeGreaterThanOrEqual(geometry.bottom);
  expect(geometry.columns.every(y=>y<=geometry.bottom+1)).toBe(true);
  expect(geometry.events.every(event=>event.bottom<=geometry.bottom+1&&event.wrap==="nowrap")).toBe(true);
 };
 await check();
 await agenda.getByRole("button",{name:"다음 주",exact:true}).click();
 await check();
 await agenda.getByRole("button",{name:"이전 주",exact:true}).click();
 await check();
 const containers=home.locator(".home-weekly-agenda,.home-week-detail-list,.home-dashboard-side > .my-tasks,.home-week-and-tasks .task-dashboard-body,.home-today-grid > .personal-widget");
 const measurements=await containers.evaluateAll(elements=>elements.filter(el=>el.getBoundingClientRect().height>0).map(el=>({name:el.className,overflow:getComputedStyle(el).overflowY,scroll:el.scrollHeight,client:el.clientHeight})));
 for(const metric of measurements){
  expect(["scroll","auto","hidden","clip"],String(metric.name)).not.toContain(metric.overflow);
  expect(metric.scroll,String(metric.name)).toBeLessThanOrEqual(metric.client+2);
 }
 const last=detail.locator(".home-week-detail-list > li").last();
 if(await last.count()){
  const sectionBox=await detail.boundingBox();
  const lastBox=await last.boundingBox();
  expect(lastBox!.y+lastBox!.height).toBeLessThanOrEqual(sectionBox!.y+sectionBox!.height);
 }
});

test("home separates agenda and personal tasks without legacy shortcuts card at desktop and mobile widths",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 const home=page.locator(".personal-day");
 const calendar=home.locator(".home-weekly-agenda");
 const detail=home.locator(".home-week-detail");
 const tasks=home.locator(".home-dashboard-side > .my-tasks");
 const publicGroup=home.locator(".home-public-group");
 await expect(calendar).toBeVisible();
 await expect(detail).toBeVisible();
 await expect(calendar.locator(".home-week-detail")).toHaveCount(0);
 await expect(home.locator(".home-today-grid .personal-widget")).toHaveCount(3);
 await expect(home.locator(".home-shortcuts")).toHaveCount(0);
 await expect(publicGroup).toBeVisible();
 const cal=await calendar.boundingBox(), day=await detail.boundingBox(), task=await tasks.boundingBox(), pub=await publicGroup.boundingBox();
 expect(day!.y).toBeGreaterThanOrEqual(cal!.y+cal!.height);
 expect(task!.x).toBeGreaterThanOrEqual(cal!.x+cal!.width);
 expect(pub!.y).toBeGreaterThanOrEqual(task!.y+task!.height);
 await calendar.getByRole("button",{name:"다음 주",exact:true}).click();
 await expect(detail.getByRole("heading")).toContainText("선택한 날짜 일정");
 await calendar.getByRole("button",{name:"오늘",exact:true}).click();
 await expect(detail.getByRole("heading")).toContainText("오늘의 일정");
 await page.setViewportSize({width:390,height:844});
 await expect(home.locator(".home-week-mobile-grid")).toBeVisible();
 const dayButtons=home.locator(".home-week-mobile-grid .mobile-calendar-span-day");
 await expect(dayButtons.first()).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
 await expect(calendar).toHaveCSS("border-left-width","0px");
 await expect(tasks).toHaveCSS("border-left-width","0px");
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await expect(detail).toBeHidden();
 const smallCal=await calendar.boundingBox(), smallTasks=await tasks.boundingBox();
 expect(smallTasks!.y).toBeGreaterThanOrEqual(smallCal!.y+smallCal!.height);
 await calendar.getByRole("button",{name:"다음 주",exact:true}).click();
 await expect(detail).toBeVisible();
 await expect(detail.getByRole("heading")).toContainText("선택한 날짜 일정");
 const smallCalAfter=await calendar.boundingBox(), smallDay=await detail.boundingBox();
 expect(smallDay!.y).toBeGreaterThanOrEqual(smallCalAfter!.y+smallCalAfter!.height-1);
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
   const { width, top } = n.getBoundingClientRect();
   return { width, top };
 }));
 expect(slots.every(slot => slot.width >= 44)).toBe(true);
 expect(new Set(slots.map(slot => slot.top)).size).toBe(slots.length);
 const rowGeometry=await grid.locator(":scope > li").evaluateAll(rows=>rows.map(row=>{const a=row.querySelector(".home-period-number")!.getBoundingClientRect(),b=row.querySelector(".home-period-card")?.getBoundingClientRect();return {h:a.height,w:a.width,match:!b||(a.height===b.height&&Math.abs(a.width-b.width)<1&&a.top===b.top)}}));
 expect(rowGeometry.every(row=>row.match&&row.h===expectedRowHeight&&row.w<=110)).toBe(true);
 await cards.first().click();
 const dialog=page.getByRole("dialog");
 await expect(dialog).toHaveAttribute("data-presentation","sheet");
 await expect(dialog.locator(".home-period-detail-list > li").first()).toBeVisible();
 await page.keyboard.press("Escape");

 await expect(home.locator(".school-public-widget")).toHaveCount(2);
 await expect(home.locator(".home-weekly-agenda")).toBeVisible();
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
  await expect(home.locator(".home-weekly-agenda")).toHaveCount(agenda?1:0);
  await expect(home.locator(".home-week-detail")).toHaveCount(agenda?1:0);
  if (width < 768 && agenda) {
   if (lessons) await expect(home.locator(".home-week-detail")).toBeHidden();
   else await expect(home.locator(".home-week-detail")).toBeVisible();
  }
  await expect(home.locator(".home-dashboard-side > .my-tasks")).toHaveCount(tasks?1:0);
  await expect(home.locator(".home-public-group .school-public-widget")).toHaveCount(2);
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


test("home compact week uses grouped dates and distinguishes daily rows from period bars",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 const agenda=page.locator(".home-weekly-agenda");
 const toolbar=agenda.locator(".reader-period-nav[data-grouped]");
 await expect(toolbar).toBeVisible();
 await expect(toolbar.getByRole("group",{name:"날짜 이동"})).toBeVisible();
 const grid=agenda.locator(".home-week-grid");
 await expect(grid).toBeVisible();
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
 await page.setViewportSize({width:320,height:844});
 await expect(agenda.locator(".home-week-mobile-grid")).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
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

 // Default "전체" view renders lists in fixed order: 학교 배포 -> 개인 -> custom lists
 const listOrder=await main.locator(".ep-task-list-card .ep-task-list-title").allInnerTexts();
 expect(listOrder).toEqual(["학교 배포","개인","수업 준비","담임 업무"]);
 await expect(main.getByText("개인 수업 자료 준비",{exact:true})).toBeVisible();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toBeVisible();
 await expect(main.getByText("완료한 실습 업무",{exact:true})).toHaveCount(0);

 // Individual list view
 await sidebar.getByRole("button",{name:/^개인/}).click();
 await expect(main.getByText("개인 수업 자료 준비",{exact:true})).toBeVisible();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toHaveCount(0);
 await sidebar.getByRole("button",{name:/^학교 배포/}).click();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toBeVisible();

 // Global expandable search across all lists
 await sidebar.getByRole("button",{name:/^전체/}).click();
 await tasks.getByRole("button",{name:"할 일 검색 열기"}).click();
 const searchBox=tasks.getByRole("searchbox",{name:"모든 목록 할 일 검색"});
 await expect(searchBox).toBeFocused();
 await searchBox.fill("활동지");
 await expect(main.getByText("1단원 활동지 인쇄",{exact:true})).toBeVisible();
 await expect(main.getByText("학교 배포 실습 업무",{exact:true})).toHaveCount(0);
 await tasks.getByRole("button",{name:"검색 닫기"}).click();

 // Completed history (recent 30d visible, >30d expired hidden)
 await sidebar.getByRole("button",{name:/^완료 내역/}).click();
 await expect(main.getByText("완료한 실습 업무",{exact:true})).toBeVisible();
 await expect(main.getByText("30일 지난 완료 업무",{exact:true})).toHaveCount(0);
 await expect(main.getByText("개인 수업 자료 준비",{exact:true})).toHaveCount(0);

 // Sidebar collapse persistence
 await sidebar.getByRole("button",{name:/^전체/}).click();
 await tasks.getByRole("button",{name:"목록 사이드바 접기"}).click();
 await expect(sidebar).toHaveCount(0);
 await tasks.getByRole("button",{name:"목록 사이드바 펼치기"}).click();
 await expect(sidebar).toBeVisible();

 // Mobile layout hides fixed sidebar and uses list picker sheet without horizontal scroll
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

 // Home widget shares state with My Tasks without rendering page sidebar
 await page.setViewportSize({width:1440,height:900});
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"오늘",exact:true}).click();
 await expect(page.locator(".personal-day .my-tasks")).toBeVisible();
 await expect(page.locator(".personal-day .ep-tasks-sidebar")).toHaveCount(0);
 await expect(page.locator(".personal-day .my-tasks").getByText("완료한 실습 업무")).toHaveCount(0);
});

test("home task actions keep keyboard focus and open the distribution dialog", async ({ page }) => {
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
  for (const width of [1440, 320]) {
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

for (const width of [320, 1440]) test(`home shortcuts open the upcoming lesson and next event at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 840 });
  await page.goto("/recovery-preview/operations");
  const home = page.locator(".personal-day");
  await home.locator("button.home-period-card").first().click();
  await expect(page.getByRole("dialog", { name: "1교시 수업" })).toContainText("국어");
  await page.keyboard.press("Escape");
  const agenda = home.locator(".home-weekly-agenda");
  await agenda.locator(".reader-period-picker").click();
  await expect(page.getByRole("dialog").locator(".reader-week-choice").first()).toBeVisible();
  await page.keyboard.press("Escape");
  if (width >= 768) {
    await home.locator(".home-next-event").click();
    await expect(home.locator(".home-week-detail")).toContainText("진로 체험의 날");
    await agenda.getByRole("button", { name: "오늘", exact: true }).click();
    await expect(home.locator(".home-week-detail")).toContainText("오늘의 일정");
  } else {
    await expect(home.locator(".home-week-detail")).toBeHidden();
    await agenda.locator('.mobile-calendar-span-day[data-date="2027-03-04"]').click();
    await expect(home.locator(".home-week-detail")).toBeVisible();
    await expect(home.locator(".home-week-detail")).toContainText("진로 체험의 날");
    await agenda.getByRole("button", { name: "오늘", exact: true }).click();
    await expect(home.locator(".home-week-detail")).toBeHidden();
  }
});

test("long week labels keep dates intact and weekend control beside arrows on phones", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-12-15T00:00:00Z"));
  await page.setViewportSize({width: 320, height: 680});
  await page.goto("/recovery-preview/mobile-access/home");
  const toolbar = page.locator(".home-week-toolbar");
  const title = toolbar.locator(".reader-period-picker");
  await expect(title).toContainText("12월");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 768, 1440]) {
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
          offset: Math.abs(midY('[aria-label="주말 표시"]') - midY('[aria-label="다음 주"]')),
          overflow: el.scrollWidth - el.clientWidth,
          rows: Math.abs(midY(".reader-period-picker") - midY('[aria-label="다음 주"]')),
        };
      });
      expect(geometry.lines, width + " " + size).toBe(1);
      expect(geometry.offset).toBeLessThanOrEqual(1);
      if (width >= 390 && size === "default") expect(geometry.rows).toBeLessThanOrEqual(1);
      expect(geometry.overflow).toBeLessThanOrEqual(1);
    }
  }
  const weekends = toolbar.getByRole("button", {name:"주말 표시"});
  await weekends.click();
  await expect(weekends).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".home-week-grid .home-week-date")).toHaveCount(5);
  await weekends.click();
  await expect(weekends).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".home-week-grid .home-week-date")).toHaveCount(7);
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

for (const width of [320, 360, 375, 390, 414, 430]) {
  test(`mobile home pairs lessons (left) beside actual-today agenda (right) 50:50 without duplicate today detail at ${width}px`, async ({ page }) => {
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
    const weekly = home.locator(".home-weekly-agenda");
    const detail = home.locator(".home-week-detail");
    await expect(lessons).toBeVisible();
    await expect(todayAgenda).toBeVisible();
    await expect(detail).toBeHidden();
    await expect(todayAgenda).toContainText("오늘 교직원 협의회");
    const lessonBox = (await lessons.boundingBox())!;
    const agendaBox = (await todayAgenda.boundingBox())!;
    const weeklyBox = (await weekly.boundingBox())!;
    // Left = 오늘 수업, Right = 오늘 일정, 50:50 equal widths with generous column gap (~16px at >= 360px).
    expect(lessonBox.x + lessonBox.width).toBeLessThanOrEqual(agendaBox.x + 1);
    expect(Math.abs(lessonBox.width - agendaBox.width)).toBeLessThanOrEqual(2);
    expect(agendaBox.x - (lessonBox.x + lessonBox.width)).toBeGreaterThanOrEqual(width >= 360 ? 15 : 11);
    expect(Math.abs(agendaBox.y - lessonBox.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(agendaBox.height - lessonBox.height)).toBeGreaterThan(20);
    expect(weeklyBox.y).toBeGreaterThanOrEqual(Math.max(agendaBox.y + agendaBox.height, lessonBox.y + lessonBox.height) - 1);

    // Weekly calendar date navigation reveals selected-date detail without altering actual-today agenda column.
    await weekly.getByRole("button", { name: "다음 주", exact: true }).click();
    await expect(detail).toBeVisible();
    await expect(detail).toContainText("선택한 날짜 일정");
    await expect(todayAgenda).toContainText("오늘 교직원 협의회");
    await expect(todayAgenda).toContainText("신학기 생활지도 안내");

    // Clicking an item in mobile today agenda opens the shared schedule detail modal.
    await todayAgenda.getByRole("button", { name: /오늘 교직원 협의회/ }).click();
    await expect(page.getByRole("dialog", { name: "일정 상세" })).toContainText("오늘 교직원 협의회");
    await page.keyboard.press("Escape");

    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // Desktop keeps existing layout, hides mobile-only today agenda, and shows weekly detail.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(todayAgenda).toBeHidden();
    await expect(detail).toBeVisible();
    const pcLesson = (await lessons.boundingBox())!;
    const pcWeekly = (await weekly.boundingBox())!;
    expect(pcLesson.x + pcLesson.width).toBeLessThanOrEqual(pcWeekly.x + 1);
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
    expect(mobileClockSize).toBeGreaterThanOrEqual(16);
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

test("mobile home flattens weather and meal sections with line tabs while keeping PC home cards", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/recovery-preview/operations");
  const group = page.locator(".home-public-group");
  const weather = group.locator('.school-public-widget[data-kind="weather"]');
  const meal = group.locator('.school-public-widget[data-kind="meal"]');
  const trend = weather.locator(".school-weather-trend");
  const mealTabs = meal.locator(".school-meal-tabs");
  await expect(weather).toBeVisible();
  await expect(meal).toBeVisible();

  await expect(group).toHaveCSS("border-top-width", "0px");
  await expect(group).toHaveCSS("border-radius", "0px");
  await expect(group).toHaveCSS("box-shadow", "none");
  await expect(group).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await expect(weather).toHaveCSS("border-top-width", "1px");
  await expect(weather).toHaveCSS("border-left-width", "0px");
  await expect(weather).toHaveCSS("border-radius", "0px");
  await expect(weather).toHaveCSS("box-shadow", "none");
  await expect(meal).toHaveCSS("border-top-width", "1px");
  await expect(meal).toHaveCSS("border-left-width", "0px");
  await expect(meal).toHaveCSS("border-radius", "0px");
  await expect(meal).toHaveCSS("box-shadow", "none");
  await expect(trend).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await expect(mealTabs).toHaveClass(/ep-page-tabs/);
  await expect(mealTabs).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(mealTabs).toHaveCSS("border-bottom-width", "1px");
  await mealTabs.getByRole("button", { name: "석식" }).click();
  const dinnerBtn = mealTabs.getByRole("button", { name: "석식" });
  await expect(dinnerBtn).toHaveAttribute("aria-pressed", "true");
  await expect(dinnerBtn).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(dinnerBtn).toHaveCSS("border-bottom-width", "2px");
  await expect(meal.locator(".school-meal-menu")).toContainText("닭갈비");

  const [tasksBox, weatherBox, mealBox] = await Promise.all([
    page.locator(".home-dashboard-side > .my-tasks").boundingBox(),
    weather.boundingBox(),
    meal.boundingBox(),
  ]);
  expect(weatherBox!.y).toBeGreaterThanOrEqual(tasksBox!.y + tasksBox!.height);
  expect(mealBox!.y).toBeGreaterThanOrEqual(weatherBox!.y + weatherBox!.height);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(group).toHaveCSS("border-top-width", "1px");
  await expect(group).not.toHaveCSS("border-radius", "0px");
  await expect(trend).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});


