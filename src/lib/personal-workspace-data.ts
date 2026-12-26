import "server-only";
import { createClient } from "./supabase/server";
import {
  emptyPersonalWorkspaceData,
  personalAssignmentSchema,
  type PersonalWorkspaceData,
  type UserWorkspaceFavoriteRecord,
} from "./personal-workspace";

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

/** Load the active user's Home personal workspace preferences & favorites for a school.
 * Gracefully falls back with supported=false before the SQL migration is applied. */
export async function loadPersonalWorkspaceData(params: {
  db: ServerDb;
  workspaceId: string;
  userId: string;
}): Promise<PersonalWorkspaceData> {
  const { db, workspaceId, userId } = params;

  const [assignment, prefRes, favRes] = await Promise.all([
    db.rpc("current_personal_assignment", {target: workspaceId}),
    db
      .from("user_workspace_preferences")
      .select("workspace_id,user_id,subject_label,department_label")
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

  if (
    isMissingPersonalWorkspaceMigration(prefRes.error) ||
    isMissingPersonalWorkspaceMigration(favRes.error)
  ) {
    return emptyPersonalWorkspaceData(false);
  }

  if (prefRes.error || favRes.error) {
    return emptyPersonalWorkspaceData(false);
  }

  const profile = personalAssignmentSchema.safeParse(assignment.data);
  return {
    assignment: profile.success ? profile.data : undefined,
    subjectLabel: prefRes.data?.subject_label ?? "",
    departmentLabel: prefRes.data?.department_label ?? "",
    favorites: (favRes.data ?? []) as UserWorkspaceFavoriteRecord[],
    supported: true,
  };
}
