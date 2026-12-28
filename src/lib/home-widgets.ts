import { z } from "zod";

export type HomeLayoutDevice =
  | "pc"
  | "tablet_landscape"
  | "tablet_portrait"
  | "mobile";

export type HomeWidgetSize = "2x2" | "2x4" | "2x6" | "4x2" | "4x4";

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

export type HomeWidgetLayouts = Partial<
  Record<HomeLayoutDevice, HomeWidgetInstance[]>
>;

export const HOME_DEVICE_META: Record<
  HomeLayoutDevice,
  { cols: number; gap: number; label: string }
> = {
  pc: { cols: 10, gap: 16, label: "PC (10열)" },
  tablet_landscape: { cols: 8, gap: 12, label: "태블릿 가로 (8열)" },
  tablet_portrait: { cols: 6, gap: 12, label: "태블릿 세로 (6열)" },
  mobile: { cols: 4, gap: 8, label: "모바일 (4열)" },
};

export const HOME_CELL_ASPECT_RATIO = 0.8;

// A widget is laid out in a stable logical coordinate space, then uniformly
// scaled to its actual grid area. Keep a readable lower bound; dense content
// can scroll rather than shrinking individual text or controls further.
const HOME_WIDGET_REFERENCE_CELL = 100;
const HOME_WIDGET_MIN_SCALE = 0.75;

export function homeWidgetContentScale(
  actualWidth: number,
  actualHeight: number,
  columns: number,
  rows: number,
): number {
  return Math.max(
    HOME_WIDGET_MIN_SCALE,
    Math.min(
      actualWidth / (columns * HOME_WIDGET_REFERENCE_CELL),
      actualHeight / (rows * HOME_WIDGET_REFERENCE_CELL * HOME_CELL_ASPECT_RATIO),
    ),
  );
}

export function parseWidgetSize(size: HomeWidgetSize): { w: number; h: number } {
  switch (size) {
    case "2x2":
      return { w: 2, h: 2 };
    case "2x4":
      return { w: 2, h: 4 };
    case "2x6":
      return { w: 2, h: 6 };
    case "4x2":
      return { w: 4, h: 2 };
    case "4x4":
      return { w: 4, h: 4 };
  }
}

/** Exact 14 widget types / 22 supported sizes (2x2: 10, 2x4: 2, 2x6: 2, 4x2: 7, 4x4: 1). */
export const HOME_WIDGET_CATALOG: readonly HomeWidgetDefinition[] = [
  {
    type: "today-lessons",
    label: "오늘 수업",
    description: "일과 전체를 동일 크기 셀과 현재 시각선으로 표시합니다.",
    category: "수업",
    sizes: ["2x6", "4x2"],
    hasSettings: false,
  },
  {
    type: "today-agenda",
    label: "오늘 일정",
    description: "오늘의 학사·업무 일정을 부서색 점 목록으로 표시합니다.",
    category: "일정",
    sizes: ["2x6", "4x2"],
    hasSettings: false,
  },
  {
    type: "weekly-agenda",
    label: "주간 일정",
    description: "주간 달력 격자와 연속 일정 막대를 표시합니다.",
    category: "일정",
    sizes: ["4x4"],
    hasSettings: false,
  },
  {
    type: "personal-workspace",
    label: "개인 업무 공간",
    description: "내 소속 정보와 즐겨찾기 바로가기 6개를 표시합니다.",
    category: "개인",
    sizes: ["2x2", "4x2"],
    hasSettings: false,
  },
  {
    type: "my-tasks",
    label: "나의 할 일",
    description: "미완료 할 일을 빠르게 체크하고 새 할 일을 추가합니다.",
    category: "개인",
    sizes: ["2x4", "4x2"],
    hasSettings: true,
  },
  {
    type: "today-meal",
    label: "오늘의 급식",
    description: "오늘의 중식·석식 식단을 간결하게 표시합니다.",
    category: "학교",
    sizes: ["2x2", "4x2"],
    hasSettings: true,
  },
  {
    type: "academic-dday",
    label: "학사 D-day",
    description: "다가오는 주요 학사 일정 또는 직접 설정한 날짜의 D-day를 표시합니다.",
    category: "일정",
    sizes: ["2x2"],
    hasSettings: true,
  },
  {
    type: "academic-status",
    label: "학사 현황",
    description: "D-day, 학기 주차, 수업일수 및 진행률을 한눈에 표시합니다.",
    category: "일정",
    sizes: ["2x2", "4x2"],
    hasSettings: true,
  },
  {
    type: "upcoming-agenda",
    label: "다가오는 일정",
    description: "설정한 조회 범위의 예정 일정을 날짜순으로 표시합니다.",
    category: "일정",
    sizes: ["2x2", "2x4"],
    hasSettings: true,
  },
  {
    type: "lesson-changes",
    label: "수업 변경 현황",
    description: "보결·교환·결강 등 수업 변경 내역을 목록으로 표시합니다.",
    category: "수업",
    sizes: ["2x2"],
    hasSettings: true,
  },
  {
    type: "mini-calendar",
    label: "미니 달력",
    description: "기본 월간 달력을 깔끔하게 표시합니다.",
    category: "일정",
    sizes: ["2x2"],
    hasSettings: false,
  },
  {
    type: "next-lesson",
    label: "다음 수업",
    description: "다음 교시 학급·과목과 시작까지 남은 시간을 강조 표시합니다.",
    category: "수업",
    sizes: ["2x2"],
    hasSettings: false,
  },
  {
    type: "bell-schedule",
    label: "학교 일과",
    description: "현재 일과 진행률과 다음 일과·남은 시간을 표시합니다.",
    category: "수업",
    sizes: ["2x2"],
    hasSettings: false,
  },
  {
    type: "class-timetable",
    label: "오늘의 학급 시간표",
    description: "선택한 학급의 오늘 교시별 과목과 담당 교사를 표시합니다.",
    category: "수업",
    sizes: ["2x2", "4x2"],
    hasSettings: true,
  },
];

