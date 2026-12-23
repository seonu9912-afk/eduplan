import { expect, test, type Page } from "@playwright/test";

test("uses a month range without exact dates and preserves an incomplete assessment draft",async({page})=>{
  await page.goto("/recovery-preview/editor-verification");
  await page.getByRole("button",{name:"평가계획",exact:true}).click();
  await page.getByText("평가 일정 및 문항별 배점",{exact:true}).click();
  await page.getByRole("button",{name:"월 선택",exact:true}).click();
  await page.getByRole("combobox",{name:"평가 시작 월"}).selectOption("12");
  await page.getByRole("combobox",{name:"평가 종료 월"}).selectOption("2");
  await page.getByRole("button",{name:"12~2월 입력",exact:true}).click();
  await expect(page.getByRole("textbox",{name:"1번 평가 시기",exact:true})).toHaveValue("12~2월");
  await expect(page.locator(".op-weeks")).toBeHidden();
  await expect(page.getByRole("textbox",{name:"평가 시기 1",exact:true})).toHaveValue("12~2월");
  await expect(page.getByLabel("1번 평가 시작일",{exact:true})).not.toBeVisible();
  await page.getByText("상세 날짜 (선택)",{exact:true}).click();
  await expect(page.getByLabel("1번 평가 시작일",{exact:true})).toHaveValue("");
  await expect(page.getByLabel("1번 평가 종료일",{exact:true})).toHaveValue("");
  await page.getByRole("button",{name:"문서 저장",exact:true}).click();
  await page.reload();
  await expect(page.getByRole("button",{name:"행 추가",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"평가계획",exact:true}).click();
  await page.getByText("평가 일정 및 문항별 배점",{exact:true}).click();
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
  const plan = teaching.locator(".assessment-workspace:visible");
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
  await expect(plan.locator(".assessment-split,.assessment-detail-tabs")).toHaveCount(0);
  await expect(page.locator(".op-weeks")).toBeHidden();
  const ratio = plan.getByLabel("반영비율 1", { exact: true });
  await ratio.fill("30");
  await expect(plan.locator(".op-total").first()).toContainText("10%p 부족");
  await plan.getByRole("button",{name:"과제 2",exact:true}).press("Enter");
  await expect(plan.locator(".op-task").nth(1)).toBeFocused();
  await expect(plan.getByLabel("과제명 2", { exact: true })).toHaveValue(/모둠 토론/);
  await plan.getByText("평가 내용·성취기준 및 진행 단계",{exact:true}).nth(1).click();
  await page.setViewportSize({ width: 768, height: 950 });
  await plan.getByRole("button",{name:"평가 구성표",exact:true}).click();
  await expect(ratio).toHaveValue("30");
  await ratio.fill("50");
  await expect(plan.locator(".op-total").first()).toContainText("10%p 초과");
  await expect(plan.locator(".op-rubric").first()).toBeVisible();
  await plan.getByLabel("평가 운영 방식").selectOption("descriptive");
  await expect(ratio).toHaveCount(0);
  await plan.getByLabel("평가 운영 방식").selectOption("weighted");
  await expect(ratio).toHaveValue("50");
  await plan.getByRole("button", { name: "내용 초기화" }).click();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(plan.getByRole("button", { name: "평가과제 추가" })).toBeVisible();
  await expect(plan.locator(".op-task")).toHaveCount(0);
  await plan.getByRole("button", { name: "평가 입력 실행 취소" }).click();
  await expect(ratio).toHaveValue("50");
  await plan.getByRole("button", { name: /과제 3 보기/ }).click();
  await expect(plan.locator(".op-task").nth(2)).toBeFocused();
  await expect(plan.locator(".op-task h3").nth(2)).toBeInViewport();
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
        await plan.getByRole("button", { name: "과제 2", exact: true }).click();
      }
      const panel = width < 768 ? plan.locator(".assessment-reader-detail") : plan.locator(".op-task").nth(1).locator(".assessment-schedule");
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

async function openRubric(page: Page) {
  // The week editor mounts after the client has loaded the local example.
  await expect(page.getByRole("button", {name:"행 추가",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"평가계획",exact:true}).click();
  const editor = page.locator(".assessment-workspace");
  await editor.getByRole("button", { name: "채점 요소별로 편집", exact: true }).click();
  return editor;
}

test("keeps each criterion's score sequence and judgments on save and reload", async ({page}) => {
  await page.goto("/recovery-preview/editor-verification");
  const editor = await openRubric(page);
  const dialog = page.getByRole("dialog");
  const patterns = ["40 / 35 / 25 / 10", "30 / 20 / 15", "20 / 17 / 14 / 10 / 5", "10 / 5"];
  for (const [i, pattern] of patterns.entries()) {
    await editor.getByRole("button", {name:"평가 요소 추가",exact:true}).click();
    await editor.getByLabel(`${i+1}번 구성 평가요소명`).fill(`평가요소 ${i+1}`);
    await editor.getByRole("button", {name:`${i+1}번 요소 세부 배점`}).click();
    await dialog.getByLabel("수준별 점수").fill(pattern);
    await dialog.getByRole("button", {name:"세부 배점 적용"}).click();
    const scores = pattern.split(" / ");
    await expect(editor.getByLabel(`${i+1}번 구성 요소 배점`)).toHaveValue(scores[0]);
    for (const [j, score] of scores.entries()) {
      const label = `1번 평가 요소${i+1} 단계${j+1}`;
      await expect(editor.getByLabel(label+" 점수",{exact:true})).toHaveValue(score);
      await editor.getByLabel(label+" 기준",{exact:true}).fill(`근거 ${i+1}-${j+1}`);
    }
  }
  await expect(editor.locator(".rubric-totals")).toContainText("요소 배점 합계 100점");
  await expect(editor.locator(".rubric-totals")).toContainText("최하점 합계 35점");
  await editor.getByRole("button", {name:"1번 요소 세부 배점"}).click();
  const apply = dialog.getByRole("button", {name:"세부 배점 적용"});
  await dialog.getByLabel("수준별 점수").fill("40 / 10");
  await expect(apply).toBeDisabled();
  await dialog.getByLabel("수준별 점수").fill("41 / 35 / 24.5 / 10");
  await expect(apply).toBeDisabled();
  await dialog.getByLabel("수준별 점수").fill("40 / 35 / 24.5 / 10");
  await apply.click();
  await page.getByRole("button", {name:"문서 저장"}).click();
  await page.reload();
  await openRubric(page);
  patterns[0] = "40 / 35 / 24.5 / 10";
  for (const [i, pattern] of patterns.entries()) {
    await expect(editor.getByRole("button", {name:`${i+1}번 요소 세부 배점`})).toHaveText(pattern);
    const group = editor.locator(".rubric-element").nth(i);
    if (i) await group.locator(".rubric-element-toggle").click();
    await expect(group.locator("tbody tr")).toHaveCount(pattern.split(" / ").length);
    await expect(group.getByLabel(`1번 평가 요소${i+1} 단계2 기준`)).toHaveValue(`근거 ${i+1}-2`);
  }
  await expect(editor.getByLabel("1번 평가 요소1 단계3 기준")).toHaveValue("근거 1-3");
});

test("makes evenly spaced scores only on request and supports copy and merge", async ({page}) => {
  await page.goto("/recovery-preview/editor-verification");
  const editor = await openRubric(page);
  await editor.getByRole("button", {name:"평가 요소 추가",exact:true}).click();
  await editor.getByRole("button", {name:"세부 배점 설정",exact:true}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("요소 배점").fill("20");
  await dialog.getByText("같은 간격으로 점수 만들기").click();
  await dialog.getByLabel("수준 수").fill("3");
  await dialog.getByLabel("점수 간격").fill("5");
  await dialog.getByRole("button", {name:"위 점수 칸에 채우기"}).click();
  await expect(dialog.getByLabel("수준별 점수")).toHaveValue("20 / 15 / 10");
  await dialog.getByRole("button", {name:"세부 배점 적용"}).click();
  await editor.getByLabel("1번 평가 요소1 단계1 기준").fill("첫 설명");
  await editor.getByRole("button", {name:"1번 평가 요소1 단계1 복사"}).click();
  await expect(editor.getByLabel("1번 평가 요소1 단계2 기준")).toHaveValue("첫 설명");
  await editor.getByLabel("1번 평가 요소1 단계2 기준").fill("다음 설명");
  await editor.getByLabel("1번 평가 요소1 단계2 점수").fill("16");
  await expect(editor.getByRole("button", {name:"1번 요소 세부 배점"})).toHaveText("20 / 16 / 15 / 10");
  await editor.getByRole("button",{name:"1번 평가 요소1 단계1 다음 수준과 병합"}).click();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(editor.getByLabel("1번 평가 요소1 단계1 기준")).toHaveValue("첫 설명\n다음 설명");
  await expect(editor.getByRole("button", {name:"1번 요소 세부 배점"})).toHaveText("20 / 15 / 10");
});
