import {test,expect,type Locator} from "@playwright/test";
async function selectMode(sheet: Locator, mode: string) {
 const button=sheet.getByRole("button",{name:mode+" 시간표",exact:true});
 await button.click();
 await expect(button).toHaveAttribute("aria-pressed","true");
}

async function expectCenteredTimetable(sheet: Locator) {
  const offsets = await sheet.locator(".official-timetable-grid :is(thead time, .timetable-weekday-label, tbody th strong, button.official-lesson)").evaluateAll(items =>
    items.map(item => {
      const cell = item.closest("td, th")!;
      const isLesson = item.matches("button.official-lesson");
      const box = (isLesson && cell.children.length > 1 ? item : cell).getBoundingClientRect();
      const lines = isLesson ? Array.from(item.children, line => line.getBoundingClientRect()) : [item.getBoundingClientRect()];
      const top = Math.min(...lines.map(line => line.top));
      const bottom = Math.max(...lines.map(line => line.bottom));
      return {
        label: item.textContent,
        dx: Math.max(...lines.map(line => Math.abs((line.left + line.right - box.left - box.right) / 2))),
        dy: Math.abs((top + bottom - box.top - box.bottom) / 2),
      };
    }),
  );
  expect(offsets.length).toBeGreaterThan(5);
  expect(offsets.filter(({ dx, dy }) => dx > 1 || dy > 1)).toEqual([]);
}

for(const width of [320,375,390,430,1440]){
 test(`official timetable at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
  const sheet=page.locator(".official-timetable");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button",{name:"학급별",exact:true}).click();
  const table=sheet.locator(".official-timetable-grid");
  await expect(table).toBeVisible();
  const size=await table.evaluate(el=>({width:el.getBoundingClientRect().width,parent:el.parentElement!.clientWidth}));
  expect(size.width).toBeLessThanOrEqual(size.parent+2);
  const tabs=sheet.locator(".official-timetable-tabs");
  const geometry=await tabs.evaluate(el=>({scroll:el.scrollWidth,width:el.clientWidth}));
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+1);
  await expect(sheet.getByRole("button",{name:"전체 시간표",exact:true})).toHaveCount(0);
  for (const cancelled of await table.locator("[data-cancelled]").all()) {
    await expect(cancelled.locator(".timetable-status-badge")).toContainText("취소");
  }
  await sheet.getByRole("button",{name:"교사별",exact:true}).click();
  await expect(table).toHaveAttribute("data-audience","teacher");
  await expectCenteredTimetable(sheet);
  await selectMode(sheet,"기본");
  await expect(sheet.locator(".official-timetable-caption")).toBeHidden();
  if(width>=768) { const period=table.locator("thead th").first(); expect((await period.boundingBox())!.width).toBeLessThanOrEqual(80); }
  await expect(sheet.locator(".official-timetable-scroll")).toBeVisible();
 });
}

for(const width of [320,390,430]) test(`shared reader controls at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const metrics: {height:number;radius:string;segmentHeight:number}[]=[];
 for(const tab of ["공개 학사일정","공개 주간계획","시간표 조회"]){
  await page.getByRole("button",{name:tab,exact:true}).click();
  const reader=page.locator(".reader-surface");
  const nav=reader.locator(".reader-period-nav");
  await expect(nav).toBeVisible();
  metrics.push(await nav.getByRole("button",{name:"오늘",exact:true}).evaluate(el=>({height:el.getBoundingClientRect().height,radius:getComputedStyle(el).borderRadius,segmentHeight:Array.from(el.closest(".reader-surface")!.querySelectorAll(".reader-segments > button")).find(button=>button.getBoundingClientRect().height>0)!.getBoundingClientRect().height})));
  const box=await nav.evaluate(el=>({scroll:el.scrollWidth,width:el.clientWidth}));
  expect(box.scroll).toBeLessThanOrEqual(box.width+1);
 }
 expect(metrics[1]).toEqual(metrics[0]);
 expect(metrics[2]).toEqual(metrics[0]);
 const sheet=page.locator(".official-timetable");
 await sheet.getByRole("button",{name:"시간표 더보기"}).click();
 await expect(sheet.locator(".reader-secondary-controls").getByLabel("기준 날짜")).toBeHidden();
 await sheet.getByRole("button",{name:"시간표 더보기"}).click();
 await expect(sheet.getByLabel("기준 날짜")).toHaveCount(0);
});

