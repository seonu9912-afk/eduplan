import { test, expect } from "@playwright/test";

for (const width of [320, 360, 375, 390, 1024, 1280, 1440, 1920, 2560]) {
  test(`shared shell insets at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/design");
    await expect(page.locator(".workspace-content")).toBeVisible();
    const geometry = await page.locator(".workspace-content").evaluate((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { left:r.left, right:r.right, width:r.width, gutter:parseFloat(s.paddingLeft),
        rightGutter:parseFloat(s.paddingRight), viewport:document.documentElement.clientWidth };
    });
    const expectedGutter = width<375 ? 12 : width<768 ? 16 : width<1440 ? Math.min(32,Math.max(16,width*.05-40)) : Math.min(64,Math.max(32,width/15-64));
    expect(geometry.gutter).toBeCloseTo(expectedGutter,0);
    expect(geometry.rightGutter).toBeCloseTo(expectedGutter,0);
    expect(geometry.width).toBeCloseTo(geometry.viewport,0);
    expect(geometry.left+geometry.gutter).toBeCloseTo(geometry.viewport-geometry.right+geometry.rightGutter,0);
    expect(geometry.width-geometry.gutter-geometry.rightGutter).toBeCloseTo(geometry.viewport-expectedGutter*2,0);
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewport+1);
  });
}
test("semantic design tokens respond to light and dark modes", async ({ page }) => {
  await page.goto("/recovery-preview/design");
  const colors = await page.evaluate(() => {
    const root = document.documentElement;
    const before = root.dataset.theme;
    const read = (theme: string) => {
      root.dataset.theme = theme;
      const style = getComputedStyle(root);
      return ["--ui-primary-action","--ui-success","--ui-warning","--ui-danger"]
        .map(name => style.getPropertyValue(name).trim());
    };
    const light = read("light"), dark = read("dark");
    if (before === undefined) delete root.dataset.theme; else root.dataset.theme = before;
    return {light,dark};
  });
  expect(colors.light.every(Boolean)).toBe(true);
  expect(colors.dark.every(Boolean)).toBe(true);
  expect(colors.dark).not.toEqual(colors.light);
});

test("desktop navigation and workspace share the same outer edge", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/recovery-preview/design");
  await expect(page.locator(".workspace-content")).toBeVisible();
  const geometry = await page.evaluate(() => {
    const get = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return { left: r.left + parseFloat(s.paddingLeft), right: r.right - parseFloat(s.paddingRight) };
    };
    return [get(".app-shell .header-inner"), get(".app-shell .nav-inner"), get(".app-shell .workspace-content")];
  });
  for (const edge of geometry) {
    expect(edge).not.toBeNull();
    expect(edge!.left).toBeCloseTo(geometry[2]!.left, 0);
    expect(edge!.right).toBeCloseTo(geometry[2]!.right, 0);
  }
});

test("shared search, disclosure and modal remain interactive", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/recovery-preview/design");
  const search=page.getByRole("searchbox",{name:"예시 교과 검색"});
  await search.fill("국어");
  await expect(page.getByText("검색 결과 1건")).toBeVisible();
  await expect(page.getByRole("listitem").filter({hasText:/^국어$/})).toBeVisible();
  await page.getByText("추가 설정",{exact:true}).click();
  await expect(page.getByLabel("비고")).toBeVisible();
  await page.getByRole("button",{name:"상세 조회",exact:true}).click();
  const sheet=page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute("data-presentation","sheet");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.getByRole("button",{name:"삭제 확인",exact:true}).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button",{name:"취소",exact:true}).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("disclosure indicator follows state, keyboard access and retained inputs", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/recovery-preview/design");
  const summary=page.locator("summary").filter({hasText:"추가 설정"});
  const details=summary.locator("..");
  const read=()=>summary.evaluate(el=> {
    const arrow=getComputedStyle(el,"::before");
    return {column:arrow.gridColumnStart,transform:arrow.transform,height:el.getBoundingClientRect().height};
  });
  await expect(summary).toBeVisible();
  const closed=await read();
  expect(closed.column).toBe("2");
  expect(closed.height).toBeGreaterThanOrEqual(44);
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("open","");
  await page.getByLabel("비고").fill("입력 유지 확인");
  await expect.poll(async()=> (await read()).transform).not.toBe(closed.transform);
  await summary.click();
  await expect(details).not.toHaveAttribute("open","");
  await summary.click();
  await expect(page.getByLabel("비고")).toHaveValue("입력 유지 확인");
  const compact=page.locator("details[data-compact]").filter({hasText:"출력 양식 설정"});
  await expect(compact).toHaveCSS("border-top-width","0px");
  await compact.locator("summary").click();
  await expect(page.getByLabel("문서 제목")).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`common reader navigation at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.goto("/recovery-preview/operations");
    const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
    const tabs = [
      ...(width >= 768 ? [["오늘", ".home-week-toolbar"] as const] : []),
      ["공개 학사일정", ".calendar-reader-shell"] as const,
      ["공개 주간계획", ".calendar-reader-shell"] as const,
      ["시간표 조회", ".official-timetable"] as const,
    ];
    for (const [tab,root] of tabs) {
      await nav.getByRole("button",{name:tab,exact:true}).click();
      const period=page.locator(root).locator(".reader-period-nav").first();
      await expect(period).toBeVisible();
      const box=await period.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const title=el.querySelector(".reader-period-title")!;
        return {left:r.left,right:r.right,viewport:document.documentElement.clientWidth,font:getComputedStyle(title.querySelector("h2")!).fontSize};
      });
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(box.viewport+1);
      expect(box.font,`${tab}: shared period title`).toBe(width<768?"15px":"18px");
      await expect(period.getByRole("button",{name:"오늘",exact:true})).toBeVisible();
    }
  });
}

