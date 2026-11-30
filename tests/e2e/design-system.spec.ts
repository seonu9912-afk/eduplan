import { test, expect } from "@playwright/test";

for (const width of [320, 390, 1024, 1440, 1920]) {
  test(`shared shell insets at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recovery-preview/operations");
    await expect(page.locator(".workspace-content")).toBeVisible();
    const geometry = await page.locator(".workspace-content").evaluate((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const root = getComputedStyle(document.documentElement);
      return { left:r.left, right:r.right, width:r.width, gutter:parseFloat(s.paddingLeft),
        token:parseFloat(root.getPropertyValue("--ui-shell-gutter")),
        max:parseFloat(root.getPropertyValue("--ui-shell-max")),
        viewport:document.documentElement.clientWidth };
    });
    expect(geometry.gutter).toBe(geometry.token);
    expect(geometry.width).toBeLessThanOrEqual(geometry.max+1);
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewport+1);
  });
}
test("semantic design tokens respond to light and dark modes", async ({ page }) => {
  await page.goto("/recovery-preview/operations");
  const colors = await page.evaluate(() => {
    const root = document.documentElement;
    const before = root.dataset.theme;
    const read = (theme: string) => {
      root.dataset.theme = theme;
      const style = getComputedStyle(root);
      return ["--ui-primary-action","--ui-success","--ui-warning","--ui-danger"]
        .map(name => style.getPropertyValue(name).trim());
    };
    const light = read("light"), dark = read("dark");
    if (before === undefined) delete root.dataset.theme; else root.dataset.theme = before;
    return {light,dark};
  });
  expect(colors.light.every(Boolean)).toBe(true);
  expect(colors.dark.every(Boolean)).toBe(true);
  expect(colors.dark).not.toEqual(colors.light);
});

test("desktop navigation and workspace share the same outer edge", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/recovery-preview/operations");
  await expect(page.locator(".workspace-content")).toBeVisible();
  const geometry = await page.evaluate(() => {
    const get = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return { left: r.left + parseFloat(s.paddingLeft), right: r.right - parseFloat(s.paddingRight) };
    };
    return [get(".app-shell .header-inner"), get(".app-shell .nav-inner"), get(".app-shell .workspace-content")];
  });
  for (const edge of geometry) {
    expect(edge).not.toBeNull();
    expect(edge!.left).toBeCloseTo(geometry[2]!.left, 0);
    expect(edge!.right).toBeCloseTo(geometry[2]!.right, 0);
  }
});
