import { z } from "zod";

export type HomeLayoutDevice = "pc" | "tablet" | "mobile";

export type HomeWidgetSize =
  | "2x2"
  | "2x3"
  | "2x5"
  | "2x6"
  | "3x2"
  | "3x3"
  | "3x4"
  | "3x5"
  | "4x1"
  | "4x2"
  | "4x3"
  | "5x2"
  | "5x3"
  | "7x2"
  | "7x3"
  | "7x6"
  | "8x2"
  | "8x3";

export type HomeWidgetType =
  | "today-lessons"
  | "today-agenda"
  | "weekly-agenda"
  | "personal-workspace"
  | "my-tasks"
  | "today-meal"
  | "academic-dday"
  | "academic-status"
  | "upcoming-agenda"
  | "lesson-changes"
  | "mini-calendar"
  | "next-lesson"
  | "bell-schedule"
  | "class-timetable";

export type HomeWidgetCategory = "수업" | "일정" | "개인" | "학교";

export interface HomeWidgetDefinition {
  type: HomeWidgetType;
  label: string;
  description: string;
  category: HomeWidgetCategory;
  sizes: readonly HomeWidgetSize[];
  hasSettings: boolean;
}

export interface HomeWidgetSettings {
  /** 나의 할 일: 표시할 목록 키 ("all" | "distributed" | "personal" | "list:<id>") */
  listKey?: string;
  /** 오늘의 급식: 기본 표시 식사 ("lunch" | "dinner") */
  defaultMeal?: "lunch" | "dinner";
  /** 학사 D-day · 학사 현황: 자동/일정 선택/직접 입력 */
  ddayMode?: "auto" | "event" | "custom";
  targetEventId?: string;
  customTitle?: string;
  customDate?: string;
  /** 다가오는 일정: 조회 범위 ("7" | "14" | "30" | "month") */
  rangeDays?: "7" | "14" | "30" | "month";
  /** 수업 변경 현황: 조회 대상 및 기간 */
  changeScope?: "mine" | "homeroom" | "all";
  changePeriod?: "today" | "week" | "next_week";
  /** 오늘의 학급 시간표: 학급 ID */
  classId?: string;
}

export interface HomeWidgetInstance {
  instanceId: string;
  type: HomeWidgetType;
  size: HomeWidgetSize;
  x: number;
  y: number;
  settings?: HomeWidgetSettings;
}

export interface HomeWidgetLayouts {
  version?: 2;
  pc?: HomeWidgetInstance[];
  tablet?: HomeWidgetInstance[];
  mobile?: HomeWidgetInstance[];
}

export const HOME_LAYOUT_SCHEMA_VERSION = 2 as const;

export const HOME_DEVICE_META: Record<
  HomeLayoutDevice,
  { cols: number; gap: number; rowHeight: number; label: string }
> = {
  pc: { cols: 12, gap: 16, rowHeight: 76, label: "PC (12열)" },
  tablet: { cols: 8, gap: 16, rowHeight: 74, label: "태블릿 (8열)" },
  mobile: { cols: 4, gap: 12, rowHeight: 74, label: "모바일 (4열)" },
};

export function parseWidgetSize(size: HomeWidgetSize): { w: number; h: number } {
  const [wRaw, hRaw] = size.split("x");
  return { w: Number(wRaw) || 2, h: Number(hRaw) || 2 };
}