test("management tabs reveal the active step without horizontal page overflow", async ({page}) => {
  await page.setViewportSize({width:320,height:844});
  await page.goto("/recovery-preview/design");
  const nav=page.getByRole("navigation",{name:"관리 규격 예시"});
  await expect(nav).toHaveAttribute("data-indicator-ready","true");
  await nav.getByRole("button",{name:"5. 편성 점검"}).click();
  await expect(nav.getByRole("button",{name:"5. 편성 점검"})).toHaveAttribute("aria-current","step");
  await expect(page.getByText("선택된 단계: 5")).toBeVisible();
  const geometry=await nav.evaluate(el=>{
    const active=el.querySelector("button[aria-current=step]")!.getBoundingClientRect();
    const box=el.getBoundingClientRect();
    return {left:active.left-box.left,right:active.right-box.right,viewport:document.documentElement.clientWidth,body:document.documentElement.scrollWidth};
  });
  expect(geometry.left).toBeGreaterThanOrEqual(-1);
  expect(geometry.right).toBeLessThanOrEqual(1);
  expect(geometry.body).toBeLessThanOrEqual(geometry.viewport+1);
});

test("staff directory has one result count and settings preserve list-detail navigation", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/recovery-preview/operations");
  const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
  await nav.getByRole("button",{name:"교원·수급",exact:true}).click();
  const directory=page.locator(".staffing-directory");
  await expect(directory.getByRole("searchbox",{name:"교원 검색"})).toBeVisible();
  await expect(directory.locator(".staffing-result-count")).toHaveCount(1);
  await nav.getByRole("button",{name:"학교 설정",exact:true}).click();
  await page.getByRole("navigation",{name:"학교 설정 분류"}).getByRole("link",{name:/학교 정보/}).click();
  await expect(page.getByLabel("학교급",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"학교 설정",exact:true}).click();
  await expect(page.getByRole("navigation",{name:"학교 설정 분류"})).toBeVisible();
  await nav.getByRole("button",{name:"알림",exact:true}).click();
  await expect(page.locator(".notification-center")).toBeVisible();
  await expect(page.locator(".notification-empty")).toBeVisible();
});

