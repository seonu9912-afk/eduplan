export type ToastTone = "success" | "info" | "warning" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  message: string;
  tone?: ToastTone;
  duration?: number;
  /** When true, toast stays visible until explicitly confirmed/dismissed, independent of tone. */
  persist?: boolean;
  /** Optional stable key to update or dismiss a stateful notification without affecting others. */
  key?: string;
  /** Label for the confirm/dismiss button on persistent toasts (defaults to "확인"). */
  confirmLabel?: string;
  /** Optional callback invoked when the confirm button is clicked (never implies server save). */
  onConfirm?: () => void;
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
  persist: boolean;
  key?: string;
  confirmLabel?: string;
  onConfirm?: () => void;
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
  // Queue of unconfirmed persistent toasts preserved behind transient/newer notices.
  let persistedQueue: ToastEntry[] = [];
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
    if (!Number.isFinite(delayMs)) return;
    autoDismissTimer = setTimer(() => {
      autoDismissTimer = null;
      beginDismiss(entryId);
    }, Math.max(0, delayMs));
  }

  function restoreNextPersisted() {
    if (persistedQueue.length === 0) {
      current = null;
      return;
    }
    const next = persistedQueue.pop()!;
    current = { ...next, state: "open" };
  }

  function beginDismiss(targetId?: number) {
    if (!current) return;
    if (targetId !== undefined && current.id !== targetId) {
      const idx = persistedQueue.findIndex((item) => item.id === targetId);
      if (idx !== -1) persistedQueue.splice(idx, 1);
      return;
    }
    if (current.state === "closing") return;

    if (autoDismissTimer !== null) {
      clearTimer(autoDismissTimer);
      autoDismissTimer = null;
    }

    const exitMs = Math.max(0, getExitMs());
    if (exitMs === 0) {
      clearTimers();
      restoreNextPersisted();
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
        restoreNextPersisted();
        emit();
      }
    }, exitMs);
  }

  function dismissByKey(key: string) {
    if (!key) return;
    persistedQueue = persistedQueue.filter((item) => item.key !== key);
    if (current?.key === key) {
      beginDismiss(current.id);
    }
  }

  function show(input: ToastInput | string): number | null {
    const normalizedInput: ToastInput =
      typeof input === "string" ? { message: input, tone: "success" } : input;
    const message = sanitizeFeedbackMessage(normalizedInput.message);
    if (!message) return null;

    const tone: ToastTone = normalizedInput.tone ?? "success";
    const persist = Boolean(normalizedInput.persist);
    const duration = persist
      ? Number.POSITIVE_INFINITY
      : Math.max(1000, normalizedInput.duration ?? TOAST_DURATIONS[tone]);
    const timestamp = now();
    const key = normalizedInput.key;

    // Expire any stale open transient toast whose deadline has already elapsed.
    if (
      current &&
      current.state === "open" &&
      !current.persist &&
      timestamp >= current.expiresAt
    ) {
      clearTimers();
      restoreNextPersisted();
    }

    // Update existing keyed toast in place (either active or queued).
    if (key) {
      if (current && current.key === key && current.state === "open") {
        clearTimers();
        const nextExpiresAt = persist
          ? Number.POSITIVE_INFINITY
          : timestamp + duration;
        current = {
          ...current,
          message,
          tone,
          persist,
          duration,
          expiresAt: nextExpiresAt,
          confirmLabel: normalizedInput.confirmLabel ?? (persist ? "확인" : undefined),
          onConfirm: normalizedInput.onConfirm,
          action: normalizedInput.action,
        };
        if (!persist) scheduleAutoDismiss(current.id, duration);
        emit();
        return current.id;
      }
      persistedQueue = persistedQueue.filter((item) => item.key !== key);
    }

    // Protect active warning/error from being overwritten immediately by routine success/info
    // (unless the incoming notice is itself persistent, in which case queue or show by priority).
    if (
      current &&
      current.state === "open" &&
      (current.persist || timestamp < current.expiresAt) &&
      TOAST_PRIORITY[tone] < TOAST_PRIORITY[current.tone]
    ) {
      if (persist) {
        const queuedId = ++serial;
        persistedQueue.push({
          id: queuedId,
          message,
          tone,
          state: "open",
          createdAt: timestamp,
          expiresAt: Number.POSITIVE_INFINITY,
          duration: Number.POSITIVE_INFINITY,
          persist: true,
          key,
          confirmLabel: normalizedInput.confirmLabel ?? "확인",
          onConfirm: normalizedInput.onConfirm,
          action: normalizedInput.action,
        });
        return queuedId;
      }
      return null;
    }

    // Suppress rapid duplicate re-announcements of the exact same open toast (when no action callback is attached).
    if (
      !normalizedInput.action &&
      !persist &&
      current &&
      current.state === "open" &&
      !current.persist &&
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

    // Preserve any active unconfirmed persistent toast so transient notifications never permanently erase it.
    if (current && current.state === "open" && current.persist) {
      persistedQueue = persistedQueue.filter(
        (item) => item.id !== current!.id && (!current!.key || item.key !== current!.key),
      );
      persistedQueue.push(current);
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
      expiresAt: persist ? Number.POSITIVE_INFINITY : timestamp + duration,
      duration,
      persist,
      key,
      confirmLabel: normalizedInput.confirmLabel ?? (persist ? "확인" : undefined),
      onConfirm: normalizedInput.onConfirm,
      action: normalizedInput.action,
    };
    if (!persist) {
      scheduleAutoDismiss(id, duration);
    }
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
      restoreNextPersisted();
      emit();
      return;
    }
    if (current.persist) return;
    const remaining = current.expiresAt - timestamp;
    if (remaining <= 0) {
      // Already expired while tab was backgrounded/throttled: remove cleanly.
      clearTimers();
      restoreNextPersisted();
      emit();
      return;
    }
    scheduleAutoDismiss(current.id, remaining);
  }

  function dispose() {
    clearTimers();
    current = null;
    persistedQueue = [];
    emit();
  }

  type ToastShortcutOptions = number | Omit<ToastInput, "message" | "tone">;
  const shortcut = (tone: ToastTone) => (message: string, opts?: ToastShortcutOptions) =>
    show(typeof opts === "number" ? { message, tone, duration: opts } : { ...opts, message, tone });

  return {
    getSnapshot: (): ToastEntry | null => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    show,
    success: shortcut("success"),
    info: shortcut("info"),
    warning: shortcut("warning"),
    error: shortcut("error"),
    dismiss,
    dismissByKey,
    syncClock,
    dispose,
  };
}

export const toastStore = createToastStore();
export type ToastShortcutOptions = number | Omit<ToastInput, "message" | "tone">;

export const toast = {
  show: (input: ToastInput | string) => toastStore.show(input),
  success: (message: string, opts?: ToastShortcutOptions) =>
    toastStore.success(message, opts),
  info: (message: string, opts?: ToastShortcutOptions) =>
    toastStore.info(message, opts),
  warning: (message: string, opts?: ToastShortcutOptions) =>
    toastStore.warning(message, opts),
  error: (message: string, opts?: ToastShortcutOptions) =>
    toastStore.error(message, opts),
  dismiss: (id?: number) => toastStore.dismiss(id),
  dismissByKey: (key: string) => toastStore.dismissByKey(key),
};