/** 14 widget types mapped proportionally to the 4-8-12 grid system. */
export const HOME_WIDGET_CATALOG: readonly HomeWidgetDefinition[] = [
  {
    type: "today-lessons",
    label: "오늘 수업",
    description: "시작 시각·교시·과목 뱃지를 슬림 1줄 행과 현재 시각선으로 표시합니다.",
    category: "수업",
    sizes: ["2x5", "2x6", "3x5", "4x2", "7x2"],
    hasSettings: false,
  },
  {
    type: "today-agenda",
    label: "오늘 일정",
    description: "오늘의 학사·업무 일정을 부서색 점 목록으로 표시합니다.",
    category: "일정",
    sizes: ["7x2", "5x3", "2x5", "4x2"],
    hasSettings: false,
  },
  {
    type: "weekly-agenda",
    label: "주간 일정",
    description: "주간 달력과 연속 일정을 표시합니다. PC 7×6에서는 선택한 날의 일정도 함께 봅니다.",
    category: "일정",
    sizes: ["7x6", "7x3", "8x3", "4x3"],
    hasSettings: false,
  },
  {
    type: "personal-workspace",
    label: "개인 업무 공간",
    description: "내 소속 정보와 즐겨찾기 바로가기 6개를 표시합니다.",
    category: "개인",
    sizes: ["3x2", "4x2", "8x2"],
    hasSettings: false,
  },
  {
    type: "my-tasks",
    label: "나의 할 일",
    description: "미완료 할 일을 빠르게 체크하고 새 할 일을 추가합니다.",
    category: "개인",
    sizes: ["3x2", "3x4", "4x2", "8x2"],
    hasSettings: true,
  },
  {
    type: "today-meal",
    label: "오늘의 급식",
    description: "오늘의 중식·석식 식단을 탭 전환 또는 1줄 요약으로 표시합니다.",
    category: "학교",
    sizes: ["3x2", "4x1", "4x2", "8x2"],
    hasSettings: true,
  },
  {
    type: "academic-dday",
    label: "학사 D-day",
    description: "다가오는 주요 학사 일정 또는 직접 설정한 날짜의 D-day를 표시합니다.",
    category: "일정",
    sizes: ["2x2", "3x2"],
    hasSettings: true,
  },
  {
    type: "academic-status",
    label: "학사 현황",
    description: "D-day, 학기 주차, 수업일수 및 진행률을 한눈에 표시합니다.",
    category: "일정",
    sizes: ["3x2", "5x2", "4x2"],
    hasSettings: true,
  },
  {
    type: "upcoming-agenda",
    label: "다가오는 일정",
    description: "설정한 조회 범위의 예정 일정을 날짜순으로 표시합니다.",
    category: "일정",
    sizes: ["3x2", "3x4", "2x3"],
    hasSettings: true,
  },
  {
    type: "lesson-changes",
    label: "수업 변경 현황",
    description: "보결·교환·결강 등 수업 변경 내역을 목록으로 표시합니다.",
    category: "수업",
    sizes: ["3x2", "2x2"],
    hasSettings: true,
  },
  {
    type: "mini-calendar",
    label: "미니 달력",
    description: "기본 월간 달력을 깔끔하게 표시합니다.",
    category: "일정",
    sizes: ["3x3", "2x3"],
    hasSettings: false,
  },
  {
    type: "next-lesson",
    label: "다음 수업",
    description: "다음 교시 학급·과목과 시작까지 남은 시간을 강조 표시합니다.",
    category: "수업",
    sizes: ["2x2", "3x2"],
    hasSettings: false,
  },
  {
    type: "bell-schedule",
    label: "학교 일과",
    description: "현재 일과 진행률과 다음 일과·남은 시간을 표시합니다.",
    category: "수업",
    sizes: ["2x2", "3x2"],
    hasSettings: false,
  },
  {
    type: "class-timetable",
    label: "오늘의 학급 시간표",
    description: "선택한 학급의 오늘 교시별 과목과 담당 교사를 표시합니다.",
    category: "수업",
    sizes: ["5x2", "3x3", "4x2"],
    hasSettings: true,
  },
];

export const HOME_WIDGET_MAP = new Map<HomeWidgetType, HomeWidgetDefinition>(
  HOME_WIDGET_CATALOG.map((item) => [item.type, item]),
);

/** Returns supported sizes for a widget filtered to fit the active device's column count. */
export function getWidgetSizesForDevice(
  type: HomeWidgetType,
  device: HomeLayoutDevice,
): HomeWidgetSize[] {
  const def = HOME_WIDGET_MAP.get(type);
  if (!def) return [];
  const cols = HOME_DEVICE_META[device].cols;
  const fitting = def.sizes.filter((sz) =>
    parseWidgetSize(sz).w <= cols && ((sz !== "7x6" && sz !== "2x6") || device === "pc"),
  );
  return fitting.length > 0 ? [...fitting] : [def.sizes[0]];
}

