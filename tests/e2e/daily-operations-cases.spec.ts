import { expect, test } from "@playwright/test";

test("several absent teachers form one work item and surface only the affected period", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
  await page.goto("/recovery-preview/operations-legacy");
  await page.getByRole("button", { name: "일과 작업표", exact: true }).click();
  const cases = page.getByRole("complementary", { name: "조정 업무" });
  const sheet = page.getByRole("region", { name: "일과 작업 시간표" });
  await cases.getByRole("checkbox", { name: "김국어", exact: true }).check();
  await cases.getByRole("checkbox", { name: "국어 교사 2", exact: true }).check();
  await cases.getByRole("button", { name: "2교시 부재", exact: true }).click();
  await cases.getByRole("button", { name: "조정 업무 추가", exact: true }).click();
  await expect(cases.getByRole("status")).toHaveText("관련 2개 수업 · 2개 학급");
  await expect(cases.getByRole("list", { name: "영향받는 수업" }).getByRole("button")).toHaveCount(2);
  await cases.getByRole("list", { name: "영향받는 수업" }).getByRole("button").first().click();
  await expect(sheet.getByRole("button", { name: "날짜별 전체" })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.locator(".daily-ops-selection")).toContainText("2교시");
  await cases.getByRole("button", { name: "조정 시작" }).click();
  await expect(cases.getByRole("list", { name: "등록한 조정 업무" })).toContainText("조정 중");
  await cases.getByRole("button", { name: "조정 업무 추가" }).click();
  await expect(cases.getByRole("alert")).toHaveText("이미 등록한 조정 업무예요.");
  await page.reload();
  await page.getByRole("button", { name: "일과 작업표", exact: true }).click();
  await expect(cases.getByRole("list", { name: "등록한 조정 업무" })).toHaveCount(0);
  expect(posts).toEqual([]);
});
