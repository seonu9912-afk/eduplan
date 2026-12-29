"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/domain";
import {
  menuConfigSaveSchema,
  userMenuLinkDeleteSchema,
  userMenuLinkReorderSchema,
  userMenuLinkSaveSchema,
} from "@/lib/school-menu";
import type { Json } from "@/lib/database.types";
import type { Result } from "@/lib/models";

function refreshWorkspaceMenus(workspaceId: string) {
  revalidatePath(`/app/${workspaceId}`, "layout");
}

function menuActionError(error: { code?: string; message: string }, fallback: string) {
  if (
    error.code === "42883" ||
    error.code === "PGRST202" ||
    error.code === "42P01" ||
    error.code === "PGRST205"
  ) {
    return "학교 메뉴 및 개인 링크 기능을 저장하려면 최신 데이터베이스 마이그레이션 적용이 필요합니다.";
  }
  if (error.code === "42501") {
    return /[가-힣]/.test(error.message)
      ? error.message
      : "이 작업을 수행할 권한이 없습니다.";
  }
  if (error.code === "23514") {
    return "이름과 URL(http:// 또는 https://) 형식을 확인해 주세요.";
  }
  return /[가-힣]/.test(error.message) ? error.message : fallback;
}

async function requireMember(workspaceId: string, adminOnly = false) {
  const db = await createClient();
  const { data: authData, error: authError } = await db.auth.getUser();
  if (authError || !authData.user) {
    return { ok: false as const, error: "로그인이 필요합니다." };
  }
  const { data: member, error: memberError } = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (memberError || !member) {
    return { ok: false as const, error: "해당 학교에 접근 권한이 없습니다." };
  }
  if (adminOnly && member.role !== "admin") {
    return { ok: false as const, error: "학교 관리자만 학교 메뉴를 편집할 수 있습니다." };
  }
  return { ok: true as const, db, userId: authData.user.id };
}

export async function saveSchoolMenuConfig(input: unknown): Promise<Result> {
  const parsed = menuConfigSaveSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "학교 메뉴 구성을 확인해 주세요.",
    };
  }
  const { workspaceId, groups } = parsed.data;
  const auth = await requireMember(workspaceId, true);
  if (!auth.ok) return auth;

  const { error } = await auth.db.rpc("save_school_menu_config", {
    target: workspaceId,
    payload: groups as unknown as Json,
  });
  if (error) {
    return {
      ok: false,
      error: menuActionError(error, "학교 메뉴를 저장하지 못했습니다."),
    };
  }
  refreshWorkspaceMenus(workspaceId);
  return { ok: true, data: undefined };
}

export async function resetSchoolMenuConfig(workspaceIdInput: unknown): Promise<Result> {
  const parsed = uuid.safeParse(workspaceIdInput);
  if (!parsed.success) {
    return { ok: false, error: "학교 정보를 확인해 주세요." };
  }
  const workspaceId = parsed.data;
  const auth = await requireMember(workspaceId, true);
  if (!auth.ok) return auth;

  const { error } = await auth.db.rpc("reset_school_menu_config", {
    target: workspaceId,
  });
  if (error) {
    return {
      ok: false,
      error: menuActionError(error, "학교 메뉴를 기본값으로 복원하지 못했습니다."),
    };
  }
  refreshWorkspaceMenus(workspaceId);
  return { ok: true, data: undefined };
}

export async function saveUserMenuLink(input: unknown): Promise<Result<string>> {
  const parsed = userMenuLinkSaveSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "개인 링크 입력값을 확인해 주세요.",
    };
  }
  const { workspaceId, id, groupId, label, url } = parsed.data;
  const auth = await requireMember(workspaceId, false);
  if (!auth.ok) return auth;

  const { data, error } = await auth.db.rpc("save_user_menu_link", {
    target: workspaceId,
    link_id: id ?? null,
    p_group_id: groupId,
    p_label: label,
    p_url: url,
  });
  if (error) {
    return {
      ok: false,
      error: menuActionError(error, "개인 링크를 저장하지 못했습니다."),
    };
  }
  refreshWorkspaceMenus(workspaceId);
  return { ok: true, data };
}

export async function deleteUserMenuLink(input: unknown): Promise<Result> {
  const parsed = userMenuLinkDeleteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "삭제할 링크 정보를 확인해 주세요." };
  }
  const { workspaceId, id } = parsed.data;
  const auth = await requireMember(workspaceId, false);
  if (!auth.ok) return auth;

  const { error } = await auth.db.rpc("delete_user_menu_link", {
    target: workspaceId,
    link_id: id,
  });
  if (error) {
    return {
      ok: false,
      error: menuActionError(error, "개인 링크를 삭제하지 못했습니다."),
    };
  }
  refreshWorkspaceMenus(workspaceId);
  return { ok: true, data: undefined };
}

export async function reorderUserMenuLinks(input: unknown): Promise<Result> {
  const parsed = userMenuLinkReorderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "링크 순서 정보를 확인해 주세요." };
  }
  const { workspaceId, groupId, orderedIds } = parsed.data;
  const auth = await requireMember(workspaceId, false);
  if (!auth.ok) return auth;

  const { error } = await auth.db.rpc("reorder_user_menu_links", {
    target: workspaceId,
    p_group_id: groupId,
    ordered_ids: orderedIds,
  });
  if (error) {
    return {
      ok: false,
      error: menuActionError(error, "개인 링크 순서를 변경하지 못했습니다."),
    };
  }
  refreshWorkspaceMenus(workspaceId);
  return { ok: true, data: undefined };
}
