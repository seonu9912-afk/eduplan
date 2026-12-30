import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));

type QueryResult = { data: unknown; error: null };
type MockCalls = { tables: string[]; rpcs: string[]; authCalls: number };

const state = vi.hoisted(() => ({
  calls: { tables: [], rpcs: [], authCalls: 0 } as MockCalls,
  sharedWork: null as unknown,
  hasYear: true,
}));

function makeChain(table: string, resolver: () => QueryResult) {
  const chain: Record<string, unknown> = {};
  const methods = ["select", "eq", "order", "limit", "range", "single", "maybeSingle"];
  for (const m of methods) {
    chain[m] = (...args: unknown[]) => {
      if (m === "eq" && table === "school_plan_publications" && args[0] === "domain") {
        state.calls.tables.push(`${table}:${String(args[1])}`);
      }
      return chain;
    };
  }
  chain.then = (resolve: (value: QueryResult) => unknown) =>
    Promise.resolve(resolver()).then(resolve);
  return chain;
}

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const YEAR_ID = "33333333-3333-4333-8333-333333333333";

function createMockDb() {
  const workspace = {
    id: WORKSPACE_ID,
    name: "테스트중학교",
    kind: "school",
    school_type: "중학교",
    hidden_menus: [],
  };
  const year = {
    id: YEAR_ID,
    workspace_id: WORKSPACE_ID,
    year: 2026,
    version: 1,
  };
  return {
    auth: {
      getUser: async () => {
        state.calls.authCalls += 1;
        return { data: { user: { id: USER_ID, email: "teacher@example.com" } }, error: null };
      },
    },
    from: (table: string) => {
      state.calls.tables.push(table);
      return makeChain(table, () => {
        if (table === "workspaces") return { data: state.hasYear ? [workspace] : [], error: null };
        if (table === "profiles")
          return { data: { id: USER_ID, display_name: "교사", default_workspace_id: WORKSPACE_ID }, error: null };
        if (table === "workspace_members") return { data: { role: "admin" }, error: null };
        if (table === "academic_years") return { data: state.hasYear ? [year] : [], error: null };
        if (table === "annual_academic_plans") return { data: null, error: null };
        return { data: [], error: null };
      });
    },
    rpc: async (name: string) => {
      state.calls.rpcs.push(name);
      if (name === "planning_access") {
        return {
          data: { curriculum: true, calendar: true, plans: true, staffing: true, timetable: true, assessment: true },
          error: null,
        };
      }
      if (name === "shared_work_year") return { data: state.sharedWork, error: null };
      if (name === "has_personal_archive") return { data: false, error: null };
      return { data: [], error: null };
    },
  };
}

vi.mock("../../src/lib/supabase/server", () => ({
  createClient: async () => createMockDb(),
}));

import { loadPersonalWorkspaceData } from "../../src/lib/personal-workspace-data";
import {
  getWorkspaceContext,
  getWorkspacePageContext,
  loadLessonNoticeContext,
  needsWorkspaceMembers,
} from "../../src/lib/data";

