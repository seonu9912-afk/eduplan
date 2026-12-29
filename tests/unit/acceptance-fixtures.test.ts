import { afterEach, describe, expect, it, vi } from "vitest";
import { acceptanceAccount, acceptanceTaskScenario } from "../e2e/acceptance-fixtures";

const { readFileSync, skip } = vi.hoisted(() => ({
  readFileSync: vi.fn(),
  skip: vi.fn(() => { throw new Error("skipped"); }),
}));
vi.mock("node:fs", () => ({ readFileSync }));
vi.mock("@playwright/test", () => ({ test: { skip } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("isolated browser fixtures", () => {
  it("skips only missing defaults and unconfigured fixture variables", () => {
    vi.stubEnv("EDUPLAN_REQUIRE_AUTH_E2E", undefined);
    vi.stubEnv("EDUPLAN_TASK_FIXTURES", undefined);
    readFileSync.mockImplementationOnce(() => { throw Object.assign(new Error(), { code: "ENOENT" }); });
    expect(() => acceptanceAccount("admin")).toThrow("skipped");
    expect(() => acceptanceTaskScenario()).toThrow("skipped");
    expect(skip).toHaveBeenCalledTimes(2);
  });
  it("fails when authenticated runs require fixtures", () => {
    vi.stubEnv("EDUPLAN_REQUIRE_AUTH_E2E", "1");
    vi.stubEnv("EDUPLAN_SCHOOL_REFORM_FIXTURES", undefined);
    readFileSync.mockImplementationOnce(() => { throw Object.assign(new Error(), { code: "ENOENT" }); });
    expect(() => acceptanceAccount("admin")).toThrow(".test-secrets.json");
    expect(() => acceptanceAccount("admin", "EDUPLAN_SCHOOL_REFORM_FIXTURES")).toThrow("EDUPLAN_SCHOOL_REFORM_FIXTURES");
    expect(skip).not.toHaveBeenCalled();
  });
  it("rejects explicitly configured missing files and malformed credentials without echoing secrets", () => {
    vi.stubEnv("EDUPLAN_REQUIRE_AUTH_E2E", undefined);
    vi.stubEnv("EDUPLAN_TASK_FIXTURES", "/missing");
    readFileSync.mockImplementationOnce(() => { throw Object.assign(new Error("missing path"), { code: "ENOENT" }); });
    expect(() => acceptanceTaskScenario()).toThrow("missing path");
    readFileSync.mockReturnValueOnce('{"password":"sensitive"');
    expect(() => acceptanceAccount("admin")).toThrow(/^\.test-secrets\.json 인증 검증 자료의 JSON 형식을 확인해 주세요\.$/);
    readFileSync.mockReturnValueOnce('{"users":[]}');
    expect(() => acceptanceAccount("admin")).toThrow("admin 계정");
    expect(skip).not.toHaveBeenCalled();
  });
  it("checks the task scenario before sending any credentials", () => {
    vi.stubEnv("EDUPLAN_TASK_FIXTURES", "/synthetic");
    const user = { email: "teacher@example.com", password: "synthetic" };
    const scenario = {
      workspace: "10000000-0000-4000-8000-000000000001",
      year: 2027, sender: user, recipient: user, second: user, administrator: user,
    };
    readFileSync.mockReturnValueOnce(JSON.stringify({ ...scenario, recipient: {} }));
    expect(() => acceptanceTaskScenario()).toThrow(/^EDUPLAN_TASK_FIXTURES의 학교, 학년도와 가상 계정을 확인해 주세요\.$/);
    readFileSync.mockReturnValueOnce(JSON.stringify(scenario));
    expect(acceptanceTaskScenario().year).toBe(2027);
    expect(skip).not.toHaveBeenCalled();
  });
  it("selects the requested role from a synthetic fixture", () => {
    readFileSync.mockReturnValueOnce(JSON.stringify({ users: [
      { role: "invitee", email: "teacher@example.com", password: "synthetic" },
      { role: "admin", email: "reviewer@example.com", password: "synthetic" },
    ] }));
    expect(acceptanceAccount("admin").email).toBe("reviewer@example.com");
  });
});
