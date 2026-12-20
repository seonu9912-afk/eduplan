import { expect,test } from "@playwright/test";

test("uses a month range without exact dates and preserves an incomplete assessment draft",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByText("가상 평가계획 작성",{exact:true}).click();
  await page.getByRole("button",{name:"월 선택",exact:true}).click();
  await page.getByRole("combobox",{name:"평가 시작 월"}).selectOption("12");
  await page.getByRole("combobox",{name:"평가 종료 월"}).selectOption("2");
  await page.getByRole("button",{name:"12~2월 입력",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("12~2월");
  await page.getByText("학기 평가 구성 · 학교 공통 기준 및 작성 항목",{exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 구성 실시 예정 시기",exact:true})).toHaveValue("12~2월");
  await expect(page.getByLabel("1번 평가 시작일",{exact:true})).not.toBeVisible();
  await page.getByText("상세 날짜 (선택)",{exact:true}).click();
  await expect(page.getByLabel("1번 평가 시작일",{exact:true})).toHaveValue("");
  await expect(page.getByLabel("1번 평가 종료일",{exact:true})).toHaveValue("");
  await page.getByRole("button",{name:"가상 평가 초안 저장",exact:true}).click();
  await page.reload();
  await page.getByText("가상 평가계획 작성",{exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("12~2월");
  await page.getByRole("textbox",{name:"1번 평가 시기",exact:true}).fill("수시로 조정");
  await page.getByRole("button",{name:"월 선택",exact:true}).click();
  await expect(page.getByRole("combobox",{name:"평가 시작 월"})).toHaveValue("");
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("수시로 조정");
});

async function openAssessment(page: import("@playwright/test").Page, sample = "sample") {
  await page.goto("/recovery-preview/mobile-access/teaching/assessment-" + sample);
  const teaching = page.locator(".teaching-module");
  await teaching.getByLabel("수업 학기 필터").selectOption("");
  if (sample === "archived") {
    await teaching.getByRole("button", { name: "검색 필터", exact: true }).click();
    await teaching.getByRole("button", { name: "보관된 수업", exact: true }).click();
    await teaching.getByRole("button", { name: "필터 닫기" }).click();
  }
  await teaching.getByRole("button", { name: /국어/ }).first().click();
  await teaching.getByRole("button", { name: "평가계획", exact: true }).click();
  const plan = teaching.locator(".assessment-workspace");
  await expect(plan).toBeVisible();
  return plan;
}

for (const width of [320, 390, 430]) {
  test("reads assessments in place and keeps the newly opened heading visible at " + width, async ({page}) => {
    await page.setViewportSize({ width, height: width === 320 ? 660 : 844 });
    const plan = await openAssessment(page);
    if (width === 320) await page.evaluate(() => {
      document.documentElement.dataset.textSize = "large";
      document.documentElement.dataset.theme = "dark";
    });
    const navigation = page.locator(".teaching-document-navigation");
    const back = navigation.getByRole("button", { name: "과목 선택", exact: true });
    const output = navigation.getByRole("button", { name: "제출·출력", exact: true });
    await expect(back).toBeVisible();
    await expect(output).toBeVisible();
    await expect(navigation.locator(".teaching-document-navigation-name")).toContainText("2학년 국어");
    await expect(page.locator(".teaching-document-summary dt")).toHaveText(["편성 시수", "지도교사"]);
    const [left, right, title] = await Promise.all([back.boundingBox(), output.boundingBox(), navigation.locator(".teaching-document-navigation-name").boundingBox()]);
    expect(left!.width).toBeGreaterThanOrEqual(44);
    expect(Math.abs(left!.y - right!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(title!.x + title!.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    const headings = plan.locator(".assessment-read-item > summary");
    await expect(headings).toHaveCount(3);
    await expect(headings.first()).toBeInViewport({ ratio: 1 });
    await expect(plan.locator(".assessment-total")).toContainText("100%");
    await headings.first().press("Enter");
    const detail = plan.locator(".assessment-reader-detail");
    await expect(detail).toContainText("초고와 고쳐 쓴 글");
    await expect(detail).toContainText("2027-04-12 ~ 2027-04-16");
    await expect(detail.getByRole("table", { name: "표현의 구체성 채점기준" })).toContainText("감각 표현");
    await expect(detail.locator("input, textarea, select")).toHaveCount(0);
    expect(await detail.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await headings.nth(1).click();
    await expect(detail).toContainText("모둠 토론");
    await expect(headings.nth(1)).toBeInViewport({ ratio: 1 });
    await expect(plan.locator(".assessment-read-item[open]")).toHaveCount(1);
    await headings.nth(1).press("Space");
    await expect(detail).toHaveCount(0);
    await plan.getByText("학교 평가 기준과 학기 운영 방침", { exact: true }).click();
    await expect(plan.locator(".assessment-composition-totals")).toContainText("70%");
    await expect(plan.getByText(/자신의 생각을 근거를 들어/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}

test("descriptive and empty assessments do not surface stale grades or authoring controls on phones", async ({page}) => {
  await page.setViewportSize({ width: 375, height: 786 });
  const plan = await openAssessment(page, "text");
  await plan.locator(".assessment-read-item > summary").first().click();
  await expect(plan.locator(".assessment-reader-detail")).toContainText("표현의 구체성");
  await expect(plan.locator(".assessment-reading-list")).not.toContainText(/%|점 만점|[0-9]점/);
  await openAssessment(page, "empty");
  await expect(plan.getByText("등록된 평가 항목이 없습니다.")).toBeVisible();
  await expect(plan.getByRole("button", { name: "첫 평가 추가" })).toHaveCount(0);
  await expect(plan.locator(".assessment-total")).toHaveCount(0);
});

test("archived courses also use the assessment reader on desktop", async ({page}) => {
  const plan = await openAssessment(page, "archived");
  await expect(page.getByText("보관된 계획", { exact: true })).toBeVisible();
  await plan.locator(".assessment-read-item > summary").first().click();
  await expect(plan.locator(".assessment-reader-detail")).toContainText("초고와 고쳐 쓴 글");
  await expect(plan.getByLabel("평가 운영 방식")).toHaveCount(0);
});

test("changing the active assessment preserves edits, updates totals and supports undo", async ({page}) => {
  const plan = await openAssessment(page);
  const ratio = plan.getByLabel("1번 반영비율", { exact: true });
  await ratio.fill("30");
  await expect(plan.locator(".assessment-total")).toContainText("남은 비율 10%");
  await plan.locator(".assessment-list-item").nth(1).press("Enter");
  await expect(plan.getByLabel("2번 평가명", { exact: true })).toHaveValue(/모둠 토론/);
  await plan.getByRole("button", { name: "과제 설계", exact: true }).click();
  await page.setViewportSize({ width: 768, height: 950 });
  await plan.locator(".assessment-list-item").first().click();
  await expect(ratio).toBeVisible();
  await expect(ratio).toHaveValue("30");
  await ratio.fill("50");
  await expect(plan.locator(".assessment-total")).toContainText("100% 초과");
  await plan.getByRole("button", { name: "채점기준", exact: true }).click();
  await expect(plan.locator(".assessment-card:visible .rubric-element").first()).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await plan.getByRole("button", { name: "내용 초기화" }).click();
  await expect(plan.getByRole("button", { name: "첫 평가 추가" })).toBeVisible();
  await page.getByRole("button", { name: "삭제 실행 취소" }).click();
  await plan.locator(".assessment-list-item").first().click();
  await expect(ratio).toHaveValue("50");
  await plan.getByText("학기 평가 구성 · 학교 공통 기준 및 작성 항목", { exact: true }).click();
  await plan.getByRole("button", { name: "열기", exact: true }).last().click();
  await expect(plan.locator(".assessment-card:visible")).toBeFocused();
  await expect(plan.getByLabel("3번 평가명", { exact: true })).toBeInViewport();
});

test.describe("lesson release responses", () => {
  // Intercept the release request in the page, including in WebKit.
  test.use({ serviceWorkers: "block" });
  for (const width of [390, 1440]) {
    test("distinguishes failed lesson loads from empty links and retries at " + width, async ({page}) => {
      await page.setViewportSize({ width, height: 900 });
      let attempts = 0;
      await page.route("**/api/teaching-lesson-release*", route => {
        attempts++;
        return attempts === 1
          ? route.fulfill({ status: 503, json: { error: "교수학습계획을 불러오지 못했습니다." } })
          : route.fulfill({ json: { tables: [] } });
      });
      const plan = await openAssessment(page);
      if (width < 768) {
        await plan.locator(".assessment-read-item > summary").nth(1).click();
      } else {
        await plan.locator(".assessment-list-item").nth(1).click();
        await plan.getByRole("button", { name: "수업 연계", exact: true }).click();
      }
      const panel = plan.locator(width < 768 ? ".assessment-reader-detail" : ".assessment-schedule:visible");
      await expect(panel.getByText("교수학습계획을 불러오지 못했습니다.")).toBeVisible();
      const empty = panel.getByText("연결된 수업이 없습니다.", { exact: true });
      await expect(empty).toHaveCount(0);
      await panel.getByRole("button", { name: "수업 연계 다시 불러오기" }).click();
      if (width < 768) await expect(empty).toBeVisible();
      else await expect(panel.getByText(/아래에서 수업을 연결하거나/)).toBeVisible();
      expect(attempts).toBe(2);
      await expect(panel.getByRole("alert")).toHaveCount(0);
    });
  }
});