for (const width of [320,390,768,1440]) {
  test(`reader menu rows and content have breathing room at ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto("/recovery-preview/operations");
    const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
    for(const [tab,container,toolbar] of [
      ["공개 학사일정",".calendar-reader-shell",".schedule-reader-toolbar"],
      ["공개 주간계획",".calendar-reader-shell",".schedule-reader-toolbar"],
      ["시간표 조회",".official-timetable",".official-timetable-controls"]
    ] as const) {
      await nav.getByRole("button",{name:tab,exact:true}).click();
      const root=page.locator(container).first();
      await expect(root.locator(toolbar)).toBeVisible();
      const gaps=await root.evaluate((el,selector)=>{
        const bar=el.querySelector(selector)!;
        const rect=bar.getBoundingClientRect();
        const next=Array.from(el.children).filter(child=>child!==bar&&child.getBoundingClientRect().height>0&&child.getBoundingClientRect().top>=rect.bottom-0.5).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top)[0];
        return {outer:parseFloat(getComputedStyle(el).rowGap),inner:parseFloat(getComputedStyle(bar).rowGap),actual:next?next.getBoundingClientRect().top-rect.bottom:null};
      },toolbar);
      expect(gaps.outer).toBeGreaterThanOrEqual(width<768?12:16);
      expect(gaps.inner,`${tab}: shared toolbar row gap`).toBeGreaterThanOrEqual(8);
      if(gaps.actual!==null)expect(gaps.actual).toBeGreaterThanOrEqual(width<768?11:15);
    }
  });
}

test("modern B/B design and C motion respect reduced motion",async ({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.goto("/recovery-preview/design");
  const main=page.locator(".workspace-content");
  const tokens=await main.evaluate(el=>{const s=getComputedStyle(el);return {radius:s.getPropertyValue("--ui-control-radius").trim(),motion:s.getPropertyValue("--motion-spring").trim(),gap:s.getPropertyValue("--ui-menu-content-gap").trim()};});
  expect(tokens.radius).toBe("9px");
  expect(parseFloat(tokens.motion)*(tokens.motion.endsWith("ms")?1:1000)).toBeCloseTo(280,5);
  const nav=page.getByRole("navigation",{name:"관리 규격 예시"});
  await nav.getByRole("button",{name:"2. 과목 선택"}).click();
  await expect(nav.getByRole("button",{name:"2. 과목 선택"})).toHaveAttribute("aria-current","step");
  await page.emulateMedia({reducedMotion:"reduce"});
  await expect.poll(()=>main.evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue("--motion-spring")))).toBe(0);
  await expect.poll(()=>nav.locator(".ep-management-indicator").evaluate(el=>getComputedStyle(el).transitionDuration)).toBe("0s");
});

test("compact type and top navigation indicator retain touch targets and motion",async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/recovery-preview/design");
  const title=page.locator(".workspace-content .page-heading h1");
  await expect(title).toHaveCSS("font-size","20px");
  const nav=page.getByRole("navigation",{name:"모바일 디자인 예시"});
  const timetable=nav.getByRole("button",{name:"시간표",exact:true});
  await timetable.click();
  await expect(timetable).toHaveAttribute("aria-current","page");
  await expect(timetable.locator("svg")).toHaveCSS("stroke-width","1.9px");
  const track=nav.locator(".mobile-nav-indicator-track");
  await expect(track).toBeVisible();
  await expect(track).toHaveCSS("top","0px");
  const cell=nav.locator(".mobile-nav-indicator-cell");
  await expect.poll(()=>cell.evaluate(el=>Math.abs(el.getBoundingClientRect().left+el.getBoundingClientRect().width/2-el.closest("nav")!.querySelector('[aria-current="page"]')!.getBoundingClientRect().left-el.closest("nav")!.querySelector('[aria-current="page"]')!.getBoundingClientRect().width/2))).toBeLessThanOrEqual(2);
  expect((await timetable.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(nav).toHaveCSS("height","60px");
  await expect(nav.locator(".mobile-nav-indicator-track")).toHaveCSS("left","4px");
});

for (const width of [390,1440]) {
 test(`outline fields and responsive dialogs at ${width}px`,async ({page})=>{
   await page.setViewportSize({width,height:844});
   await page.emulateMedia({reducedMotion:"reduce"});
   await page.goto("/recovery-preview/design");
   const input=page.getByLabel("제목",{exact:true});
   await expect(input).toHaveCSS("border-top-width","1px");
   await expect(input).toHaveCSS("border-top-left-radius","9px");
   await expect(page.getByRole("table",{name:"예시 교원 명부"}).locator("tbody tr").first().locator("td").first()).toHaveCSS("border-left-width","0px");
   await expect(page.getByRole("table",{name:"예시 교원 명부"}).locator("tbody tr").first().locator("td").first()).toHaveCSS("border-bottom-width","1px");
   await page.getByRole("button",{name:"편집 창 열기"}).click();
   const dialog=page.getByRole("dialog",{name:"편집 예시"});
   await expect(dialog).toBeVisible();
   const box=(await dialog.boundingBox())!;
   if(width<768){expect(Math.abs(box.y+box.height-844)).toBeLessThanOrEqual(2);await expect(dialog).toHaveCSS("border-bottom-left-radius","0px");}
   else{expect(Math.abs(box.y+box.height/2-422)).toBeLessThanOrEqual(2);}
   await expect(dialog.getByLabel("일정명")).toBeVisible();
   await dialog.getByRole("button",{name:"닫기",exact:true}).click();
   await expect(dialog).toHaveCount(0);
   await page.getByRole("button",{name:"삭제 확인"}).click();
   const confirm=page.getByRole("alertdialog");
   await expect(confirm).toBeVisible();
   await confirm.getByRole("button",{name:"취소"}).click();
   await expect(confirm).toHaveCount(0);
 });
}

test("palette A, soft selection and static reduced-motion skeleton",async ({page})=>{
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.goto("/recovery-preview/design");
 const root=page.locator("html");
 await expect.poll(()=>root.evaluate(el=>getComputedStyle(el).getPropertyValue("--ui-primary-action").trim())).toBe("#2563eb");
 const skeleton=page.locator(".ep-loading").filter({hasText:"예시 자료 불러오는 중"});
 await expect(skeleton.locator(".ep-skeleton-row")).toHaveCount(3);
 await expect(skeleton.locator(".ep-skeleton-line").first()).toHaveCSS("animation-name","none");
 const status=page.locator(".ep-status[data-tone=warning]").first();
 await expect(status).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
 await expect.poll(()=>status.evaluate(el=>getComputedStyle(el,"::before").width)).toBe("6px");
 await expect.poll(()=>root.evaluate(el=>getComputedStyle(el).getPropertyValue("--ui-selection-surface").trim())).not.toBe("");
});

test("no standalone launch screen; shared menu icons remain",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/design");
 await expect(page.locator(".ep-launch,.ep-loading-route")).toHaveCount(0);
 await expect(page.getByRole("heading",{name:"로딩 규격",exact:true})).toBeVisible();
 await expect(page.locator(".ep-loading")).toBeVisible();
 const nav=page.getByRole("navigation",{name:"모바일 디자인 예시"});
 await expect(nav.getByRole("button",{name:"홈",exact:true}).locator("svg")).toHaveClass(/lucide-layout-dashboard/);
 await expect(nav.getByRole("button",{name:"시간표",exact:true}).locator("svg")).toHaveClass(/lucide-calendar-clock/);
});

test("work toast auto-dismisses without close button and empty state stays readable",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/design");
 await expect(page.getByText("등록된 일정이 없습니다.",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"성공 토스트"}).click();
 const toast=page.locator('[data-slot="toast"]');
 await expect(toast).toContainText("저장되었습니다.");
 await expect(toast).toHaveAttribute("data-tone","success");
 await expect(toast.locator("button")).toHaveCount(0);
 await expect(toast).toHaveCount(0,{timeout:5000});
 await page.getByRole("button",{name:"오류 토스트"}).click();
 await expect(page.getByRole("alert").filter({hasText:"자료를 저장하지 못했습니다."})).toBeVisible();
});

for(const width of [390,1440]){
 test(`home compact header weather and standalone responsive meal at ${width}px`,async ({page})=>{
   await page.setViewportSize({width,height:844});
   await page.goto("/recovery-preview/operations");
   const weather=page.locator(".home-live-clock .home-header-weather");
   const meal=page.locator(".home-meal-widget");
   await expect(weather).toBeVisible();
   await expect(weather.locator(".weather-art")).toBeVisible();
   await expect(weather.locator(".home-header-weather-temp")).toHaveText("12°");
   await expect(page.locator(".school-weather-trend")).toHaveCount(0);
   await expect(page.locator(".school-air-quality")).toHaveCount(0);
   await expect(meal).toBeVisible();
   if(width<768){
     await expect(weather.locator(".home-header-weather-cond")).toBeHidden();
     const toggle=meal.locator(".home-meal-mobile-trigger");
     await expect(toggle).toHaveAttribute("aria-expanded","false");
     await expect(meal.locator(".home-meal-mobile-preview")).toBeVisible();
     await toggle.click();
     await expect(toggle).toHaveAttribute("aria-expanded","true");
     await expect(meal.locator(".home-meal-mobile-body .school-meal-menu li")).toHaveCount(5);
   }else{
     await expect(weather.locator(".home-header-weather-cond")).toHaveText("맑음");
     await expect(meal.locator(".home-meal-desktop .school-meal-menu li")).toHaveCount(5);
     await expect(meal.locator(".home-meal-desktop .school-meal-menu")).toHaveCSS("display","grid");
   }
   expect(await meal.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 });
}

for(const width of [390,1440]){
 test(`selected today uses unified calendar emphasis without underlines at ${width}px`,async ({page})=>{
   await page.clock.setFixedTime(new Date("2027-03-02T09:00:00+09:00"));
   await page.setViewportSize({width,height:844});
   await page.goto("/recovery-preview/operations");
   await page.getByRole("button",{name:"공개 학사일정",exact:true}).click();
   const date=page.locator('.calendar-reader-shell :is(.calendar-desktop-day,.mobile-calendar-span-day,.mobile-calendar-day-grid > button)[aria-pressed="true"]:visible > time').first();
   await expect(date).toBeVisible();
   await expect(date).toHaveCSS("box-shadow","none");
   await expect.poll(()=>date.evaluate(el=>getComputedStyle(el,"::after").content)).toBe("none");
   if(width < 768){
     await expect(date).toHaveCSS("background-color","rgb(37, 99, 235)");
     await expect(date).toHaveCSS("color","rgb(255, 255, 255)");
     await expect(date).toHaveCSS("border-radius","50%");
   }else{
     await expect(date).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
     await expect(date).toHaveCSS("color","rgb(37, 99, 235)");
     await expect(date).toHaveCSS("font-weight","700");
   }
 });
}

test("mobile home focuses on personal workspace, lessons, today agenda and collapsible meal",async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/recovery-preview/operations");
 await expect(page.locator(".personal-workspace-card")).toBeVisible();
 await expect(page.locator(".home-lessons-widget")).toBeVisible();
 await expect(page.locator(".home-mobile-today-agenda")).toBeVisible();
 await expect(page.locator(".home-meal-widget")).toBeVisible();
 await expect(page.locator(".home-weekly-agenda")).toHaveCount(0);
 await expect(page.locator(".personal-day .my-tasks")).toHaveCount(0);
});

test("desktop home week uses compact weekly-plan grid lines",async ({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/operations");
 const week=page.locator(".home-week-grid").first();
 await expect(week).toBeVisible();
 await expect(week).toHaveCSS("row-gap","3px");
 await expect(week).toHaveCSS("border-left-width","1px");
 await expect(week.locator(".home-week-column").first()).toHaveCSS("border-right-width","1px");
 await expect(week.locator(".home-week-column").last()).toHaveCSS("border-right-width","0px");
 await expect(week.locator(".home-week-date").first()).toHaveCSS("height","56px");
 const columns = week.locator(".home-week-column");
 expect(await columns.evaluateAll(nodes => nodes.every(node => getComputedStyle(node).backgroundColor === "rgba(0, 0, 0, 0)"))).toBe(true);
});

test("desktop spacing separates sections with responsive centered shell",async ({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto("/recovery-preview/design");
 const values=await page.locator(".workspace-content").evaluate(el=>{const s=getComputedStyle(el);return ["--ui-menu-content-gap","--ui-section-gap","--ui-card-gap","--ui-toolbar-row-gap"].map(name=>s.getPropertyValue(name).trim());});
 expect(values).toEqual(["20px","24px","20px","12px"]);
});

for(const width of [320,390,1440]) test(`management selection never extends the tab strip at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto("/recovery-preview/design");
 const nav=page.getByRole("navigation",{name:"관리 규격 예시"});
 await expect(nav).toBeVisible();
 const result=await nav.evaluate(async el=>{
  const buttons=Array.from(el.querySelectorAll("button"));
  const samples:{scroll:number;limit:number;pageWidth:number;viewport:number;pageX:number}[]=[];
  for(const button of [buttons.at(-1)!,buttons[0],buttons.at(-1)!]){
   button.click();
   for(let frame=0;frame<24;frame++){
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    const right=Math.max(...buttons.map(b=>b.offsetLeft+b.offsetWidth));
    const padding=parseFloat(getComputedStyle(el).paddingRight)||0;
    samples.push({scroll:el.scrollWidth,limit:Math.max(el.clientWidth,right+padding),pageWidth:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,pageX:window.scrollX});
   }
  }
  return samples;
 });
 expect(result.every(s=>s.scroll<=s.limit+1)).toBe(true);
 expect(result.every(s=>s.pageWidth<=s.viewport+1&&s.pageX===0)).toBe(true);
 await expect(nav.getByRole("button",{name:"5. 편성 점검"})).toHaveAttribute("aria-current","step");
});


