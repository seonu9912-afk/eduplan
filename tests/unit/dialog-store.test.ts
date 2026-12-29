import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDialogStore } from "../../src/lib/dialog-store";

describe("dialog-store confirm and alert queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("resolves confirm true/false cleanly and preserves destructive tone inference", async () => {
    const store = createDialogStore();
    const p1 = store.confirm("선택한 일정을 삭제하시겠습니까?");
    const snap = store.getSnapshot();
    expect(snap?.open).toBe(true);
    expect(snap?.request.kind).toBe("confirm");
    if (snap?.request.kind === "confirm") {
      expect(snap.request.tone).toBe("destructive");
      expect(snap.request.confirmLabel).toBe("삭제");
    }

    store.settle(false);
    await expect(p1).resolves.toBe(false);
    expect(store.getSnapshot()?.open).toBe(false);

    vi.advanceTimersByTime(200);
    expect(store.getSnapshot()).toBeNull();

    const p2 = store.confirm({
      title: "변경 사항을 저장하시겠습니까?",
      description: "입력한 내용이 학교 일정에 반영됩니다.",
      confirmLabel: "저장",
      tone: "default",
    });
    expect(store.getSnapshot()?.open).toBe(true);
    store.settle(true);
    await expect(p2).resolves.toBe(true);
    store.dispose();
  });

  it("queues concurrent confirm and alert dialogs in FIFO order without dropping promises", async () => {
    const store = createDialogStore();
    const first = store.confirm({ title: "첫 번째 확인" });
    const second = store.alert({ title: "두 번째 안내", description: "내용 확인" });

    expect(store.getSnapshot()?.request.title).toBe("첫 번째 확인");
    store.settle(true);
    await expect(first).resolves.toBe(true);

    vi.advanceTimersByTime(200);
    expect(store.getSnapshot()?.open).toBe(true);
    expect(store.getSnapshot()?.request.kind).toBe("alert");
    expect(store.getSnapshot()?.request.title).toBe("두 번째 안내");

    store.settle(true);
    await expect(second).resolves.toBeUndefined();
    vi.advanceTimersByTime(200);
    expect(store.getSnapshot()).toBeNull();
    store.dispose();
  });
});
