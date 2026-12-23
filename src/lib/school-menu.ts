import { z } from "zod";
import { externalUrl } from "./external-links";
import { canPlan, type PlanningDomain } from "./planning-completion";
import { schoolMenuVisible } from "./school-menu-visibility";
import type { Context, Row } from "./models";

export type SchoolMenuFeatureId =
  | "calendar"
  | "plans"
  | "calendar-manage"
  | "teachers"
  | "curriculum"
  | "timetable"
  | "curriculum-manage"
  | "timetable-manage"
  | "lesson-operations"
  | "teaching"
  | "teaching-manage"
  | "tasks"
  | "settings";

export type DefaultMenuGroupSlug =
  | "academic-affairs"
  | "curriculum"
  | "teaching-assessment"
  | "school-work";

export interface MenuFeatureDefinition {
  id: SchoolMenuFeatureId;
  label: string;
  section: string;
  manage?: boolean;
  /** Existing planning domain gate for assigned management features. */
  domain?: PlanningDomain;
  /** Admin-only feature (e.g. school settings). */
  adminOnly?: boolean;
  /** Displayed with the right-aligned '담당' badge and permission-gated. */
  isAssigned: boolean;
  /** Cannot be deleted or hidden from the school's menu structure. */
  protected?: boolean;
  /** Desktop-only notice policy on compact screens. */
  desktopOnly?: boolean;
  /** Legacy hidden_menus key used ONLY when synthesizing pre-migration defaults. */
  legacyVisibilityKey?: string;
  defaultGroupSlug: DefaultMenuGroupSlug;
  defaultOrder: number;
  description: string;
}

/** Single canonical registry of real EduPlan internal features.
 * Adding a new feature here automatically exposes it in Menu Management's
 * unplaced-features panel without resetting any school's saved menu. */
export const SCHOOL_MENU_FEATURES: readonly MenuFeatureDefinition[] = [
  {
    id: "calendar",
    label: "학사일정",
    section: "calendar",
    isAssigned: false,
    legacyVisibilityKey: "calendar",
    defaultGroupSlug: "academic-affairs",
    defaultOrder: 0,
    description: "학교 공개 학사일정 조회",
  },
  {
    id: "plans",
    label: "업무계획",
    section: "plans",
    isAssigned: false,
    legacyVisibilityKey: "plans",
    defaultGroupSlug: "academic-affairs",
    defaultOrder: 10,
    description: "월중·주간 업무계획 조회 및 협업",
  },
  {
    id: "calendar-manage",
    label: "학사일정 편성",
    section: "calendar",
    manage: true,
    domain: "calendar",
    isAssigned: true,
    desktopOnly: true,
    legacyVisibilityKey: "calendar",
    defaultGroupSlug: "academic-affairs",
    defaultOrder: 20,
    description: "학사일정·행사 편성 및 승인",
  },
  {
    id: "teachers",
    label: "교직원 관리",
    section: "teachers",
    domain: "staffing",
    isAssigned: true,
    desktopOnly: true,
    defaultGroupSlug: "academic-affairs",
    defaultOrder: 30,
    description: "교원 명부·계정·권한 및 수급 관리",
  },
  {
    id: "curriculum",
    label: "교육과정",
    section: "curriculum",
    isAssigned: false,
    legacyVisibilityKey: "curriculum",
    defaultGroupSlug: "curriculum",
    defaultOrder: 0,
    description: "학교 공개 교육과정표 조회",
  },
  {
    id: "timetable",
    label: "시간표",
    section: "timetable",
    isAssigned: false,
    legacyVisibilityKey: "timetable",
    defaultGroupSlug: "curriculum",
    defaultOrder: 10,
    description: "확정 시간표 조회",
  },
  {
    id: "curriculum-manage",
    label: "교육과정 편성",
    section: "curriculum",
    manage: true,
    domain: "curriculum",
    isAssigned: true,
    desktopOnly: true,
    legacyVisibilityKey: "curriculum",
    defaultGroupSlug: "curriculum",
    defaultOrder: 20,
    description: "과목·시수 편성 및 교육과정 설계",
  },
  {
    id: "timetable-manage",
    label: "시간표 편성",
    section: "timetable",
    manage: true,
    domain: "timetable",
    isAssigned: true,
    desktopOnly: true,
    legacyVisibilityKey: "timetable",
    defaultGroupSlug: "curriculum",
    defaultOrder: 30,
    description: "기초 설정·자동/수동 시간표 편성",
  },
  {
    id: "lesson-operations",
    label: "수업 운영",
    section: "lesson-operations",
    manage: true,
    domain: "timetable",
    isAssigned: true,
    desktopOnly: true,
    legacyVisibilityKey: "lesson-operations",
    defaultGroupSlug: "curriculum",
    defaultOrder: 40,
    description: "일일 수업 변경·보결·시수 기록",
  },
  {
    id: "teaching",
    label: "수업·평가",
    section: "teaching",
    isAssigned: false,
    legacyVisibilityKey: "teaching",
    defaultGroupSlug: "teaching-assessment",
    defaultOrder: 0,
    description: "교수학습·평가계획 조회 및 작성",
  },
  {
    id: "teaching-manage",
    label: "수업·평가 관리",
    section: "teaching",
    manage: true,
    domain: "assessment",
    isAssigned: true,
    desktopOnly: true,
    legacyVisibilityKey: "teaching",
    defaultGroupSlug: "teaching-assessment",
    defaultOrder: 10,
    description: "교수학습·평가계획 취합 및 관리",
  },
  {
    id: "tasks",
    label: "나의 할 일",
    section: "tasks",
    isAssigned: false,
    legacyVisibilityKey: "tasks",
    defaultGroupSlug: "school-work",
    defaultOrder: 0,
    description: "학교 배포 업무 및 개인 할 일 관리",
  },
  {
    id: "settings",
    label: "학교 설정",
    section: "settings",
    adminOnly: true,
    isAssigned: true,
    protected: true,
    desktopOnly: true,
    defaultGroupSlug: "school-work",
    defaultOrder: 10,
    description: "학교 정보·운영·메뉴·시스템 설정",
  },
] as const;

