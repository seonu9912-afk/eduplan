// Explicit dependencies for mutations. Home also displays recent activity.
export const workspaceSections = [
  "home", "calendar", "curriculum", "plans", "settings", "people", "teaching",
] as const;

export const refreshSections = {
  event: ["home", "calendar", "plans", "teaching"],
  curriculum: ["home", "curriculum", "calendar", "teaching"],
  invitation: ["home", "people"],
  annual: ["home", "calendar", "plans", "teaching"],
  teaching: ["home", "teaching"],
  workspace: workspaceSections,
} as const;

export type WorkspaceChange = keyof typeof refreshSections;

export function workspaceRefreshPaths(workspaceId: string, change: WorkspaceChange) {
  return refreshSections[change].map(section => `/app/${workspaceId}/${section}`);
}
