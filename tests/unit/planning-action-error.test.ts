import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { planningActionError } from "../../src/lib/planning-action-error";
import { confirmCurriculumDesign, saveCurriculumDesign } from "../../src/app/curriculum-design-actions";

import {
  listDailyOperationBatches, restoreDailyOperationBatch,
} from "../../src/app/daily-operations-publication-actions";

const { rpc, revalidatePath, requirePlanPermission } = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  requirePlanPermission: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/data", () => ({ getWorkspaceContext: vi.fn() }));
vi.mock("@/lib/operations-data", () => ({ getOperationsData: vi.fn() }));
vi.mock("@/lib/daily-operations-publication", () => import("../../src/lib/daily-operations-publication"));
vi.mock("@/lib/daily-operations-drafts", () => import("../../src/lib/daily-operations-drafts"));
vi.mock("@/lib/daily-operations-cases", () => import("../../src/lib/daily-operations-cases"));
vi.mock("@/lib/domain", () => import("../../src/lib/domain"));
vi.mock("@/lib/plan-permissions.server", () => ({ requirePlanPermission }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "member" } } }) },
    from(table: string) {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() {
          return { data: table === "workspace_members"
            ? { role: "editor" }
            : { workspace_id: "school", cohort_year: 2026 } };
        },
      };
    },
    rpc,
  }),
}));

const id = "10000000-0000-4000-8000-000000000001";
const version = { planId: id, expectedPlanVersion: 8, expectedDocVersion: 5 };
const document = {
  format: "eduplan-curriculum-v2", cohortYear: 2026, weeks: {},
  cells: [{ subjectId: id, grade: 1, semester: 1, weekly: 4, manual: 0, adjustments: [] }],
};

beforeEach(() => vi.resetAllMocks());

it("keeps lock, conflict, validation and permission guidance without raw RPC errors", () => {
  const message = "편집권이 없거나 만료되었습니다. 편집권을 다시 획득해 주세요.";
  expect(planningActionError({ code: "P0001", message }, "curriculum")).toBe(message);
  expect(planningActionError({ code: "40001" }, "timetable")).toContain("다시 불러");
  expect(planningActionError({ code: "42501" }, "timetable")).toContain("시간표 편집 권한");
  expect(planningActionError(new Error("이미 시작한 수업은 확정할 수 없어요."), "timetable"))
    .toBe("이미 시작한 수업은 확정할 수 없어요.");
  for (const error of [
    { code: "23505", message: "중복 key private.plan", hint: "secret" },
    { code: "P0001", message: "오류 SQLSTATE 08000" },
    new Error("connect ECONNREFUSED"), null, undefined,
  ]) expect(planningActionError(error, "curriculum")).toContain("최신 편성표");
  expect(planningActionError(z.uuid().safeParse("bad").error, "timetable")).toContain("형식");
});

it("only acknowledges the two revisions returned by a successful atomic save", async () => {
  const data = { ok: true, planVersion: 9, documentVersion: 6 };
  for (const invalid of [{ ...data, planVersion: 8 }, { ...data, documentVersion: 5 }, { ...data, ok: false }]) {
    rpc.mockResolvedValueOnce({ data: invalid });
    expect(await saveCurriculumDesign({ ...version, document })).toMatchObject({
      ok: false, error: expect.stringContaining("편집권"),
    });
  }
  expect(revalidatePath).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data });
  expect(await saveCurriculumDesign({ ...version, document })).toEqual({ ok: true, data });
  expect(revalidatePath).toHaveBeenCalledOnce();
});

it.each([undefined, "2026-03-02"])("confirms only the reviewed plan revision (start %s)", async (startsOn) => {
  const input = { ...version, startsOn };
  const data = { id, version: version.expectedPlanVersion };
  for (const invalid of [{ ...data, ok: false }, { ...data, ok: true, version: 7 }, null]) {
    rpc.mockResolvedValueOnce({ data: invalid });
    expect(await confirmCurriculumDesign(input)).toMatchObject({
      ok: false, error: expect.stringContaining("공개 이력"),
    });
  }
  expect(revalidatePath).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: { ok: true, ...data } });
  expect(await confirmCurriculumDesign(input)).toEqual({ ok: true, data });
  expect(requirePlanPermission).toHaveBeenCalledWith(expect.anything(), "school", "curriculum");
  expect(revalidatePath).toHaveBeenCalledOnce();
});

it("stops before publishing when the permission check fails", async () => {
  requirePlanPermission.mockRejectedValueOnce({ code: "42501", message: "private.plan" });
  expect(await confirmCurriculumDesign(version)).toMatchObject({
    ok: false, error: expect.stringContaining("교육과정 편집 권한"),
  });
  expect(rpc).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("handles a concurrent timetable restore without reporting success", async () => {
  rpc.mockResolvedValueOnce({ data: "stamp" }).mockResolvedValueOnce({
    error: { code: "40001", message: "private.daily_batch" },
  });
  const result = await restoreDailyOperationBatch({ workspaceId: id, yearId: id, id });
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("다시 불러") });
  expect(requirePlanPermission).toHaveBeenCalledWith(expect.anything(), id, "timetable");
  expect(rpc).toHaveBeenLastCalledWith("restore_daily_operation_batch", {
    target: id, year_id: id, batch_id: id, expected_stamp: "stamp",
  });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("keeps internal exceptions out of timetable history responses", async () => {
  rpc.mockRejectedValueOnce(new Error("failed query in private.daily_batch"));
  const result = await listDailyOperationBatches({ workspaceId: id, yearId: id });
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("확인하지 못했어요") });
  expect(JSON.stringify(result)).not.toContain("private");
});
