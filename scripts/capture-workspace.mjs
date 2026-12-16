// Run against the isolated local school with EDUPLAN_LOCAL_PREVIEW=1.
// Captures are review inputs. Check the images, including intentional grid scrolling.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const origin = new URL(process.env.BASE_URL || "http://localhost:3000");
if (!["localhost", "127.0.0.1"].includes(origin.hostname)) throw new Error("Local preview only");
const output = process.argv[2] || ".artifacts/workspace";
const sections = [
  "home", "curriculum", "calendar", "plans", "tasks", "timetable", "teaching", "notifications",
  "curriculum/manage", "calendar/manage", "teachers", "timetable/manage",
  "lesson-operations/manage", "teaching/manage", "settings",
];
const widths = [1440, 1280, 1366, 1920, 2560, 1024, 768, 430, 390, 375, 320];
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
});
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(90000);
  const measurements = [];
  page.on("pageerror", error => console.error(page.url(), error.message));
  for (const section of sections) {
    if (process.argv.length > 3 && !process.argv.slice(3).includes(section)) continue;
    await page.setViewportSize({ width: widths[0], height: 900 });
    await page.goto(new URL("/recovery-preview/mobile-access/" + section, origin).href);
    await page.locator(".workspace-route-content").waitFor({state:"attached"});
    await page.waitForFunction(() => {
      const text = document.querySelector("main")?.innerText.trim();
      return text && !text.includes("화면을 불러오는 중");
    });
    for (const width of widths) {
      const height = width < 768 ? (width === 320 ? 640 : 844) : width === 1366 ? 768 : 900;
      await page.setViewportSize({width, height});
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      await page.waitForTimeout(240);
      const geometry = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        height: document.documentElement.scrollHeight,
        heading: document.querySelector("main")?.innerText.slice(0, 60),
        scroll: Array.from(document.querySelectorAll("nav, .nav-inner, main *"))
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2 &&
            ["auto", "scroll"].includes(getComputedStyle(el).overflowX))
          .map(el => [el.className, el.scrollWidth - el.clientWidth]).slice(0, 12),
      }));
      measurements.push({section, width, ...geometry});
      await page.screenshot({ path: output + "/" + section.replace("/", "-") + "-" + width + ".png", animations:"disabled", style:"nextjs-portal { display:none }" });
    }
    console.log(section);
    await writeFile(output + "/geometry.json", JSON.stringify(measurements, null, 2));
  }
} finally {
  await browser.close();
}
