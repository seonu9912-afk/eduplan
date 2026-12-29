import { expect,test } from "@playwright/test";

test("grouped headers span two rows, use neutral gray hierarchy and can be reassigned in a personal table",async({page})=>{
 await page.goto("/recovery-preview/editor-verification");
 const grid=page.locator(".dt-grid");
 const head=grid.locator("thead");
 await expect(head.locator("tr:not(.dt-axis-row)")).toHaveCount(2);
 const monthHead=head.locator("th").filter({has:page.getByRole("button",{name:"월 열 설정",exact:true})});
 const groupHead=head.locator("th.dt-group-label");
 await expect(monthHead).toHaveAttribute("rowspan","2");
 await expect(groupHead).toHaveAttribute("colspan","4");
 // Section 5.1: neutral gray header hierarchy (non-blue) with group header slightly deeper than column header.
 const [groupBg, colBg]=await Promise.all([
   groupHead.evaluate(el=>getComputedStyle(el).backgroundColor),
   monthHead.evaluate(el=>getComputedStyle(el).backgroundColor),
 ]);
 expect(groupBg).not.toBe("rgb(29, 78, 216)");
 expect(colBg).not.toBe("rgb(37, 99, 235)");
 expect(groupBg).not.toBe(colBg);
 await expect(page.getByRole("button",{name:"상위 헤더",exact:true})).toHaveCount(0);
 await page.getByRole("button",{name:"저장",exact:true}).click();
 await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
 await page.evaluate(()=>{
   const key="eduplan-editor-verification-v1";
   const saved=JSON.parse(localStorage.getItem(key)!);
   saved.payload.source=null;
   localStorage.setItem(key,JSON.stringify(saved));
 });
 await page.reload();
 await page.getByRole("button",{name:"상위 헤더",exact:true}).click();
 const dialog=page.getByRole("dialog");
 await dialog.getByLabel("시작 열").selectOption("5");
 await dialog.getByLabel("끝 열").selectOption("8");
 await dialog.getByLabel("상위 헤더 이름").fill("수업·평가 계획");
 await dialog.getByRole("button",{name:"적용",exact:true}).click();
 await expect(head.locator("th.dt-group-label")).toHaveText(/수업·평가 계획/);
 await expect(head.locator("th.dt-group-label")).toHaveAttribute("colspan","4");
 await head.locator("th.dt-group-label button").click();
 await dialog.getByRole("button",{name:"상위 헤더 해제"}).click();
 await expect(head.locator("tr:not(.dt-axis-row)")).toHaveCount(1);
 await expect(grid.locator("tbody tr")).toHaveCount(1);
});

