"use client";
import { useEffect, useState } from "react";
import { currentLessonNotice } from "@/app/operations-actions";
import type { Context } from "@/lib/models";
/** The official sources are re-read even while another module has unsaved edits. */
export function LessonReminder({ context: c, showErrors }: { context: Context; showErrors: boolean }) {
  const [notice, setNotice] = useState({ message: "", error: false });
  const workspaceId = c.workspace.id,
    userId = c.userId,
    year = c.year?.year;
  useEffect(() => {
    if (!year) return;
    let disposed = false,
      busy = false,
      shown: Notification | null = null;
    const needsBackgroundPolling = () => {
      if (!("Notification" in window) || Notification.permission !== "granted")
        return false;
      try {
        return (
          localStorage.getItem(
            `eduplan-server-push:${workspaceId}:${userId}`,
          ) !== "true"
        );
      } catch {
        return false;
      }
    };
    const tick = async (allowHidden = false) => {
      if (busy || disposed) return;
      if (
        !allowHidden &&
        document.visibilityState === "hidden" &&
        !needsBackgroundPolling()
      )
        return;
      let lead = 5;
      try {
        const n = Number(
          localStorage.getItem(`eduplan-reminder:${workspaceId}:${userId}`) ??
            5,
        );
        if ([0, 1, 3, 5, 10, 15].includes(n)) lead = n;
      } catch {}
      if (lead <= 0) {
        shown?.close();
        shown = null;
        setNotice({ message: "", error: false });
        return;
      }
      busy = true;
      try {
        const result = await currentLessonNotice({ workspaceId, year, lead });
        if (disposed) return;
        shown?.close();
        shown = null;
        if (!result.ok) {
          setNotice({ message: result.error, error: true });
          return;
        }
        setNotice({ message: result.data?.title ?? "", error: false });
        if (
          !result.data ||
          !("Notification" in window) ||
          Notification.permission !== "granted"
        )
          return;
        const key = `eduplan-notified:${workspaceId}:${userId}`;
        try {
          if (
            localStorage.getItem(
              `eduplan-server-push:${workspaceId}:${userId}`,
            ) === "true" ||
            localStorage.getItem(key) === result.data.signature
          )
            return;
          shown = new Notification("다음 수업 안내", {
            body: "곧 수업이 시작됩니다. EduPlan에서 다음 수업을 확인하세요.",
            tag: `eduplan:${workspaceId}:${userId}`,
          });
          localStorage.setItem(key, result.data.signature);
        } catch {}
      } catch {
        if (!disposed)
          setNotice({
            message: "최신 수업 운영 정보를 확인하지 못해 수업 알림을 보류했습니다.",
            error: true,
          });
      } finally {
        busy = false;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void tick();
    };
    const onSettingsChange = () => void tick(true);
    const initial = window.setTimeout(() => void tick(), 0),
      timer = window.setInterval(() => void tick(), 30000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("eduplan-reminder-settings", onSettingsChange);
    return () => {
      disposed = true;
      window.clearTimeout(initial);
      window.clearInterval(timer);
      shown?.close();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("eduplan-reminder-settings", onSettingsChange);
    };
  }, [workspaceId, userId, year]);
  return notice.message && (showErrors || !notice.error) ? (
    <aside className="info-box no-print" role="status">
      {notice.message}
    </aside>
  ) : null;
}
