"use client";
import { useEffect, useState } from "react";
import { markOperationRead } from "@/app/operations-actions";
import { toast } from "@/lib/toast-store";
import type { Context } from "@/lib/models";
import type { PublishedChange } from "@/lib/published-changes";
import type { TeachingDeadlineData } from "@/lib/teaching-submissions";

type Reminder = TeachingDeadlineData["alerts"][number];
export function reminderId(item: Reminder) {
  return `deadline:${item.course_id}:${item.scope}:${item.kind}:${item.due_date ?? ""}`;
}

function readIds(key: string): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids)) return ids.filter((id): id is string => typeof id === "string");
  } catch { /* Storage may be disabled. */ }
  return [];
}

/** One read state for the bell, sheet and settings page. Never store notification text. */
export function useNotificationFeed(c: Context) {
  const key = `eduplan:published-changes:${c.workspace.id}:${c.year?.id}:${c.userId}`;
  const [local, setLocal] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [compared, setCompared] = useState<{ source: Context; items: PublishedChange[] }>();
  const [failed, setFailed] = useState<Context>();
  const needsComparison = (c.schoolPublications?.length ?? 0) > 1 ||
    (c.operations?.effectiveTimetables?.length ?? 0) > 1 || !!c.sharedWork?.changes.length;

  useEffect(() => {
    const load = () => {
      const ids = readIds(key);
      setLocal(old => !old.length && !ids.length ? old : ids);
    };
    const onStorage = (e: StorageEvent) => { if (e.key === key || e.key === null) load(); };
    const timer = window.setTimeout(load, 0);
    window.addEventListener("storage", onStorage);
    return () => { window.clearTimeout(timer); window.removeEventListener("storage", onStorage); };
  }, [key]);

  // Annual comparisons used to run synchronously on the server AND during hydration
  // of every menu, even when the sheet was closed.
  useEffect(() => {
    if (!needsComparison) return;
    let cancelled = false;
    const compare = () => {
      void import("@/lib/published-changes").then(({ publishedChanges }) => {
        if (!cancelled) setCompared({ source: c, items: publishedChanges(c) });
      }).catch(() => { if (!cancelled) setFailed(c); });
    };
    const cancel = typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(compare, { timeout: 800 })
      : window.setTimeout(compare, 0);
    return () => {
      cancelled = true;
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(cancel);
      else window.clearTimeout(cancel);
    };
  }, [c, needsComparison]);

  const items = compared?.source === c ? compared.items : [];
  const seen = new Set(local);
  const operations = c.operations?.notifications ?? [];
  const reminders = c.teachingDeadlines?.alerts ?? [];
  const unreadLocal = [...items.map(item => item.id), ...reminders.map(reminderId)].filter(id => !seen.has(id));
  const unreadServer = operations.filter(n => !n.read_at && !confirmed.includes(n.id)).map(n => n.id);
  const unread = new Set([...unreadLocal, ...unreadServer]);

  function markRead(id?: string) {
    const localIds = id ? unreadLocal.filter(key => key === id) : unreadLocal;
    const serverIds = id ? unreadServer.filter(key => key === id) : unreadServer;
    if (localIds.length) {
      const next = [...new Set([...readIds(key), ...local, ...localIds])];
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the in-memory state. */ }
      setLocal(next);
    }
    if (!serverIds.length) return;
    setConfirmed(old => [...old, ...serverIds]);
    const rollback = () => {
      setConfirmed(old => old.filter(value => !serverIds.includes(value)));
      toast.error("읽음 상태를 저장하지 못했습니다. 다시 시도해 주세요.");
    };
    void markOperationRead({ workspaceId: c.workspace.id, ids: serverIds })
      .then(result => { if (!result.ok) rollback(); }, rollback);
  }
  return { items, operations, reminders, unread, markRead, failed: failed === c,
    loading: needsComparison && compared?.source !== c && failed !== c };
}
export type NotificationFeed = ReturnType<typeof useNotificationFeed>;