for (const width of [320,390,430,1440]) test(`lesson card geometry stays uniform with aligned content in both modes at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
  const sheet=page.locator(".official-timetable");
  await sheet.getByRole("button",{name:"학급별",exact:true}).click();
  for (const mode of ["기본","주간"]) {
    await selectMode(sheet,mode);
    const cards=sheet.locator("button.official-lesson");
    await expect(cards.first()).toBeVisible();
    const sizes=await cards.evaluateAll(elements=>elements.map(el=>{
      const card=el.getBoundingClientRect();
      const subject=el.querySelector(".timetable-lesson-subject")!.getBoundingClientRect();
      const slot=el.querySelector(".timetable-badges");
      const badge=slot?.getBoundingClientRect();
      const secondary=el.querySelector(".timetable-lesson-secondary")?.getBoundingClientRect();
      return {height:card.height,slotPresent:!!slot,slotHeight:badge?.height,hasBadge:!!slot?.querySelector(".timetable-status-badge"),badgeBelow:!badge||badge.top>=(secondary??subject).bottom-1,contained:subject.top>=card.top-1&&(badge??secondary??subject).bottom<=card.bottom+1};
    }));
    expect(sizes.every(s=>s.height===sizes[0].height&&s.slotPresent===s.hasBadge&&(!s.slotPresent||s.slotHeight===14)&&s.badgeBelow&&s.contained)).toBe(true);
    await expectCenteredTimetable(sheet);
    expect(sizes.some(s=>!s.slotPresent)).toBe(true);
    expect(sizes[0].height).toBe(width<768?58:60);
    await expect(sheet.locator("thead .timetable-day-badge")).toHaveCount(0);
    const heading=sheet.locator(".official-timetable-grid thead th");
    if(mode==="주간"){
      const times=heading.locator("time");
      await expect(times).toHaveCount(5);
      const labels=await times.allTextContents();
      const dates=await times.evaluateAll(elements=>elements.map(el=>el.getAttribute("datetime")!));
      expect(labels).toEqual(dates.map((date,index)=>Number(date.slice(8))+"("+["월","화","수","목","금"][index]+")"));
      await expect(heading.locator(".timetable-weekday-label")).toHaveCount(0);
      const geometry=await times.evaluateAll(elements=>elements.map(el=>({height:el.getBoundingClientRect().height,width:el.getBoundingClientRect().width,cellWidth:el.closest("th")!.getBoundingClientRect().width})));
      expect(geometry.every(x=>x.height<=28&&x.width<=x.cellWidth)).toBe(true);
      const notice=heading.locator("button.timetable-date-detail").first();
      if(await notice.count()){
        if(width<768) {
          const hitArea=(await notice.boundingBox())!;
          expect(Math.min(hitArea.width,hitArea.height)).toBeGreaterThanOrEqual(44);
        }
        await notice.click();
        await expect(page.getByRole("dialog",{name:"일과 운영 안내"})).toBeVisible();
        await expect(page.getByRole("dialog",{name:"일과 운영 안내"}).locator(".timetable-detail-notice")).toBeVisible();
        await page.keyboard.press("Escape");
      }
    }else{
      await expect(heading.locator(".timetable-weekday-label")).toHaveText(["월","화","수","목","금"]);
      await expect(heading.locator("time")).toHaveCount(0);
    }
  }
});

for (const width of [390,1440]) test(`class timetable uses neutral lessons and actionable change colours at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 const table=sheet.locator(".official-timetable-grid");
 await sheet.getByRole("button",{name:"학급별",exact:true}).click();
 for(const mode of ["기본","주간"]){
  await selectMode(sheet,mode);
  await expect(table).toHaveAttribute("data-audience","class");
  const ordinary=table.locator('button.official-lesson[data-kind="subject"]:not([data-changed]):not([data-blocked]):not([data-cancelled])');
  await expect(ordinary.first()).toBeVisible();
  await expect(ordinary.first()).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
  await expect(ordinary.first()).toHaveCSS("border-radius","0px");
  const swaps=table.locator('button.official-lesson:is([data-operation-kind="변경"],[data-operation-kind="교환"]):not([data-cancelled])');
  for(const item of await swaps.all()) await expect(item).toHaveCSS("background-color","rgb(228, 237, 252)");
  const covers=table.locator('button.official-lesson[data-operation-kind="보결"]:not([data-cancelled])');
  for(const item of await covers.all()) await expect(item).toHaveCSS("background-color","rgb(255, 240, 214)");
  const cancelled=table.locator('button.official-lesson[data-cancelled]');
  for(const item of await cancelled.all()){
    await expect(item).toHaveCSS("background-color","rgb(247, 248, 249)");
    await expect(item).toHaveCSS("border-top-style","none");
    await expect(item.locator(".timetable-lesson-subject")).toHaveCSS("text-decoration-line","line-through");
    const status=item.locator(".timetable-status-badge").first();
    if(await status.count()){
      await expect(status).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
      await expect(status).toHaveCSS("color","rgb(156, 74, 82)");
    }
    await item.click();
    const details=page.getByRole("dialog");
    await expect(details).toBeVisible();
    const reason=details.locator(".timetable-lesson-detail").getByText("사유",{exact:true});
    if(await reason.count()) {
      const text=await reason.evaluate(el=>el.nextElementSibling!.textContent!);
      await expect(details.getByText(text,{exact:true})).toHaveCount(1);
    }
    await page.keyboard.press("Escape");
  }
 }
 await sheet.getByRole("button",{name:"교사별",exact:true}).click();
 await expect(table).toHaveAttribute("data-audience","teacher");
 const teacherLesson=table.locator('button.official-lesson[data-kind="subject"]:not([data-changed],[data-blocked],[data-cancelled])').first();
 if(await teacherLesson.count()) await expect(teacherLesson).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
});


