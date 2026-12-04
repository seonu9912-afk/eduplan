"use server";

import { z } from "zod";
import { caseRegistrySchema, registeredCasesSchema } from "@/lib/daily-operations-cases";
import { createClient } from "@/lib/supabase/server";
import { requirePlanPermission } from "@/lib/plan-permissions.server";
import { dailyDraftSchema, savedDailyDraftSchema, type SavedDailyDraft } from "@/lib/daily-operations-drafts";
import type { Json } from "@/lib/database.types";
import type { Result } from "@/lib/models";

const scopeSchema = z.object({ workspaceId: z.uuid(), yearId: z.uuid() });
const inputSchema = scopeSchema.extend({ id: z.uuid(), version: z.number().int().min(0), payload: dailyDraftSchema });

export async function listDailyOperationDrafts(input: unknown): Promise<Result<SavedDailyDraft[]>> {
  try {
    const { workspaceId, yearId } = scopeSchema.parse(input);
    const db = await createClient();
    await requirePlanPermission(db, workspaceId, "timetable");
    const result = await db.rpc("list_daily_operation_drafts", { target: workspaceId, year_id: yearId });
    if (result.error) throw result.error;
    const rows = z.array(z.unknown()).parse(result.data);
    return { ok: true, data: rows.flatMap(row => {
      const decoded = savedDailyDraftSchema.safeParse(row);
      return decoded.success ? [decoded.data] : [];
    }) };
  } catch { return { ok: false, error: "저장한 조정안을 읽지 못했어요. 학교 권한이나 연결 상태를 확인하세요." }; }
}

export async function saveDailyOperationDraft(input: unknown): Promise<Result<SavedDailyDraft>> {
  try {
    const { workspaceId, yearId, id, version, payload } = inputSchema.parse(input);
    const db = await createClient();
    await requirePlanPermission(db, workspaceId, "timetable");
    const result = await db.rpc("save_daily_operation_draft", {
      target: workspaceId, year_id: yearId, draft_id: id, expected_version: version,
      next_payload: JSON.parse(JSON.stringify(payload)) as Json,
    });
    if (result.error?.code === "40001") return { ok: false, error: "다른 곳에서 저장했어요. 기존 변경을 덮어쓰지 않았습니다. 목록을 다시 불러오세요." };
    if (result.error) throw result.error;
    return { ok: true, data: savedDailyDraftSchema.parse(result.data) };
  } catch { return { ok: false, error: "조정안을 저장하지 못했어요. 학교 권한, 연결 상태 및 저장 한도를 확인하세요." }; }
}

export async function dailyCaseRegistry(input: unknown): Promise<Result<z.infer<typeof caseRegistrySchema>>> {
  try {
    const {workspaceId, yearId, change} = scopeSchema.extend({change:z.object({
      version:z.number().int().nonnegative(), cases:registeredCasesSchema,
    }).optional()}).parse(input);
    const db = await createClient();
    await requirePlanPermission(db,workspaceId,"timetable");
    const result = await db.rpc("daily_case_registry", {target:workspaceId, year_id:yearId,
      ...(change && {expected_version:change.version,next_cases:change.cases as Json})});
    if (result.error?.code === "40001") return {ok:false,error:"다른 담당자가 조정 업무를 변경했어요. 목록을 다시 불러오세요."};
    if (result.error) throw result.error;
    return {ok:true,data:caseRegistrySchema.parse(result.data)};
  } catch { return {ok:false,error:"조정 업무를 읽거나 저장할 수 없어요. 학교·학년도와 편집 권한을 확인하세요."}; }
}