export const HOME_WIDGET_MAP = new Map<HomeWidgetType, HomeWidgetDefinition>(
  HOME_WIDGET_CATALOG.map((item) => [item.type, item]),
);

export function createDefaultHomeLayout(
  device: HomeLayoutDevice,
): HomeWidgetInstance[] {
  switch (device) {
    case "pc":
      return [
        { instanceId: "def-pc-lessons", type: "today-lessons", size: "2x6", x: 0, y: 0 },
        { instanceId: "def-pc-weekly", type: "weekly-agenda", size: "4x4", x: 2, y: 0 },
        { instanceId: "def-pc-agenda", type: "today-agenda", size: "4x2", x: 2, y: 4 },
        { instanceId: "def-pc-personal", type: "personal-workspace", size: "4x2", x: 6, y: 0 },
        { instanceId: "def-pc-tasks", type: "my-tasks", size: "4x2", x: 6, y: 2 },
        { instanceId: "def-pc-meal", type: "today-meal", size: "4x2", x: 6, y: 4 },
      ];
    case "mobile":
      return [
        { instanceId: "def-mob-personal", type: "personal-workspace", size: "4x2", x: 0, y: 0 },
        { instanceId: "def-mob-lessons", type: "today-lessons", size: "2x6", x: 0, y: 2 },
        { instanceId: "def-mob-agenda", type: "today-agenda", size: "2x6", x: 2, y: 2 },
        { instanceId: "def-mob-meal", type: "today-meal", size: "4x2", x: 0, y: 8 },
        { instanceId: "def-mob-tasks", type: "my-tasks", size: "4x2", x: 0, y: 10 },
      ];
    case "tablet_landscape":
      return [
        { instanceId: "def-tl-lessons", type: "today-lessons", size: "2x6", x: 0, y: 0 },
        { instanceId: "def-tl-weekly", type: "weekly-agenda", size: "4x4", x: 2, y: 0 },
        { instanceId: "def-tl-agenda", type: "today-agenda", size: "4x2", x: 2, y: 4 },
        { instanceId: "def-tl-personal", type: "personal-workspace", size: "2x2", x: 6, y: 0 },
        { instanceId: "def-tl-tasks", type: "my-tasks", size: "2x4", x: 6, y: 2 },
        { instanceId: "def-tl-meal", type: "today-meal", size: "4x2", x: 0, y: 6 },
      ];
    case "tablet_portrait":
      return [
        { instanceId: "def-tp-personal", type: "personal-workspace", size: "4x2", x: 0, y: 0 },
        { instanceId: "def-tp-meal", type: "today-meal", size: "2x2", x: 4, y: 0 },
        { instanceId: "def-tp-lessons", type: "today-lessons", size: "2x6", x: 0, y: 2 },
        { instanceId: "def-tp-agenda", type: "today-agenda", size: "2x6", x: 2, y: 2 },
        { instanceId: "def-tp-tasks", type: "my-tasks", size: "2x4", x: 4, y: 2 },
        { instanceId: "def-tp-status", type: "academic-status", size: "2x2", x: 4, y: 6 },
        { instanceId: "def-tp-weekly", type: "weekly-agenda", size: "4x4", x: 0, y: 8 },
      ];
  }
}

export function detectHomeDevice(width: number, height: number): HomeLayoutDevice {
  if (width >= 1200) return "pc";
  if (width <= 767) return "mobile";
  // Tablet range (768..1199): respect viewport orientation when rotated.
  return width >= height || width >= 960 ? "tablet_landscape" : "tablet_portrait";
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

    // If not pinned, slide up from y=0 as high as possible without overlapping,
    // or if pinned, keep requested (x, y) and let subsequent items flow below.
    if (item.instanceId === pinnedId) {
      placed.push({ ...item, x, y, w: effW, h });
      continue;
    }

    // Prefer staying near original y when pulling up to remove gaps.
    while (
      placed.some((other) => rectsOverlap({ x, y, w: effW, h }, other))
    ) {
      y += 1;
    }
    placed.push({ ...item, x, y, w: effW, h });
  }

  // Final pass: if a pinned widget was placed at a lower y leaving empty space above it,
  // gently pull it up only if there is zero collision above its requested row? No:
  // keep pinned widget where dropped if valid, then sort deterministically for rendering.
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
    for (let x = 0; x <= cols - effW; x += 2) {
      if (!placed.some((other) => rectsOverlap({ x, y, w: effW, h }, other))) {
        return { x, y };
      }
    }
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
    6,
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

const widgetSizeValues = ["2x2", "2x4", "2x6", "4x2", "4x4"] as const;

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
  pc: z.array(homeWidgetInstanceSchema).max(32).optional(),
  tablet_landscape: z.array(homeWidgetInstanceSchema).max(32).optional(),
  tablet_portrait: z.array(homeWidgetInstanceSchema).max(32).optional(),
  mobile: z.array(homeWidgetInstanceSchema).max(32).optional(),
});

export function parseHomeWidgetLayouts(raw: unknown): HomeWidgetLayouts {
  const parsed = homeWidgetLayoutsSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}
