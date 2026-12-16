import { expect, test } from "@playwright/test";

test("task metrics and history follow the selected view and search term", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", { name: "할 일 화면 실습", exact: true }).click();
  const tasks = page.locator(".task-page");
  const metrics = tasks.getByRole("region", { name: "할 일 현황" });
  await expect(metrics).toContainText("미완료2건");
  await tasks.getByRole("button", { name: "개인", exact: true }).click();
  await expect(metrics).toContainText("미완료1건");
  const search = tasks.getByRole("searchbox", { name: "할 일 검색" });
  await search.fill("완료한 실습");
  await expect(metrics).toContainText("미완료0건");
  await expect(tasks.getByText("완료한 실습 업무", { exact: true })).toBeVisible();
  await search.fill("결과 없음");
  await expect(tasks.getByText("검색 결과가 없습니다.")).toBeVisible();
  await tasks.getByRole("button", { name: "할 일 검색 지우기" }).click();
  await expect(search).toBeFocused();
  await expect(metrics).toContainText("미완료1건");
  await tasks.getByRole("button", { name: "완료", exact: true }).click();
  await expect(metrics).not.toContainText("미완료");
  await expect(tasks.getByText("완료한 실습 업무", { exact: true })).toBeVisible();
});

test("notification settings reflect browser permission and stay below the list on mobile", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/recovery-preview/mobile-access/notifications");
  const settings = page.getByRole("region", { name: "알림 설정" });
  const list = page.locator(".notification-center");
  await expect(settings.getByText("권한 허용됨")).toBeVisible();
  await expect(settings.getByRole("button", { name: "브라우저 알림 사용" })).toHaveCount(0);
  const left = await list.boundingBox();
  const right = await settings.boundingBox();
  expect(right!.x).toBeGreaterThanOrEqual(left!.x + left!.width);
  await page.setViewportSize({ width: 320, height: 844 });
  const top = await list.boundingBox();
  const bottom = await settings.boundingBox();
  expect(bottom!.y).toBeGreaterThanOrEqual(top!.y + top!.height);
  await settings.getByText("브라우저를 닫아도 받는 수업 알림").click();
  await expect(settings.getByRole("button", { name: "서버 알림 상태 확인" })).toBeVisible();
  await settings.getByRole("combobox", { name: "수업 전 안내 시간" }).selectOption("0");
  await expect(settings.getByText("수업 전 안내가 꺼져 있습니다.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
