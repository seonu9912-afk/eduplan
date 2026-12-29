"use client";

import { useCallback, useSyncExternalStore } from "react";

export type MergePreference = "ask" | "normal" | "sum";

export const MERGE_PREFERENCE_OPTIONS: {
  value: MergePreference;
  label: string;
  description: string;
}[] = [
  {
    value: "ask",
    label: "매번 묻기",
    description: "합산 가능한 숫자 범위 병합 시 일반·합산 미리보기를 선택합니다.",
  },
  {
    value: "normal",
    label: "일반 병합",
    description: "숫자 범위도 첫 셀 값만 표시하고 원본 값을 유지합니다.",
  },
  {
    value: "sum",
    label: "합산 병합",
    description: "합산 가능한 숫자 범위는 합계로 표시하고 원본 값을 유지합니다.",
  },
];

const CHANGE_EVENT = "eduplan:merge-preference-changed";
const memoryFallback = new Map<string, MergePreference>();

function storageKey(userId: string): string {
  return `eduplan:merge-preference:v1:${userId}`;
}

function normalizePref(raw: string | null | undefined): MergePreference {
  if (raw === "normal" || raw === "sum" || raw === "ask") return raw;
  return "ask";
}

/** Per-user merge preference keyed strictly by user ID (never device-global or display name). */
export function getMergePreference(userId: string | null | undefined): MergePreference {
  if (!userId) return "ask";
  const key = storageKey(userId);
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) return normalizePref(stored);
    } catch {
      // Fall back to in-memory per-user map when storage is unavailable
    }
  }
  return memoryFallback.get(key) ?? "ask";
}

export function setMergePreference(
  userId: string | null | undefined,
  preference: MergePreference,
): void {
  if (!userId) return;
  const key = storageKey(userId);
  const next = normalizePref(preference);
  memoryFallback.set(key, next);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // Memory fallback already updated
    }
    window.dispatchEvent(
      new CustomEvent(CHANGE_EVENT, { detail: { userId, preference: next } }),
    );
  }
}

export function useMergePreference(userId: string | null | undefined) {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!userId || typeof window === "undefined") return () => {};
      const key = storageKey(userId);
      const onChange = (event: Event) => {
        const detail = (event as CustomEvent<{ userId?: string }>).detail;
        if (detail?.userId === userId) onStoreChange();
      };
      const onStorage = (event: StorageEvent) => {
        if (event.key === key) onStoreChange();
      };
      window.addEventListener(CHANGE_EVENT, onChange);
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener(CHANGE_EVENT, onChange);
        window.removeEventListener("storage", onStorage);
      };
    },
    [userId],
  );

  const preference = useSyncExternalStore(
    subscribe,
    () => getMergePreference(userId),
    () => "ask",
  );

  const update = useCallback(
    (next: MergePreference) => {
      setMergePreference(userId, next);
    },
    [userId],
  );

  return [preference, update] as const;
}
