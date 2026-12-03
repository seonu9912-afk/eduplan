import { expect,test } from "@playwright/test";

test("grouped headers span two rows, use brand blue and can be reassigned in a personal table",async({page})=>{
 await page.goto("/recovery-preview/editor-verification");
 const grid=page.locator(".dt-grid");
 const head=grid.locator("thead");
 await expect(head.locator("tr")).toHaveCount(2);
 await expect(head.locator("th").filter({has:page.getByRole("button",{name:"월 열 설정",exact:true})})).toHaveAttribute("rowspan","2");
 await expect(head.locator("th.dt-group-label")).toHaveAttribute("colspan","4");
 await expect(head.locator("th.dt-group-label")).toHaveCSS("background-color","rgb(29, 78, 216)");
 await expect(head.locator("th").filter({has:page.getByRole("button",{name:"월 열 설정",exact:true})})).toHaveCSS("background-color","rgb(37, 99, 235)");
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
 await expect(head.locator("tr")).toHaveCount(1);
 await expect(grid.locator("tbody tr")).toHaveCount(1);
});

test("the actual document module retains the same compact metadata and navigation across all three tabs",async({page})=>{
 await page.goto("/recovery-preview/teaching");
 await page.locator(".teaching-course-card").first().click();
 const navigation=page.getByRole("navigation",{name:"문서 편집 메뉴"});
 const metadata=page.getByRole("region",{name:"문서 기본 정보"});
 const summary=metadata.locator(".teaching-document-summary");
 await expect(metadata).toBeVisible();
 await expect(summary).toContainText("가상 교사");
 const original=await summary.textContent();
 for(const label of ["평가계획","제출·출력","교수학습계획"]){
   await navigation.getByRole("button",{name:label,exact:true}).click();
   await expect(navigation.getByRole("button",{name:label,exact:true})).toHaveAttribute("aria-pressed","true");
   await expect(metadata).toBeVisible();
   await expect(summary).toHaveText(original??"");
   await expect(page.locator(".teaching-document-more > summary")).toBeVisible();
   await expect(page.locator(".teaching-document-workhead")).toHaveCount(1);
   await expect(page.locator(".teaching-document-navigation")).toHaveAttribute("data-lesson-layout","compact");
   if(label!=="교수학습계획")await expect(page.locator(".teaching-lesson-main-actions").getByRole("button",{name:"저장",exact:true})).toHaveCount(1);
 }
});