for(const width of [320,375,390,430]) test(`timetable dates are separated from menu actions at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 const more=sheet.getByRole("button",{name:"시간표 더보기"});
 await more.click();
 const controls=sheet.locator(".reader-secondary-controls");
 await expect(controls.getByLabel("기준 날짜")).toBeHidden();
 const print=controls.getByRole("button",{name:"인쇄·PDF 저장"});
 await expect(print).toBeVisible();
 // A panel measuring the trigger's width still counts as visible to Playwright.
 const menu=await controls.boundingBox();
 const trigger=await more.boundingBox();
 expect(menu!.width).toBeGreaterThan(trigger!.width);
 expect(menu!.x).toBeGreaterThanOrEqual(0);
 expect(menu!.x+menu!.width).toBeLessThanOrEqual(width+1);
 expect(await print.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await print.focus();
 await page.keyboard.press("Escape");
 await expect(more).toBeFocused();
 await expect(controls).toBeHidden();
 await more.click();
 await selectMode(sheet,"주간");
 const weeklyDialog=page.getByRole("dialog",{name:"주간 이동"});
 await sheet.locator(".reader-period-picker").click();
 await expect(weeklyDialog).toBeVisible();
 await expect(weeklyDialog.locator(".reader-week-picker-days span")).toHaveCount(5);
 await weeklyDialog.locator(".reader-week-choice:not(:disabled)").first().click();
 await expect(weeklyDialog).toBeHidden();
 await selectMode(sheet,"기본");
 await sheet.locator(".reader-period-picker").click();
 const dialog=page.getByRole("dialog",{name:"날짜 이동"});
 await expect(dialog).toBeVisible();
 await expect(dialog.locator(".reader-day-grid button[aria-pressed=true]")).toHaveCount(1);
 await expect(dialog.locator(".reader-day-grid button:not(:disabled)").first()).toBeVisible();
 const input=dialog.getByLabel("기준 날짜");
 await expect(input).toBeVisible();
 const bounds=await input.evaluate(el=>({field:el.getBoundingClientRect().width,parent:el.parentElement!.clientWidth}));
 expect(bounds.field).toBeLessThanOrEqual(bounds.parent+1);
 const min=(await input.getAttribute("min"))!;
 await input.fill(await input.inputValue()===min?(await input.getAttribute("max"))!:min);
 await expect(dialog).toBeHidden();
 await expect(more).toHaveAttribute("aria-expanded","false");
});

for(const width of [320,375,390,430,1440])test(`timetable audience and icon tools stay aligned at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 const group=sheet.getByRole("group",{name:"시간표 보기 방식"});
 await expect(group.getByRole("button",{name:"주간 시간표",exact:true})).toBeVisible();
 await expect(group.getByRole("button",{name:"기본 시간표",exact:true})).toBeVisible();
 const controls=sheet.locator(".official-timetable-controls");
 const geometry=await controls.evaluate(el=>{
  const rects=[".reader-audience",".timetable-mode-icons",".reader-more-toggle"].map(selector=>el.querySelector(selector)!.getBoundingClientRect());
  const outer=el.getBoundingClientRect();
  const nav=el.querySelector(".reader-period-nav")!.getBoundingClientRect();
  return {oneRow:rects.every(r=>Math.abs((r.top+r.bottom)/2-(rects[0].top+rects[0].bottom)/2)<=2),nonOverlap:rects.slice(1).every((r,i)=>r.left>=rects[i].right-1),within:rects.every(r=>r.left>=outer.left-1&&r.right<=outer.right+1),navAligned:Math.abs((nav.top+nav.bottom)/2-(rects[0].top+rects[0].bottom)/2)<=2,contentWidth:outer.width};
 });
 expect(geometry.oneRow&&geometry.nonOverlap&&geometry.within).toBe(true);
 if(width>=768&&geometry.contentWidth>900)expect(geometry.navAligned).toBe(true);
 await selectMode(sheet,"기본");
 await expect(sheet.locator(".official-timetable-grid thead .timetable-weekday-label")).toHaveCount(5);
 await selectMode(sheet,"주간");
 await expect(sheet.locator(".official-timetable-grid thead time")).toHaveCount(5);
 const before=await group.boundingBox();
 await sheet.getByRole("button",{name:"학급별",exact:true}).click();
 await expect(sheet.locator(".reader-target-filters")).toBeVisible();
 const after=await group.boundingBox();
 expect(Math.abs(after!.x-before!.x)).toBeLessThanOrEqual(1);
 if(width>=768&&geometry.contentWidth>900){
  const filter=await sheet.locator(".reader-target-filters").boundingBox();
  const tabs=await sheet.locator(".reader-audience").boundingBox();
  expect(filter!.x+filter!.width).toBeLessThanOrEqual(tabs!.x+1);
 }
 await sheet.getByRole("button",{name:"시간표 더보기"}).click();
 await expect(sheet.locator(".reader-secondary-controls")).toBeVisible();
});

