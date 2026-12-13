import { expect, test, type Locator } from "@playwright/test";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { withScenarioHours } from "../../src/lib/curriculum-design";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const context = curriculumPreviewContext("중학교");
  const seed = readCurriculumPreview(context, null);
  const korean = context.subjects.find(subject => subject.name === "국어")!;
  seed.document = withScenarioHours(seed.document, korean.id, 1, 1, "weekly", 3);
  await page.addInitScript(data => {
    const key = "eduplan-curriculum-rehearsal-v1:중학교";
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
  }, seed);
  await page.goto("/recovery-preview/curriculum");
  await expect(page.getByRole("textbox", { name: "국어 1학년 1학기 주당 시수", exact: true })).toHaveValue("3");
});

async function paste(cell: Locator, text: string) {
  await cell.focus();
  await cell.evaluate((input, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, text);
}

test("worksheet undo restores the displayed hours without reapplying a stale input on blur", async ({ page }) => {
  const weekly = page.getByRole("textbox", { name: "국어 1학년 1학기 주당 시수", exact: true });
  const total = page.getByRole("textbox", { name: "국어 1학년 1학기 최종 시수", exact: true });
  await weekly.fill("4");
  await weekly.press("ArrowLeft");
  await expect(total).toHaveValue("64");
  await total.press("Control+z");
  await expect(weekly).toHaveValue("3");
  await weekly.press("Tab");
  await expect(total).toHaveValue("48");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await expect(weekly).toHaveValue("3");
});

test("a rejected clipboard range never autosaves partial values and a valid range undoes together", async ({ page }) => {
  const first = page.getByRole("textbox", { name: "국어 1학년 1학기 주당 시수", exact: true });
  const second = page.getByRole("textbox", { name: "국어 1학년 2학기 최종 시수", exact: true });
  const original = await second.inputValue();
  await paste(first, "5\t47.5");
  await expect(page.locator(".cv2-errors")).toContainText("붙여넣기 범위");
  await expect(first).toHaveValue("3");
  await expect(second).toHaveValue(original);
  await paste(first, "5\t43");
  await expect(first).toHaveValue("5");
  await expect(second).toHaveValue("43");
  await first.press("Control+z");
  await expect(first).toHaveValue("3");
  await expect(second).toHaveValue(original);
});
