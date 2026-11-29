"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { schoolAssessmentPolicySchema } from "@/lib/school-assessment-policy";
import type { Result } from "@/lib/models";

const scope = z.object({ workspace: z.uuid(), yearId: z.uuid() });
const revision = z.number().int().nonnegative();
const snapshotSchema = z.object({
  version: revision,
  policy: schoolAssessmentPolicySchema.nullable(),
  updated_at: z.string().nullable(),
}).refine(value => value.version === 0 ? value.policy === null && value.updated_at === null : value.policy !== null && value.updated_at !== null);
const historySchema = z.array(z.object({
  version: z.number().int().positive(),
  updated_at: z.string(),
  updated_by: z.uuid(),
}));
async function authenticatedClient() {
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) throw Error("다시 로그인해 주세요.");
  return db;
}
async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return { ok: true, data: await fn() }; }
  catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "입력값을 확인해 주세요." };
    const e = error as { code?: string; message?: string };
    return { ok: false, error: e.code === "42501" ? "공통 평가 방침에 대한 권한이 없습니다."
      : e.code === "40001" ? "다른 담당자가 방침을 변경했습니다. 입력 내용을 확인한 뒤 최신 방침을 불러와 주세요."
      : e.code === "PGRST202" || e.code === "42883" ? "이 환경에는 공통 평가 방침 저장 기능이 아직 적용되지 않았습니다."
      : e.message && /[가-힣]/.test(e.message) ? e.message : "공통 평가 방침을 처리하지 못했습니다. 다시 시도해 주세요." };
  }
}
export async function readSchoolAssessmentPolicy(workspace: string, yearId: string, version?: number) {
  return run(async () => {
    const s = scope.parse({ workspace, yearId });
    const db = await authenticatedClient();
    const { data, error } = await db.rpc("read_school_assessment_policy", { target: s.workspace, year_id: s.yearId, ...(version === undefined ? {} : { revision: revision.parse(version) }) });
    if (error) throw error;
    return snapshotSchema.parse(data);
  });
}
export async function listSchoolAssessmentPolicyVersions(workspace: string, yearId: string) {
  return run(async () => {
    const s = scope.parse({ workspace, yearId });
    const db = await authenticatedClient();
    const { data, error } = await db.rpc("list_school_assessment_policy_versions", { target: s.workspace, year_id: s.yearId });
    if (error) throw error;
    return historySchema.parse(data);
  });
}
export async function saveSchoolAssessmentPolicy(workspace: string, yearId: string, expectedVersion: number, input: unknown) {
  return run(async () => {
    const s = scope.parse({ workspace, yearId });
    const payload = schoolAssessmentPolicySchema.parse(input);
    const db = await authenticatedClient();
    const { data, error } = await db.rpc("save_school_assessment_policy", { target: s.workspace, year_id: s.yearId, expected_version: revision.parse(expectedVersion), payload });
    if (error) throw error;
    revalidatePath("/app", "layout");
    return z.number().int().positive().parse(data);
  });
}
