import { beforeEach, describe, expect, it, vi } from "vitest";
import { listSchoolAssessmentPolicyVersions, readSchoolAssessmentPolicy, saveSchoolAssessmentPolicy } from "../../src/app/school-assessment-policy-actions";
import { listSchoolAssessmentRuleVersions, readSchoolAssessmentRules, saveSchoolAssessmentRules } from "../../src/app/school-assessment-rules-actions";
import { listSchoolCrossCurricularVersions, readSchoolCrossCurricular, saveSchoolCrossCurricular } from "../../src/app/school-cross-curricular-actions";
import { listSchoolTeachingFormatVersions, readSchoolTeachingFormat, saveSchoolTeachingFormat } from "../../src/app/school-teaching-format-actions";
import { emptySchoolAssessmentPolicy } from "../../src/lib/school-assessment-policy";
import { emptySchoolAssessmentRules } from "../../src/lib/school-assessment-rules";
import { emptySchoolCrossCurricular } from "../../src/lib/school-cross-curricular";
import { emptySchoolTeachingFormat } from "../../src/lib/school-teaching-format";

const { getUser, rpc, revalidatePath } = vi.hoisted(() => ({
  getUser: vi.fn(), rpc: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("../../src/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}));

const workspace = "11111111-1111-4111-8111-111111111111";
const year = "22222222-2222-4222-8222-222222222222";
const user = "33333333-3333-4333-8333-333333333333";
const scope = { target: workspace, year_id: year };
const updated_at = "2027-03-02T00:00:00Z";

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: user } }, error: null });
});

describe.each([
  { name: "assessment_rules", key: "rules", payload: emptySchoolAssessmentRules(),
    read: readSchoolAssessmentRules, list: listSchoolAssessmentRuleVersions, save: saveSchoolAssessmentRules },
  { name: "assessment_policy", key: "policy", payload: emptySchoolAssessmentPolicy(),
    read: readSchoolAssessmentPolicy, list: listSchoolAssessmentPolicyVersions, save: saveSchoolAssessmentPolicy },
  { name: "cross_curricular", key: "settings", payload: emptySchoolCrossCurricular(),
    read: readSchoolCrossCurricular, list: listSchoolCrossCurricularVersions, save: saveSchoolCrossCurricular },
  { name: "teaching_format", key: "settings", payload: emptySchoolTeachingFormat(),
    read: readSchoolTeachingFormat, list: listSchoolTeachingFormatVersions, save: saveSchoolTeachingFormat },
])("school settings / $name", ({ name, key, payload, read, list, save }) => {
  it("authenticates every operation and preserves the school, year and revision", async () => {
    const data = { version: 2, [key]: payload, updated_at };
    const rows = [{ version: 2, updated_by: user, updated_at }];
    rpc.mockResolvedValueOnce({ data }).mockResolvedValueOnce({ data: rows }).mockResolvedValueOnce({ data: 3 });
    expect(await read(workspace, year, 2)).toEqual({ ok: true, data });
    expect(await list(workspace, year)).toEqual({ ok: true, data: rows });
    expect(await save(workspace, year, 2, payload)).toEqual({ ok: true, data: 3 });
    expect(getUser).toHaveBeenCalledTimes(3);
    expect(rpc.mock.calls).toEqual([
      [`read_school_${name}`, { ...scope, revision: 2 }],
      [name === "assessment_rules" ? "list_school_assessment_rule_versions" : `list_school_${name}_versions`, scope],
      [`save_school_${name}`, { ...scope, expected_version: 2, payload }],
    ]);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/app", "layout");
  });

  it("never contacts an RPC for invalid input or a missing session", async () => {
    expect((await read("invalid", year)).ok).toBe(false);
    expect((await save(workspace, year, -1, payload)).ok).toBe(false);
    expect((await save(workspace, year, 0, {})).ok).toBe(false);
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const signedOut = { ok: false, error: "다시 로그인해 주세요." };
    expect(await read(workspace, year)).toEqual(signedOut);
    expect(await list(workspace, year)).toEqual(signedOut);
    expect(await save(workspace, year, 0, payload)).toEqual(signedOut);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps an empty setting distinct from an inconsistent snapshot or failed write", async () => {
    const data = { version: 0, [key]: null, updated_at: null };
    rpc.mockResolvedValueOnce({ data }).mockResolvedValueOnce({ data: { ...data, version: 1 } })
      .mockResolvedValueOnce({ data: 0 });
    expect(await read(workspace, year)).toEqual({ ok: true, data });
    expect((await read(workspace, year)).ok).toBe(false);
    expect(await save(workspace, year, 0, payload)).toMatchObject({ ok: false, error: expect.stringContaining("최신 버전") });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports denied access and stale revisions without retrying or exposing database details", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "42501" } })
      .mockResolvedValueOnce({ error: { code: "40001" } })
      .mockRejectedValueOnce(new Error("내부 SQL"));
    expect(await list(workspace, year)).toMatchObject({ ok: false, error: expect.stringContaining("권한") });
    expect(await save(workspace, year, 2, payload)).toMatchObject({ ok: false, error: expect.stringContaining("다른 담당자") });
    expect(await read(workspace, year)).toMatchObject({ ok: false, error: expect.not.stringContaining("SQL") });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
