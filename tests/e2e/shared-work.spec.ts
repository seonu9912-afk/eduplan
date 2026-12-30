import { test, expect } from "@playwright/test";
import { workbookAction, workbookCell } from "./workbook-helpers";
import { operationsPreviewContext } from "../../src/app/recovery-preview/operations-fixture";

for (const width of [320, 1440]) {
  test(`staff can enter an empty shared year and prepare a batch at ${width}px`, async ({ page }) => {
    const context = operationsPreviewContext();
    context.role = "viewer";
    context.schoolPublications = [];
    context.sharedWork = {
      activatedAt: "2027-03-01", version: 1, departments: ["교무부"],
      operations: ["등교 지도"], entries: [], changes: [],
    };
    await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
    await page.setViewportSize({width,height:900});
    if (width === 320) await page.addInitScript(() => localStorage.setItem("eduplan-text-size", "large"));
    await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(context));
    await page.goto("/recovery-preview/operations");
    await page.getByRole("button",{name:"공개 주간계획",exact:true}).click();
    const reader=page.locator(".calendar-reader-shell");
    const views = reader.getByRole("group", {name:"보기 전환", exact:true});
    await expect(views).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await views.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    for (const [label, shortLabel] of [["월중계획", "월중"], ["주간계획", "주간"]] as const) {
      const tab = views.getByRole("button", { name:label, exact:true });
      await expect(tab).toHaveText(width <= 340 ? shortLabel : label, {useInnerText:true});
      if (width === 320) expect((await tab.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    }
    const more=reader.getByRole("button",{name:"일정 더보기"});
    await more.click();
    const menu=reader.locator(".schedule-secondary-controls");
    await expect(menu.getByRole("button",{name:"업무 계획 설정"})).toHaveCount(0);
    await expect(reader.getByRole("button",{name:"업무계획 관리"})).toHaveCount(0);

    expect(await menu.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    if (width < 768) await reader.getByRole("button",{name:"검색 열기"}).click();
    await reader.getByRole("button",{name:"검색 필터",exact:true}).click();
    const departments = reader.getByRole("group",{name:"조회 부서"});
    await expect(departments.getByRole("button",{name:"전체",exact:true})).toHaveAttribute("aria-pressed","true");
    await expect(departments.getByRole("button",{name:"교무부",exact:true})).toBeVisible();
    await page.keyboard.press("Escape");
    if (width < 768) await reader.getByRole("button",{name:"검색 닫기"}).click();
    if (width < 768) {
      await expect(reader.locator(".schedule-reader-toolbar").getByRole("button",{name:"일정 등록",exact:true})).toHaveCount(0);
      await expect(reader.locator(".schedule-reader-toolbar").getByRole("button",{name:"목록으로 보기"})).toHaveCount(0);
      await expect(reader.getByText(/공지·협의사항/)).toHaveCount(0);
      const bottomAdd = reader.locator(".calendar-reader-mobile-agenda").getByRole("button",{name:"일정 추가",exact:true});
      await expect(bottomAdd).toBeVisible();
      await bottomAdd.click();
    } else {
      await expect(reader.getByText(/공지·협의사항/)).toHaveCount(0);
      await reader.locator(".calendar-reader-sidebar").getByRole("button",{name:"일정 등록",exact:true}).click();
    }
    const form=page.getByRole("dialog",{name:"업무 일정 등록"});
    await expect(form.getByLabel("업무 날짜")).toHaveValue("2027-03-02");
    await expect(form.getByLabel("업무 구분").locator("option",{hasText:"협의사항"})).toHaveCount(0);
    await form.getByLabel("업무 구분").selectOption("operation:등교 지도");
    await form.getByLabel("업무 내용").fill("등교 지도 일정");
    await form.getByRole("button",{name:"취소",exact:true}).click();
    await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-cancel"]').click();
    await expect(form.getByLabel("업무 내용")).toHaveValue("등교 지도 일정");
    await form.getByRole("button",{name:"닫기"}).click();
    await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
    await (width < 768
      ? reader.locator(".calendar-reader-mobile-agenda").getByRole("button",{name:"일정 추가",exact:true})
      : reader.locator(".calendar-reader-sidebar").getByRole("button",{name:"일정 등록",exact:true})).click();
    await form.getByRole("button",{name:"일괄 등록",exact:true}).click();
    await expect(form).toBeHidden();
    const batch=page.getByRole("region",{name:"업무계획 일괄 입력"});
    await expect(batch).toBeVisible();
    await workbookCell(page,"일정 내용",1);
    await workbookAction(page,"셀 상세");
    const cellDialog=page.getByRole("dialog");
    await cellDialog.getByRole("textbox",{name:"일정 내용"}).fill("주간 회의");
    await cellDialog.getByRole("button",{name:"적용",exact:true}).click();
    await expect(cellDialog).toBeHidden();
    await expect(batch.getByRole("button",{name:"1건 일정 등록"})).toBeEnabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  });
}

test("shared work locks input during a pending write and preserves it after a failed request", async ({ page }) => {
  const context = operationsPreviewContext();
  context.role = "viewer";
  context.schoolPublications = [];
  context.sharedWork = {
    activatedAt: "2027-03-01", version: 1, departments: ["교무부"],
    operations: ["등교 지도"], entries: [], changes: [],
  };
  await page.clock.setFixedTime(new Date("2027-03-02T01:00:00Z"));
  await page.addInitScript(data=>localStorage.setItem("eduplan-operations-rehearsal-v1",data),JSON.stringify(context));
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button",{name:"공개 주간계획",exact:true}).click();
  const reader=page.locator(".calendar-reader-shell");
  await reader.locator(".calendar-reader-sidebar").getByRole("button",{name:"일정 등록",exact:true}).click();
  const form=page.getByRole("dialog",{name:"업무 일정 등록"});
  await form.getByLabel("업무 내용").fill("저장 응답 대기 중인 일정");
  await form.getByRole("combobox",{name:"부서",exact:true}).selectOption({label:"교무부"});
  let release:()=>void=()=>{};
  const hold=new Promise<void>(resolve=>{release=resolve;});
  // Intercept the actual action request; do not write to a database.
  await page.route("**/recovery-preview/operations",async route=>{
    if(route.request().method()!=="POST"){await route.continue();return;}
    await hold;
    await route.abort("failed");
  });
  try {
    const sent=page.waitForRequest(r=>r.method()==="POST"&&r.url().includes("/recovery-preview/operations"));
    await form.getByRole("button",{name:"저장",exact:true}).click();
    await sent;
    await expect(form.getByLabel("업무 내용")).toBeDisabled();
    await expect(form.getByLabel("업무 날짜")).toBeDisabled();
    await expect(form.getByRole("combobox",{name:"부서",exact:true})).toBeDisabled();
    await expect(form.getByRole("button",{name:"닫기"})).toBeDisabled();
  } finally {
    release();
  }
  await expect(form.getByLabel("업무 내용")).toBeEnabled();
  await expect(form.getByLabel("업무 내용")).toHaveValue("저장 응답 대기 중인 일정");
  await expect(form.getByRole("button",{name:"저장",exact:true})).toBeEnabled();
  await form.getByRole("button",{name:"닫기"}).click();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-cancel"]').click();
  await expect(form).toBeVisible();
});
