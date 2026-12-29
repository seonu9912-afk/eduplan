import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/app/school-task-actions", () => ({
  saveSchoolTask: vi.fn(),
  changeSchoolTask: vi.fn(),
  saveSchoolTaskList: vi.fn(),
  deleteSchoolTaskList: vi.fn(),
  reorderSchoolTaskLists: vi.fn(),
}));

import {
  deleteSharedTaskList,
  moveSharedTaskToList,
  registerTaskPreviewAdapter,
  reorderSharedTaskLists,
  resetSharedTaskStoreForTest,
  saveSharedTaskList,
  syncTaskServerData,
  TASK_CHECK_MS,
  TASK_COLLAPSE_MS,
  TASK_UNDO_TOAST_MS,
  toggleSharedTaskComplete,
  type TaskScope,
} from "../../src/lib/task-client-store";
import { toastStore } from "../../src/lib/toast-store";
import type { SchoolTask, TaskData } from "../../src/lib/school-tasks";

const scope: TaskScope = {
  workspace: "16800000-0000-4000-8000-000000000010",
  year: "16800000-0000-4000-8000-000000000012",
  userId: "16800000-0000-4000-8000-000000000002",
};

const listA = "16800000-0000-4000-8000-000000000060";
const listB = "16800000-0000-4000-8000-000000000061";
const stamp = "2026-12-23T00:00:00Z";

function makeTask(partial: Partial<SchoolTask> & { id: string; title: string }): SchoolTask {
  return {
    workspace_id: scope.workspace,
    academic_year_id: scope.year,
    owner_id: scope.userId,
    author_name: null,
    kind: "personal",
    list_id: null,
    description: "",
    department: "",
    due_date: null,
    due_time: null,
    resources: [],
    submission_url: null,
    source_business_id: null,
    deadline_from_source: false,
    completed_at: null,
    cancelled_at: null,
    created_at: stamp,
    updated_at: stamp,
    version: 1,
    ...partial,
  };
}

function seedData(): TaskData {
  return {
    tasks: [
      makeTask({ id: "t1", title: "첫 번째 할 일" }),
      makeTask({ id: "t2", title: "두 번째 할 일", list_id: listA }),
      makeTask({ id: "td", title: "학교 배포 업무", kind: "distributed", author_name: "교무부장" }),
    ],
    recipients: [
      {
        workspace_id: scope.workspace,
        academic_year_id: scope.year,
        task_id: "td",
        teacher_id: "teacher-1",
        user_id: scope.userId,
        recipient_name: "김교사",
        assigned_at: stamp,
        completed_at: null,
        removed_at: null,
      },
    ],
    directory: [],
    lists: [
      { id: listA, workspace_id: scope.workspace, owner_id: scope.userId, name: "수업 준비", icon: "book", sort_order: 0, created_at: stamp, updated_at: stamp },
      { id: listB, workspace_id: scope.workspace, owner_id: scope.userId, name: "담임 업무", icon: "users", sort_order: 1, created_at: stamp, updated_at: stamp },
    ],
    listsSupported: true,
  };
}

describe("shared optimistic task client store", () => {
  afterEach(() => {
    resetSharedTaskStoreForTest();
    toastStore.dispose();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("handles optimistic completion, rapid sequential completions, unified 4s undo toast, and rollback on failure", async () => {
    vi.useFakeTimers();
    const calls: { id: string; version: number; completed?: boolean }[] = [];
    let failNext = false;

    registerTaskPreviewAdapter(scope, {
      changeTask: async (payload) => {
        if (payload.command === "complete") {
          calls.push({ id: payload.id, version: payload.version, completed: payload.completed });
        }
        if (failNext) {
          failNext = false;
          return { ok: false, error: "저장 실패 테스트" };
        }
        return { ok: true, data: undefined };
      },
    });

    syncTaskServerData(scope, seedData());

    // Complete t1 then rapidly complete t2 concurrently
    toggleSharedTaskComplete(scope, "t1", true, "첫 번째 할 일", { animate: true });
    const toast1 = toastStore.getSnapshot();
    expect(toast1?.message).toBe("‘첫 번째 할 일’ 완료");
    expect(toast1?.duration).toBe(TASK_UNDO_TOAST_MS);
    expect(toast1?.action?.label).toBe("실행 취소");

    toggleSharedTaskComplete(scope, "t2", true, "두 번째 할 일", { animate: true });
    const toast2 = toastStore.getSnapshot();
    expect(toast2?.message).toBe("‘두 번째 할 일’ 완료");

    // Advance past check + collapse animation timers
    await vi.advanceTimersByTimeAsync(TASK_CHECK_MS + TASK_COLLAPSE_MS + 10);

    // Click undo on toast2 -> specifically restores t2 with incremented version (version: 2), NOT t1!
    toast2?.action?.onClick();
    await vi.advanceTimersByTimeAsync(50);

    expect(calls).toEqual([
      { id: "t1", version: 1, completed: true },
      { id: "t2", version: 1, completed: true },
      { id: "t2", version: 2, completed: false },
    ]);

    // Rollback + error toast when server rejects a distributed completion
    failNext = true;
    toggleSharedTaskComplete(scope, "td", true, "학교 배포 업무", { animate: false });
    await vi.advanceTimersByTimeAsync(50);
    const errToast = toastStore.getSnapshot();
    expect(errToast?.tone).toBe("error");
    expect(errToast?.message).toBe("저장 실패 테스트");
  });

  it("blocks moving distributed tasks and handles custom list create/reorder/delete safely", async () => {
    registerTaskPreviewAdapter(scope, {
      changeTask: async () => ({ ok: true, data: undefined }),
      saveList: async (input) => ({ ok: true, data: input.id }),
      deleteList: async () => ({ ok: true, data: undefined }),
      reorderLists: async () => ({ ok: true, data: undefined }),
    });
    const data = seedData();
    syncTaskServerData(scope, data);

    const blocked = await moveSharedTaskToList(scope, data.tasks[2], listA);
    expect(blocked.ok).toBe(false);
    expect(toastStore.getSnapshot()?.tone).toBe("error");
    toastStore.dispose();

    const created = await saveSharedTaskList(scope, { name: "연구 활동", icon: "flask" });
    expect(created.ok).toBe(true);

    const reordered = await reorderSharedTaskLists(scope, [listB, listA]);
    expect(reordered.ok).toBe(true);

    const deleted = await deleteSharedTaskList(scope, listA);
    expect(deleted.ok).toBe(true);
    expect(toastStore.getSnapshot()?.message).toContain("개인 목록으로 이동");
  });
});
