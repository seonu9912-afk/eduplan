import { expect, test, type Page } from "@playwright/test";
import {
  curriculumPreviewContext,
  readCurriculumPreview,
  type PreviewSaved,
} from "../../src/app/recovery-preview/curriculum-fixture";
import { withScenarioHours } from "../../src/lib/curriculum-design";

const key = "eduplan-curriculum-rehearsal-v1:중학교";
const context = curriculumPreviewContext("중학교");
const korean = context.subjects.find((s) => s.name === "국어")!.id;
const path = "/recovery-preview/curriculum";
const canvas = (page: Page) =>
  page.locator('canvas[id^="univer-sheet-main-canvas"]').first();
const selectionAddress = (page: Page) =>
  page.locator('output[aria-label="선택 범위"]');
const toastRegion = (page: Page) =>
  page.locator('[role="status"], [role="alert"], .work-toast-item');

async function command(page: Page, tab: string, label: string) {
  const host = page.locator(".curriculum-excel-host");
  await host.getByRole("tab", { name: tab, exact: true }).click();
  await host.getByRole("button", { name: label, exact: true }).click();
}

const saved = (page: Page) =>
  page.evaluate(
    (k) =>
      (JSON.parse(localStorage.getItem(k) ?? "null") as PreviewSaved | null)
        ?.document,
    key,
  );
const weekly = async (page: Page) =>
  (await saved(page))?.cells.find(
    (c) => c.subjectId === korean && c.grade === 1 && c.semester === 1,
  )?.weekly;

async function open(page: Page, seeded = true) {
  await page.setViewportSize({ width: 1600, height: 960 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  if (seeded) {
    const seed = readCurriculumPreview(context, null);
    seed.document = withScenarioHours(seed.document, korean, 1, 1, "weekly", 3);
    await page.addInitScript(
      ({ k, s }) => {
        if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s));
      },
      { k: key, s: seed },
    );
  }
  await page.goto(path);
  await expect(canvas(page)).toBeVisible();
  // Address bar & inline error banner were removed in Phase 2
  await expect(page.locator(".curriculum-excel-address")).toHaveCount(0);
  await expect(page.locator(".curriculum-excel-error")).toHaveCount(0);
}

async function select(page: Page, x: number, cell: string) {
  await canvas(page).click({ position: { x, y: 94 } });
  await expect(selectionAddress(page)).toHaveText(cell);
}

async function paste(page: Page, value: string) {
  await page.evaluate((v) => navigator.clipboard.writeText(v), value);
  await page.keyboard.press("Control+v");
}

test("creative paste (동아리활동 & 학교스포츠클럽) into empty middle school sheet saves and reopens intact", async ({
  page,
}) => {
  await open(page, false);
  await expect(page.getByRole("button", { name: /입력 행 반영/ })).toHaveCount(0);
  await select(page, 51, "A3");
  await paste(
    page,
    "창의적 체험활동\t동아리활동\t동아리활동\n창의적 체험활동\t동아리활동\t학교스포츠클럽",
  );
  // Wait for atomic save (either auto-promoted into subjectMeta or drafts without classification error)
  await expect
    .poll(async () => {
      const doc = await saved(page);
      const metas = Object.values(doc?.subjectMeta ?? {});
      const drafts = doc?.sheet?.drafts ?? [];
      const hasClub =
        metas.some((m) => m.area === "creative" && m.group === "동아리활동" && m.name === "동아리활동") ||
        drafts.some((d) => d.cells.group === "동아리활동" && d.cells.subject === "동아리활동");
      const hasSports =
        metas.some((m) => m.area === "creative" && m.group === "동아리활동" && m.name === "학교스포츠클럽") ||
        drafts.some((d) => d.cells.group === "동아리활동" && d.cells.subject === "학교스포츠클럽");
      return hasClub && hasSports;
    })
    .toBe(true);
  // Must NOT show the old classification error
  await expect(page.getByText("현재 기준은 교과입니다")).toHaveCount(0);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  const afterReload = await saved(page);
  const allNames = [
    ...Object.values(afterReload?.subjectMeta ?? {}).map((m) => m.name),
    ...(afterReload?.sheet?.drafts ?? []).map((d) => String(d.cells.subject ?? "")),
  ];
  expect(allNames).toContain("동아리활동");
  expect(allNames).toContain("학교스포츠클럽");
});

