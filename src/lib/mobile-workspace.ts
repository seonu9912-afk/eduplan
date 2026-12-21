"use client";
import { useCallback, useSyncExternalStore } from "react";

const serverSnapshot = (): boolean | null => null;

export function useWorkspaceMedia(query: string) {
  const subscribe = useCallback((notify: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", notify);
    return () => media.removeEventListener("change", notify);
  }, [query]);
  return useSyncExternalStore<boolean | null>(subscribe, () => window.matchMedia(query).matches, serverSnapshot);
}

export function useCompactWorkspace() {
  return useWorkspaceMedia("(max-width: 767px)");
}

export function desktopOnlyWorkspace(section:string,management=false,teachingManage=false){
  return ["settings","teachers","lesson-operations"].includes(section) || (management&&["curriculum","calendar","timetable"].includes(section)) || (section==="teaching"&&teachingManage);
}
export function mobileWorkspaceMenuVisible(section:string,assigned=false){
  return !assigned && !desktopOnlyWorkspace(section);
}
