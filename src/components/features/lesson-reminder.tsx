"use client";
import { useEffect, useRef } from "react";
import { currentLessonNotice } from "@/app/operations-actions";
import { toast } from "@/lib/toast-store";
import type { Context } from "@/lib/models";

const REMINDER_OPTIONS = [0, 1, 2, 3, 5, 10, 15];
const DEFAULT_REMINDER_LEAD = 2;
const LESSON_TOAST_KEY = "lesson-reminder";
const LESSON_ERROR_TOAST_KEY = "lesson-reminder-error";

/** The official sources are re-read even while another module has unsaved edits. */
export function LessonReminder({
  context: c,
  showErrors,
}: {
  context: Context;
  showErrors: boolean;
}) {
  const workspaceId = c.workspace.id;
  const userId = c.userId;
  const year = c.year?.year;
  const confirmedSignatureRef = useRef<string>("");

  useEffect(() => {
    if (!year) return;
    let disposed = false;
    let busy = false;
    let shown: Notification | null = null;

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
      let lead = DEFAULT_REMINDER_LEAD;
      try {
        const stored = localStorage.getItem(
          `eduplan-reminder:${workspaceId}:${userId}`,
        );
        if (stored !== null) {
          const n = Number(stored);
          if (REMINDER_OPTIONS.includes(n)) lead = n;
        }
      } catch {}
      if (lead <= 0) {
        shown?.close();
        shown = null;
        toast.dismissByKey(LESSON_TOAST_KEY);
        toast.dismissByKey(LESSON_ERROR_TOAST_KEY);
        return;
      }
      busy = true;
      try {
        const result = await currentLessonNotice({ workspaceId, year, lead });
        if (disposed) return;
        shown?.close();
        shown = null;
        if (!result.ok) {
          toast.dismissByKey(LESSON_TOAST_KEY);
          if (showErrors) {
            toast.show({
              key: LESSON_ERROR_TOAST_KEY,
              message: result.error,
              tone: "warning",
              persist: true,
              confirmLabel: "확인",
            });
          }
          return;
        }
        toast.dismissByKey(LESSON_ERROR_TOAST_KEY);
        if (!result.data) {
          toast.dismissByKey(LESSON_TOAST_KEY);
          return;
        }
        const signature = result.data.signature;
        if (confirmedSignatureRef.current !== signature) {
          toast.show({
            key: LESSON_TOAST_KEY,
            message: result.data.title,
            tone: "info",
            persist: true,
            confirmLabel: "확인",
            onConfirm: () => {
              confirmedSignatureRef.current = signature;
            },
          });
        }
        if (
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
        if (!disposed && showErrors) {
          toast.show({
            key: LESSON_ERROR_TOAST_KEY,
            message:
              "최신 수업 운영 정보를 확인하지 못해 수업 알림을 보류했습니다.",
            tone: "warning",
            persist: true,
            confirmLabel: "확인",
          });
        }
      } finally {
        busy = false;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void tick();
    };
    const onSettingsChange = () => {
      confirmedSignatureRef.current = "";
      void tick(true);
    };
    const initial = window.setTimeout(() => void tick(), 0);
    const timer = window.setInterval(() => void tick(), 60000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("eduplan-reminder-settings", onSettingsChange);
    return () => {
      disposed = true;
      window.clearTimeout(initial);
      window.clearInterval(timer);
      shown?.close();
      toast.dismissByKey(LESSON_TOAST_KEY);
      toast.dismissByKey(LESSON_ERROR_TOAST_KEY);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("eduplan-reminder-settings", onSettingsChange);
    };
  }, [workspaceId, userId, year, showErrors]);

  return null;
}