test("real keyboard editing, mismatched paste preserved in draft with toast, and undo use one curriculum history", async ({
  page,
}) => {
  await open(page);
  const toolbar = page.locator(".curriculum-excel-stage");
  const before = await toolbar.evaluate((el) => el.getBoundingClientRect().height);
  await select(page, 1110, "J3");
  await expect(toolbar.getByRole("tab", { name: "교육과정", exact: true })).toBeVisible();
  expect(
    await toolbar.evaluate((el) => el.getBoundingClientRect().height),
  ).toBeLessThanOrEqual(before + 4);
  await page.keyboard.press("4");
  await page.keyboard.press("Enter");
  await expect(selectionAddress(page)).toHaveText("J4");
  await expect.poll(() => weekly(page)).toBe(4);
  await select(page, 1000, "I3");
  await paste(page, "80\t5\n32\t6");
  // Mismatched paste warns via toast without layout-shifting inline error banner
  await expect(toastRegion(page).filter({ hasText: /16주|일치하지/ }).first()).toBeVisible();
  await expect(page.locator(".curriculum-excel-error")).toHaveCount(0);
  // Move selection off I3 before re-selecting I3 so fast consecutive clicks on the same cell
  // (now that mismatched paste updates in-place without canvas remount) do not trigger double-click edit mode.
  await select(page, 1110, "J3");
  await select(page, 1000, "I3");
  await paste(page, "80\t5\n32\t2");
  await expect.poll(() => weekly(page)).toBe(5);
  // First undo reverts corrected paste back to the preserved mismatched paste draft
  await page.keyboard.press("Control+z");
  await expect.poll(() => weekly(page)).toBe(4);
  await expect.poll(async () => (await saved(page))?.sheet?.draftIssues?.length ?? 0).toBeGreaterThan(0);
  // Second undo reverts the mismatched paste itself back to the clean 64/4 state
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await saved(page))?.sheet?.draftIssues?.length ?? 0).toBe(0);
  await expect.poll(() => weekly(page)).toBe(4);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await expect.poll(()=>weekly(page)).toBe(4);
  await expect(page.getByRole("button",{name:"최신 저장본 다시 불러오기"})).toHaveCount(0);
  await command(page,"교육과정","편성 검토");
  const dialog=page.getByRole("dialog",{name:"편성 검토"});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button",{name:/마감/})).toHaveCount(0);
  await page.keyboard.press("Escape");
  await command(page,"교육과정","자유학기 설정");
  await expect(page.getByRole("dialog",{name:"자유학기 운영 학기"})).toBeVisible();
});

test("memo values stay with a subject on keyboard move, full-row sort and reload", async ({
  page,
}) => {
  await open(page);
  await select(page, 356, "C3");
  await command(page, "삽입", "열 추가");
  await expect
    .poll(async () => (await saved(page))?.sheet?.layout?.extras.length)
    .toBe(1);
  await select(page, 543, "D3");
  await paste(page, "교과 협의");
  const memo = async () =>
    (await saved(page))?.sheet?.layout?.extras[0].cells[korean];
  await expect.poll(memo).toBe("교과 협의");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(selectionAddress(page)).toHaveText("D4");
  const order = async () => (await saved(page))?.sheet?.order;
  await expect.poll(async () => (await order())?.[1]).toBe(korean);
  await command(page, "데이터", "전체 행 내림차순");
  await expect.poll(async () => (await order())?.[0]).toBe(korean);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  expect(await memo()).toBe("교과 협의");
  expect(await weekly(page)).toBe(3);
});

test("a term keeps one hour column and core columns cannot be removed", async ({
  page,
}) => {
  await open(page);
  await select(page, 1000, "I3");
  await command(page, "삽입", "열 삭제");
  const removed = async () => (await saved(page))?.sheet?.layout?.removed;
  await expect.poll(removed).toEqual(["1:1:total"]);
  await command(page, "삽입", "열 삭제");
  await expect(toastRegion(page).filter({ hasText: /한 열/ }).first()).toBeVisible();
  await command(page, "삽입", "시수 열 복원");
  await expect.poll(removed).toEqual([]);
  await select(page, 356, "C3");
  await command(page, "삽입", "열 삭제");
  await expect(toastRegion(page).filter({ hasText: /기본 열/ }).first()).toBeVisible();
  expect(await weekly(page)).toBe(3);
});

