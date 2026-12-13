import { expect, test } from "@playwright/test";

test("an empty permission search can be reset without changing a member's grants", async ({page}) => {
  await page.goto("/recovery-preview/operations");
  await page.getByRole("button", {name:"교원·수급", exact:true}).click();
  await page.getByRole("button", {name:/계정·권한/}).click();
  await page.getByText("업무별 편집 권한", {exact:true}).first().click();
  const permissions = page.getByRole("region", {name:"업무별 편집 권한", exact:true});
  const search = permissions.getByRole("searchbox", {name:"구성원 검색"});
  await search.fill("김 국어");
  await expect(permissions.getByRole("status")).toHaveText("1/1명");
  await permissions.getByLabel("업무 권한 필터").selectOption("assigned");
  await expect(permissions.getByRole("status")).toHaveText("0/1명");
  await permissions.getByRole("button", {name:"검색 조건 초기화"}).click();
  await expect(search).toHaveValue("");
  await expect(permissions.getByLabel("업무 권한 필터")).toHaveValue("all");
  await expect(permissions.getByRole("checkbox")).toHaveCount(6);
  await expect(permissions.locator("input:checked")).toHaveCount(0);
});

for (const width of [390,1440]) test(`teaching search clears a mismatched term and query at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto("/recovery-preview/mobile-access/teaching");
  const query = page.getByRole("searchbox", {name:"교과·담당 교사 검색"});
  const term = page.getByLabel("수업 학기 필터");
  await term.selectOption("2");
  await query.fill("없는교과");
  await page.getByRole("button", {name:"검색 조건 초기화"}).click();
  await expect(query).toHaveValue("");
  await expect(term).toHaveValue("");
  await expect(page.getByLabel("학년별 교과목 목록").getByRole("button", {name:/국어/})).toBeVisible();
  if (width < 768) await expect(page.getByRole("button", {name:"계획 작성"})).toHaveCount(0);
});
