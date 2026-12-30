// Local synthetic data only. Use a fresh browser context per visit.
import { chromium } from "@playwright/test";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const root = ".next/static";
const js = readdirSync(root, { recursive: true }).filter(name => name.endsWith(".js"));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/chromium" });
try {
  console.log(JSON.stringify({ chromium: browser.version(), jsFiles: js.length,
    jsBytes: js.reduce((sum, name) => sum + statSync(join(root, name)).size, 0) }));
  for (const width of process.argv.includes("--sheets") ? [] : [1440, 390]) {
    for (const section of ["home", "tasks", "timetable", "teaching"]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: "block" });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const response = await page.goto("http://127.0.0.1:3000/recovery-preview/mobile-access/" + section);
      if (!response?.ok()) throw Error("Start local production build with EDUPLAN_LOCAL_PREVIEW=1");
      await page.waitForLoadState("networkidle");
      if (errors.length) throw Error(errors.join("\n"));
      const metrics = await page.evaluate(() => {
        const [navigation] = performance.getEntriesByType("navigation");
        const resources = [navigation, ...performance.getEntriesByType("resource")];
        return {
          requests: resources.length,
          transferBytes: resources.reduce((sum, entry) => sum + entry.transferSize, 0),
          loadMs: Math.round(navigation.loadEventEnd),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      console.log(JSON.stringify({ width, section, ...metrics }));
      await page.close();
    }
  }
  if (process.argv.includes("--sheets")) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
    await page.goto("http://127.0.0.1:3000/recovery-preview/operations", { waitUntil: "networkidle" });
    page.setDefaultTimeout(8000);
    const visits = [
      ["교원·수급", "학년도별 교원 명부"],
      ["2. 업무분장", "업무분장표"],
      ["오늘", null],
    ];
    for (let iteration = 0; iteration < 4; iteration++) {
      for (const [menu, label] of visits) {
        const button = page.getByRole("button", { name: menu, exact: true }).first();
        const start = await button.evaluate(node => {
          const t = performance.now();
          node.click();
          return t;
        });
        // Use a menu-specific target so an outgoing sheet cannot satisfy the next wait.
        if (label) {
          await page.getByLabel(label, { exact: true }).locator('canvas[id^="univer-sheet-main-canvas"]')
            .or(page.getByRole("table", { name: label, exact: true }))
            .or(page.getByRole("region", { name: label, exact: true }).locator(".dt-grid"))
            .first().waitFor({state:"visible"});
        } else {
          await page.locator('.dt-grid,canvas[id^="univer-sheet-main-canvas"]').first().waitFor({state:"hidden"});
        }
        const elapsed = await page.evaluate(t => new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round(performance.now()-t))))
        ), start);
        console.log(JSON.stringify({ iteration, menu, visibleMs: elapsed }));
        await page.waitForTimeout(300);
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
}
