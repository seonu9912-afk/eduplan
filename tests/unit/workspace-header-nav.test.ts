import { describe, expect, it } from "vitest";
import { menuIcons } from "../../src/components/ui/menu-icons";
import { partitionHeaderNavItems, type HeaderNavItem } from "../../src/components/ui/workspace-header-nav";

const sample: HeaderNavItem[] = [
  { id: "home", label: "홈", icon: menuIcons.home, href: "/app/w/home", active: true },
  { id: "curriculum", label: "교육과정", icon: menuIcons.curriculum, href: "/app/w/curriculum", active: false },
  { id: "calendar", label: "학사일정", icon: menuIcons.calendar, href: "/app/w/calendar", active: false },
  { id: "plans", label: "업무계획", icon: menuIcons.plans, href: "/app/w/plans", active: false },
  { id: "tasks", label: "나의 할 일", icon: menuIcons.tasks, href: "/app/w/tasks", active: false },
];

describe("workspace header navigation partitioning", () => {
  it("keeps all items directly visible when overflowCount is zero or negative", () => {
    expect(partitionHeaderNavItems(sample, 0)).toEqual({ visible: sample, overflow: [] });
    expect(partitionHeaderNavItems(sample, -3)).toEqual({ visible: sample, overflow: [] });
  });

  it("moves trailing items to overflow while preserving order and at least one visible link", () => {
    const split = partitionHeaderNavItems(sample, 2);
    expect(split.visible.map((item) => item.id)).toEqual(["home", "curriculum", "calendar"]);
    expect(split.overflow.map((item) => item.id)).toEqual(["plans", "tasks"]);

    const clamped = partitionHeaderNavItems(sample, 99);
    expect(clamped.visible.map((item) => item.id)).toEqual(["home"]);
    expect(clamped.overflow.map((item) => item.id)).toEqual(["curriculum", "calendar", "plans", "tasks"]);
  });
});