export const SCHOOL_MENU_FEATURE_MAP = new Map<string, MenuFeatureDefinition>(
  SCHOOL_MENU_FEATURES.map((feature) => [feature.id, feature]),
);

export const DEFAULT_SCHOOL_MENU_GROUPS: readonly {
  slug: DefaultMenuGroupSlug;
  name: string;
  sort_order: number;
}[] = [
  { slug: "academic-affairs", name: "교무·학사", sort_order: 0 },
  { slug: "curriculum", name: "교육과정", sort_order: 10 },
  { slug: "teaching-assessment", name: "수업·평가", sort_order: 20 },
  { slug: "school-work", name: "학교 업무", sort_order: 30 },
];

export type SchoolMenuGroupRecord = {
  id: string;
  workspace_id: string;
  slug: string | null;
  name: string;
  sort_order: number;
};

export type SchoolMenuItemRecord = {
  id: string;
  workspace_id: string;
  group_id: string;
  item_type: "feature" | "external_link";
  feature_id: string | null;
  label: string | null;
  url: string | null;
  sort_order: number;
  legacy_school_link_id: string | null;
};

export type UserMenuLinkRecord = {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  group_id: string | null;
  label: string;
  url: string;
  sort_order: number;
};

export interface SchoolMenuConfig {
  groups: SchoolMenuGroupRecord[];
  items: SchoolMenuItemRecord[];
  personalLinks: UserMenuLinkRecord[];
  /** True once DB migration tables are available for writes. */
  menuConfigSupported: boolean;
  personalLinksSupported: boolean;
}

export interface MenuDraftItem {
  clientId: string;
  id?: string;
  item_type: "feature" | "external_link";
  feature_id?: SchoolMenuFeatureId;
  label?: string;
  url?: string;
}

export interface MenuDraftGroup {
  clientId: string;
  id?: string;
  slug?: string | null;
  name: string;
  items: MenuDraftItem[];
}

export interface ResolvedMenuItem {
  id: string;
  itemType: "feature" | "external_link";
  featureId?: SchoolMenuFeatureId;
  label: string;
  href: string;
  isAssigned: boolean;
  desktopOnly: boolean;
  active: boolean;
}

export interface ResolvedMenuGroup {
  id: string;
  slug: string | null;
  name: string;
  items: ResolvedMenuItem[];
  personalLinks: UserMenuLinkRecord[];
  active: boolean;
}

const featureIdValues = SCHOOL_MENU_FEATURES.map((f) => f.id) as [
  SchoolMenuFeatureId,
  ...SchoolMenuFeatureId[],
];