for(const width of [390,1440]) test(`integrated reader, staff and task screens remain usable in dark mode at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
 for(const [tab,selector] of [
  ["오늘",width < 768 ? ".personal-workspace-card" : ".home-weekly-agenda"],
  ["공개 학사일정",".calendar-reader-shell"],
  ["공개 주간계획",".calendar-reader-shell"],
  ["공개 교육과정표",".oc"],
  ["시간표 조회",".official-timetable"],
  ["교원·수급",".staffing-directory"],
  ["할 일 화면 실습",".ep-tasks-main"],
 ] as const){
  await nav.getByRole("button",{name:tab,exact:true}).click();
  const surface=page.locator(selector).first();
  await expect(surface).toBeVisible();
  const theme=await page.locator("html").evaluate(root=>{
   root.dataset.theme="light";
   const light=getComputedStyle(root).getPropertyValue("--foreground").trim();
   root.dataset.theme="dark";
   const dark=getComputedStyle(root).getPropertyValue("--foreground").trim();
   return {light,dark};
  });
  expect(theme.light).toBeTruthy();
  expect(theme.dark).toBeTruthy();
  expect(theme.light).not.toBe(theme.dark);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 }
});

for (const width of [390,1440]) {
 test(`phase 2 type and touch target tokens at ${width}px`,async ({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/design");
  const root=page.locator("html");
  const title=page.locator(".workspace-content .page-heading h1");
  const token=(name:string)=>root.evaluate((el,key)=>getComputedStyle(el).getPropertyValue(key).trim(),name);
  await expect(root).toHaveAttribute("data-text-size","default");
  await expect(title).toHaveCSS("font-size",width<768?"20px":"24px");
  expect(await token("--ui-control-height")).toBe(width<768?"44px":"36px");
  expect(await token("--ui-body-size")).toBe("13px");
  expect(await token("--ui-shell-top")).toBe(width<768?"16px":"24px");
  expect(await token("--ui-action-gap")).toBe(width<768?"8px":"12px");
  expect(await token("--ui-toolbar-row-gap")).toBe(width<768?"8px":"12px");
  expect(await token("--ui-tool-group-gap")).toBe("4px");
  expect(await token("--ui-tool-icon-label-gap")).toBe("6px");
  expect(await token("--ui-menu-content-gap")).toBe(width<768?"16px":"20px");
  await page.evaluate(()=>localStorage.setItem("eduplan-text-size","large"));
  await page.reload();
  await expect(root).toHaveAttribute("data-text-size","large");
  await expect(title).toHaveCSS("font-size",width<768?"24px":"28px");
  expect(await token("--ui-body-size")).toBe("16px");
  expect(await token("--ui-control-height")).toBe("44px");
  await page.emulateMedia({media:"print"});
  expect(await token("--ui-body-size")).toBe("13px");
  await page.emulateMedia({media:"screen"});
  await page.evaluate(()=>localStorage.setItem("eduplan-text-size","default"));
  await page.reload();
  await expect(root).toHaveAttribute("data-text-size","default");
  await expect(title).toHaveCSS("font-size",width<768?"20px":"24px");
 });
}

for(const width of [320,390,1440]) test(`responsive reader search and sidebar at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
 for(const label of ["공개 학사일정","공개 주간계획"]){
  await nav.getByRole("button",{name:label,exact:true}).click();
  const reader=page.locator(".calendar-reader-shell");
  const toolbar=reader.locator(".schedule-reader-toolbar");
  await expect(toolbar).toHaveAttribute("data-toolbar-layout","slots");
  const search=toolbar.getByRole("searchbox",{name:"일정 검색어"});
  if(width<768){
   const open=toolbar.getByRole("button",{name:"검색 열기"});
   if(await open.isVisible()) await open.click();
  }
  await expect(search).toBeVisible();
  const dateActions=toolbar.locator(".reader-date-actions");
  await expect(dateActions).toHaveCSS("column-gap","4px");
  const height=width<768?"44px":"36px";
  await expect(dateActions.getByRole("button").first()).toHaveCSS("height",height);
  await expect(toolbar.getByRole("button",{name:"일정 더보기"})).toHaveCSS("height",height);
  await search.fill("일치하지않는검색어123");
  await expect(reader.getByText("일치하는 공개 일정이 없습니다.")).toBeVisible();
  await search.fill("");
  await toolbar.getByRole("button",{name:"일정 더보기"}).click();
  await expect(search).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(toolbar.getByRole("button",{name:"일정 더보기"})).toHaveAttribute("aria-expanded","false");
  if(width>=768){
   const sidebar=reader.locator(".calendar-reader-sidebar");
   await expect(sidebar).toBeVisible();
   expect((await sidebar.boundingBox())!.width).toBeCloseTo(240,0);
   await toolbar.getByRole("button",{name:"사이드바 접기"}).click();
   await expect(sidebar).toBeHidden();
   await toolbar.getByRole("button",{name:"사이드바 펼치기"}).click();
   await expect(sidebar).toBeVisible();
  }
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 }
});

 test("staff directory search precedes summary and opens import dialog",async({page})=>{
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"교원·수급",exact:true}).click();
 const directory=page.locator(".staffing-directory");
 const toolbar=directory.locator(".staffing-search-row");
 await expect(toolbar).toHaveAttribute("data-toolbar-layout","slots");
 await expect(toolbar.getByRole("searchbox",{name:"교원 검색"})).toBeVisible();
 expect((await toolbar.boundingBox())!.y).toBeLessThan((await directory.locator(".staffing-summary").boundingBox())!.y);
 await toolbar.getByRole("button",{name:"이전 학년도 명부 가져오기"}).click();
 await expect(page.getByRole("dialog",{name:"이전 학년도 명부 가져오기"})).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(page.getByRole("dialog",{name:"이전 학년도 명부 가져오기"})).toBeHidden();
 await expect(toolbar.getByRole("button",{name:"교원 등록"})).toBeVisible();
 });

