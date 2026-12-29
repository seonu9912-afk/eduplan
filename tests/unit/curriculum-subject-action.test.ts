import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteSubject } from "../../src/app/actions";

const { getUser, from, rpc, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(), from: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath, unstable_cache: vi.fn() }));
vi.mock("../../src/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from, rpc }),
}));

const workspace = "11111111-1111-4111-8111-111111111111";
const subject = "22222222-2222-4222-8222-222222222abc";
const user = "33333333-3333-4333-8333-333333333333";
const plan = "44444444-4444-4444-8444-444444444444";
const input = { target: workspace, target_subject: subject, expected_plans: [{ id: plan, version: 4 }] };
const cell = { subjectId: subject, weekly: 0, manual: 0, adjustments: [] };
const document = { format: "eduplan-curriculum-v2", cells: [cell] };
let rows: Record<string, unknown[] | null>;

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: user } }, error: null });
  rpc.mockResolvedValueOnce({ data: { curriculum: true } }).mockResolvedValue({ error: null });
  rows = {};
  from.mockImplementation((table: string) => {
    const data = table in rows ? rows[table] : [];
    return {
      select() { return this; },
      order() { return this; },
      eq() { return this; },
      gt() { return this; },
      single: async () => ({ data: { role: "editor" } }),
      limit: async () => ({ data }),
      // Simulate a response cap below the requested range.
      range: async (first: number, last: number) => ({
        data: data?.slice(first, Math.min(first + 10, last + 1)) ?? null,
        count: first === 0 ? data?.length : null,
      }),
    };
  });
});

describe("school-wide curriculum subject removal", () => {
  it("checks authorization and sends only the plan versions shown to the user", async () => {
    rows.curriculum_design_documents = [{ document }];
    rows.curriculum_design_snapshots = [{ document, hours: [{ subject_id: subject, hours: 0 }] }];
    expect((await deleteSubject(input)).ok).toBe(true);
    expect(rpc.mock.calls).toEqual([
      ["planning_access", { target: workspace }],
      ["delete_subject", input],
    ]);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/app", "layout");
  });

  it.each([
    ["curriculum_hours", [{ hours: 17 }]],
    ["teaching_courses", [{ id: user }]],
    ["curriculum_design_documents", [{ document: { ...document, choiceSets: [{ subjectIds: [subject] }] } }]],
    ["curriculum_design_snapshots", [{ document, hours: [{ subject_id: subject, hours: 34 }] }]],
    ["curriculum_design_revisions", [
      ...Array.from({ length: 26 }, () => ({ document })),
      { document: { ...document, cells: [{ ...cell, weekly: 1 }] } },
    ]],
    ["curriculum_design_revisions", [{ document: null }]],
    ["curriculum_design_documents", null],
    ["teaching_courses", null],
  ] as const)("does not delete a used or unverifiable subject in %s", async (table, records) => {
    rows[table] = records && [...records];
    expect(await deleteSubject({ ...input, target_subject: subject.toUpperCase() }))
      .toMatchObject({ ok: false, error: expect.stringContaining("삭제하지 않았습니다") });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("planning_access", { target: workspace });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects missing versions and non-editors before reading any history", async () => {
    expect((await deleteSubject({ ...input, expected_plans: undefined })).ok).toBe(false);
    expect(getUser).not.toHaveBeenCalled();
    rpc.mockReset().mockResolvedValue({ data: { curriculum: false } });
    expect(await deleteSubject(input)).toMatchObject({ ok: false, error: expect.stringContaining("권한") });
    expect(from).toHaveBeenCalledExactlyOnceWith("workspace_members");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("does not retry or silently refresh when the locked version check rejects deletion", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "편성표가 변경되었습니다." } });
    expect(await deleteSubject(input)).toEqual({ ok: false, error: "편성표가 변경되었습니다." });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