describe("section-aware workspace loading", () => {
  beforeEach(() => {
    state.calls = { tables: [], rpcs: [], authCalls: 0 };
    state.sharedWork = null;
    state.hasYear = true;
  });

  it("gates list_members strictly to sections that reference c.members", () => {
    expect(needsWorkspaceMembers("full", true)).toBe(true);
    expect(needsWorkspaceMembers("teachers", true)).toBe(true);
    expect(needsWorkspaceMembers("people", false)).toBe(true);
    expect(needsWorkspaceMembers("settings", false)).toBe(true);
    expect(needsWorkspaceMembers("calendar", true)).toBe(true);
    expect(needsWorkspaceMembers("timetable", true)).toBe(true);
    expect(needsWorkspaceMembers("teaching", true)).toBe(true);

    expect(needsWorkspaceMembers("home", false)).toBe(false);
    expect(needsWorkspaceMembers("tasks", false)).toBe(false);
    expect(needsWorkspaceMembers("notifications", false)).toBe(false);
    expect(needsWorkspaceMembers("calendar", false)).toBe(false);
    expect(needsWorkspaceMembers("plans", false)).toBe(false);
    expect(needsWorkspaceMembers("plans", true)).toBe(false);
    expect(needsWorkspaceMembers("curriculum", false)).toBe(false);
    expect(needsWorkspaceMembers("curriculum", true)).toBe(false);
    expect(needsWorkspaceMembers("timetable", false)).toBe(false);
    expect(needsWorkspaceMembers("teaching", false)).toBe(false);
  });

  it.each(["tasks","notifications"])("keeps the subject catalogue out of %s reads",async section=>{
    const context=await getWorkspaceContext(WORKSPACE_ID,"2026",section,false);
    expect(context.subjects).toEqual([]);
    expect(context.groups).toEqual([]);
    expect(state.calls.tables).not.toContain("subjects");
    expect(state.calls.tables).not.toContain("subject_groups");
  });

  it("skips unused activity_log and list_members on home reader loads", async () => {
    const context = await getWorkspaceContext(WORKSPACE_ID, "2026", "home", false);
    expect(context.activities).toEqual([]);
    expect(context.members).toEqual([]);
    expect(state.calls.tables).not.toContain("activity_log");
    expect(state.calls.rpcs).not.toContain("list_members");
  });

  it.each([{}, { home_layouts: { mobile: [] } }])("reads only one preferences row with or without layouts %o", async fields => {
    const db = createMockDb();
    const row = { subject_label: "국어", department_label: "교무부", ...fields };
    const query = makeChain("user_workspace_preferences", () => ({ data: row, error: null }));
    const select = vi.fn(() => query);
    const eq = vi.fn(() => query);
    Object.assign(query, { select, eq });
    const from = db.from;
    db.from = table => table === "user_workspace_preferences" ? query : from(table);
    const result = await loadPersonalWorkspaceData({
      db: db as unknown as Parameters<typeof loadPersonalWorkspaceData>[0]["db"],
      workspaceId: WORKSPACE_ID, userId: USER_ID,
    });
    expect(select).toHaveBeenCalledExactlyOnceWith("*");
    expect(eq.mock.calls).toEqual([["workspace_id", WORKSPACE_ID], ["user_id", USER_ID]]);
    expect(result.subjectLabel).toBe("국어");
    expect(result.homeLayouts).toEqual("home_layouts" in fields ? fields.home_layouts : {});
  });

  it("gates page reads by membership, scopes them to the selected year and reuses legacy links", async () => {
    const load = vi.fn(async () => ({ canDistributeScheduleTask: true }));
    state.hasYear = false;
    await expect(getWorkspacePageContext(WORKSPACE_ID, "2026", "home", false, load)).rejects.toThrow("NOT_FOUND");
    expect(load).not.toHaveBeenCalled();
    state.hasYear = true;
    const result = await getWorkspacePageContext(WORKSPACE_ID, "2026", "home", false, load);
    expect(load).toHaveBeenCalledWith(expect.objectContaining({
      workspace: expect.objectContaining({ id: WORKSPACE_ID }),
      year: expect.objectContaining({ id: YEAR_ID }), role: "admin", userId: USER_ID,
    }), false);
    expect(result.context.canDistributeScheduleTask).toBe(true);
    expect(state.calls.tables.filter(name => name === "school_links")).toHaveLength(1);
  });

  it("loads plans management without duplicating base queries in shared-work and legacy modes", async () => {
    state.sharedWork = {
      version: 2,
      activatedAt: "2026-03-01T00:00:00Z",
      departments: ["교무부"],
      operations: [],
      entries: [],
      changes: [],
    };
    const shared = await getWorkspacePageContext(WORKSPACE_ID, "2026", "plans", true);
    expect(shared.sharedPlansManage).toBe(true);
    expect(shared.management).toBe(false);
    expect(state.calls.tables.filter((t) => t === "workspaces")).toHaveLength(1);
    expect(state.calls.tables).not.toContain("events");

    state.calls = { tables: [], rpcs: [], authCalls: 0 };
    state.sharedWork = null;
    const legacy = await getWorkspacePageContext(WORKSPACE_ID, "2026", "plans", true);
    expect(legacy.sharedPlansManage).toBe(false);
    expect(legacy.management).toBe(true);
    expect(state.calls.tables.filter((t) => t === "workspaces")).toHaveLength(1);
    expect(state.calls.tables.filter((t) => t === "semesters")).toHaveLength(1);
    expect(state.calls.tables).toContain("events");
  });

  it("loads only minimal calendar and timetable tables for lesson reminder checks", async () => {
    const mockDb = {
      from: (table: string) => {
        state.calls.tables.push(table);
        return makeChain(table, () => {
          if (table === "workspaces") {
            return {
              data: { id: WORKSPACE_ID, name: "테스트중학교", kind: "school", school_type: "중학교" },
              error: null,
            };
          }
          if (table === "academic_years") {
            return {
              data: state.hasYear ? { id: YEAR_ID, workspace_id: WORKSPACE_ID, year: 2026, version: 1 } : null,
              error: null,
            };
          }
          return { data: [], error: null };
        });
      },
      rpc: async (name: string) => {
        state.calls.rpcs.push(name);
        return { data: [], error: null };
      },
    };

    const ctx = await loadLessonNoticeContext(
      mockDb as unknown as Parameters<typeof loadLessonNoticeContext>[0],
      USER_ID,
      WORKSPACE_ID,
      2026,
    );
    expect(ctx?.year?.id).toBe(YEAR_ID);
    expect(state.calls.tables).toContain("school_plan_publications:calendar");
    expect(state.calls.tables).not.toContain("profiles");
    expect(state.calls.tables).not.toContain("activity_log");
    expect(state.calls.tables).not.toContain("subject_groups");
    expect(state.calls.rpcs).not.toContain("planning_access");
    expect(state.calls.rpcs).not.toContain("list_members");
    expect(state.calls.rpcs).not.toContain("shared_work_year");
    expect(state.calls.rpcs).not.toContain("planning_resources");

    state.hasYear = false;
    state.calls = { tables: [], rpcs: [], authCalls: 0 };
    const missingYear = await loadLessonNoticeContext(
      mockDb as unknown as Parameters<typeof loadLessonNoticeContext>[0],
      USER_ID,
      WORKSPACE_ID,
      2026,
    );
    expect(missingYear).toBeNull();
    expect(state.calls.rpcs).toEqual([]);
  });
});
