import { describe, expect, it } from "vitest";
import {
  HOME_DEVICE_META,
  HOME_LAYOUT_SCHEMA_VERSION,
  HOME_WIDGET_CATALOG,
  addWidgetToLayout,
  compactLayout,
  createDefaultHomeLayout,
  detectHomeDevice,
  getWidgetSizesForDevice,
  moveWidgetInLayout,
  parseHomeWidgetLayouts,
  parseWidgetSize,
  removeWidgetFromLayout,
  resizeWidgetInLayout,
  updateWidgetSettingsInLayout,
} from "../../src/lib/home-widgets";

describe("home-widgets catalog and 4-8-12 layout engine", () => {
  it("aligns only an unobstructed default lesson column on PC",()=>{
    const pc=createDefaultHomeLayout("pc");
    const old=[{...pc[0],size:"2x5"},...pc.slice(1)];
    expect(parseHomeWidgetLayouts({pc:old}).pc).toEqual(pc);
    const blocked=[...old,{instanceId:"mine",type:"next-lesson",size:"2x2",x:0,y:5}];
    expect(parseHomeWidgetLayouts({pc:blocked}).pc).toEqual(blocked);
    const moved=[{...old[0],y:8},...old.slice(1)];
    expect(parseHomeWidgetLayouts({pc:moved}).pc).toEqual(moved);
    expect(getWidgetSizesForDevice("today-lessons","mobile")).not.toContain("2x6");
  });
  it("contains all 14 widget types with 4-8-12 device metadata and size filtering", () => {
    expect(HOME_WIDGET_CATALOG).toHaveLength(14);
    expect(HOME_DEVICE_META.pc).toEqual({
      cols: 12,
      gap: 16,
      rowHeight: 76,
      label: "PC (12열)",
    });
    expect(HOME_DEVICE_META.tablet).toEqual({
      cols: 8,
      gap: 16,
      rowHeight: 74,
      label: "태블릿 (8열)",
    });
    expect(HOME_DEVICE_META.mobile).toEqual({
      cols: 4,
      gap: 12,
      rowHeight: 74,
      label: "모바일 (4열)",
    });

    // Every widget offers at least one valid size for every device width.
    for (const def of HOME_WIDGET_CATALOG) {
      for (const device of ["pc", "tablet", "mobile"] as const) {
        const sizes = getWidgetSizesForDevice(def.type, device);
        expect(sizes.length).toBeGreaterThan(0);
        for (const sz of sizes) {
          expect(parseWidgetSize(sz).w).toBeLessThanOrEqual(HOME_DEVICE_META[device].cols);
        }
      }
    }
    expect(getWidgetSizesForDevice("personal-workspace", "mobile")).toEqual(["3x2", "4x2"]);
    expect(getWidgetSizesForDevice("personal-workspace", "pc")).toEqual(["3x2", "4x2", "8x2"]);
  });

  it("matches confirmed 4-8-12 default presets for PC (2:7:3), Tablet (8-col), and Mobile (4-col) with zero overlap", () => {
    for (const device of ["pc", "tablet", "mobile"] as const) {
      const items = createDefaultHomeLayout(device);
      const cols = HOME_DEVICE_META[device].cols;
      for (const item of items) {
        const { w } = parseWidgetSize(item.size);
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.x + w).toBeLessThanOrEqual(cols);
      }
      const compacted = compactLayout(items, cols);
      expect(compacted).toHaveLength(items.length);
    }

    const pc = createDefaultHomeLayout("pc");
    expect(pc).toHaveLength(5);
    expect(pc.map((i) => `${i.type}:${i.x},${i.y},${i.size}`)).toEqual([
      "today-lessons:0,0,2x6",
      "weekly-agenda:2,0,7x6",
      "personal-workspace:9,0,3x2",
      "my-tasks:9,2,3x2",
      "today-meal:9,4,3x2",
    ]);

    const tablet = createDefaultHomeLayout("tablet");
    expect(tablet).toHaveLength(6);
    expect(tablet.map((i) => `${i.type}:${i.x},${i.y},${i.size}`)).toEqual([
      "personal-workspace:0,0,8x2",
      "today-lessons:0,2,3x5",
      "today-agenda:3,2,5x3",
      "weekly-agenda:0,7,8x3",
      "my-tasks:0,10,8x2",
      "today-meal:0,12,8x2",
    ]);

    const mobile = createDefaultHomeLayout("mobile");
    expect(mobile.some((i) => i.type === "weekly-agenda")).toBe(false);
    expect(mobile.some((i) => i.type === "my-tasks")).toBe(false);
    expect(mobile).toHaveLength(4);
    expect(mobile.map((i) => `${i.type}:${i.x},${i.y},${i.size}`)).toEqual([
      "personal-workspace:0,0,4x2",
      "today-lessons:0,2,2x5",
      "today-agenda:2,2,2x5",
      "today-meal:0,7,4x1",
    ]);
  });

  it("combines only a safe default PC pair and preserves custom placements", () => {
    const old = [
      { instanceId: "def-pc-weekly", type: "weekly-agenda", size: "7x3", x: 2, y: 0 },
      { instanceId: "def-pc-agenda", type: "today-agenda", size: "7x2", x: 2, y: 3 },
    ];
    expect(parseHomeWidgetLayouts({ pc: old }).pc).toEqual([{ ...old[0], size: "7x6" }]);
    const moved = [old[0], { ...old[1], y: 4 }];
    const crowded = [...old, { instanceId: "extra", type: "my-tasks", size: "3x2", x: 3, y: 5 }];
    for (const pc of [moved, crowded, [old[1]]]) {
      expect(parseHomeWidgetLayouts({ pc }).pc).toEqual(pc);
    }
    expect(getWidgetSizesForDevice("weekly-agenda", "tablet")).not.toContain("7x6");
    expect(getWidgetSizesForDevice("weekly-agenda", "mobile")).not.toContain("7x6");
  });

  it("allows duplicate widget instances with independent settings and auto-reflows on move/resize/remove", () => {
    let layout = createDefaultHomeLayout("pc");
    layout = addWidgetToLayout(layout, "pc", "academic-dday", "2x2", "dday-1");
    layout = addWidgetToLayout(layout, "pc", "academic-dday", "2x2", "dday-2");

    layout = updateWidgetSettingsInLayout(layout, "dday-1", {
      ddayMode: "custom",
      customTitle: "수능",
      customDate: "2027-11-18",
    });
    layout = updateWidgetSettingsInLayout(layout, "dday-2", {
      ddayMode: "custom",
      customTitle: "여름방학",
      customDate: "2027-07-20",
    });

    expect(layout.find((i) => i.instanceId === "dday-1")?.settings?.customTitle).toBe("수능");
    expect(layout.find((i) => i.instanceId === "dday-2")?.settings?.customTitle).toBe("여름방학");

    // Resize personal workspace from 3x2 to 4x2 and move dday-1 to column 10
    layout = resizeWidgetInLayout(layout, "pc", "def-pc-personal", "4x2");
    expect(layout.find((i) => i.instanceId === "def-pc-personal")?.size).toBe("4x2");

    layout = moveWidgetInLayout(layout, "pc", "dday-1", 10, 0);
    expect(layout.find((i) => i.instanceId === "dday-1")?.x).toBe(10);

    const beforeCount = layout.length;
    layout = removeWidgetFromLayout(layout, "pc", "dday-2");
    expect(layout).toHaveLength(beforeCount - 1);
  });

  it("detects 4-8-12 breakpoints and migrates/validates persisted JSON safely", () => {
    expect(detectHomeDevice(1440, 900)).toBe("pc");
    expect(detectHomeDevice(1280, 800)).toBe("pc");
    expect(detectHomeDevice(1279, 800)).toBe("tablet");
    expect(detectHomeDevice(1024, 768)).toBe("tablet");
    expect(detectHomeDevice(768, 1024)).toBe("tablet");
    expect(detectHomeDevice(767, 844)).toBe("mobile");
    expect(detectHomeDevice(390, 844)).toBe("mobile");

    // Rejects unsupported size for a widget
    expect(
      parseHomeWidgetLayouts({
        version: HOME_LAYOUT_SCHEMA_VERSION,
        pc: [{ instanceId: "x", type: "mini-calendar", size: "4x4", x: 0, y: 0 }],
      }),
    ).toEqual({});

    // Ignores unversioned legacy 10/8/6/4 layouts so users cleanly migrate to 4-8-12 defaults
    expect(
      parseHomeWidgetLayouts({
        pc: [{ instanceId: "a", type: "personal-workspace", size: "4x2", x: 6, y: 0 }],
        tablet_landscape: [{ instanceId: "b", type: "personal-workspace", size: "2x2", x: 6, y: 0 }],
      }),
    ).toEqual({});

    const valid = parseHomeWidgetLayouts({
      version: HOME_LAYOUT_SCHEMA_VERSION,
      pc: [{ instanceId: "x", type: "mini-calendar", size: "3x3", x: 0, y: 0 }],
      tablet: [{ instanceId: "y", type: "personal-workspace", size: "8x2", x: 0, y: 0 }],
      mobile: [{ instanceId: "z", type: "today-meal", size: "4x1", x: 0, y: 7 }],
    });
    expect(valid.version).toBe(HOME_LAYOUT_SCHEMA_VERSION);
    expect(valid.pc).toHaveLength(1);
    expect(valid.tablet).toHaveLength(1);
    expect(valid.mobile).toHaveLength(1);
  });
});
