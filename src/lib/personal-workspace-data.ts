import "server-only";
import { createClient } from "./supabase/server";
import {
  emptyPersonalWorkspaceData,
  personalAssignmentSchema,
  type PersonalWorkspaceData,
  type UserWorkspaceFavoriteRecord,
} from "./personal-workspace";
import { parseHomeWidgetLayouts } from "./home-widgets";

type ServerDb = Awaited<ReturnType<typeof createClient>>;

function isMissingPersonalWorkspaceMigration(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42883" ||
    error.code === "PGRST202" ||
    /user_workspace_preferences|user_workspace_favorites/i.test(
      error.message ?? "",
    )
  );
}

/** Load the active user's Home personal workspace preferences, favorites & widget layouts for a school.
 * Gracefully falls back with supported=false before the SQL migration is applied. */
export async function loadPersonalWorkspaceData(params: {
  db: ServerDb;
  workspaceId: string;
  userId: string;
}): Promise<PersonalWorkspaceData> {
  const { db, workspaceId, userId } = params;

  const [assignment, prefRes, favRes] = await Promise.all([
    db.rpc("current_personal_assignment", { target: workspaceId }),
    db
      .from("user_workspace_preferences")
      // One scoped preferences row on both schemas. Naming the optional
      // home_layouts column forces a failed request and retry on older schools.
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle(),
    db
      .from("user_workspace_favorites")
      .select("id,workspace_id,owner_user_id,item_type,feature_id,label,url,sort_order")
      .eq("workspace_id", workspaceId)
      .eq("owner_user_id", userId)
      .order("sort_order")
      .order("id"),
  ]);

  const { data: prefData, error: prefError } = prefRes;

  if (
    isMissingPersonalWorkspaceMigration(prefError) ||
    isMissingPersonalWorkspaceMigration(favRes.error)
  ) {
    return emptyPersonalWorkspaceData(false);
  }

  if (prefError || favRes.error) {
    return emptyPersonalWorkspaceData(false);
  }

  const profile = personalAssignmentSchema.safeParse(assignment.data);
  return {
    assignment: profile.success ? profile.data : undefined,
    subjectLabel: prefData?.subject_label ?? "",
    departmentLabel: prefData?.department_label ?? "",
    favorites: (favRes.data ?? []) as UserWorkspaceFavoriteRecord[],
    homeLayouts: parseHomeWidgetLayouts(prefData?.home_layouts),
    supported: true,
  };
}
