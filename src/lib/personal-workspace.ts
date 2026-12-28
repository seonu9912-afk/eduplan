import { z } from "zod";
import { externalUrl } from "./external-links";
import { uuid } from "./domain";
import {
  SCHOOL_MENU_FEATURES,
  SCHOOL_MENU_FEATURE_MAP,
  canAccessMenuFeature,
  menuFeatureHref,
  type MenuFeatureDefinition,
  type SchoolMenuFeatureId,
} from "./school-menu";
import type { Context } from "./models";
import type { HomeWidgetLayouts } from "./home-widgets";

export const PERSONAL_WORKSPACE_MAX_FAVORITES = 6;

export type UserWorkspacePreferencesRecord = {
  workspace_id: string;
  user_id: string;
  subject_label: string;
  department_label: string;
  home_layouts?: HomeWidgetLayouts;
  updated_at?: string;
};

export type UserWorkspaceFavoriteRecord = {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  item_type: "feature" | "external_link";
  feature_id: string | null;
  label: string;
  url: string | null;
  sort_order: number;
};

export const personalAssignmentSchema = z.object({
  subjects: z.string(),
  departments: z.string(),
  homerooms: z.string(),
  roles: z.string(),
  duties: z.string(),
});

export type PersonalWorkspaceData = {
  assignment?: z.infer<typeof personalAssignmentSchema>;
  subjectLabel: string;
  departmentLabel: string;
  favorites: UserWorkspaceFavoriteRecord[];
  homeLayouts?: HomeWidgetLayouts;
  supported: boolean;
};

export type PersonalFavoriteDraft =
  | {
      clientId: string;
      itemType: "feature";
      featureId: SchoolMenuFeatureId;
      label: string;
    }
  | {
      clientId: string;
      itemType: "external_link";
      label: string;
      url: string;
    };

export type ResolvedPersonalFavorite = {
  id: string;
  itemType: "feature" | "external_link";
  featureId?: SchoolMenuFeatureId;
  label: string;
  href: string;
  external: boolean;
};

const favoriteFeatureIdSchema = z
  .string()
  .trim()
  .refine(
    (value): value is SchoolMenuFeatureId => SCHOOL_MENU_FEATURE_MAP.has(value),
    "올바른 에듀플랜 메뉴를 선택해 주세요.",
  );

export const personalFavoriteInputSchema = z.discriminatedUnion("itemType", [
  z.object({
    itemType: z.literal("feature"),
    featureId: favoriteFeatureIdSchema,
    label: z
      .string()
      .trim()
      .min(1, "표시 이름을 입력해 주세요.")
      .max(60, "표시 이름은 60자 이하로 입력해 주세요."),
  }),
  z.object({
    itemType: z.literal("external_link"),
    label: z
      .string()
      .trim()
      .min(1, "표시 이름을 입력해 주세요.")
      .max(60, "표시 이름은 60자 이하로 입력해 주세요."),
    url: externalUrl,
  }),
]);

export const personalWorkspaceSaveSchema = z.object({
  workspaceId: uuid,
  subjectLabel: z
    .string()
    .trim()
    .max(40, "담당 교과는 40자 이하로 입력해 주세요."),
  departmentLabel: z
    .string()
    .trim()
    .max(40, "소속 부서는 40자 이하로 입력해 주세요."),
  favorites: z
    .array(personalFavoriteInputSchema)
    .max(
      PERSONAL_WORKSPACE_MAX_FAVORITES,
      `즐겨찾기는 최대 ${PERSONAL_WORKSPACE_MAX_FAVORITES}개까지 등록할 수 있습니다.`,
    ),
});

export type PersonalWorkspaceSaveInput = z.infer<
  typeof personalWorkspaceSaveSchema
>;

export function emptyPersonalWorkspaceData(supported = false): PersonalWorkspaceData {
  return {
    subjectLabel: "",
    departmentLabel: "",
    favorites: [],
    supported,
  };
}

/** Format user name as '{name} 선생님' without doubling the honorific if already present. */
export function formatTeacherDisplayName(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return "선생님";
  return /선생님$/.test(trimmed) ? trimmed : `${trimmed} 선생님`;
}

