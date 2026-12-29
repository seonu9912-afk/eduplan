"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  taskCommandSchema,
  taskListDeleteSchema,
  taskListReorderSchema,
  taskListSaveSchema,
  taskSaveSchema,
} from "@/lib/school-tasks";
import type { Result } from "@/lib/models";

function refreshTasks(workspace: string) {
  for (const section of ["home", "tasks", "plans", "calendar", "notifications"]) {
    revalidatePath(`/app/${workspace}/${section}`);
  }
}

function taskError(error: { code?: string; message: string }) {
  if (error.code === "23505") return "이 공개 업무계획은 이미 배포되었거나 같은 할 일이 저장되었습니다.";
  if (error.code === "23514") return "제목, 마감일, 자료 링크 등 입력값을 확인해 주세요.";
  if (error.code === "42883" || error.code === "PGRST202" || error.code === "42P01" || error.code === "PGRST205") {
    return "사용자 지정 목록 기능을 사용하려면 최신 데이터베이스 마이그레이션 적용이 필요합니다.";
  }
  return /[가-힣]/.test(error.message)
    ? error.message
    : "할 일을 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

export async function saveSchoolTask(input: unknown): Promise<Result<string>> {
  const parsed = taskSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요." };
  const { workspace, year, id, version, ...fields } = parsed.data;
  const db = await createClient();
  // The RPC checks the verified account and scoped teacher membership at the database.
  const { data, error } = await db.rpc("save_school_task", {
    target: workspace,
    year_id: year,
    task: id,
    expected_version: version,
    input: fields,
  });
  if (error) return { ok: false, error: taskError(error) };
  refreshTasks(workspace);
  return { ok: true, data };
}

export async function changeSchoolTask(input: unknown): Promise<Result> {
  const parsed = taskCommandSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "변경 내용을 확인해 주세요." };
  const { workspace, id, version, command, ...fields } = parsed.data;
  const db = await createClient();
  const { error } = await db.rpc("change_school_task", {
    target: workspace,
    task: id,
    expected_version: version,
    command,
    input: fields,
  });
  if (error) return { ok: false, error: taskError(error) };
  refreshTasks(workspace);
  return { ok: true, data: undefined };
}

export async function saveSchoolTaskList(input: unknown): Promise<Result<string>> {
  const parsed = taskListSaveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "목록 정보를 확인해 주세요." };
  const { workspace, id, name, icon } = parsed.data;
  const db = await createClient();
  const { data, error } = await db.rpc("save_school_task_list", {
    target: workspace,
    list_id: id,
    input: { name, icon },
  });
  if (error) return { ok: false, error: taskError(error) };
  refreshTasks(workspace);
  return { ok: true, data };
}

export async function deleteSchoolTaskList(input: unknown): Promise<Result> {
  const parsed = taskListDeleteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "목록 정보를 확인해 주세요." };
  const { workspace, id } = parsed.data;
  const db = await createClient();
  const { error } = await db.rpc("delete_school_task_list", {
    target: workspace,
    list_id: id,
  });
  if (error) return { ok: false, error: taskError(error) };
  refreshTasks(workspace);
  return { ok: true, data: undefined };
}

export async function reorderSchoolTaskLists(input: unknown): Promise<Result> {
  const parsed = taskListReorderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "목록 순서를 확인해 주세요." };
  const { workspace, orderedIds } = parsed.data;
  const db = await createClient();
  const { error } = await db.rpc("reorder_school_task_lists", {
    target: workspace,
    ordered_ids: orderedIds,
  });
  if (error) return { ok: false, error: taskError(error) };
  refreshTasks(workspace);
  return { ok: true, data: undefined };
}

const uuidCheck = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function setPersonalTaskFlag(workspace: string, id: string, urgent: boolean): Promise<Result> {
  if (![workspace, id].every(value => typeof value === "string" && uuidCheck.test(value))
    || typeof urgent !== "boolean") return { ok: false, error: "할 일 정보를 확인해 주세요." };
  const db = await createClient();
  const row = { workspace_id: workspace, task_id: id };
  const table = db.from("school_task_flags");
  const { error } = urgent ? await table.insert(row) : await table.delete().match(row);
  if (error && error.code !== "23505") return { ok: false, error: "긴급 표시를 저장하지 못했습니다." };
  refreshTasks(workspace);
  return { ok: true, data: undefined };
}

export async function personalTaskGroups(workspace: string, change?: {
  id?: string; name: string; members: string[]; remove?: boolean;
}) {
  if (typeof workspace !== "string" || !uuidCheck.test(workspace)) return null;
  const db = await createClient();
  const groups = db.from("school_task_groups");
  if (change) {
    const id = change.id;
    const remove = Boolean(change.remove);
    if (id !== undefined && (typeof id !== "string" || !uuidCheck.test(id))) return null;
    if (remove && !id) return null;
    const name = typeof change.name === "string" ? change.name.trim() : "";
    if (!remove && (!name || name.length > 80)) return null;
    if (!remove && (!Array.isArray(change.members) || change.members.length > 200
      || change.members.some(member => typeof member !== "string" || !uuidCheck.test(member)))) return null;
    const fields = { name, members: Array.from(new Set(Array.isArray(change.members) ? change.members : [])) };
    const { error } = id
      ? await (remove ? groups.delete() : groups.update(fields))
        .eq("workspace_id", workspace).eq("id", id)
      : await groups.insert({ workspace_id: workspace, ...fields });
    if (error) return null;
  }
  const { data } = await groups.select("id,name,members").eq("workspace_id", workspace).order("name");
  return data;
}
