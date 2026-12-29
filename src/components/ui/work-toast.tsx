"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { AlertTriangle, CheckCircle2, CircleX, Info } from "lucide-react";
import {
  toast,
  toastStore,
  type ToastAction,
  type ToastEntry,
  type ToastInput,
  type ToastShortcutOptions,
  type ToastTone,
} from "@/lib/toast-store";

export type { ToastAction, ToastEntry, ToastInput, ToastShortcutOptions, ToastTone };
export { toast, toastStore };

export interface ToastApi {
  show: (input: ToastInput | string) => number | null;
  success: (message: string, options?: ToastShortcutOptions) => number | null;
  info: (message: string, options?: ToastShortcutOptions) => number | null;
  warning: (message: string, options?: ToastShortcutOptions) => number | null;
  error: (message: string, options?: ToastShortcutOptions) => number | null;
  dismiss: (id?: number) => void;
  dismissByKey: (key: string) => void;
}

type LegacyWorkToastPublisher = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<ToastApi | null>(null);
const WorkToastContext = createContext<LegacyWorkToastPublisher | null>(null);

const subscribeHydration = () => () => {};

function useIsMounted() {
  return useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  return ctx ?? toast;
}

/** Backward-compatible publisher hook; defaults to a success capsule toast. */
export const useWorkToast = () => useContext(WorkToastContext);

function ToastIcon({ tone }: { tone: ToastTone }) {
  switch (tone) {
    case "info":
      return <Info className="ep-toast-icon" size={18} aria-hidden="true" />;
    case "warning":
      return (
        <AlertTriangle className="ep-toast-icon" size={18} aria-hidden="true" />
      );
    case "error":
      return <CircleX className="ep-toast-icon" size={18} aria-hidden="true" />;
    case "success":
    default:
      return (
        <CheckCircle2 className="ep-toast-icon" size={18} aria-hidden="true" />
      );
  }
}

export function Toast({ entry }: { entry: ToastEntry }) {
  const assertive = entry.tone === "error" || entry.tone === "warning";
  const showConfirm = entry.persist || Boolean(entry.confirmLabel);
  const hasAction = Boolean(entry.action) || showConfirm;
  return (
    <div className="ep-toast-viewport no-print">
      <div
        key={entry.id}
        className="ep-toast ep-work-toast"
        data-slot="toast"
        data-tone={entry.tone}
        data-state={entry.state}
        data-persist={entry.persist ? "true" : undefined}
        data-has-action={hasAction ? "true" : undefined}
        role={assertive ? "alert" : "status"}
        aria-live={assertive ? "assertive" : "polite"}
        aria-atomic="true"
      >
        <ToastIcon tone={entry.tone} />
        <span className="ep-toast-message">{entry.message}</span>
        {hasAction && (
          <span className="ep-toast-actions">
            {entry.action && (
              <button
                type="button"
                className="ep-toast-action"
                onClick={() => {
                  const fn = entry.action?.onClick;
                  toastStore.dismiss(entry.id);
                  fn?.();
                }}
              >
                {entry.action.label}
              </button>
            )}
            {showConfirm && (
              <button
                type="button"
                className="ep-toast-action ep-toast-confirm"
                onClick={() => {
                  const fn = entry.onConfirm;
                  toastStore.dismiss(entry.id);
                  fn?.();
                }}
              >
                {entry.confirmLabel ?? "확인"}
              </button>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Single root toast provider for the entire application.
 * Keeps auto-dismiss timers synchronized across route transitions and background tab pauses,
 * and renders via a body portal so container overflow/z-index cannot clip notifications.
 */
export function ToastProvider({
  children,
  dialogHost,
}: {
  children: ReactNode;
  dialogHost?: ReactNode;
}) {
  const pathname = usePathname();
  const mounted = useIsMounted();
  const entry = useSyncExternalStore(
    toastStore.subscribe,
    toastStore.getSnapshot,
    () => null,
  );

  useEffect(() => {
    const sync = () => {
      if (typeof document === "undefined" || !document.hidden) {
        toastStore.syncClock();
      }
    };
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  // Re-verify remaining deadline on route changes so expired toasts never linger
  // while allowing fresh save-and-navigate notifications to complete their remaining duration.
  useEffect(() => {
    toastStore.syncClock();
  }, [pathname]);

  const api = useMemo<ToastApi>(
    () => ({
      show: (input) => toastStore.show(input),
      success: (message, duration) => toastStore.success(message, duration),
      info: (message, duration) => toastStore.info(message, duration),
      warning: (message, duration) => toastStore.warning(message, duration),
      error: (message, duration) => toastStore.error(message, duration),
      dismiss: (id) => toastStore.dismiss(id),
      dismissByKey: (key) => toastStore.dismissByKey(key),
    }),
    [],
  );

  const legacyPublish = useCallback<LegacyWorkToastPublisher>(
    (message, tone = "success") => {
      toastStore.show({ message, tone });
    },
    [],
  );

  return (
    <ToastContext.Provider value={api}>
      <WorkToastContext.Provider value={legacyPublish}>
        {children}
        {dialogHost}
        {mounted && entry ? createPortal(<Toast entry={entry} />, document.body) : null}
      </WorkToastContext.Provider>
    </ToastContext.Provider>
  );
}

export const WorkToastProvider = ToastProvider;
