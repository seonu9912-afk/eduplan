import { expect, test, type Page } from "@playwright/test";

async function openCourse(page: Page) {
  await page.goto("/recovery-preview/mobile-access/teaching");
  await page.getByRole("combobox", { name: "수업 학기 필터" }).selectOption("");
  await page.getByLabel("학년별 교과목 목록", { exact: true }).getByRole("button", { name: /국어/ }).click();
  await page.getByRole("button", { name: "제출·출력", exact: true }).click();
  await page.getByText("계획 확정 및 연동 기준", { exact: true }).click();
}

const status = (page: Page) => page.getByLabel("교수학습계획 상태", { exact: true });
const stored = (page: Page) => page.getByText(/기기에 임시 보존됨/);
const discard = (page: Page) => page.getByRole("button", { name: "임시 초안 버리기" });

test("a stale course tab cannot discard another tab's newer recovery draft", async ({ page, context }) => {
  await openCourse(page);
  await status(page).selectOption("검토 중");
  await expect(stored(page)).toBeVisible();

  const other = await context.newPage();
  await openCourse(other);
  await expect(discard(other)).toBeVisible();
  await status(page).selectOption("확정");
  await expect(stored(page)).toBeVisible();
  await discard(other).click();
  await expect(other.getByText(/변경되어 삭제하지 않았습니다/)).toBeVisible();

  await openCourse(other);
  await other.getByRole("button", { name: "현재 계획과 비교" }).click();
  const dialog = other.getByRole("dialog", { name: "미저장 초안 비교" });
  await expect(dialog.locator("pre").last()).toContainText('"lesson_status": "확정"');
  await other.keyboard.press("Escape");
  await other.getByRole("button", { name: "초안 복원", exact: true }).click();
  await expect(status(other)).toHaveValue("작성 중");
  await expect(stored(other)).toBeVisible();
  await status(page).selectOption("검토 중");
  await expect(page.getByText(/변경되어 임시 보존을 중지했습니다/)).toBeVisible();
});

test("editing without restoring a draft preserves it until explicitly discarded", async ({ page, context }) => {
  await openCourse(page);
  await status(page).selectOption("검토 중");
  await expect(stored(page)).toBeVisible();
  const other = await context.newPage();
  await openCourse(other);
  await expect(discard(other)).toBeVisible();
  await status(other).selectOption("확정");
  await expect(other.getByText(/이전 초안을 보존하고 있습니다/)).toBeVisible();
  await expect(other.getByRole("button", { name: "초안 복원", exact: true })).toBeDisabled();
  await discard(other).click();
  await expect(stored(other)).toBeVisible();
});

test("a local storage failure keeps the last saved copy and allows the next edit to retry", async ({ page, context }) => {
  await openCourse(page);
  await status(page).selectOption("검토 중");
  await expect(stored(page)).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (this.name === "drafts") {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return request;
    };
  });
  await status(page).selectOption("확정");
  await expect(page.getByText(/임시 보존 실패/)).toBeVisible();
  await expect(status(page)).toHaveValue("확정");
  const other = await context.newPage();
  await openCourse(other);
  await other.getByRole("button", { name: "현재 계획과 비교" }).click();
  await expect(other.getByRole("dialog", { name: "미저장 초안 비교" }).locator("pre").last())
    .toContainText('"lesson_status": "검토 중"');
  await status(page).selectOption("작성 중");
  await expect(stored(page)).toBeVisible();
  await expect(page.getByText(/임시 보존 실패/)).toHaveCount(0);
});
