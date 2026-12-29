"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  personalWorkspaceSaveSchema,
  type PersonalWorkspaceData,
  type UserWorkspaceFavoriteRecord,
} from "@/lib/personal-workspace";
import type { Json } from "@/lib/database.types";
import type { Result } from "@/lib/models";

function personalWorkspaceActionError(
  error: { code?: string; message: string },
  fallback: string,
): string {
  if (
    error.code === "42883" ||
    error.code === "PGRST202" ||
    error.code === "42P01" ||
    error.code === "PGRST205"
  ) {
    return "개인 업무 공간 동기화를 저장하려면 최신 데이터베이스 마이그레이션 적용이 필요합니다.";
  }
  if (error.code === "42501") {
    return /[가-힣]/.test(error.message)
      ? error.message
      : "이 작업을 수행할 권한이 없습니다.";
  }
  if (error.code === "23514") {
    return "외부 링크는 http:// 또는 https:// 주소만 등록할 수 있습니다.";
  }
  return /[가-힣]/.test(error.message) ? error.message : fallback;
}

export async function savePersonalWorkspaceSettings(
  input: unknown,
): Promise<Result<PersonalWorkspaceData>> {
  const parsed = personalWorkspaceSaveSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "개인 업무 공간 입력값을 확인해 주세요.",
    };
  }

  const { workspaceId, subjectLabel, departmentLabel, favorites } = parsed.data;
  const db = await createClient();
  const { data: authData, error: authError } = await db.auth.getUser();
  if (authError || !authData.user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const { data: member, error: memberError } = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (memberError || !member) {
    return { ok: false, error: "해당 학교에 접근 권한이 없습니다." };
  }

  const { data, error } = await db.rpc("save_personal_workspace_settings", {
    target: workspaceId,
    p_subject: subjectLabel,
    p_department: departmentLabel,
    p_favorites: favorites as unknown as Json,
  });

  if (error) {
    return {
      ok: false,
      error: personalWorkspaceActionError(
        error,
        "개인 업무 공간 설정을 저장하지 못했습니다.",
      ),
    };
  }

  const saved = (data ?? {}) as {
    subjectLabel?: string;
    departmentLabel?: string;
    favorites?: UserWorkspaceFavoriteRecord[];
  };

  revalidatePath(`/app/${workspaceId}/home`);
  return {
    ok: true,
    data: {
      subjectLabel: saved.subjectLabel ?? subjectLabel,
      departmentLabel: saved.departmentLabel ?? departmentLabel,
      favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
      supported: true,
    },
  };
}

export async function saveHomeWidgetLayouts(input: unknown): Promise<
  Result<{
    layouts: import("@/lib/home-widgets").HomeWidgetLayouts;
    persistedToAccount: boolean;
  }>
> {
  const { z } = await import("zod");
  const { uuid } = await import("@/lib/domain");
  const { homeWidgetLayoutsSchema } = await import("@/lib/home-widgets");

  const parsed = z
    .object({
      workspaceId: uuid,
      layouts: homeWidgetLayoutsSchema,
    })
    .safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "홈 화면 위젯 구성 형식을 확인해 주세요.",
    };
  }

  const { workspaceId, layouts } = parsed.data;
  const db = await createClient();
  const { data: authData, error: authError } = await db.auth.getUser();
  if (authError || !authData.user) {
    return { ok: false, error: "로그인이 필요합니다." };
  }

  const { data: member, error: memberError } = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", authData.user.id)
    .maybeSingle();
  if (memberError || !member) {
    return { ok: false, error: "해당 학교에 접근 권한이 없습니다." };
  }

  const { error } = await (db.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>)(
    "save_home_widget_layouts",
    {
      target: workspaceId,
      p_layouts: layouts as unknown as Json,
    },
  );

  if (error) {
    if (
      error.code === "42883" ||
      error.code === "PGRST202" ||
      error.code === "42703" ||
      error.code === "PGRST204"
    ) {
      return {
        ok: true,
        data: { layouts, persistedToAccount: false },
      };
    }
    return {
      ok: false,
      error: personalWorkspaceActionError(
        error,
        "홈 화면 위젯 구성을 저장하지 못했습니다.",
      ),
    };
  }

  revalidatePath(`/app/${workspaceId}/home`);
  return {
    ok: true,
    data: { layouts, persistedToAccount: true },
  };
}