export const menuConfigSaveSchema = z.object({
  workspaceId: z.uuid(),
  groups: z
    .array(
      z.object({
        id: z.uuid().optional(),
        slug: z.string().trim().max(48).nullable().optional(),
        name: z
          .string()
          .trim()
          .min(1, "상위 메뉴 이름을 입력해 주세요.")
          .max(40, "상위 메뉴 이름은 40자 이내로 입력해 주세요."),
        items: z
          .array(
            z.discriminatedUnion("item_type", [
              z.object({
                id: z.uuid().optional(),
                item_type: z.literal("feature"),
                feature_id: z.enum(featureIdValues),
              }),
              z.object({
                id: z.uuid().optional(),
                item_type: z.literal("external_link"),
                label: z
                  .string()
                  .trim()
                  .min(1, "외부 링크 이름을 입력해 주세요.")
                  .max(80, "외부 링크 이름은 80자 이내로 입력해 주세요."),
                url: externalUrl,
              }),
            ]),
          )
          .max(80, "상위 메뉴당 하위 항목은 최대 80개까지 배치할 수 있습니다."),
      }),
    )
    .min(1, "최소 1개 이상의 상위 메뉴가 필요합니다.")
    .max(30, "상위 메뉴는 최대 30개까지 만들 수 있습니다."),
}).superRefine((val, ctx) => {
  const seen = new Set<string>();
  let hasSettings = false;
  for (const group of val.groups) {
    for (const item of group.items) {
      if (item.item_type === "feature") {
        if (seen.has(item.feature_id)) {
          ctx.addIssue({
            code: "custom",
            message: "같은 내부 기능을 중복 배치할 수 없습니다.",
          });
        }
        seen.add(item.feature_id);
        if (item.feature_id === "settings") hasSettings = true;
      }
    }
  }
  if (!hasSettings) {
    ctx.addIssue({
      code: "custom",
      message: "학교 설정 메뉴는 삭제하거나 숨길 수 없습니다.",
    });
  }
});

export const userMenuLinkSaveSchema = z.object({
  workspaceId: z.uuid(),
  id: z.uuid().optional(),
  groupId: z.uuid().nullable(),
  label: z
    .string()
    .trim()
    .min(1, "링크 이름을 입력해 주세요.")
    .max(80, "링크 이름은 80자 이내로 입력해 주세요."),
  url: externalUrl,
});

export const userMenuLinkDeleteSchema = z.object({
  workspaceId: z.uuid(),
  id: z.uuid(),
});

export const userMenuLinkReorderSchema = z.object({
  workspaceId: z.uuid(),
  groupId: z.uuid().nullable(),
  orderedIds: z.array(z.uuid()).min(1).max(200),
});

export function canAccessMenuFeature(
  context: Pick<Context, "role" | "access">,
  feature: MenuFeatureDefinition,
): boolean {
  const isAdmin = context.role === "admin";
  if (feature.adminOnly) return isAdmin;
  if (feature.domain) return isAdmin || canPlan(context as Context, feature.domain);
  return true;
}

export function menuFeatureHref(
  feature: MenuFeatureDefinition,
  workspaceId: string,
  year?: number | null,
): string {
  const base = `/app/${workspaceId}/${feature.section}`;
  const suffix = year ? `?year=${year}` : "";
  if (feature.manage) {
    return `${base}${suffix}${suffix ? "&" : "?"}view=manage`;
  }
  return `${base}${suffix}`;
}

export function isMenuFeatureActive(
  feature: MenuFeatureDefinition,
  state: {
    section: string;
    management: boolean;
    teachingManage: boolean;
    hasAccess: boolean;
  },
): boolean {
  if (!state.hasAccess) return false;
  if (feature.section !== state.section) return false;
  if (feature.id === "teachers" || feature.id === "settings") {
    return true;
  }
  if (feature.id === "teaching-manage") {
    return state.teachingManage;
  }
  if (feature.id === "teaching") {
    return !state.teachingManage;
  }
  if (feature.id === "lesson-operations") {
    return true;
  }
  if (feature.manage) {
    return state.management;
  }
  return !state.management;
}

