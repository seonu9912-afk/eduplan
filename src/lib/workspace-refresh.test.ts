import { describe, expect, it } from "vitest";
import { workspaceRefreshPaths, refreshSections, workspaceSections } from "./workspace-refresh";

describe("workspace refresh dependencies", () => {
  const workspace = "school-a";
  it("keeps all related plans current after event changes", () => {
    expect(workspaceRefreshPaths(workspace, "event")).toEqual([
      "/app/school-a/home", "/app/school-a/calendar",
      "/app/school-a/plans", "/app/school-a/teaching",
    ]);
  });
  it("preserves curriculum and academic calendar links", () => {
    expect(refreshSections.curriculum).toContain("calendar");
    expect(refreshSections.curriculum).toContain("teaching");
    expect(refreshSections.annual).toContain("plans");
    expect(refreshSections.annual).toContain("teaching");
  });
  it("limits invitation and teaching changes to their relevant pages and activity feed", () => {
    expect(refreshSections.invitation).toEqual(["home", "people"]);
    expect(refreshSections.teaching).toEqual(["home", "teaching"]);
  });
  it("refreshes all sections in the affected workspace for shared metadata", () => {
    expect(workspaceRefreshPaths(workspace, "workspace"))
      .toEqual(workspaceSections.map(section => `/app/${workspace}/${section}`));
  });
  it("does not invalidate the global layout or other workspaces", () => {
    for (const change of Object.keys(refreshSections) as (keyof typeof refreshSections)[]) {
      const paths = workspaceRefreshPaths(workspace, change);
      expect(new Set(paths).size).toBe(paths.length);
      expect(paths.every(path => path.startsWith("/app/school-a/"))).toBe(true);
    }
  });
});