for(const width of [390,1440])test(`timetable title matches selected mode at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 const title=sheet.locator(".reader-period-title");
 await selectMode(sheet,"주간");
 await expect(title).toHaveText(/\d+월 \d+일\s*–\s*\d+월 \d+일/);
 await expect(title.locator("small")).toHaveCount(0);
 await selectMode(sheet,"기본");
 await expect(title).toHaveText(/^(?:\d+학기 )?기본시간표$/);
 await expect(title.locator("small")).toHaveCount(0);
});

test("mobile keyboard resize hides bottom navigation and restores it on blur",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 await sheet.getByRole("button",{name:"교사별",exact:true}).click();
 const search=sheet.getByRole("searchbox",{name:"교사 이름 검색"});
 // Preview lacks the real workspace shell; mount a layout-only nav to exercise common CSS.
 await page.evaluate(()=>{
  const nav=document.createElement("nav");nav.className="mobile-bottom-nav";nav.dataset.testKeyboardNav="true";document.body.append(nav);
 });
 const nav=page.locator("[data-test-keyboard-nav]");
 await expect(nav).toBeVisible();
 await search.focus();
 await page.setViewportSize({width:390,height:470});
 await expect(page.locator("html")).toHaveAttribute("data-keyboard","true");
 await expect(nav).toBeHidden();
 await expect(search).toHaveCSS("font-size","16px");
 await expect(search).toHaveCSS("box-shadow","none");
 await search.blur();
 await page.setViewportSize({width:390,height:844});
 await expect(page.locator("html")).toHaveAttribute("data-keyboard","false");
 await expect(nav).toBeVisible();
});

for(const width of [390,1440]) test(`teacher lessons use neutral text across grades while preserving grade metadata at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 const lessons=sheet.locator('.official-timetable-grid[data-audience="mine"] button.official-lesson[data-kind="subject"][data-grade]:not([data-blocked],[data-cancelled])');
 await expect(lessons.first()).toBeVisible();
 const tones=await lessons.evaluateAll(cards=>cards.map(card=>({grade:card.getAttribute("data-grade"),tone:getComputedStyle(card.querySelector(".timetable-lesson-subject")!).color,background:getComputedStyle(card).backgroundColor})));
 for(const grade of new Set(tones.map(t=>t.grade)))expect(new Set(tones.filter(t=>t.grade===grade).map(t=>t.tone)).size).toBe(1);
 expect(new Set(tones.map(t=>t.grade)).size).toBeGreaterThan(1);
 expect(new Set(tones.map(t=>t.tone)).size).toBe(1);
 const ordinary=lessons.filter({hasNot:page.locator(".timetable-badges")});
 for(const item of await ordinary.all()) await expect(item).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
});