export function createDefaultHomeLayout(
  device: HomeLayoutDevice,
): HomeWidgetInstance[] {
  switch (device) {
    case "pc":
      // 12열 — 2 : 7 : 3 비율
      return [
        { instanceId: "def-pc-lessons", type: "today-lessons", size: "2x6", x: 0, y: 0 },
        { instanceId: "def-pc-weekly", type: "weekly-agenda", size: "7x6", x: 2, y: 0 },
        { instanceId: "def-pc-personal", type: "personal-workspace", size: "3x2", x: 9, y: 0 },
        { instanceId: "def-pc-tasks", type: "my-tasks", size: "3x2", x: 9, y: 2 },
        { instanceId: "def-pc-meal", type: "today-meal", size: "3x2", x: 9, y: 4 },
      ];
    case "tablet":
      // 8열 — 상단 프로필(가로형) + 2단 집중형 + 주간/할일/급식
      return [
        { instanceId: "def-tab-personal", type: "personal-workspace", size: "8x2", x: 0, y: 0 },
        { instanceId: "def-tab-lessons", type: "today-lessons", size: "3x5", x: 0, y: 2 },
        { instanceId: "def-tab-agenda", type: "today-agenda", size: "5x3", x: 3, y: 2 },
        { instanceId: "def-tab-weekly", type: "weekly-agenda", size: "8x3", x: 0, y: 7 },
        { instanceId: "def-tab-tasks", type: "my-tasks", size: "8x2", x: 0, y: 10 },
        { instanceId: "def-tab-meal", type: "today-meal", size: "8x2", x: 0, y: 12 },
      ];
    case "mobile":
      // 4열 — 오늘 하루 요약형 (주간 일정·나의 할 일 기본 숨김)
      return [
        { instanceId: "def-mob-personal", type: "personal-workspace", size: "4x2", x: 0, y: 0 },
        { instanceId: "def-mob-lessons", type: "today-lessons", size: "2x5", x: 0, y: 2 },
        { instanceId: "def-mob-agenda", type: "today-agenda", size: "2x5", x: 2, y: 2 },
        { instanceId: "def-mob-meal", type: "today-meal", size: "4x1", x: 0, y: 7 },
      ];
  }
}

