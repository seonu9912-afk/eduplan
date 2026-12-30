import { expect, test, type Page } from "@playwright/test";

const path = "/recovery-preview/sheet-lab";
const storageKey = "eduplan:sheet-lab:example:v1";
const canvas = (page: Page) => page.locator('canvas[id^="univer-sheet-main-canvas"]');
const address = (page: Page) => page.getByLabel("선택 범위", { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// The real sheet is drawn on a canvas. Positions are relative to its first
// viewport, independent of the height of the host, toolbar and locale.
async function cell(page: Page, x: number, row: number) {
  await canvas(page).click({ position: { x, y: 76 + 37 * (row - 2) } });
}
async function save(page: Page) {
  await page.keyboard.press("Control+s");
  await expect(page.locator(".sheet-lab-state")).toHaveText("이 브라우저에 저장했어요.");
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!).sheets.plan.cellData, storageKey);
}

test.beforeEach(async ({ page }) => {
  await page.goto(path);
  await expect(canvas(page)).toBeVisible();
  await expect(button(page, "저장")).toBeEnabled();
});

test("selected rows move together via toolbar, keyboard and row drag, then undo", async ({ page }) => {
  await cell(page, 450, 2);
  await page.keyboard.press("Shift+ArrowDown");
  await expect(address(page)).toHaveText("D2:D3");
  await button(page, "행 아래로").click();
  await expect(address(page)).toHaveText("D3:D4");
  const moved = await save(page);
  expect([moved[1][0].v, moved[2][0].v, moved[3][0].v]).toEqual([3, 1, 2]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect(address(page)).toHaveText("D2:D3");
  expect((await save(page))[1][0].v).toBe(1);

  await cell(page, 18, 3);
  await expect(address(page)).toHaveText("3:3");
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.move(box.x + 18, box.y + 113);
  await page.mouse.down();
  await page.mouse.move(box.x + 18, box.y + 214, { steps: 18 });
  await page.mouse.up();
  await expect(page.locator(".sheet-lab-state")).toHaveText("저장 전");
  expect((await save(page))[2][0].v).toBe(3);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".sheet-lab-state")).toHaveText("저장 전");
  expect((await save(page))[2][0].v).toBe(2);
});

test("clipboard repeats a horizontal pair down a vertical selection and quotes line breaks", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await cell(page, 280, 2);
  await page.keyboard.press("Shift+ArrowRight");
  await expect(address(page)).toHaveText("C2:D2");
  await page.keyboard.press("Control+c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("시의 목소리\t시에서");
  await cell(page, 280, 6);
  await page.keyboard.press("Shift+ArrowDown");
  await expect(address(page)).toHaveText("C6:C7");
  await page.keyboard.press("Control+v");
  await expect(address(page)).toHaveText("C6:D7");
  await expect(page.locator(".sheet-lab-state")).toHaveText("저장 전");
  const pasted = await save(page);
  for (const i of [5, 6]) {
    expect(pasted[i][2].v).toBe("시의 목소리");
    expect(pasted[i][3].v).toBe("시에서 말하는 이 찾기");
  }
  await cell(page, 432, 2);
  await page.keyboard.type("first");
  await page.keyboard.press("Alt+Enter");
  await page.keyboard.type("second");
  await page.keyboard.press("Enter");
  await expect(address(page)).toHaveText("D3");
  await cell(page, 432, 2);
  await page.keyboard.press("Control+c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('"first\nsecond"');
});

test("typed Korean code, search by description, multiselect, date and independent copies", async ({ page }) => {
  await expect(page.getByRole("tab", { name: "수식" })).toHaveCount(0);
  await cell(page, 681, 2);
  await page.keyboard.type("9");
  await page.keyboard.insertText("국");
  await page.keyboard.type("05-02");
  const list = page.locator('[data-u-comp="sheets-dropdown-list"]');
  await expect(list).toContainText("시의 표현과 효과");
  await expect(list).not.toContainText("말하는 이");
  await page.keyboard.press("Enter");
  await expect(address(page)).toHaveText("E3");
  expect((await save(page))[1][4].v).toContain("9국05-02 · 시의 표현과 효과");
  await cell(page, 855, 2);
  await list.locator("input").fill("말하는 이");
  await expect(list).not.toContainText("시의 표현과 효과");
  await list.getByText("말하는 이", { exact: true }).click();
  await cell(page, 441, 3);
  const selected = (await save(page))[1][4].v;
  expect(JSON.parse(selected)).toHaveLength(2);
  await canvas(page).dblclick({ position: { x: 160, y: 76 } });
  await expect(page.getByText("확인", { exact: true }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "업무 시트").click();
  await page.getByRole("tab",{name:"업무",exact:true}).click();
  await button(page,"셀 이동").click();
  await page.getByLabel("이동할 열").selectOption({label:"학습 주제"});
  await button(page,"이동").click();
  await expect(page.getByLabel("선택한 셀 내용")).toContainText("말하는 이");
  await button(page, "이음 시트").click();
  await expect(canvas(page)).toBeVisible();
  expect((await save(page))[1][4].v).toBe(selected);
  await page.reload();
  await expect(page.locator(".sheet-lab-state")).toHaveText("저장본을 열었어요.");
  expect((await save(page))[1][4].v).toBe(selected);
});

test("storage quota error preserves the workbook and retry saves the edit", async ({ page }) => {
  await cell(page, 426, 2);
  await page.keyboard.type("retry");
  await page.keyboard.press("Enter");
  await expect(address(page)).toHaveText("D3");
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      Storage.prototype.setItem = set;
      throw new DOMException("quota", "QuotaExceededError");
    };
  });
  await button(page, "저장").click();
  await expect(page.locator(".sheet-lab-state")).toContainText("저장하지 못했어요");
  expect((await save(page))[1][3].v).toBe("retry");
  await button(page, "예시 복원").click();
  await expect(page.locator(".sheet-lab-state")).toHaveText("처음 예시를 열었어요.");
  await expect(button(page, "저장")).toBeEnabled();
  await button(page, "다시 열기").click();
  await expect(page.locator(".sheet-lab-state")).toHaveText("저장본을 열었어요.");
  await expect(button(page, "저장")).toBeEnabled();
  expect((await save(page))[1][3].v).toBe("retry");
});