for(const width of [390,1440]) test(`shared staff toolbar uses semantic gaps at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"교원·수급",exact:true}).click();
 const toolbar=page.locator(".staffing-directory .staffing-search-row");
 await expect(toolbar).toBeVisible();
 await expect(toolbar).toHaveCSS("column-gap",width<768?"8px":"12px");
 await expect(toolbar.locator(".staffing-directory-actions")).toHaveCSS("column-gap","4px");
 const directory=page.locator(".staffing-directory");
 const metrics=directory.locator(".staffing-summary");
 await expect(directory).toHaveCSS("row-gap",width<768?"16px":"20px");
 await expect(metrics).toHaveCSS("margin-top","0px");
 await expect(metrics).toHaveCSS("margin-bottom","0px");
 await expect(toolbar).toHaveCSS("margin-bottom","0px");
 const toolbarBottom=(await toolbar.boundingBox())!;
 const metricsTop=(await metrics.boundingBox())!;
 expect(metricsTop.y-toolbarBottom.y-toolbarBottom.height).toBeCloseTo(width<768?16:20,0);
 await expect(toolbar.getByRole("searchbox",{name:"교원 검색"})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
});

for(const width of [390,1440]) test(`shared body summary and record table at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
 await nav.getByRole("button",{name:"교원·수급",exact:true}).click();
 const summary=page.getByRole("region",{name:"교원 명부 현황"});
 await expect(summary).toHaveClass(/ep-summary-metrics/);
 await expect(summary).toHaveAttribute("data-layout","stack");
 await expect(summary.locator(".ep-summary-value")).toHaveCount(4);
 await expect(summary.locator(".ep-summary-value").first()).toHaveCSS("font-size","18px");
 const table=page.getByRole("table",{name:"학년도별 교원 명부",includeHidden:true});
 await expect(table).toHaveClass(/ep-list-table/);
 if(width>=768){
  await expect(table.locator("thead th").first()).toHaveCSS("font-size","12px");
  const cell=table.locator("tbody tr").first().locator("th,td").first();
  await expect(cell).toHaveCSS("font-size","13px");
  await expect(cell).toHaveCSS("padding-block-start","8px");
  await expect(cell).toHaveCSS("padding-inline-start","12px");
  await expect(cell).toHaveCSS("border-left-width","0px");
 }
 await page.evaluate(()=>localStorage.setItem("eduplan-text-size","large"));
 await page.reload();
 await nav.getByRole("button",{name:"교원·수급",exact:true}).click();
 await expect(summary.locator(".ep-summary-value").first()).toHaveCSS("font-size","22px");
 if(width>=768){
  await expect(table.locator("thead th").first()).toHaveCSS("font-size","14px");
  await expect(table.locator("tbody tr").first().locator("th,td").first()).toHaveCSS("font-size","16px");
 }
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
});

