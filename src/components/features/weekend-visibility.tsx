"use client";
import { useSyncExternalStore } from "react";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";

const changed = "eduplan:weekend-visibility";
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changed, notify);
  return () => { window.removeEventListener("storage", notify); window.removeEventListener(changed, notify); };
}
const serverSnapshot = () => true;
const fallback = new Map<string, boolean>();

export function useWeekendVisibility(workspaceId: string, userId: string) {
  const key = `eduplan:weekends:${workspaceId}:${userId}`;
  const showWeekends = useSyncExternalStore(subscribe, () => {
    if (fallback.has(key)) return fallback.get(key)!;
    try { return localStorage.getItem(key) !== "hidden"; } catch { return true; }
  }, serverSnapshot);
  function setShowWeekends(value: boolean) {
    try { localStorage.setItem(key, value ? "shown" : "hidden"); fallback.delete(key); }
    catch { fallback.set(key, value); }
    window.dispatchEvent(new Event(changed));
  }
  return { showWeekends, setShowWeekends };
}

export function WeekendToggle({ showWeekends, setShowWeekends, compact = false }: ReturnType<typeof useWeekendVisibility> & { compact?: boolean }) {
  const action = showWeekends ? "주말 숨기기" : "주말 표시";
  const StateIcon = showWeekends ? Check : Minus;
  return <Button type="button" variant="outline" size="sm" className="no-print" aria-label="주말 표시" aria-pressed={showWeekends}
    title={compact ? action : undefined} onClick={() => setShowWeekends(!showWeekends)}>
    {compact ? <><StateIcon size={14} aria-hidden="true" />주말</> : action}
  </Button>;
}
