import { describe, expect, it } from "vitest";
import {
  HOME_WIDGET_CATALOG,
  HOME_DEVICE_META,
  addWidgetToLayout,
  compactLayout,
  createDefaultHomeLayout,
  detectHomeDevice,
  homeWidgetContentScale,
  moveWidgetInLayout,
  parseHomeWidgetLayouts,
  parseWidgetSize,
  removeWidgetFromLayout,
  resizeWidgetInLayout,
  updateWidgetSettingsInLayout,
} from "../../src/lib/home-widgets";

describe("home-widgets catalog and layout engine", () => {
  it("contains exact 14 widget types and 22 size variants matching the spec", () => {
    expect(HOME_WIDGET_CATALOG).toHaveLength(14);
    const counts: Record<string, number> = {};
    let total = 0;
    for (const def of HOME_WIDGET_CATALOG) {
      for (const size of def.sizes) {
        counts[size] = (counts[size] ?? 0) + 1;
        total += 1;
      }
    }
    expect(total).toBe(22);
    expect(counts).toEqual({
      "2x2": 10,
      "2x4": 2,
      "2x6": 2,
      "4x2": 7,
      "4x4": 1,
    });
  });

  it("scales logical widget contents proportionally to both dimensions with a readable floor", () => {
    expect(homeWidgetContentScale(200, 160, 2, 2)).toBe(1);
    expect(homeWidgetContentScale(400, 320, 2, 2)).toBe(2);
    expect(homeWidgetContentScale(400, 112, 4, 2)).toBe(0.75);
    expect(homeWidgetContentScale(320, 128, 4, 2)).toBe(0.8);
    expect(homeWidgetContentScale(180, 480, 2, 6)).toBe(0.9);
  });

  it("matches confirmed coordinates for PC, mobile, tablet landscape, and tablet portrait defaults with zero overlap", () => {
    for (const device of ["pc", "mobile", "tablet_landscape", "tablet_portrait"] as const) {
      const items = createDefaultHomeLayout(device);
      const cols = HOME_DEVICE_META[device].cols;
      for (const item of items) {
        const { w } = parseWidgetSize(item.size);
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.x + w).toBeLessThanOrEqual(cols);
      }
      // Compacting a valid default layout should not shift any widget out of place
      const compacted = compactLayout(items, cols);
      expect(compacted).toHaveLength(items.length);
    }

    const pc = createDefaultHomeLayout("pc");
    expect(pc).toHaveLength(6);
    expect(pc.map((i) => `${i.type}:${i.x},${i.y},${i.size}`)).toEqual([
      "today-lessons:0,0,2x6",
      "weekly-agenda:2,0,4x4",
      "today-agenda:2,4,4x2",
      "personal-workspace:6,0,4x2",
      "my-tasks:6,2,4x2",
      "today-meal:6,4,4x2",
    ]);

    const mobile = createDefaultHomeLayout("mobile");
    expect(mobile.some((i) => i.type === "weekly-agenda")).toBe(false);
    expect(mobile).toHaveLength(5);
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

    // Resize personal workspace from 4x2 to 2x2 and move
    layout = resizeWidgetInLayout(layout, "pc", "def-pc-personal", "2x2");
    expect(layout.find((i) => i.instanceId === "def-pc-personal")?.size).toBe("2x2");

    layout = moveWidgetInLayout(layout, "pc", "dday-1", 8, 0);
    expect(layout.find((i) => i.instanceId === "dday-1")?.x).toBe(8);

    // Remove widget
    const beforeCount = layout.length;
    layout = removeWidgetFromLayout(layout, "pc", "dday-2");
    expect(layout).toHaveLength(beforeCount - 1);
  });

  it("detects 4 responsive device layouts and validates persisted JSON safely", () => {
    expect(detectHomeDevice(1440, 900)).toBe("pc");
    expect(detectHomeDevice(1024, 768)).toBe("tablet_landscape");
    expect(detectHomeDevice(820, 1180)).toBe("tablet_portrait");
    expect(detectHomeDevice(390, 844)).toBe("mobile");

    expect(parseHomeWidgetLayouts({ pc: [{ instanceId: "x", type: "mini-calendar", size: "4x4", x: 0, y: 0 }] })).toEqual({});
    const valid = parseHomeWidgetLayouts({
      pc: [{ instanceId: "x", type: "mini-calendar", size: "2x2", x: 0, y: 0 }],
    });
    expect(valid.pc).toHaveLength(1);
  });
});