/* Compare real management workspaces, not just the standalone UI fixture. */
for(const width of [390,1440]) test(`shared management shell and annual toolbar at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
 await nav.getByRole("button",{name:"학사일정",exact:true}).click();
 const annual=page.locator(".ar.ar-annual-workspace");
 const sidebar=annual.locator(".ep-work-sidebar");
 const tabs=annual.getByRole("navigation",{name:"학사일정 편성 단계"});
 const toolbar=annual.locator(".ar-annual-combined-toolbar");
 await expect(tabs).toBeVisible();
 await expect(toolbar).toBeVisible();
 await expect(toolbar).toHaveCSS("column-gap",width<768?"8px":"12px");
 const shell=page.locator(".workspace-content");
 const start=await shell.evaluate(el=>{const box=el.getBoundingClientRect();const style=getComputedStyle(el);return {x:box.left+parseFloat(style.paddingLeft),y:box.top+parseFloat(style.paddingTop)};});
 const bounds=(await (width>=768?sidebar:tabs).boundingBox())!;
 expect(Math.abs(bounds.x-start.x)).toBeLessThanOrEqual(1);
 if(width>=768){
  expect(bounds.width).toBeGreaterThanOrEqual(190);
  await expect(tabs.getByRole("button").first()).toHaveCSS("min-height","38px");
  await expect(tabs.getByRole("button").first()).toHaveCSS("column-gap","10px");
 }else{
  await expect(tabs.getByRole("button").first()).toHaveCSS("min-height","44px");
  await expect(tabs.locator("select")).toHaveCount(0);
 }
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
});

for(const width of [390,1440]) test(`event search and overflow use common controls at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"학사일정",exact:true}).click();
 const nav=page.getByRole("navigation",{name:"학사일정 편성 단계"});
 await nav.getByRole("button",{name:"2. 교육활동 편성",exact:true}).click();
 const toolbar=page.locator(".ar-inline-toolbar");
 const search=toolbar.locator(".ar-inline-search");
 const filter=search.getByRole("button",{name:"검색 필터"});
 const size=width<768?"44px":"36px";
 await expect(search.getByRole("searchbox",{name:"활동 검색"})).toBeVisible();
 await expect(filter).toHaveCSS("width",size);
 await expect(filter).toHaveCSS("height",size);
 await expect(toolbar.getByRole("button",{name:"교육활동 편성 더보기"})).toHaveCSS("height",size);
 await filter.click();
 await expect(search.getByRole("group",{name:"검색 필터 조건"})).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(filter).toBeFocused();
 await expect(filter).toHaveAttribute("aria-expanded","false");
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
});

