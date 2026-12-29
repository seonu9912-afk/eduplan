import {test,expect} from "@playwright/test";
test("batch adds validated rows to draft and keeps existing save flow",async({page})=>{
 await page.goto("/recovery-preview/operations");
 await page.getByRole("button",{name:"월중·주간",exact:true}).click();
 await page.getByRole("button",{name:"일괄 입력",exact:true}).click();
 const batch=page.getByRole("region",{name:"업무계획 일괄 입력"});
 await expect(batch).toBeVisible();
 const grid=batch.locator(".dt-grid");
 const row0Text=grid.locator('td[data-dt-row="0"][data-dt-column="2"]');
 const row1Text=grid.locator('td[data-dt-row="1"][data-dt-column="2"]');
 await row0Text.dblclick();
 await row0Text.locator("input, textarea").first().fill("가상 업무계획 등록 테스트");
 await row0Text.locator("input, textarea").first().press("Enter");
 await expect(row1Text).toBeFocused();
 await row1Text.dblclick();
 await row1Text.locator("input, textarea").first().fill("가상 업무계획 등록 테스트");
 await row1Text.locator("input, textarea").first().press("Enter");
 await expect(batch.getByText("동일 일정 1건",{exact:false})).toBeVisible();
 await expect(batch.getByRole("button",{name:"1건 초안에 추가"})).toBeDisabled();
 await batch.getByRole("checkbox").check();
 await batch.getByRole("button",{name:"1건 초안에 추가"}).click();
 await expect(page.locator('[data-slot="toast"]')).toContainText("1건을 초안에 추가");
 await page.getByRole("button",{name:"업무계획 저장",exact:true}).click();
 await page.getByRole("button",{name:"달력으로 돌아가기"}).click();
 await expect(page.getByRole("button",{name:"가상 업무계획 등록 테스트 수정"})).toBeVisible();
});

test("weekly and monthly plans fit all seven days within the board", async ({ page }) => {
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "월중·주간", exact: true }).click();
  const toolbar = page.locator(".schedule-management-toolbar");
  const board = page.locator(".work-board-scroll");
  for (const view of ["주간계획", "월중계획"]) {
    await toolbar.getByRole("button", { name: view, exact: true }).click();
    for (const width of [768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await board.evaluate(el => ({
        width: el.clientWidth, scroll: el.scrollWidth, days: el.querySelectorAll(".work-day").length,
      }));
      expect(dimensions.days).toBeGreaterThanOrEqual(7);
      expect(dimensions.scroll, view + " " + width).toBeLessThanOrEqual(dimensions.width + 1);
    }
  }
});
