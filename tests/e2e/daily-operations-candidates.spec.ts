import { expect, test } from "@playwright/test";

test("cover candidates highlight the open periods and show before and after without saving", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-03-01T10:00:00+09:00"));
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
  await page.goto("/recovery-preview/operations-legacy");
  await page.getByRole("button", { name: "일과 작업표", exact: true }).click();
  const cases = page.getByRole("complementary", { name: "조정 업무" });
  await cases.getByRole("checkbox", { name: "김국어", exact: true }).check();
  await cases.getByRole("button", { name: "2교시 부재", exact: true }).click();
  await cases.getByRole("button", { name: "조정 업무 추가", exact: true }).click();
  await cases.getByRole("list", { name: "영향받는 수업" }).getByRole("button").first().click();
  const panel = page.getByRole("complementary", { name: "교환·보결 후보" });
  const covers = panel.getByRole("list", { name: "가능한 보결" });
  const chosen = covers.getByRole("button").first();
  await expect(chosen).toBeVisible();
  const name = await chosen.innerText();
  await chosen.click();
  await expect(panel.getByRole("status")).toContainText("전: 국어 / 김국어");
  await expect(panel.getByRole("status")).toContainText("후: 국어 / " + name);
  await expect(page.locator(".daily-ops-cover-marker").first()).toBeVisible();
  await panel.getByText(/^제외 사유/).click();
  await expect(panel.getByText(/같은 교시 수업/).first()).toBeVisible();
  expect(posts).toEqual([]);
});
