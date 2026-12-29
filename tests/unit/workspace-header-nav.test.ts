import { describe, expect, it } from "vitest";
import { partitionHeaderNavItems, type HeaderNavItem } from "../../src/components/ui/workspace-header-nav";

const sample: HeaderNavItem[] = [
  { id: "academic-affairs", label: "교무·학사", href: "/app/w/calendar", active: true },
  { id: "curriculum", label: "교육과정", href: "/app/w/curriculum", active: false },
  { id: "teaching-assessment", label: "수업·평가", href: "/app/w/teaching", active: false },
  { id: "school-work", label: "학교 업무", href: "/app/w/tasks", active: false },
  { id: "student-life", label: "학생생활", href: "/app/w/plans", active: false },
];

describe("workspace header navigation partitioning", () => {
  it("keeps all items directly visible when overflowCount is zero or negative", () => {
    expect(partitionHeaderNavItems(sample, 0)).toEqual({ visible: sample, overflow: [] });
    expect(partitionHeaderNavItems(sample, -3)).toEqual({ visible: sample, overflow: [] });
  });

  it("moves trailing items to overflow while preserving order and at least one visible link", () => {
    const split = partitionHeaderNavItems(sample, 2);
    expect(split.visible.map((item) => item.id)).toEqual(["academic-affairs", "curriculum", "teaching-assessment"]);
    expect(split.overflow.map((item) => item.id)).toEqual(["school-work", "student-life"]);

    const clamped = partitionHeaderNavItems(sample, 99);
    expect(clamped.visible.map((item) => item.id)).toEqual(["academic-affairs"]);
    expect(clamped.overflow.map((item) => item.id)).toEqual(["curriculum", "teaching-assessment", "school-work", "student-life"]);
  });
});
