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
  for (const width of [1440, 390]) {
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
} finally {
  await browser.close();
}
