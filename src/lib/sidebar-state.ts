"use client";

import { useCallback, useSyncExternalStore } from "react";

export const GLOBAL_SIDEBAR_STORAGE_KEY = "eduplan-sidebar-collapsed";

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function syncRootAttribute(collapsed: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.sidebarCollapsed = collapsed ? "true" : "false";
}

export function readGlobalSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GLOBAL_SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return document.documentElement.dataset.sidebarCollapsed === "true";
  }
}

export function writeGlobalSidebarCollapsed(collapsed: boolean): void {
  syncRootAttribute(collapsed);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(GLOBAL_SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // Preserve in-memory + document dataset state when storage is restricted.
    }
  }
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === GLOBAL_SIDEBAR_STORAGE_KEY) {
      syncRootAttribute(readGlobalSidebarCollapsed());
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Global EduPlan sidebar collapse state shared across all work screens and settings.
 * Independent of selected menu, active workspace, route changes, reloads, and sign-in/out.
 * Defaults to expanded (false) on first visit and only changes when the user explicitly toggles it.
 */
export function useGlobalSidebarCollapsed() {
  const collapsed = useSyncExternalStore(
    subscribe,
    readGlobalSidebarCollapsed,
    () => false,
  );

  const setCollapsed = useCallback((next: boolean) => {
    writeGlobalSidebarCollapsed(next);
  }, []);

  const toggleCollapsed = useCallback(() => {
    writeGlobalSidebarCollapsed(!readGlobalSidebarCollapsed());
  }, []);

  return { collapsed, setCollapsed, toggleCollapsed };
}
