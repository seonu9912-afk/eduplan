import { expect, test } from "@playwright/test";

test("public pages, redirects, recovery previews and workers use consistent response headers", async ({ request }) => {
  for (const route of ["/", "/login", "/recovery-preview/operations", "/api/app-version", "/lesson-sw.js"]) {
    const result = await request.get(route, { maxRedirects: 0 });
    expect(result.status(), route).toBeLessThan(400);
    const headers = result.headers();
    expect(headers["x-content-type-options"], route).toBe("nosniff");
    expect(headers["referrer-policy"], route).toBe("no-referrer");
    expect(headers["content-security-policy"], route).toContain("frame-ancestors 'self'");
    expect(headers["content-security-policy"], route).toContain("base-uri 'self'");
    expect(headers["content-security-policy"], route).toContain("object-src 'none'");
    if (route === "/lesson-sw.js") {
      expect(headers["cache-control"]).toContain("no-store");
      expect(headers["service-worker-allowed"]).toBe("/");
    }
  }
});
