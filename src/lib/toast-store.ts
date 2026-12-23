export type ToastTone = "success" | "info" | "warning" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  message: string;
  tone?: ToastTone;
  duration?: number;
  action?: ToastAction;
}

export interface ToastEntry {
  id: number;
  message: string;
  tone: ToastTone;
  state: "open" | "closing";
  createdAt: number;
  expiresAt: number;
  duration: number;
  action?: ToastAction;
}

export const TOAST_DURATIONS: Record<ToastTone, number> = {
  success: 3000,
  info: 3000,
  warning: 5000,
  error: 5000,
};

export const TOAST_EXIT_MS = 150;
export const TOAST_DUPLICATE_WINDOW_MS = 1200;

const TOAST_PRIORITY: Record<ToastTone, number> = {
  success: 1,
  info: 1,
  warning: 2,
  error: 3,
};

type TimerHandle = ReturnType<typeof setTimeout>;

export interface ToastStoreOptions {
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => TimerHandle;
  clearTimer?: (handle: TimerHandle) => void;
  getExitMs?: () => number;
}

/**
 * Normalize user-facing feedback text without stripping domain explanations.
 * Removes accidental stack traces, leading decorative emoji, or excessive exclamation marks.
 */
export function sanitizeFeedbackMessage(raw: string): string {
  const firstMeaningful = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^at\s+\S+/.test(line))
    .join(" ");
  let text = firstMeaningful
    .replace(/^(?:Error|TypeError|SyntaxError|ReferenceError):\s*/i, "")
    .replace(/^[✅✔⚠️❌❗🎉💡🔔]+\s*/u, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!text) return "";
  // Collapse excessive exclamation marks to a calm period.
  text = text.replace(/!{2,}$/g, ".").replace(/!$/g, ".");
  return text;
}

export function createToastStore(options: ToastStoreOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const setTimer =
    options.setTimer ??
    ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms));
  const clearTimer =
    options.clearTimer ??
    ((handle: TimerHandle) => globalThis.clearTimeout(handle));
  const getExitMs =
    options.getExitMs ??
    (() => {
      if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        return 0;
      }
      return TOAST_EXIT_MS;
    });

  let current: ToastEntry | null = null;
  let serial = 0;
  let autoDismissTimer: TimerHandle | null = null;
  let exitTimer: TimerHandle | null = null;
  const listeners = new Set<() => void>();

  function emit() {
    listeners.forEach((listener) => listener());
  }

  function clearTimers() {
    if (autoDismissTimer !== null) {
      clearTimer(autoDismissTimer);
      autoDismissTimer = null;
    }
    if (exitTimer !== null) {
      clearTimer(exitTimer);
      exitTimer = null;
    }
  }

  function scheduleAutoDismiss(entryId: number, delayMs: number) {
    if (autoDismissTimer !== null) {
      clearTimer(autoDismissTimer);
      autoDismissTimer = null;
    }
    autoDismissTimer = setTimer(() => {
      autoDismissTimer = null;
      beginDismiss(entryId);
    }, Math.max(0, delayMs));
  }

  function beginDismiss(targetId?: number) {
    if (!current) return;
    if (targetId !== undefined && current.id !== targetId) return;
    if (current.state === "closing") return;

    if (autoDismissTimer !== null) {
      clearTimer(autoDismissTimer);
      autoDismissTimer = null;
    }

    const exitMs = Math.max(0, getExitMs());
    if (exitMs === 0) {
      clearTimers();
      current = null;
      emit();
      return;
    }

    const closingId = current.id;
    current = { ...current, state: "closing" };
    emit();

    if (exitTimer !== null) {
      clearTimer(exitTimer);
    }
    exitTimer = setTimer(() => {
      exitTimer = null;
      if (current?.id === closingId) {
        current = null;
        emit();
      }
    }, exitMs);
  }

  function show(input: ToastInput | string): number | null {
    const normalizedInput: ToastInput =
      typeof input === "string" ? { message: input, tone: "success" } : input;
    const message = sanitizeFeedbackMessage(normalizedInput.message);
    if (!message) return null;

    const tone: ToastTone = normalizedInput.tone ?? "success";
    const duration = Math.max(
      1000,
      normalizedInput.duration ?? TOAST_DURATIONS[tone],
    );
    const timestamp = now();

    // Expire any stale open toast whose deadline has already elapsed.
    if (current && current.state === "open" && timestamp >= current.expiresAt) {
      clearTimers();
      current = null;
    }

    // Protect active warning/error from being overwritten immediately by routine success/info.
    if (
      current &&
      current.state === "open" &&
      timestamp < current.expiresAt &&
      TOAST_PRIORITY[tone] < TOAST_PRIORITY[current.tone]
    ) {
      return null;
    }

    // Suppress rapid duplicate re-announcements of the exact same open toast (when no action callback is attached).
    if (
      !normalizedInput.action &&
      current &&
      current.state === "open" &&
      !current.action &&
      current.tone === tone &&
      current.message === message &&
      timestamp - current.createdAt < TOAST_DUPLICATE_WINDOW_MS
    ) {
      const nextExpiresAt = timestamp + duration;
      current = {
        ...current,
        expiresAt: nextExpiresAt,
        duration,
      };
      scheduleAutoDismiss(current.id, duration);
      emit();
      return current.id;
    }

    // Replace active or exiting toast cleanly — canceling any pending exit timer prevents stale cleanup.
    clearTimers();
    const id = ++serial;
    current = {
      id,
      message,
      tone,
      state: "open",
      createdAt: timestamp,
      expiresAt: timestamp + duration,
      duration,
      action: normalizedInput.action,
    };
    scheduleAutoDismiss(id, duration);
    emit();
    return id;
  }

  function dismiss(targetId?: number) {
    beginDismiss(targetId);
  }

  function syncClock() {
    if (!current) return;
    const timestamp = now();
    if (current.state === "closing") {
      clearTimers();
      current = null;
      emit();
      return;
    }
    const remaining = current.expiresAt - timestamp;
    if (remaining <= 0) {
      // Already expired while tab was backgrounded/throttled: remove cleanly.
      clearTimers();
      current = null;
      emit();
      return;
    }
    scheduleAutoDismiss(current.id, remaining);
  }

  function dispose() {
    clearTimers();
    current = null;
    emit();
  }

  return {
    getSnapshot: (): ToastEntry | null => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    show,
    success: (message: string, duration?: number) =>
      show({ message, tone: "success", duration }),
    info: (message: string, duration?: number) =>
      show({ message, tone: "info", duration }),
    warning: (message: string, duration?: number) =>
      show({ message, tone: "warning", duration }),
    error: (message: string, duration?: number) =>
      show({ message, tone: "error", duration }),
    dismiss,
    syncClock,
    dispose,
  };
}

export const toastStore = createToastStore();

export const toast = {
  show: (input: ToastInput | string) => toastStore.show(input),
  success: (message: string, duration?: number) =>
    toastStore.success(message, duration),
  info: (message: string, duration?: number) =>
    toastStore.info(message, duration),
  warning: (message: string, duration?: number) =>
    toastStore.warning(message, duration),
  error: (message: string, duration?: number) =>
    toastStore.error(message, duration),
  dismiss: (id?: number) => toastStore.dismiss(id),
};
