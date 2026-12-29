import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { newRequirement, newRule } from "../../src/lib/education-requirements-editor";
import { emptyEducationRequirements } from "../../src/lib/school-education-requirements";

test("education views keep filters, keyboard navigation and the unsaved-change guard", async ({ page }) => {
  await page.goto("/recovery-preview/mobile-access/teaching/manage");
  await page.getByRole("navigation", { name: "수업·평가 관리 단계" })
    .getByRole("button", { name: /의무교육/ }).click();
  const views = page.getByRole("group", { name: "학교 의무교육 관리 보기" });
  const requirements = views.getByRole("button", { name: "교육 의무 기준" });
  const operation = views.getByRole("button", { name: "학교 운영계획" });
  await expect(requirements).toHaveAttribute("aria-pressed", "true");

  const data = emptyEducationRequirements(2027);
  data.requirements = ["교통안전 교육", "환경 교육"].map(name => ({
    ...newRequirement(randomUUID), name, rules: [{ ...newRule(randomUUID), title: name + " 기준" }],
  }));
  const file = { name: "criteria.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) };
  const panel = page.locator(".education-requirements-panel");
  await expect(panel.getByRole("button", { name: "작성본 불러오기" })).toBeEnabled();
  await panel.locator('input[type="file"]').setInputFiles(file);
  const environment = panel.getByRole("button", { name: "환경 교육", exact: true });
  await expect(environment).toBeVisible();
  await page.setViewportSize({width:768, height:900});
  await page.evaluate(() => {document.documentElement.dataset.textSize = "large";});
  const surface = panel.locator(".ep-list-surface");
  expect(await surface.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({width:1440, height:900});
  const filter = panel.getByLabel("의무 여부 필터");
  await filter.selectOption("unconfirmed");
  const search = panel.getByRole("searchbox", { name: "교육 의무 검색" });
  await search.fill("교통");
  await expect(environment).toBeHidden();
  await panel.getByRole("button", { name: "교육 의무 검색 지우기" }).click();
  await expect(search).toBeFocused();
  await expect(filter).toHaveValue("unconfirmed");
  await expect(environment).toBeVisible();

  await requirements.press("ArrowRight");
  await expect(operation).toBeFocused();
  await operation.press("Enter");
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-cancel"]').click();
  await expect(requirements).toHaveAttribute("aria-pressed", "true");
  await expect(environment).toBeVisible();
  await operation.click();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(operation).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("button", { name: "기준 파일 가져오기" })).toBeEnabled();
  await panel.locator('input[type="file"]').first().setInputFiles(file);
  const operationSearch = panel.getByRole("searchbox", { name: "운영 기준 검색" });
  await operationSearch.fill("교통");
  await expect(panel.getByText("환경 교육", { exact: true })).toBeHidden();
  await panel.getByRole("button", { name: "운영 기준 검색 지우기" }).click();
  await expect(operationSearch).toBeFocused();
  await expect(panel.getByText("환경 교육", { exact: true })).toBeVisible();
});
