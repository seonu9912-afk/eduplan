import { expect, test, type Page } from "@playwright/test";

async function openCourse(page: Page) {
  await page.goto("/recovery-preview/mobile-access/teaching");
  await page.getByLabel("학년별 교과목 목록", { exact: true }).getByRole("button", { name: /국어/ }).click();
  await page.getByRole("button", { name: "문서 더보기" }).click();
  await page.getByRole("button", { name: /^제출 및 점검/ }).click();
  const drawer = page.getByRole("dialog", { name: "제출 및 점검" });
  await expect(drawer).toBeVisible();
  await drawer.getByText("계획 상태 및 기준 문서", { exact: true }).click();
  await expect(page.getByLabel("교수학습계획 상태", { exact: true })).toBeVisible();
}

const status = (page: Page) => page.getByLabel("교수학습계획 상태", { exact: true });
const stored = (page: Page) => page.locator('[data-slot="toast"]').getByText(/이 기기에 임시 저장됨\(최대 4시간 보관\)/);
const openRecoveryCompare = async (page: Page) => {
  await page.locator('[data-slot="toast"]').getByRole("button", { name: "비교·복원", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "기기 임시 저장본 비교" });
  await expect(dialog).toBeVisible();
  return dialog;
};

const waitForDraftStatus = (page: Page, expected: string) =>
  expect.poll(() => page.evaluate(() => new Promise<string>((resolve) => {
    const req = indexedDB.open("eduplan-recovery-v1", 1);
    req.onerror = () => resolve("");
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("drafts")) { db.close(); resolve(""); return; }
      const tx = db.transaction("drafts", "readonly");
      const getAll = tx.objectStore("drafts").getAll();
      getAll.onsuccess = () => {
        const rows = (getAll.result as Array<{ document?: { lesson_status?: string } }>) ?? [];
        db.close();
        resolve(rows[0]?.document?.lesson_status ?? "");
      };
      getAll.onerror = () => { db.close(); resolve(""); };
    };
  }))).toBe(expected);

test("a stale course tab cannot discard another tab's newer recovery draft", async ({ page, context }) => {
  await openCourse(page);
  await status(page).selectOption("검토 중");
  await expect(stored(page)).toBeVisible();

  const other = await context.newPage();
  await openCourse(other);
  const compareDialog = await openRecoveryCompare(other);
  await status(page).selectOption("확정");
  await waitForDraftStatus(page, "확정");
  await compareDialog.getByRole("button", { name: "기기 임시 저장본 버리기" }).click();
  await expect(other.locator('[data-slot="toast"]').getByText(/변경되어 삭제하지 않았습니다/)).toBeVisible();

  await openCourse(other);
  const refreshedDialog = await openRecoveryCompare(other);
  await expect(refreshedDialog.locator("pre").last()).toContainText('"lesson_status": "확정"');
  await refreshedDialog.getByRole("button", { name: "임시 저장본 복원", exact: true }).click();
  await expect(status(other)).toHaveValue("작성 중");
  await expect(stored(other)).toBeVisible();
  await status(page).selectOption("검토 중");
  await expect(page.locator('[data-slot="toast"]').getByText(/변경되어 기기 저장을 중지했습니다/)).toBeVisible();
});

test("editing without restoring a draft preserves it until explicitly discarded", async ({ page, context }) => {
  await openCourse(page);
  await status(page).selectOption("검토 중");
  await expect(stored(page)).toBeVisible();
  const other = await context.newPage();
  await openCourse(other);
  await expect(other.locator('[data-slot="toast"]').getByRole("button", { name: "비교·복원", exact: true })).toBeVisible();
  await status(other).selectOption("확정");
  const compareDialog = await openRecoveryCompare(other);
  await expect(compareDialog.getByRole("button", { name: "임시 저장본 복원", exact: true })).toBeDisabled();
  await compareDialog.getByRole("button", { name: "기기 임시 저장본 버리기" }).click();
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
  await expect(page.locator('[data-slot="toast"]').getByText(/기기 임시 저장 실패/)).toBeVisible();
  await expect(status(page)).toHaveValue("확정");
  const other = await context.newPage();
  await openCourse(other);
  const compareDialog = await openRecoveryCompare(other);
  await expect(compareDialog.locator("pre").last()).toContainText('"lesson_status": "검토 중"');
  await status(page).selectOption("작성 중");
  await expect(stored(page)).toBeVisible();
  await expect(page.locator('[data-slot="toast"]').getByText(/기기 임시 저장 실패/)).toHaveCount(0);
});
