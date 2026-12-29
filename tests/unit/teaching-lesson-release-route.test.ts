import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../../src/app/api/teaching-lesson-release/route";

const db = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn() }));
vi.mock("../../src/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: db.getUser }, rpc: db.rpc }),
}));

const course = "2689961f-d7d6-46aa-b54f-6198598b8726";
const load = (courseId: string, version: string) => GET(new Request(
  "http://localhost/api/teaching-lesson-release?"+new URLSearchParams({ courseId, version }),
));

describe("saved teaching table route", () => {
  beforeEach(() => {
    db.getUser.mockReset();
    db.rpc.mockReset();
  });

  it("rejects malformed requests without making a data call", async () => {
    expect((await load("bad", "0")).status).toBe(400);
    expect(db.getUser).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("does not query a plan without an authenticated user", async () => {
    db.getUser.mockResolvedValue({ data: { user: null } });
    const response = await load(course, "4");
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("preserves school and course authorization and requests the exact revision", async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: "member" } } });
    db.rpc.mockResolvedValue({ error: { code: "42501" } });
    expect((await load(course, "4")).status).toBe(403);
    expect(db.rpc).toHaveBeenCalledWith("read_dynamic_lesson_release", {
      target_course: course, expected_version: 4,
    });
  });

  it("keeps valid revisions private and rejects invalid upstream payloads", async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: "member" } } });
    db.rpc.mockResolvedValueOnce({ data: [], error: null });
    const response = await load(course, "4");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ tables: [] });
    db.rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await load(course, "4")).status).toBe(502);
  });
});