for(const width of [390,1440]) test("teacher document navigation keeps editing tabs local at "+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.goto("/recovery-preview/teaching");
 const steps=page.getByRole("navigation",{name:"교수학습·평가계획 작성 단계",exact:true});
 const navigation=page.getByRole("navigation",{name:"수업·평가 문서 전환",exact:true});
 await expect(steps).toHaveCount(0);
 await expect(navigation).toHaveCount(0);
 await page.locator(".teaching-course-card").first().click();
 await expect(steps).toHaveCount(0);
 await expect(navigation.getByRole("button")).toHaveText(["연간 평가계획","교수학습계획","평가계획"]);
 const bar=page.locator(".course-detail-bar");
 await expect(bar).toBeVisible();
 for(const label of ["연간 평가계획","평가계획","교수학습계획"]){
   const control=navigation.getByRole("button",{name:label,exact:true});
   await expect(control).toBeEnabled();
   await control.click({timeout:20000});
   await expect(control).toHaveAttribute("aria-current","page");
   await expect(bar.getByRole("button",{name:"저장",exact:true})).toBeVisible();
   await expect(bar.getByRole("button",{name:"인쇄·출력",exact:true})).toBeVisible();
   await expect(bar.getByRole("button",{name:"문서 더보기"})).toBeVisible();
   if(label==="평가계획"){
     await expect(page.locator(".assessment-doc-paper")).toBeVisible();
   }else if(label==="연간 평가계획"){
     await expect(page.locator(".annual-assessment-plan")).toBeVisible();
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
 const more=bar.getByRole("button",{name:"문서 더보기"});
 const formatAction=page.getByRole("button",{name:"양식 관리 및 기본 정보"});
 await more.press("Enter");
 await expect(formatAction).toBeVisible();
 await formatAction.press("Escape");
 await expect(more).toBeFocused();
 await expect(more).toHaveAttribute("aria-expanded","false");
 await more.click();
 await bar.locator(".course-detail-title").click();
 await expect(formatAction).toBeHidden();
 await more.click();
 await page.getByRole("button",{name:/^제출 및 점검/}).click();
 await expect(page.getByRole("dialog",{name:"제출 및 점검"})).toBeVisible();
 await page.keyboard.press("Escape");
 await bar.locator(".course-detail-back").click();
 await expect(page.locator(".teaching-course-card").first()).toBeVisible();
 await expect(steps).toHaveCount(0);
 await expect(navigation).toHaveCount(0);
 await expect(bar).toHaveCount(0);
});

test("spreadsheet selection, header menu and on-demand reference panel",async({page})=>{
 await page.goto("/recovery-preview/editor-verification");
 const grid=page.locator(".dt-grid");
 await expect(grid.locator(".dt-axis-row")).toBeVisible();
 await grid.getByRole("button",{name:"월 열 선택",exact:true}).click();
 await expect(grid.getByRole("button",{name:"월 열 선택",exact:true})).toHaveAttribute("aria-pressed","true");
 await grid.getByRole("button",{name:"주 열 선택",exact:true}).click({modifiers:["Shift"]});
 await expect(grid.getByRole("button",{name:"월 열 선택",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(grid.getByRole("button",{name:"주 열 선택",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await grid.getByRole("button",{name:"월 열 설정",exact:true}).click();
 const menu=page.getByRole("group",{name:"표 편집 메뉴"});
 await expect(menu.getByRole("button",{name:/복사/})).toBeVisible();
 await expect(menu.getByRole("button",{name:"열 유형 수정"})).toHaveCount(0);
 await page.keyboard.press("Escape");
 await expect(menu).toHaveCount(0);
 await grid.locator('tbody td[data-dt-kind="standards"]').first().click();
 await expect(page.getByRole("complementary",{name:"성취기준 선택"})).toHaveCount(0);
 await grid.getByRole("button",{name:"성취기준 목록 열기",exact:true}).click();
 await expect(page.getByRole("listbox",{name:"성취기준 목록"})).toBeVisible();
 await page.getByRole("button",{name:"성취기준 선택",exact:true}).click();
 await expect(page.getByRole("complementary",{name:"성취기준 선택"})).toBeVisible();
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await page.getByRole("button",{name:"성취기준 선택 닫기",exact:true}).click();
 await expect(page.getByRole("complementary",{name:"성취기준 선택"})).toHaveCount(0);
 await page.getByRole("button",{name:"저장",exact:true}).click();
 await expect(page.getByText("저장 v1",{exact:false})).toBeVisible();
 await page.evaluate(()=>{
   const key="eduplan-editor-verification-v1";
   const saved=JSON.parse(localStorage.getItem(key)!);
   saved.payload.source=null;
   localStorage.setItem(key,JSON.stringify(saved));
 });
 await page.reload();
 await grid.getByRole("button",{name:"월 열 설정",exact:true}).click();
 await expect(menu.getByRole("button",{name:"열 이름 변경",exact:true})).toBeVisible();
 await menu.getByRole("button",{name:"열 이름 변경",exact:true}).click();
 const rename=grid.getByRole("textbox",{name:"열 이름 수정"});
 await rename.fill("월별");
 await rename.press("Enter");
 await expect(grid.getByRole("button",{name:"월별 열 설정",exact:true})).toBeVisible();
 await grid.getByRole("button",{name:"월별 열 선택",exact:true}).click();
 await page.getByRole("button",{name:"굵게",exact:true}).click();
 await expect(grid.locator('tbody td[data-dt-kind="month"]').first()).toHaveAttribute("data-dt-bold","true");
 await page.getByRole("button",{name:"실행 취소",exact:true}).click();
 await expect(grid.locator('tbody td[data-dt-kind="month"]').first()).not.toHaveAttribute("data-dt-bold","true");
});