/** Deterministic fallback config when DB menu tables aren't migrated yet or a preview fixture lacks menuConfig. */
export function buildDefaultSchoolMenuConfig(params: {
  workspaceId: string;
  hiddenMenus?: unknown;
  legacyLinks?: readonly Row<"school_links">[];
  menuConfigSupported?: boolean;
  personalLinksSupported?: boolean;
  personalLinks?: UserMenuLinkRecord[];
}): SchoolMenuConfig {
  const {
    workspaceId,
    hiddenMenus,
    legacyLinks = [],
    menuConfigSupported = false,
    personalLinksSupported = false,
    personalLinks = [],
  } = params;
  const groups: SchoolMenuGroupRecord[] = DEFAULT_SCHOOL_MENU_GROUPS.map((g) => ({
    id: `default-group:${g.slug}`,
    workspace_id: workspaceId,
    slug: g.slug,
    name: g.name,
    sort_order: g.sort_order,
  }));
  const groupIdBySlug = new Map(groups.map((g) => [g.slug!, g.id]));
  const items: SchoolMenuItemRecord[] = [];
  for (const feature of SCHOOL_MENU_FEATURES) {
    if (
      !feature.protected &&
      feature.legacyVisibilityKey &&
      !schoolMenuVisible(hiddenMenus, feature.legacyVisibilityKey)
    ) {
      continue;
    }
    const groupId = groupIdBySlug.get(feature.defaultGroupSlug);
    if (!groupId) continue;
    items.push({
      id: `default-item:${feature.id}`,
      workspace_id: workspaceId,
      group_id: groupId,
      item_type: "feature",
      feature_id: feature.id,
      label: null,
      url: null,
      sort_order: feature.defaultOrder,
      legacy_school_link_id: null,
    });
  }

  const workGroupId = groupIdBySlug.get("school-work")!;
  let linkOrder = 100;
  for (const link of [...legacyLinks].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))) {
    const parsed = externalUrl.safeParse(link.url);
    if (!parsed.success) continue;
    items.push({
      id: `legacy-link:${link.id}`,
      workspace_id: workspaceId,
      group_id: workGroupId,
      item_type: "external_link",
      feature_id: null,
      label: link.name.trim().slice(0, 80),
      url: parsed.data,
      sort_order: linkOrder,
      legacy_school_link_id: link.id,
    });
    linkOrder += 10;
  }

  return {
    groups,
    items,
    personalLinks,
    menuConfigSupported,
    personalLinksSupported,
  };
}

/** Combine school menu configuration + feature registry + user permissions + active route
 * into a single unified tree consumed by both PC header dropdowns and Mobile full-menu sheet. */