export function detectHomeDevice(width: number, _height?: number): HomeLayoutDevice {
  void _height;
  if (width >= 1280) return "pc";
  if (width >= 768) return "tablet";
  return "mobile";
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function clampItemToCols(
  item: HomeWidgetInstance,
  cols: number,
): HomeWidgetInstance {
  const { w } = parseWidgetSize(item.size);
  const clampedW = Math.min(w, cols);
  const x = Math.max(0, Math.min(item.x, cols - clampedW));
  const y = Math.max(0, item.y);
  return { ...item, x, y };
}

/** Resolve overlaps and pack empty vertical gaps cleanly while preserving relative order. */
export function compactLayout(
  items: readonly HomeWidgetInstance[],
  cols: number,
  pinnedId?: string,
): HomeWidgetInstance[] {
  const clamped = items.map((item) => clampItemToCols(item, cols));
  const ordered = [...clamped].sort((a, b) => {
    if (pinnedId) {
      if (a.instanceId === pinnedId) return -1;
      if (b.instanceId === pinnedId) return 1;
    }
    return a.y - b.y || a.x - b.x;
  });

  const placed: (HomeWidgetInstance & { w: number; h: number })[] = [];

  for (const item of ordered) {
    const { w, h } = parseWidgetSize(item.size);
    const effW = Math.min(w, cols);
    let y = item.instanceId === pinnedId ? item.y : 0;
    const x = Math.max(0, Math.min(item.x, cols - effW));

    if (item.instanceId === pinnedId) {
      placed.push({ ...item, x, y, w: effW, h });
      continue;
    }

    while (
      placed.some((other) => rectsOverlap({ x, y, w: effW, h }, other))
    ) {
      y += 1;
    }
    placed.push({ ...item, x, y, w: effW, h });
  }

  return placed
    .map(({ instanceId, type, size, x, y, settings }) =>
      settings
        ? { instanceId, type, size, x, y, settings }
        : { instanceId, type, size, x, y },
    )
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

export function findFirstFit(
  items: readonly HomeWidgetInstance[],
  cols: number,
  size: HomeWidgetSize,
): { x: number; y: number } {
  const { w, h } = parseWidgetSize(size);
  const effW = Math.min(w, cols);
  const placed = items.map((item) => ({
    ...item,
    ...parseWidgetSize(item.size),
  }));
  const maxY = placed.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);

  for (let y = 0; y <= maxY + 2; y += 1) {
    for (let x = 0; x <= cols - effW; x += 1) {
      if (!placed.some((other) => rectsOverlap({ x, y, w: effW, h }, other))) {
        return { x, y };
      }
    }
  }
  return { x: 0, y: maxY };
}

export function addWidgetToLayout(
  items: readonly HomeWidgetInstance[],
  device: HomeLayoutDevice,
  type: HomeWidgetType,
  size: HomeWidgetSize,
  instanceId = crypto.randomUUID(),
): HomeWidgetInstance[] {
  const def = HOME_WIDGET_MAP.get(type);
  if (!def || !def.sizes.includes(size)) return [...items];
  const cols = HOME_DEVICE_META[device].cols;
  const pos = findFirstFit(items, cols, size);
  const next: HomeWidgetInstance = {
    instanceId,
    type,
    size,
    x: pos.x,
    y: pos.y,
  };
  return compactLayout([...items, next], cols);
}

export function moveWidgetInLayout(
  items: readonly HomeWidgetInstance[],
  device: HomeLayoutDevice,
  instanceId: string,
  targetX: number,
  targetY: number,
): HomeWidgetInstance[] {
  const cols = HOME_DEVICE_META[device].cols;
  const next = items.map((item) =>
    item.instanceId === instanceId
      ? clampItemToCols({ ...item, x: targetX, y: targetY }, cols)
      : item,
  );
  return compactLayout(next, cols, instanceId);
}

export function resizeWidgetInLayout(
  items: readonly HomeWidgetInstance[],
  device: HomeLayoutDevice,
  instanceId: string,
  newSize: HomeWidgetSize,
): HomeWidgetInstance[] {
  const cols = HOME_DEVICE_META[device].cols;
  const next = items.map((item) => {
    if (item.instanceId !== instanceId) return item;
    const def = HOME_WIDGET_MAP.get(item.type);
    if (!def || !def.sizes.includes(newSize)) return item;
    return clampItemToCols({ ...item, size: newSize }, cols);
  });
  return compactLayout(next, cols, instanceId);
}

export function removeWidgetFromLayout(
  items: readonly HomeWidgetInstance[],
  device: HomeLayoutDevice,
  instanceId: string,
): HomeWidgetInstance[] {
  const cols = HOME_DEVICE_META[device].cols;
  return compactLayout(
    items.filter((item) => item.instanceId !== instanceId),
    cols,
  );
}

export function updateWidgetSettingsInLayout(
  items: readonly HomeWidgetInstance[],
  instanceId: string,
  settings: HomeWidgetSettings,
): HomeWidgetInstance[] {
  return items.map((item) =>
    item.instanceId === instanceId
      ? { ...item, settings: { ...item.settings, ...settings } }
      : item,
  );
}

export function layoutTotalRows(items: readonly HomeWidgetInstance[]): number {
  return Math.max(
    4,
    items.reduce((acc, item) => Math.max(acc, item.y + parseWidgetSize(item.size).h), 0),
  );
}

const widgetSettingsSchema = z
  .object({
    listKey: z.string().max(80).optional(),
    defaultMeal: z.enum(["lunch", "dinner"]).optional(),
    ddayMode: z.enum(["auto", "event", "custom"]).optional(),
    targetEventId: z.string().max(120).optional(),
    customTitle: z.string().max(60).optional(),
    customDate: z
      .string()
      .regex(/^(\d{4}-\d{2}-\d{2})?$/)
      .optional(),
    rangeDays: z.enum(["7", "14", "30", "month"]).optional(),
    changeScope: z.enum(["mine", "homeroom", "all"]).optional(),
    changePeriod: z.enum(["today", "week", "next_week"]).optional(),
    classId: z.string().max(80).optional(),
  })
  .optional();

const widgetTypeValues = [
  "today-lessons",
  "today-agenda",
  "weekly-agenda",
  "personal-workspace",
  "my-tasks",
  "today-meal",
  "academic-dday",
  "academic-status",
  "upcoming-agenda",
  "lesson-changes",
  "mini-calendar",
  "next-lesson",
  "bell-schedule",
  "class-timetable",
] as const;

const widgetSizeValues = [
  "2x2",
  "2x3",
  "2x5",
  "2x6",
  "3x2",
  "3x3",
  "3x4",
  "3x5",
  "4x1",
  "4x2",
  "4x3",
  "5x2",
  "5x3",
  "7x2",
  "7x3",
  "7x6",
  "8x2",
  "8x3",
] as const;

export const homeWidgetInstanceSchema = z
  .object({
    instanceId: z.string().trim().min(1).max(80),
    type: z.enum(widgetTypeValues),
    size: z.enum(widgetSizeValues),
    x: z.number().int().min(0).max(12),
    y: z.number().int().min(0).max(120),
    settings: widgetSettingsSchema,
  })
  .refine((item) => {
    const def = HOME_WIDGET_MAP.get(item.type);
    return Boolean(def && def.sizes.includes(item.size));
  }, "지원하지 않는 위젯 규격입니다.");

export const homeWidgetLayoutsSchema = z.object({
  version: z.literal(HOME_LAYOUT_SCHEMA_VERSION).optional(),
  pc: z.array(homeWidgetInstanceSchema).max(32).optional(),
  tablet: z.array(homeWidgetInstanceSchema).max(32).optional(),
  mobile: z.array(homeWidgetInstanceSchema).max(32).optional(),
});

export function parseHomeWidgetLayouts(raw: unknown): HomeWidgetLayouts {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  // Ignore unversioned legacy 10/8/6/4 layouts so users cleanly migrate to the 4-8-12 presets.
  if (
    record.version !== HOME_LAYOUT_SCHEMA_VERSION &&
    ("tablet_landscape" in record || "tablet_portrait" in record)
  ) {
    return {};
  }
  const parsed = homeWidgetLayoutsSchema.safeParse(raw);
  if (!parsed.success) return {};
  const result: HomeWidgetLayouts = {};
  if (parsed.data.version) result.version = parsed.data.version;
  if (parsed.data.pc) result.pc = alignDefaultLessons(combineDefaultAgenda(parsed.data.pc));
  if (parsed.data.tablet) result.tablet = parsed.data.tablet;
  if (parsed.data.mobile) result.mobile = parsed.data.mobile;
  return result;
}

// Only extend the original column into unused space beside the combined agenda.
function alignDefaultLessons(items: HomeWidgetInstance[]): HomeWidgetInstance[] {
  const lesson = items.find(i => i.instanceId === "def-pc-lessons" && i.type === "today-lessons" &&
    i.size === "2x5" && !i.x && !i.y);
  if (!lesson || !items.some(i => i.instanceId === "def-pc-weekly" && i.size === "7x6" && i.x === 2 && !i.y)) return items;
  const bounds = { x: 0, y: 0, w: 2, h: 6 };
  if (items.some(i => i !== lesson && rectsOverlap(bounds, { ...i, ...parseWidgetSize(i.size) }))) return items;
  return items.map(i => i === lesson ? { ...i, size: "2x6" } : i);
}

// Upgrade only the original stacked pair, and only if its extra row is free.
// A moved, resized or independently added widget keeps its saved placement.
function combineDefaultAgenda(items: HomeWidgetInstance[]): HomeWidgetInstance[] {
  const week = items.find(item => item.instanceId === "def-pc-weekly" && item.type === "weekly-agenda");
  const day = items.find(item => item.instanceId === "def-pc-agenda" && item.type === "today-agenda");
  if (!week || week.size !== "7x3" || week.x !== 2 || week.y !== 0 ||
      !day || day.size !== "7x2" || day.x !== 2 || day.y !== 3) return items;
  const combined = { ...week, size: "7x6" as const };
  const bounds = { ...combined, ...parseWidgetSize(combined.size) };
  if (items.some(item => item !== week && item !== day &&
      rectsOverlap(bounds, { ...item, ...parseWidgetSize(item.size) }))) return items;
  return items.filter(item => item !== day).map(item => item === week ? combined : item);
}