test("paste into spare rows saves atomically without separate apply step and deletion confirms with Esc", async ({
  page,
}) => {
  await open(page, false);
  await select(page, 51, "A3");
  await paste(page, "교과\t국어\t국어\n교과\t수학\t수학");
  await expect(page.getByRole("button", { name: /입력 행 반영/ })).toHaveCount(0);
  await expect
    .poll(async () => (await saved(page))?.sheet?.order.includes(korean))
    .toBe(true);
  await select(page, 356, "C3");
  await command(page, "삽입", "행 삭제");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(canvas(page)).toBeVisible();
});

test("saving errors keep the edited workbook available for retry without canvas recreation", async ({
  page,
}) => {
  await open(page);
  await canvas(page).evaluate((el) => {
    (window as unknown as { __epCanvasRef?: unknown }).__epCanvasRef = el;
  });
  await page.evaluate((k) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (storageKey, value) {
      if (storageKey === k) {
        Storage.prototype.setItem = write;
        throw new Error("simulated storage failure");
      }
      return write.call(this, storageKey, value);
    };
  }, key);
  await select(page, 1110, "J3");
  await page.keyboard.press("5");
  await page.keyboard.press("Tab");
  await expect(selectionAddress(page)).toHaveText("K3");
  await expect(
    toastRegion(page).filter({ hasText: /유지됩니다/ }).first(),
  ).toBeVisible();
  expect(await weekly(page)).toBe(3);
  await command(page, "홈", "저장");
  await expect.poll(() => weekly(page)).toBe(5);
  // Verify zero-flicker: same canvas DOM element remained mounted throughout
  const sameCanvas = await canvas(page).evaluate(
    (el) => (window as unknown as { __epCanvasRef?: unknown }).__epCanvasRef === el,
  );
  expect(sameCanvas).toBe(true);
});

test("compact devices start on the same workbook, large text and dark tablet keep the sheet in bounds", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await expect(canvas(page)).toBeVisible();
  await expect(page.locator(".dt-grid")).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 125% !important; }" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width + 1);
    await expect
      .poll(() =>
        page
          .locator(".curriculum-excel-stage")
          .evaluate((el) => el.getBoundingClientRect().right),
      )
      .toBeLessThanOrEqual(width + 1);
  }
  await page.evaluate(()=>localStorage.setItem("eduplan:curriculum-editor","classic"));
  await page.reload();
  await expect(canvas(page)).toBeVisible();
});

test("large school lists expand beyond spare rows and a range moves together", async ({
  page,
}) => {
  await open(page, false);
  await select(page, 51, "A3");
  const lines = Array.from({ length: 28 }, (_, i) => "교과\t선택\t탐구 " + (i + 1));
  await paste(page, lines.join("\r\n"));
  await expect
    .poll(async () => {
      const doc = await saved(page);
      return (doc?.sheet?.drafts?.length ?? 0) + (doc?.sheet?.order?.length ?? 0);
    })
    .toBeGreaterThanOrEqual(lines.length);
  await select(page, 1000, "I3");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(selectionAddress(page)).toHaveText("I3:I4");
  await command(page, "삽입", "행 아래로");
  await expect(selectionAddress(page)).toHaveText("I4:I5");
});