export function resolveSchoolNavigation(params: {
  context: Context;
  section: string;
  management: boolean;
  teachingManage: boolean;
}): {
  groups: ResolvedMenuGroup[];
  unplacedPersonalLinks: UserMenuLinkRecord[];
  config: SchoolMenuConfig;
} {
  const { context, section, management, teachingManage } = params;
  const config =
    context.schoolMenu && context.schoolMenu.groups.length > 0
      ? context.schoolMenu
      : buildDefaultSchoolMenuConfig({
          workspaceId: context.workspace.id,
          hiddenMenus: context.workspace.hidden_menus,
          legacyLinks: context.schoolLinks ?? [],
          menuConfigSupported: context.schoolMenu?.menuConfigSupported ?? false,
          personalLinksSupported: context.schoolMenu?.personalLinksSupported ?? false,
          personalLinks: context.schoolMenu?.personalLinks ?? [],
        });

  const sortedGroups = [...config.groups].sort(
    (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
  );
  const groupIds = new Set(sortedGroups.map((g) => g.id));

  const itemsByGroup = new Map<string, SchoolMenuItemRecord[]>();
  for (const item of config.items) {
    const list = itemsByGroup.get(item.group_id) ?? [];
    list.push(item);
    itemsByGroup.set(item.group_id, list);
  }
  for (const list of itemsByGroup.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
  }

  const personalByGroup = new Map<string | null, UserMenuLinkRecord[]>();
  for (const link of config.personalLinks) {
    if (!externalUrl.safeParse(link.url).success) continue;
    const key = link.group_id && groupIds.has(link.group_id) ? link.group_id : null;
    const list = personalByGroup.get(key) ?? [];
    list.push(link);
    personalByGroup.set(key, list);
  }
  for (const list of personalByGroup.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
  }

  const year = context.year?.year ?? null;
  const groups: ResolvedMenuGroup[] = sortedGroups.map((group) => {
    const rawItems = itemsByGroup.get(group.id) ?? [];
    const resolvedItems: ResolvedMenuItem[] = [];
    for (const item of rawItems) {
      if (item.item_type === "feature" && item.feature_id) {
        const def = SCHOOL_MENU_FEATURE_MAP.get(item.feature_id);
        if (!def) continue;
        const hasAccess = canAccessMenuFeature(context, def);
        if (!hasAccess) continue;
        resolvedItems.push({
          id: item.id,
          itemType: "feature",
          featureId: def.id,
          label: def.label,
          href: menuFeatureHref(def, context.workspace.id, year),
          isAssigned: def.isAssigned,
          desktopOnly: Boolean(def.desktopOnly),
          active: isMenuFeatureActive(def, {
            section,
            management,
            teachingManage,
            hasAccess,
          }),
        });
      } else if (item.item_type === "external_link" && item.label && item.url) {
        const parsed = externalUrl.safeParse(item.url);
        if (!parsed.success) continue;
        resolvedItems.push({
          id: item.id,
          itemType: "external_link",
          label: item.label,
          href: parsed.data,
          isAssigned: false,
          desktopOnly: false,
          active: false,
        });
      }
    }

    const personalLinks = personalByGroup.get(group.id) ?? [];
    return {
      id: group.id,
      slug: group.slug,
      name: group.name,
      items: resolvedItems,
      personalLinks,
      active: resolvedItems.some((item) => item.active),
    };
  });

  return {
    groups,
    unplacedPersonalLinks: personalByGroup.get(null) ?? [],
    config,
  };
}

/** Return features registered in SCHOOL_MENU_FEATURES that are not currently placed in any group. */
export function getUnplacedMenuFeatures(
  groups: readonly { items: readonly { item_type: "feature" | "external_link"; feature_id?: string | null }[] }[],
): MenuFeatureDefinition[] {
  const placed = new Set<string>();
  for (const group of groups) {
    for (const item of group.items) {
      if (item.item_type === "feature" && item.feature_id) {
        placed.add(item.feature_id);
      }
    }
  }
  return SCHOOL_MENU_FEATURES.filter((feature) => !placed.has(feature.id));
}

export function configToMenuDraft(config: SchoolMenuConfig): MenuDraftGroup[] {
  const sortedGroups = [...config.groups].sort(
    (a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id),
  );
  const itemsByGroup = new Map<string, SchoolMenuItemRecord[]>();
  for (const item of config.items) {
    const list = itemsByGroup.get(item.group_id) ?? [];
    list.push(item);
    itemsByGroup.set(item.group_id, list);
  }
  return sortedGroups.map((group) => {
    const items = (itemsByGroup.get(group.id) ?? [])
      .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
      .flatMap<MenuDraftItem>((item) => {
        if (item.item_type === "feature" && item.feature_id && SCHOOL_MENU_FEATURE_MAP.has(item.feature_id)) {
          return [{
            clientId: item.id,
            id: isUuid(item.id) ? item.id : undefined,
            item_type: "feature",
            feature_id: item.feature_id as SchoolMenuFeatureId,
          }];
        }
        if (item.item_type === "external_link" && item.label && item.url) {
          return [{
            clientId: item.id,
            id: isUuid(item.id) ? item.id : undefined,
            item_type: "external_link",
            label: item.label,
            url: item.url,
          }];
        }
        return [];
      });
    return {
      clientId: group.id,
      id: isUuid(group.id) ? group.id : undefined,
      slug: group.slug,
      name: group.name,
      items,
    };
  });
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Ensure deleting a group in draft state never deletes the protected 'settings' feature:
 * returns { blocked: true } if this is the only group, or moves 'settings' into another group. */
export function removeGroupSafelyFromDraft(
  groups: readonly MenuDraftGroup[],
  groupClientId: string,
): { ok: true; groups: MenuDraftGroup[]; settingsMovedTo?: string } | { ok: false; reason: string } {
  if (groups.length <= 1) {
    return { ok: false, reason: "최소 1개의 상위 메뉴는 유지해야 합니다." };
  }
  const target = groups.find((g) => g.clientId === groupClientId);
  if (!target) return { ok: true, groups: [...groups] };

  const remaining = groups
    .filter((g) => g.clientId !== groupClientId)
    .map((g) => ({ ...g, items: [...g.items] }));

  const settingsItem = target.items.find(
    (item) => item.item_type === "feature" && item.feature_id === "settings",
  );
  if (settingsItem) {
    const fallback =
      remaining.find((g) => g.slug === "school-work") ?? remaining[remaining.length - 1];
    fallback.items.push(settingsItem);
    return { ok: true, groups: remaining, settingsMovedTo: fallback.name };
  }
  return { ok: true, groups: remaining };
}