/** Format optional subject + department as '국어 · 교무지원부'. Never invents defaults when empty. */
export function formatTeacherSubtitle(
  subjectLabel: string,
  departmentLabel: string,
): string {
  return [subjectLabel.trim(), departmentLabel.trim()]
    .filter(Boolean)
    .join(" · ");
}

/** Internal EduPlan menus the signed-in user is allowed to access and pin as favorites. */
export function listSelectableFavoriteFeatures(
  context: Pick<Context, "role" | "access">,
): MenuFeatureDefinition[] {
  return SCHOOL_MENU_FEATURES.filter((feature) =>
    canAccessMenuFeature(context, feature),
  );
}

/** Resolve up to 6 favorites into display-ready links, filtering out inaccessible features or unsafe URLs. */
export function resolvePersonalFavorites(
  context: Pick<Context, "workspace" | "year" | "role" | "access">,
  favorites: readonly UserWorkspaceFavoriteRecord[],
): ResolvedPersonalFavorite[] {
  const sorted = [...favorites].sort(
    (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
  );
  const year = context.year?.year ?? null;
  const resolved: ResolvedPersonalFavorite[] = [];

  for (const item of sorted) {
    if (resolved.length >= PERSONAL_WORKSPACE_MAX_FAVORITES) break;
    if (item.item_type === "feature" && item.feature_id) {
      const feature = SCHOOL_MENU_FEATURE_MAP.get(item.feature_id);
      if (!feature || !canAccessMenuFeature(context, feature)) continue;
      const label = item.label.trim() || feature.label;
      resolved.push({
        id: item.id,
        itemType: "feature",
        featureId: feature.id,
        label,
        href: menuFeatureHref(feature, context.workspace.id, year),
        external: false,
      });
    } else if (item.item_type === "external_link" && item.url) {
      const parsed = externalUrl.safeParse(item.url);
      if (!parsed.success) continue;
      const label = item.label.trim();
      if (!label) continue;
      resolved.push({
        id: item.id,
        itemType: "external_link",
        label,
        href: parsed.data,
        external: true,
      });
    }
  }

  return resolved;
}

export function favoritesToDrafts(
  favorites: readonly UserWorkspaceFavoriteRecord[],
): PersonalFavoriteDraft[] {
  const sorted = [...favorites].sort(
    (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
  );
  const drafts: PersonalFavoriteDraft[] = [];
  for (const item of sorted) {
    if (drafts.length >= PERSONAL_WORKSPACE_MAX_FAVORITES) break;
    if (
      item.item_type === "feature" &&
      item.feature_id &&
      SCHOOL_MENU_FEATURE_MAP.has(item.feature_id)
    ) {
      drafts.push({
        clientId: item.id,
        itemType: "feature",
        featureId: item.feature_id as SchoolMenuFeatureId,
        label: item.label.trim(),
      });
    } else if (item.item_type === "external_link" && item.url) {
      drafts.push({
        clientId: item.id,
        itemType: "external_link",
        label: item.label.trim(),
        url: item.url.trim(),
      });
    }
  }
  return drafts;
}

export function personalWorkspaceStorageKey(
  workspaceId: string,
  userId: string,
): string {
  return `eduplan.personal-workspace.v1:${workspaceId}:${userId}`;
}

export function serializeLocalPersonalWorkspace(
  workspaceId: string,
  userId: string,
  input: Pick<PersonalWorkspaceSaveInput, "subjectLabel" | "departmentLabel" | "favorites">,
): PersonalWorkspaceData {
  return {
    subjectLabel: input.subjectLabel.trim(),
    departmentLabel: input.departmentLabel.trim(),
    supported: false,
    favorites: input.favorites.slice(0, PERSONAL_WORKSPACE_MAX_FAVORITES).map((item, idx) =>
      item.itemType === "feature"
        ? {
            id: `local-fav-${idx}-${item.featureId}`,
            workspace_id: workspaceId,
            owner_user_id: userId,
            item_type: "feature",
            feature_id: item.featureId,
            label: item.label.trim(),
            url: null,
            sort_order: idx * 10,
          }
        : {
            id: `local-fav-${idx}-ext`,
            workspace_id: workspaceId,
            owner_user_id: userId,
            item_type: "external_link",
            feature_id: null,
            label: item.label.trim(),
            url: item.url.trim(),
            sort_order: idx * 10,
          },
    ),
  };
}