test("closing review modal and reopening keep the same canvas instance and restore editing immediately", async ({
  page,
}) => {
  await open(page);
  await canvas(page).evaluate((el) => {
    (window as unknown as { __epCanvasRef?: unknown }).__epCanvasRef = el;
  });
  const grades = page.getByRole("group", { name: "학년별 편성 보기" });
  await expect(grades).toBeVisible();
  const stage = page.locator(".curriculum-excel-stage");
  expect((await grades.boundingBox())!.y).toBeGreaterThanOrEqual(
    (await stage.boundingBox())!.y + (await stage.boundingBox())!.height - 1,
  );
  await grades.getByRole("button", { name: "2학년" }).click();
  await expect(grades.getByRole("button", { name: "2학년" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await select(page, 1110, "J3");
  await page.keyboard.press("4");
  await page.keyboard.press("Enter");
  await expect
    .poll(
      async () =>
        (await saved(page))?.cells.find(
          (c) => c.subjectId === korean && c.grade === 2 && c.semester === 1,
        )?.weekly,
    )
    .toBe(4);
  await grades.getByRole("button", { name: "전체" }).click();
  await expect(canvas(page)).toBeVisible();

  // Close via closing review modal (in-place without remounting canvas)
  await command(page, "교육과정", "마감");
  const modal = page.getByRole("dialog");
  await expect(modal).toBeVisible();
  await modal.getByRole("button", { name: /마감 확정|마감$/ }).click();
  await expect.poll(async () => (await saved(page))?.closed).toBe(true);
  await expect(page.getByText("마감 · 읽기 전용")).toBeVisible();

  // Same canvas remains mounted
  await expect(canvas(page)).toBeVisible();
  await canvas(page).click({ position: { x: 1110, y: 94 } });
  await page.keyboard.press("8");
  await page.keyboard.press("Enter");
  expect(await weekly(page)).toBe(3);

  // Reopen and edit immediately without page reload
  await command(page, "교육과정", "마감 취소");
  await page.getByRole("button", { name: "마감 취소", exact: true }).last().click();
  await expect.poll(async () => (await saved(page))?.closed).toBe(false);
  await select(page, 1110, "J3");
  await page.keyboard.press("5");
  await page.keyboard.press("Enter");
  await expect.poll(() => weekly(page)).toBe(5);
});

test("unified single merge toggle merges text without canvas remount and unmerge restores values", async ({
  page,
}) => {
  await open(page);
  await canvas(page).evaluate((el) => {
    (window as unknown as { __epCanvasRef?: unknown }).__epCanvasRef = el;
  });
  const mergeToggle = page.locator('[data-u-command="eduplan.merge-toggle"]').first();
  const merges = async () => (await saved(page))?.sheet?.layout?.merges;
  await select(page, 51, "A3");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(selectionAddress(page)).toHaveText("A3:A4");
  await mergeToggle.click();
  await expect.poll(merges).toHaveLength(1);
  // Zero flicker: exact same canvas element after merge
  expect(
    await canvas(page).evaluate(
      (el) => (window as unknown as { __epCanvasRef?: unknown }).__epCanvasRef === el,
    ),
  ).toBe(true);
  await page.reload();
  await expect(canvas(page)).toBeVisible();
  await select(page, 51, "A3:A4");
  await mergeToggle.click();
  await expect.poll(merges).toEqual([]);
  expect(await weekly(page)).toBe(3);
});

test("header formatting and inserted rows persist independently from subject identities", async ({
  page,
}) => {
  await open(page);
  await canvas(page).click({ position: { x: 1030, y: 64 } });
  await expect(selectionAddress(page)).toHaveText("I2");
  const palette = page
    .locator(
      '[data-u-command="sheet.command.set-background-color"]:visible .univer-toolbar-button-selector-trigger',
    )
    .first();
  await palette.click();
  const swatch = page
    .locator('button[style*="background-color"].univer-rounded-full:visible')
    .nth(15);
  const color = await swatch.evaluate(
    (el) =>
      "#" +
      (getComputedStyle(el).backgroundColor.match(/\d+/g) ?? [])
        .map((n) => Number(n).toString(16).padStart(2, "0"))
        .join(""),
  );
  await swatch.click();
  await expect
    .poll(async () =>
      (await saved(page))?.sheet?.layout?.formats
        .find((f) => f.row === "header" && f.column === "1:1:total")
        ?.bg?.toLowerCase(),
    )
    .toBe(color);
  await canvas(page).click({ position: { x: 1030, y: 64 } });
  await page.keyboard.press("Control+b");
  await expect
    .poll(
      async () =>
        (await saved(page))?.sheet?.layout?.formats.find(
          (f) => f.row === "header" && f.column === "1:1:total",
        )?.bold,
    )
    .toBe(false);
  await select(page, 356, "C3");
  await command(page, "삽입", "행 삽입");
  await expect
    .poll(async () => (await saved(page))?.sheet?.drafts?.length ?? 0)
    .toBeGreaterThanOrEqual(1);
});
