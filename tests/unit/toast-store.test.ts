import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createToastStore,
  sanitizeFeedbackMessage,
  TOAST_DURATIONS,
  TOAST_EXIT_MS,
} from "../../src/lib/toast-store";

describe("toast-store lifecycle and priority", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T09:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("auto-dismisses success and info toasts after 3s plus 150ms exit animation", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });

    store.success("저장되었습니다.");
    expect(store.getSnapshot()?.tone).toBe("success");
    expect(store.getSnapshot()?.state).toBe("open");

    vi.advanceTimersByTime(TOAST_DURATIONS.success - 1);
    expect(store.getSnapshot()?.state).toBe("open");

    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()?.state).toBe("closing");

    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();

    store.info("변경 사항이 없습니다.");
    expect(store.getSnapshot()?.tone).toBe("info");
    vi.advanceTimersByTime(TOAST_DURATIONS.info + TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("auto-dismisses warning and error toasts after 5s plus exit animation", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });

    store.warning("필수 항목을 입력해 주세요.");
    vi.advanceTimersByTime(3500);
    expect(store.getSnapshot()?.state).toBe("open");

    vi.advanceTimersByTime(1500);
    expect(store.getSnapshot()?.state).toBe("closing");
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();

    store.error("저장하지 못했습니다.");
    vi.advanceTimersByTime(TOAST_DURATIONS.error - 1);
    expect(store.getSnapshot()?.state).toBe("open");
    vi.advanceTimersByTime(1 + TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("replaces active toast cleanly and resets timer even mid-exit without stale timer clobbering", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });

    const firstId = store.success("일정이 추가되었습니다.");
    vi.advanceTimersByTime(TOAST_DURATIONS.success);
    expect(store.getSnapshot()?.state).toBe("closing");

    // New toast arrives while the first toast is in its 150ms exit phase.
    vi.advanceTimersByTime(50);
    const secondId = store.info("변경 사항이 없습니다.");
    expect(secondId).not.toBe(firstId);
    expect(store.getSnapshot()?.state).toBe("open");
    expect(store.getSnapshot()?.message).toBe("변경 사항이 없습니다.");

    // Advancing past the first toast's old exit deadline must NOT remove the second toast.
    vi.advanceTimersByTime(200);
    expect(store.getSnapshot()?.id).toBe(secondId);
    expect(store.getSnapshot()?.state).toBe("open");

    // Second toast expires cleanly on its own 3s schedule.
    vi.advanceTimersByTime(TOAST_DURATIONS.info - 200 + TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("suppresses rapid duplicate toasts while keeping auto-dismiss alive", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });

    const id1 = store.success("저장되었습니다.");
    vi.advanceTimersByTime(500);
    const id2 = store.success("저장되었습니다.");
    expect(id2).toBe(id1);

    // Timer was refreshed at t=500ms, so at t=3100ms it is still open, and gone after t=3500ms+exit.
    vi.advanceTimersByTime(2600);
    expect(store.getSnapshot()?.state).toBe("open");
    vi.advanceTimersByTime(400 + TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("protects active error and warning toasts from being overwritten by lower-priority success/info", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });

    const errId = store.error("일정을 불러오지 못했습니다.");
    expect(store.success("저장되었습니다.")).toBeNull();
    expect(store.info("변경 사항이 없습니다.")).toBeNull();
    expect(store.warning("필수 항목을 입력해 주세요.")).toBeNull();
    expect(store.getSnapshot()?.id).toBe(errId);

    // Equal priority error CAN replace an active error.
    const errId2 = store.error("저장하지 못했습니다.");
    expect(errId2).not.toBe(errId);
    expect(store.getSnapshot()?.message).toBe("저장하지 못했습니다.");

    // Active warning blocks success/info, but allows higher-priority error.
    vi.advanceTimersByTime(TOAST_DURATIONS.error + TOAST_EXIT_MS);
    const warnId = store.warning("날짜를 선택해 주세요.");
    expect(store.success("저장되었습니다.")).toBeNull();
    expect(store.getSnapshot()?.id).toBe(warnId);
    const errOverWarn = store.error("저장하지 못했습니다.");
    expect(errOverWarn).not.toBeNull();
    expect(store.getSnapshot()?.tone).toBe("error");
    store.dispose();
  });

  it("immediately clears expired toasts when waking from a backgrounded/throttled tab", () => {
    let clock = 1_000_000;
    const store = createToastStore({
      now: () => clock,
      getExitMs: () => TOAST_EXIT_MS,
    });

    store.success("저장되었습니다.");
    expect(store.getSnapshot()?.state).toBe("open");

    // Simulate OS/tab sleep: wall clock advances 10 seconds without timers firing.
    clock += 10_000;
    store.syncClock();
    expect(store.getSnapshot()).toBeNull();

    // Verify partial background sleep reschedules exact remaining time.
    store.error("저장하지 못했습니다.");
    clock += 4_000;
    store.syncClock();
    expect(store.getSnapshot()?.state).toBe("open");
    vi.advanceTimersByTime(1_000 + TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("skips exit delay when prefers-reduced-motion returns 0ms", () => {
    const store = createToastStore({ getExitMs: () => 0 });
    store.success("저장되었습니다.");
    vi.advanceTimersByTime(TOAST_DURATIONS.success);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("sanitizes stack traces, technical error prefixes, decorative emoji, and excessive exclamation marks", () => {
    expect(sanitizeFeedbackMessage("Error: 저장하지 못했습니다!!!\n  at save (file.ts:12)")).toBe(
      "저장하지 못했습니다.",
    );
    expect(sanitizeFeedbackMessage("✅ 저장되었습니다!")).toBe("저장되었습니다.");
    expect(sanitizeFeedbackMessage("   ")).toBe("");
  });

  it("replaces action toasts even with identical messages so sequential undo handlers stay bound", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });
    const undoFirst = vi.fn();
    const undoSecond = vi.fn();

    const id1 = store.show({
      message: "할 일을 완료했습니다.",
      tone: "success",
      duration: 4000,
      action: { label: "실행 취소", onClick: undoFirst },
    });
    vi.advanceTimersByTime(300);
    const id2 = store.show({
      message: "할 일을 완료했습니다.",
      tone: "success",
      duration: 4000,
      action: { label: "실행 취소", onClick: undoSecond },
    });

    expect(id2).not.toBe(id1);
    expect(store.getSnapshot()?.action?.label).toBe("실행 취소");
    store.getSnapshot()?.action?.onClick();
    expect(undoFirst).not.toHaveBeenCalled();
    expect(undoSecond).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(4000 + TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });

  it("supports persistent toasts independent of tone and restores them after transient toasts expire", () => {
    const store = createToastStore({ getExitMs: () => TOAST_EXIT_MS });

    const persistId = store.show({
      key: "lesson-reminder",
      message: "2분 후 국어 · 1-1 · 2교시",
      tone: "info",
      persist: true,
      confirmLabel: "확인",
    });
    expect(persistId).not.toBeNull();
    expect(store.getSnapshot()?.persist).toBe(true);
    expect(store.getSnapshot()?.tone).toBe("info");

    // Persistent toast stays open indefinitely even after long intervals or clock sync.
    vi.advanceTimersByTime(60_000);
    store.syncClock();
    expect(store.getSnapshot()?.id).toBe(persistId);

    // Transient success toast displays and auto-dismisses, restoring the unconfirmed persistent toast.
    store.success("저장되었습니다.");
    expect(store.getSnapshot()?.message).toBe("저장되었습니다.");
    vi.advanceTimersByTime(TOAST_DURATIONS.success + TOAST_EXIT_MS);
    expect(store.getSnapshot()?.key).toBe("lesson-reminder");

    // Dismissing by key clears the persistent toast.
    store.dismissByKey("lesson-reminder");
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });
});