for(const width of [320,390,1440]) test(`final timetable layout preserves period and status hierarchy at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"시간표 조회",exact:true}).click();
 const sheet=page.locator(".official-timetable");
 await expect(sheet.getByRole("group",{name:"날짜 이동"})).toBeVisible();
 await expect(sheet.getByRole("group",{name:"시간표 도구"})).toBeVisible();
 const table=sheet.locator(".official-timetable-grid");
 await expect(table).toBeVisible();
 await expect(table.locator("tbody th").first()).toHaveText("1교시");
 await expectCenteredTimetable(sheet);
 const sample=await table.locator("tbody td").first().evaluate(el=>{const s=getComputedStyle(el);return {horizontal:s.borderBottomColor,vertical:s.borderRightColor};});
 expect(sample.horizontal).toBe(sample.vertical);
 const badges=table.locator("button.official-lesson:has(.timetable-badges)");
 for(const badge of await badges.all()){
  expect(await badge.evaluate(el=>el.querySelector(".timetable-badges")!.getBoundingClientRect().top>=el.querySelector(".timetable-lesson-subject")!.getBoundingClientRect().bottom-1)).toBe(true);
 }
 const today=table.locator('thead time[aria-current="date"]');
 if(await today.count()){
  await expect(today).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
  expect(await today.evaluate(el=>getComputedStyle(el,"::after").height)).toBe("2px");
 }
 expect(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
});

test("special bell preview keeps both times in view when switching calculation priorities", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 830 });
  await page.goto("/recovery-preview/mobile-access/lesson-operations/manage");
  await page.getByRole("button", { name: "2. 특별 시정표", exact: true }).click();
  await page.getByRole("button", { name: "시정표 만들기", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "특별 시정표 만들기" });
  await dialog.getByLabel("마지막 수업 종료 목표").fill("14:20");

  const priorities = dialog.getByRole("group", { name: "계산 대안" });
  const lessons = priorities.getByRole("button", { name: "수업 시간 우선" });
  const breaks = priorities.getByRole("button", { name: "쉬는 시간 우선" });
  await lessons.press("ArrowRight");
  await expect(breaks).toBeFocused();
  await breaks.press("Enter");
  await expect(breaks).toHaveAttribute("aria-pressed", "true");
  const preview = dialog.getByRole("table", { name: "특별 시정표 시간" });
  await expect(preview.getByRole("columnheader")).toHaveText(["구분", "시작", "종료"]);
  await expect(preview.getByRole("row").nth(1)).toContainText("09:35");
  expect(await preview.evaluate(table => {
    const box = table.parentElement!;
    return box.scrollWidth <= box.clientWidth + 1;
  })).toBe(true);
});

test("day agenda shares lesson details, teacher selection and printable timetable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "시간표 조회", exact: true }).click();
  const sheet = page.locator(".official-timetable");
  await sheet.getByRole("button", { name: "학급별", exact: true }).click();
  const panel = sheet.locator(".timetable-day-panel");
  const grid = sheet.locator(".official-timetable-grid");
  const more = sheet.getByRole("button", { name: "시간표 더보기" });
  await expect(grid).toBeVisible();
  await expect(panel).toBeVisible();
  await more.click();
  await expect(sheet.getByRole("button", { name: "요일별 수업", exact: true })).toBeHidden();
  await more.click();
  await panel.getByRole("button", { name: "수", exact: true }).click();
  await expect(panel.locator("header")).toContainText("수요일");
  await panel.locator(".timetable-day-lessons button").first().click();
  await expect(page.getByRole("dialog")).toContainText("국어");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => { document.documentElement.dataset.textSize = "large"; });
  await expect(panel).toBeHidden();
  await expect(sheet.locator(".timetable-layout-switch, [aria-label='시간표 표시 방식']")).toHaveCount(0);
  await expect(grid).toBeVisible();
  await more.click();
  await sheet.getByRole("button", { name: "요일별 수업", exact: true }).click();
  const agenda = page.getByRole("dialog", { name: "요일별 수업" });
  await expect(agenda.locator(".timetable-day-panel > header")).toContainText("수요일");
  await agenda.getByRole("button", { name: "화", exact: true }).click();
  await expect(agenda.locator(".timetable-day-panel > header")).toContainText("화요일");
  const lesson = agenda.locator(".timetable-day-lessons button").first();
  for (const action of ["keyboard", "close"]) {
    await lesson.click();
    const details = page.getByRole("dialog", { name: /국어/ });
    await expect(details).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toHaveCount(1);
    await expect(details.locator(".timetable-lesson-detail")).toBeFocused();
    if (action === "keyboard") await page.keyboard.press("Escape");
    else await details.getByRole("button", { name: "닫기" }).click();
    await expect(agenda).toBeVisible();
    await expect(agenda.locator(".timetable-day-panel > header")).toContainText("화요일");
    await expect(lesson).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await expect(grid).toBeVisible();
  const tabs = sheet.locator(".reader-audience");
  expect(await tabs.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await sheet.getByRole("button", { name: "교사별", exact: true }).click();
  await sheet.getByRole("searchbox").fill("국어");
  await sheet.getByRole("button", { name: "국어 교사 2 시간표 보기" }).click();
  await expect(sheet.locator(".timetable-target-select option:checked")).toHaveText("국어 교사 2");
  await expect(sheet.getByRole("searchbox")).toHaveValue("");
  const lessonCount = await grid.locator("button.official-lesson").count();
  expect(lessonCount).toBeGreaterThan(0);
  await page.emulateMedia({ media: "print" });
  await expect(grid).toBeVisible();
  await expect(grid.locator("thead time:visible")).toHaveCount(5);
  await expect(grid.locator(".timetable-lesson-subject:visible")).toHaveCount(lessonCount);
  await expect(sheet.locator(".timetable-print-title")).toHaveText("국어 교사 2");
  await expect(panel).toBeHidden();
});
