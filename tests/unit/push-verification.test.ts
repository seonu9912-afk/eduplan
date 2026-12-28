import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, expect, it, vi } from "vitest";
import * as lessons from "../../src/app/api/lesson-push/route";
import * as operations from "../../src/app/api/operation-push/route";

const { rpc, currentLessonNotice } = vi.hoisted(() => ({
  rpc: vi.fn(),
  currentLessonNotice: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/app/operations-actions", () => ({ currentLessonNotice }));

const lesson = {
  workspaceId: "40000000-0000-4000-8000-000000000001",
  subscriptionId: "40000000-0000-4000-8000-000000000002",
  year: 2026, lead: 5, signature: "latest",
};
const change = {
  subscription: lesson.subscriptionId,
  notification: "40000000-0000-4000-8000-000000000003",
};
const subscription = { id: lesson.subscriptionId, enabled: true, lead: 5, showDetails: true };
const title = "5분 후 과학 · 1반 · 1교시";
const operation = { title: "수업 변경", body: "공개한 시간표를 확인하세요.", path: "/app/school/calendar" };

const legacy = (payload: object) => new Request("http://localhost/?" +
  new URLSearchParams(Object.entries(payload)));
const post = (payload: object) => new Request("http://localhost/", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: [subscription] });
  currentLessonNotice.mockReset().mockResolvedValue({
    ok: true, data: { title, signature: lesson.signature },
  });
});

it("verifies both installed worker GETs and current worker POSTs", async () => {
  for (const response of [await lessons.GET(legacy(lesson)), await lessons.POST(post(lesson))]) {
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ valid: true, title });
  }
  expect(rpc).toHaveBeenCalledWith("lesson_push_status", { target: lesson.workspaceId });
  expect(currentLessonNotice).toHaveBeenCalledWith({
    workspaceId: lesson.workspaceId, year: lesson.year, lead: lesson.lead,
  });
  rpc.mockResolvedValue({ data: operation });
  expect(await (await operations.GET(legacy(change))).json()).toEqual({ valid: true, ...operation });
  expect(rpc).toHaveBeenCalledWith("operation_push_notice", change);
});

it("never returns a title for a stale signature or an unconfirmed lesson", async () => {
  for (const result of [
    { ok: true, data: { signature: "revised", title } },
    { ok: true, data: null },
    { ok: false },
  ]) {
    currentLessonNotice.mockResolvedValueOnce(result);
    expect(await (await lessons.POST(post(lesson))).json()).toEqual({ valid: false });
  }
});

it.each([{ enabled: false }, { lead: 1 }, { id: change.notification }])(
  "checks the latest device settings before reading a lesson (%o)", async (override) => {
    rpc.mockResolvedValue({ data: [{ ...subscription, ...override }] });
    expect(await (await lessons.GET(legacy(lesson))).json()).toEqual({ valid: false });
    expect(currentLessonNotice).not.toHaveBeenCalled();
  },
);

it("keeps lesson details private by default", async () => {
  rpc.mockResolvedValue({ data: [{ ...subscription, showDetails: undefined }] });
  expect(await (await lessons.POST(post(lesson))).json()).toEqual({
    valid: true, title: "곧 수업이 시작됩니다. 앱에서 다음 수업을 확인하세요.",
  });
});

it("rejects malformed requests and fails closed on unavailable sources", async () => {
  for (const request of [
    post({ ...lesson, workspaceId: "invalid" }),
    post({ ...lesson, year: [] }),
    new Request("http://localhost/", {
      method: "POST", body: "{", headers: { "Content-Type": "application/json" },
    }),
    new Request("http://localhost/", {
      method: "POST",
      body: JSON.stringify({ ...lesson, signature: "x".repeat(9000) }),
      headers: { "Content-Type": "application/json" },
    }),
  ]) expect(await (await lessons.POST(request)).json()).toEqual({ valid: false });
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockRejectedValue(new Error("unavailable"));
  expect(await (await operations.POST(post(change))).json()).toEqual({ valid: false });
  expect(await (await lessons.POST(post(lesson))).json()).toEqual({ valid: false });
});

it("the worker keeps identifiers out of request URLs and only displays verified notices", async () => {
  const showNotification = vi.fn();
  const fetch = vi.fn((path: string, options: RequestInit) => {
    const route = path === "/api/lesson-push" ? lessons : operations;
    return route.POST(new Request("http://localhost" + path, options));
  });
  let push!: (event: object) => void;
  runInNewContext(readFileSync("src/service-worker.js", "utf8"), {
    RELEASE: "test", fetch,
    self: {
      registration: { showNotification },
      addEventListener(name: string, handler: typeof push) {
        if (name === "push") push = handler;
      },
    },
  });
  const deliver = (payload: object) => new Promise<void>((waitUntil) => push({
    data: { json: () => ({ expiresAt: Date.now() + 60000, ...payload }) },
    waitUntil,
  }));

  await deliver({ ...lesson, signature: "stale" });
  expect(showNotification).not.toHaveBeenCalled();
  await deliver(lesson);
  expect(showNotification).toHaveBeenCalledWith("EduPlan 다음 수업", expect.objectContaining({ body: title }));
  rpc.mockResolvedValue({ data: operation });
  await deliver({ subscriptionId: change.subscription, notificationId: change.notification });
  expect(showNotification).toHaveBeenCalledWith(operation.title, expect.objectContaining({ body: operation.body }));
  expect(fetch.mock.calls.map(([path]) => path)).toEqual([
    "/api/lesson-push", "/api/lesson-push", "/api/operation-push",
  ]);
  for (const [, options] of fetch.mock.calls)
    expect(options).toMatchObject({ method: "POST", cache: "no-store", credentials: "include" });
});

it("excludes legacy push, private feeds and invite redirects from dev request logs", async () => {
  const config = (await import("../../next.config")).default("phase-development-server");
  const logging = config.logging && config.logging.incomingRequests;
  const ignore = typeof logging === "object" && logging.ignore;
  if (!ignore) throw Error("Expected private URL filters");
  for (const path of [
    "/auth/callback?code=test", "/invite/test", "/login?next=%2Finvite%2Ftest",
    "/?next=%2Finvite%2Ftest", "/api/calendar-feed?token=test",
    "/api/operation-push?notification=test", "/api/lesson-push?signature=test",
  ]) expect(ignore.some((filter) => filter.test(path))).toBe(true);
  expect(ignore.some((filter) => filter.test("/app/school/calendar"))).toBe(false);
});
