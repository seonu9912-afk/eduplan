import { expect, test } from "@playwright/test";

const route = "/recovery-preview/operations-legacy";

test("operations work grid filters, selects, and switches timetable axes without writing", async ({ page }) => {
  const postUrls: string[] = [];
  page.on("request", req => { if (req.method() === "POST") postUrls.push(req.url()); });
  await page.goto(route);
  await page.getByRole("button", { name: "일과 작업표", exact: true }).click();
  const sheet = page.getByRole("region", { name: "일과 작업 시간표", exact: true });
  const table = sheet.getByRole("table", { name: "일과 작업용 전체 시간표" });
  const teacher = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /김국어/ }) });
  await expect(teacher).toContainText("16시간");
  const lesson = teacher.getByRole("button", { name: /국어/ }).first();
  await lesson.click();
  await expect(lesson).toHaveAttribute("aria-pressed", "true");
  await expect(table.locator("[data-related]").first()).toBeVisible();
  await sheet.getByRole("searchbox", { name: "교원·학급·과목 검색" }).fill("김국어");
  await expect(table.getByRole("rowheader")).toHaveCount(1);
  await sheet.getByRole("searchbox").clear();
  await sheet.getByRole("button", { name: "학급별 주간" }).click();
  await expect(table.getByRole("rowheader")).toHaveCount(12);
  await sheet.getByRole("button", { name: "날짜별 전체" }).click();
  await expect(table.getByRole("columnheader", { name: /03\.02/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /03\.03/ })).toHaveCount(0);
  await sheet.getByRole("combobox", { name: "작업 시간표 크기" }).selectOption("large");
  await expect(sheet).toHaveAttribute("data-zoom", "large");
  expect(postUrls).toEqual([]);
});

test("operations grid scrolls on a small screen without adding management to the reader", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(route);
  await page.getByRole("button", { name: "일과 작업표", exact: true }).click();
  const scroller = page.getByRole("region", { name: "가로·세로로 스크롤 가능한 작업 시간표" });
  await expect(scroller).toBeVisible();
  const { scrollWidth, clientWidth } = await scroller.evaluate(el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
  expect(scrollWidth).toBeGreaterThan(clientWidth);
  expect(clientWidth).toBeLessThanOrEqual(360);
  const teacher = scroller.getByRole("rowheader", { name: /김국어/ });
  const header = scroller.getByRole("columnheader", { name: "교원 / 기본 주당 시수" });
  const before = await teacher.boundingBox();
  await scroller.evaluate(el => { el.scrollLeft = 400; });
  expect((await teacher.boundingBox())?.x).toBeCloseTo(before!.x, 0);
  await expect(header).toHaveCSS("position", "sticky");
  await page.getByRole("button", { name: "시간표 조회", exact: true }).click();
  await expect(scroller).toHaveCount(0);
  await expect(page.locator(".official-timetable")).toBeVisible();
});
