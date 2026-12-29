export type DialogTone = "default" | "destructive";

export interface ConfirmDialogOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

export interface AlertDialogOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
}

export type DialogRequest =
  | {
      id: number;
      kind: "confirm";
      title: string;
      description?: string;
      confirmLabel: string;
      cancelLabel: string;
      tone: DialogTone;
      resolve: (confirmed: boolean) => void;
    }
  | {
      id: number;
      kind: "alert";
      title: string;
      description?: string;
      confirmLabel: string;
      resolve: () => void;
    };

export interface DialogSnapshot {
  request: DialogRequest;
  open: boolean;
}

const DIALOG_EXIT_CLEANUP_MS = 180;

const DESTRUCTIVE_KEYWORDS = [
  "삭제",
  "버리고",
  "버릴까요",
  "지울까요",
  "비울까요",
  "폐기",
  "해제할까요",
  "제거할까요",
  "철회할까요",
  "취소할까요",
  "교체할까요",
  "복원할까요",
  "중지",
  "다시 작성할까요",
];

function inferTone(text: string): DialogTone {
  return DESTRUCTIVE_KEYWORDS.some((keyword) => text.includes(keyword))
    ? "destructive"
    : "default";
}

function normalizeMessagePair(raw: string, fallbackTitle: string): {
  title: string;
  description?: string;
} {
  const cleaned = raw.trim().replace(/!{2,}$/g, ".").replace(/!$/g, ".");
  const lines = cleaned
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    return {
      title: lines[0],
      description: lines.slice(1).join("\n"),
    };
  }
  const sentenceMatch = cleaned.match(/^(.+?[?.])\s+(.+)$/);
  if (sentenceMatch && sentenceMatch[1].length <= 44) {
    return {
      title: sentenceMatch[1],
      description: sentenceMatch[2],
    };
  }
  if (cleaned.length <= 44) {
    return { title: cleaned };
  }
  return {
    title: fallbackTitle,
    description: cleaned,
  };
}

function inferConfirmLabel(text: string, tone: DialogTone): string {
  if (text.includes("삭제")) return "삭제";
  if (text.includes("폐기")) return "폐기";
  if (text.includes("제거")) return "제거";
  if (text.includes("철회")) return "철회";
  if (text.includes("해제")) return "해제";
  if (text.includes("교체")) return "교체";
  if (text.includes("복원")) return "복원";
  if (text.includes("버리고") || text.includes("버릴까요")) return "버리고 이동";
  if (text.includes("지울까요") || text.includes("비울까요")) return "비우기";
  return tone === "destructive" ? "확인" : "확인";
}

export function createDialogStore() {
  let serial = 0;
  let current: DialogSnapshot | null = null;
  const queue: DialogRequest[] = [];
  let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  function emit() {
    listeners.forEach((listener) => listener());
  }

  function clearCleanupTimer() {
    if (cleanupTimer !== null) {
      globalThis.clearTimeout(cleanupTimer);
      cleanupTimer = null;
    }
  }

  function getExitMs(): number {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return 0;
    }
    return DIALOG_EXIT_CLEANUP_MS;
  }

  function pumpQueue() {
    if (current?.open) return;
    const next = queue.shift();
    if (!next) {
      current = null;
      emit();
      return;
    }
    clearCleanupTimer();
    current = { request: next, open: true };
    emit();
  }

  function enqueue(request: DialogRequest) {
    if (!current || !current.open) {
      clearCleanupTimer();
      current = { request, open: true };
      emit();
      return;
    }
    queue.push(request);
  }

  function confirm(input: ConfirmDialogOptions | string): Promise<boolean> {
    if (typeof window === "undefined") return Promise.resolve(false);
    const parsed: ConfirmDialogOptions =
      typeof input === "string"
        ? (() => {
            const pair = normalizeMessagePair(input, "작업을 진행하시겠습니까?");
            const tone = inferTone(input);
            const confirmLabel =
              input.includes("버리고 닫을까요")
                ? "닫기"
                : inferConfirmLabel(input, tone);
            return {
              ...pair,
              tone,
              confirmLabel,
              cancelLabel: "취소",
            };
          })()
        : input;

    const tone = parsed.tone ?? "default";
    return new Promise<boolean>((resolve) => {
      enqueue({
        id: ++serial,
        kind: "confirm",
        title: parsed.title,
        description: parsed.description,
        confirmLabel: parsed.confirmLabel ?? (tone === "destructive" ? "삭제" : "확인"),
        cancelLabel: parsed.cancelLabel ?? "취소",
        tone,
        resolve,
      });
    });
  }

  function alert(input: AlertDialogOptions | string): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    const parsed: AlertDialogOptions =
      typeof input === "string"
        ? {
            ...normalizeMessagePair(input, "안내"),
            confirmLabel: "확인",
          }
        : input;

    return new Promise<void>((resolve) => {
      enqueue({
        id: ++serial,
        kind: "alert",
        title: parsed.title,
        description: parsed.description,
        confirmLabel: parsed.confirmLabel ?? "확인",
        resolve,
      });
    });
  }

  function settle(result: boolean) {
    if (!current || !current.open) return;
    const active = current.request;
    current = { request: active, open: false };
    emit();

    if (active.kind === "confirm") {
      active.resolve(result);
    } else {
      active.resolve();
    }

    const exitMs = getExitMs();
    clearCleanupTimer();
    if (exitMs === 0) {
      pumpQueue();
      return;
    }
    const closedId = active.id;
    cleanupTimer = globalThis.setTimeout(() => {
      cleanupTimer = null;
      if (current && !current.open && current.request.id === closedId) {
        pumpQueue();
      }
    }, exitMs);
  }

  function dispose() {
    clearCleanupTimer();
    if (current?.open) {
      const active = current.request;
      if (active.kind === "confirm") active.resolve(false);
      else active.resolve();
    }
    while (queue.length) {
      const pending = queue.shift()!;
      if (pending.kind === "confirm") pending.resolve(false);
      else pending.resolve();
    }
    current = null;
    emit();
  }

  return {
    getSnapshot: (): DialogSnapshot | null => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    confirm,
    alert,
    settle,
    dispose,
  };
}

export const dialogStore = createDialogStore();

export function confirmDialog(
  input: ConfirmDialogOptions | string,
): Promise<boolean> {
  return dialogStore.confirm(input);
}

export function alertDialog(
  input: AlertDialogOptions | string,
): Promise<void> {
  return dialogStore.alert(input);
}
