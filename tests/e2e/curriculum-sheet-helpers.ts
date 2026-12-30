import { expect, type Page } from "@playwright/test";
import type { PreviewSaved } from "../../src/app/recovery-preview/curriculum-fixture";

export const curriculumCanvas = (page: Page) =>
  page.locator('canvas[id^="univer-sheet-main-canvas"]').first();

export const curriculumAddress = (page: Page) =>
  page.locator('output[aria-label="선택 범위"]');

export function colLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseA1(addr: string): { col: number; row: number } {
  const m = addr.trim().match(/^([A-Z]+)(\d+)/);
  if (!m) return { col: 0, row: 3 };
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col: col - 1, row: Number(m[2]) };
}

export async function curriculumCommand(page: Page, tab: string, label: string) {
  const host = page.locator(".curriculum-excel-host");
  await expect(curriculumCanvas(page)).toBeVisible();
  await host.getByRole("tab", { name: tab, exact: true }).click();
  await host.getByRole("button", { name: label, exact: true }).click();
}

export async function curriculumGoto(page: Page, targetCol: number, bodyRow: number) {
  const canvas = curriculumCanvas(page);
  await expect(canvas).toBeVisible();
  const targetRow = bodyRow + 3;
  const targetAddr = colLetter(targetCol) + targetRow;
  // Click a neutral cell and press Escape to guarantee focus without entering edit mode on double-click.
  await canvas.click({ position: { x: 51, y: 94 } });
  await page.keyboard.press("Escape");
  const currentText = (await curriculumAddress(page).innerText()).trim();
  if (currentText === targetAddr) return;
  const cur = parseA1(currentText);
  const dc = targetCol - cur.col;
  const dr = targetRow - cur.row;
  const hKey = dc >= 0 ? "ArrowRight" : "ArrowLeft";
  for (let i = 0; i < Math.abs(dc); i++) await page.keyboard.press(hKey);
  const vKey = dr >= 0 ? "ArrowDown" : "ArrowUp";
  for (let i = 0; i < Math.abs(dr); i++) await page.keyboard.press(vKey);
  await expect(curriculumAddress(page)).toHaveText(targetAddr);
}

export async function curriculumPaste(page: Page, text: string) {
  await expect(curriculumCanvas(page)).toBeVisible();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press("Control+v");
}

export async function pasteRows(page: Page, tsv: string, bodyRow = 0) {
  await curriculumGoto(page, 0, bodyRow);
  await curriculumPaste(page, tsv);
  await expect(page.getByText("자동 저장 완료", { exact: false })).toBeVisible();
}

export async function readSavedCurriculum(page: Page, school = "중학교") {
  return page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? "null") as PreviewSaved | null,
    "eduplan-curriculum-rehearsal-v1:" + school,
  );
}