for(const width of [390,1440]) test(`teacher registration uses common fields at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 await page.getByRole("navigation",{name:"통합 운영 실습 단계"}).getByRole("button",{name:"교원·수급",exact:true}).click();
 await page.getByRole("button",{name:"교원 등록",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"교원 등록"});
 await expect(dialog).toBeVisible();
 for(const label of ["성명 또는 임시 교원명","소속 부서","담당 업무"]){
  const input=dialog.getByRole("textbox",{name:label,exact:true});
  await expect(input).toBeVisible();
  await expect(input.locator("..")).toHaveClass("field");
  await expect(input).toHaveCSS("min-height",width<768?"44px":"36px");
  await expect(input).toHaveCSS("font-size",width<768?"16px":"13px");
  const associated=await input.evaluate(el=>Array.from((el as HTMLInputElement).labels??[]).some(label=>label.htmlFor===el.id));
  expect(associated).toBe(true);
 }
 await expect(dialog.getByRole("checkbox",{name:"부장 지정"})).toHaveCSS("width",width<768?"20px":"18px");
});

for(const width of [390,1440]) test(`shared reader view buttons keep the common underline and transparent surface at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/operations");
 const nav=page.getByRole("navigation",{name:"통합 운영 실습 단계"});
 for(const name of ["공개 학사일정","공개 주간계획","시간표 조회"]){
  await nav.getByRole("button",{name,exact:true}).click();
  const tabs=page.locator(".reader-surface .ep-page-tabs.reader-segments:visible").first();
  await expect(tabs).toBeVisible();
  const active=tabs.locator("button[aria-pressed=true]").first();
  await expect(active).toHaveCSS("border-top-width","0px");
  await expect(active).toHaveCSS("border-bottom-width","2px");
  await expect(active).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
  await expect(active).toHaveCSS("font-size","13px");
  await expect(active).toHaveCSS("border-bottom-color",await active.evaluate(el=>getComputedStyle(el).color));
 }
});

test("shared fields expose their hints without changing labels or focus", async ({ page }) => {
  await page.goto("/recovery-preview/design");
  const title = page.getByRole("textbox", { name: "제목", exact: true });
  await expect(title).toHaveAccessibleDescription("화면 검증을 위한 입력입니다.");
  await page.getByText("제목", { exact: true }).click();
  await expect(title).toBeFocused();
  await page.getByText("추가 설정", { exact: true }).click();
  await expect(page.getByRole("textbox", { name: "비고" })).toHaveAccessibleDescription("");
});
