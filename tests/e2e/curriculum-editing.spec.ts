import { useClassicEditor, enterHours } from "./curriculum-sheet-helpers";
import { expect, test, type Locator } from "@playwright/test";
import { curriculumPreviewContext, readCurriculumPreview } from "../../src/app/recovery-preview/curriculum-fixture";
import { withScenarioHours } from "../../src/lib/curriculum-design";

test.beforeEach(async ({page})=>useClassicEditor(page));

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
  await expect(page.getByRole("cell", { name: "국어 1학년 1학기 주당 시수", exact: true }).locator(".dt-display-value")).toHaveText("3");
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
  const weekly = page.getByRole("cell", { name: "국어 1학년 1학기 주당 시수", exact: true });
  const total = page.getByRole("cell", { name: "국어 1학년 1학기 최종 시수", exact: true });
  await enterHours(weekly,"4","ArrowLeft");
  await expect(total.locator(".dt-display-value")).toHaveText("64");
  await total.press("Control+z");
  await expect(weekly.locator(".dt-display-value")).toHaveText("3");
  await weekly.press("Tab");
  await expect(total.locator(".dt-display-value")).toHaveText("48");
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
  await page.reload();
  await expect(weekly.locator(".dt-display-value")).toHaveText("3");
});

test("a rejected clipboard range never autosaves partial values and a valid range undoes together", async ({ page }) => {
  const first = page.getByRole("cell", { name: "국어 1학년 1학기 주당 시수", exact: true });
  const second = page.getByRole("cell", { name: "국어 1학년 2학기 최종 시수", exact: true });
  const original = await second.locator(".dt-display-value").innerText();
  await paste(first, "5\t47.5");
  await expect(page.locator(".curriculum-sheet [role=alert]")).toContainText("붙여넣기 범위");
  await expect(first.locator(".dt-display-value")).toHaveText("3");
  await expect(second.locator(".dt-display-value")).toHaveText(original);
  await paste(first, "5\t43");
  await expect(first.locator(".dt-display-value")).toHaveText("5");
  await expect(second.locator(".dt-display-value")).toHaveText("43");
  await first.press("Control+z");
  await expect(first.locator(".dt-display-value")).toHaveText("3");
  await expect(second.locator(".dt-display-value")).toHaveText(original);
});

test("semester adjustments keep focus, retain edits on Escape and never leak onto mobile", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "국어 1학년 1학기 조정 시수 설정", exact: true });
  await trigger.focus();
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "학기 시수 조정" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(/국어 · 1학년 1학기/);
  await dialog.getByRole("combobox", { name: "조정 유형" }).selectOption("일반 편성 조정");
  await dialog.getByRole("button", { name: "조정 유형 추가" }).click();
  const hours = dialog.getByRole("spinbutton", { name: "1. 일반 편성 조정" });
  await hours.fill("2");
  await expect(dialog.getByRole("status")).toContainText("50시간");
  await hours.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(hours).toHaveValue("2");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(hours).toHaveValue("2");
  await dialog.getByRole("button", { name: "1. 일반 편성 조정 삭제" }).click();
  await expect(hours).toHaveCount(0);
  await expect(dialog.getByRole("status")).toContainText("48시간");
  await dialog.getByRole("button", { name: "완료", exact: true }).click();
  await expect(trigger).toBeFocused();
});

test("deleting a course row requires confirmation and undo restores the hours", async ({page})=>{
  const sheet=page.locator(".curriculum-sheet");
  const cell=sheet.getByRole("cell",{name:"국어 1학년 1학기 최종 시수",exact:true});
  const remove=async()=>{
    await cell.locator("..").locator(".dt-row-select").click({button:"right"});
    await page.getByText("행 삭제",{exact:true}).click();
  };
  await remove();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-cancel"]').click();
  await expect(cell.locator(".dt-display-value")).toHaveText("48");
  await remove();
  await page.getByRole("alertdialog").locator('[data-slot="alert-dialog-action"]').click();
  await expect(cell).toHaveCount(0);
  await sheet.getByRole("button",{name:"실행 취소",exact:true}).click();
  await expect(cell.locator(".dt-display-value")).toHaveText("48");
});
