import "server-only";
import { createClient } from "./supabase/server";
import {
  buildDefaultSchoolMenuConfig,
  type SchoolMenuConfig,
  type SchoolMenuGroupRecord,
  type SchoolMenuItemRecord,
  type UserMenuLinkRecord,
} from "./school-menu";
import type { Row } from "./models";

type ServerDb = Awaited<ReturnType<typeof createClient>>;

function isMissingMigrationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42883" ||
    error.code === "PGRST202" ||
    /school_menu_groups|school_menu_items|user_menu_links/i.test(error.message ?? "")
  );
}

/** Load per-school menu structure + current user's personal links for the active workspace.
 * Gracefully falls back to canonical defaults + legacy public.school_links when the SQL migration
 * has not been applied to the remote database yet. */
export async function loadSchoolMenuConfig(params: {
  db: ServerDb;
  workspaceId: string;
  userId: string;
  hiddenMenus: unknown;
  legacyLinks?: readonly Row<"school_links">[];
}): Promise<SchoolMenuConfig> {
  const { db, workspaceId, userId, hiddenMenus, legacyLinks } = params;

  const [groupsRes, itemsRes, personalRes] = await Promise.all([
    db
      .from("school_menu_groups")
      .select("id,workspace_id,slug,name,sort_order")
      .eq("workspace_id", workspaceId)
      .order("sort_order")
      .order("id"),
    db
      .from("school_menu_items")
      .select("id,workspace_id,group_id,item_type,feature_id,label,url,sort_order,legacy_school_link_id")
      .eq("workspace_id", workspaceId)
      .order("sort_order")
      .order("id"),
    db
      .from("user_menu_links")
      .select("id,workspace_id,owner_user_id,group_id,label,url,sort_order")
      .eq("workspace_id", workspaceId)
      .eq("owner_user_id", userId)
      .order("sort_order")
      .order("id"),
  ]);

  if (
    isMissingMigrationError(groupsRes.error) ||
    isMissingMigrationError(itemsRes.error)
  ) {
    // Pre-migration fallback: read legacy public.school_links if not already loaded.
    let fallbackLinks = legacyLinks;
    if (!fallbackLinks) {
      const legacy = await db
        .from("school_links")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("position")
        .order("id");
      fallbackLinks = legacy.data ?? [];
    }
    return buildDefaultSchoolMenuConfig({
      workspaceId,
      hiddenMenus,
      legacyLinks: fallbackLinks,
      menuConfigSupported: false,
      personalLinksSupported: false,
      personalLinks: [],
    });
  }

  const personalSupported = !isMissingMigrationError(personalRes.error);
  const personalLinks = (personalSupported && !personalRes.error
    ? (personalRes.data ?? [])
    : []) as UserMenuLinkRecord[];

  const groups = (!groupsRes.error ? (groupsRes.data ?? []) : []) as SchoolMenuGroupRecord[];
  const items = (!itemsRes.error ? (itemsRes.data ?? []) : []) as SchoolMenuItemRecord[];

  if (groups.length === 0) {
    let fallbackLinks = legacyLinks;
    if (!fallbackLinks) {
      const legacy = await db
        .from("school_links")
        .select("*")
        .eq("workspace_id", workspaceId)
        .order("position")
        .order("id");
      fallbackLinks = legacy.data ?? [];
    }
    return buildDefaultSchoolMenuConfig({
      workspaceId,
      hiddenMenus,
      legacyLinks: fallbackLinks,
      menuConfigSupported: !groupsRes.error && !itemsRes.error,
      personalLinksSupported: personalSupported && !personalRes.error,
      personalLinks,
    });
  }

  return {
    groups,
    items,
    personalLinks,
    menuConfigSupported: true,
    personalLinksSupported: personalSupported && !personalRes.error,
  };
}
