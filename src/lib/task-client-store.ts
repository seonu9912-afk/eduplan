"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  changeSchoolTask,
  setPersonalTaskFlag,
  deleteSchoolTaskList,
  reorderSchoolTaskLists,
  saveSchoolTask,
  saveSchoolTaskList,
} from "@/app/school-task-actions";
import { toast } from "@/lib/toast-store";
import {
  sortCustomTaskLists,
  type SchoolTask,
  type SchoolTaskList,
  type TaskData,
  type TaskListIcon,
} from "@/lib/school-tasks";
import type { Result } from "@/lib/models";

export type TaskCompletionPhase = "check" | "collapse";

export type TaskScope = {
  workspace: string;
  year: string;
  userId: string;
};

export type TaskMutationAdapter = {
  flagTask?: typeof setPersonalTaskFlag;
  saveTask?: (input: SaveTaskPayload) => Promise<Result<string>>;
  changeTask?: (input: ChangeTaskPayload) => Promise<Result>;
  saveList?: (input: { workspace: string; id: string; name: string; icon: TaskListIcon }) => Promise<Result<string>>;
  deleteList?: (input: { workspace: string; id: string }) => Promise<Result>;
  reorderLists?: (input: { workspace: string; orderedIds: string[] }) => Promise<Result>;
};

export type SaveTaskPayload = {
  workspace: string;
  year: string;
  id: string;
  version: number;
  kind: SchoolTask["kind"];
  list_id?: string | null;
  title: string;
  description: string;
  department: string;
  due_date: string | null;
  due_time: string | null;
  resources: SchoolTask["resources"];
  submission_url: string | null;
  source_business_id: string | null;
  deadline_from_source: boolean;
  audience?: { teacher_id: string; user_id: string }[];
};

export type ChangeTaskPayload =
  | { workspace: string; id: string; version: number; command: "complete"; completed: boolean }
  | { workspace: string; id: string; version: number; command: "move"; list_id: string | null }
  | { workspace: string; id: string; version: number; command: "cancel" | "delete" }
  | { workspace: string; id: string; version: number; command: "remove" | "redo"; teacher_id: string }
  | { workspace: string; id: string; version: number; command: "add"; audience: { teacher_id: string; user_id: string }[] };

export type TaskStoreSnapshot = {
  data: TaskData | null;
  completing: ReadonlyMap<string, TaskCompletionPhase>;
  pendingTasks: ReadonlySet<string>;
};

export const TASK_CHECK_MS = 95;
export const TASK_COLLAPSE_MS = 185;
export const TASK_UNDO_TOAST_MS = 4000;

type ScopeEntry = {
  key: string;
  data: TaskData | null;
  completing: Map<string, TaskCompletionPhase>;
  completingTimers: Map<string, ReturnType<typeof setTimeout>[]>;
  pendingTasks: Set<string>;
  taskQueues: Map<string, Promise<void>>;
  inFlightCount: number;
  lastServerRef: TaskData | null | undefined;
  snapshot: TaskStoreSnapshot;
  listeners: Set<() => void>;
};

const scopes = new Map<string, ScopeEntry>();
const previewAdapters = new Map<string, TaskMutationAdapter>();

export function taskScopeKey(scope: TaskScope): string {
  return `${scope.workspace}:${scope.year}:${scope.userId}`;
}

function getEntry(key: string): ScopeEntry {
  let entry = scopes.get(key);
  if (!entry) {
    const completing = new Map<string, TaskCompletionPhase>();
    const pendingTasks = new Set<string>();
    entry = {
      key,
      data: null,
      completing,
      completingTimers: new Map(),
      pendingTasks,
      taskQueues: new Map(),
      inFlightCount: 0,
      lastServerRef: undefined,
      snapshot: { data: null, completing, pendingTasks },
      listeners: new Set(),
    };
    scopes.set(key, entry);
  }
  return entry;
}

function emit(entry: ScopeEntry) {
  entry.snapshot = {
    data: entry.data,
    completing: new Map(entry.completing),
    pendingTasks: new Set(entry.pendingTasks),
  };
  entry.listeners.forEach((listener) => listener());
}

function clearTaskTimers(entry: ScopeEntry, taskId: string) {
  const handles = entry.completingTimers.get(taskId);
  if (handles) {
    handles.forEach((handle) => globalThis.clearTimeout(handle));
    entry.completingTimers.delete(taskId);
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function shortTaskTitle(title: string): string {
  const clean = title.trim();
  return clean.length > 20 ? `${clean.slice(0, 20)}…` : clean;
}

function cloneTaskData(data: TaskData): TaskData {
  return {
    tasks: data.tasks.map((t) => ({ ...t })),
    recipients: data.recipients.map((r) => ({ ...r })),
    directory: data.directory,
    lists: sortCustomTaskLists(data.lists ?? []).map((l) => ({ ...l })),
    flags: [...(data.flags ?? [])],
    listsSupported: data.listsSupported ?? true,
  };
}

export function registerTaskPreviewAdapter(scope: TaskScope, adapter: TaskMutationAdapter | null) {
  const key = taskScopeKey(scope);
  if (adapter) {
    previewAdapters.set(key, adapter);
  } else {
    previewAdapters.delete(key);
  }
}

function adapterFor(key: string): TaskMutationAdapter {
  return previewAdapters.get(key) ?? {};
}

export function syncTaskServerData(scope: TaskScope, serverData: TaskData | null | undefined) {
  if (serverData === undefined) return;
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  if (entry.lastServerRef === serverData) return;
  entry.lastServerRef = serverData;
  // Do not clobber optimistic state while an interactive mutation is still in flight.
  if (entry.inFlightCount > 0 && entry.data !== null) return;
  entry.data = serverData ? cloneTaskData(serverData) : null;
  emit(entry);
}

export function useSharedTaskStore(scope: TaskScope | null, serverData: TaskData | null | undefined): TaskStoreSnapshot {
  const workspace = scope?.workspace;
  const year = scope?.year;
  const userId = scope?.userId;
  const key = workspace && year && userId ? `${workspace}:${year}:${userId}` : "";

  useEffect(() => {
    if (!workspace || !year || !userId || serverData === undefined) return;
    syncTaskServerData({ workspace, year, userId }, serverData);
  }, [workspace, year, userId, serverData]);

  const snapshot = useSyncExternalStore(
    (listener) => {
      if (!key) return () => {};
      const entry = getEntry(key);
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
      };
    },
    () => {
      if (!key) return emptySnapshot;
      const entry = getEntry(key);
      if (entry.data === null && serverData) {
        return {
          data: serverData,
          completing: entry.snapshot.completing,
          pendingTasks: entry.snapshot.pendingTasks,
        };
      }
      return entry.snapshot;
    },
    () => (serverData ? { data: serverData, completing: emptyMap, pendingTasks: emptySet } : emptySnapshot),
  );

  return snapshot;
}

const emptyMap: ReadonlyMap<string, TaskCompletionPhase> = new Map();
const emptySet: ReadonlySet<string> = new Set();
const emptySnapshot: TaskStoreSnapshot = { data: null, completing: emptyMap, pendingTasks: emptySet };

function getTaskCompletedAt(data: TaskData, taskId: string, userId: string): string | null {
  const task = data.tasks.find((item) => item.id === taskId);
  if (!task) return null;
  if (task.kind === "personal") return task.completed_at;
  return data.recipients.find((r) => r.task_id === taskId && r.user_id === userId && !r.removed_at)?.completed_at ?? null;
}

function applyTaskCompleted(
  data: TaskData,
  taskId: string,
  userId: string,
  completedAt: string | null,
  versionBump = 0,
): TaskData {
  const target = data.tasks.find((t) => t.id === taskId);
  if (!target) return data;
  if (target.kind === "personal") {
    return {
      ...data,
      tasks: data.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed_at: completedAt,
              version: t.version + versionBump,
              updated_at: new Date().toISOString(),
            }
          : t,
      ),
    };
  }
  return {
    ...data,
    recipients: data.recipients.map((r) =>
      r.task_id === taskId && r.user_id === userId && !r.removed_at
        ? { ...r, completed_at: completedAt }
        : r,
    ),
  };
}

function enqueueTaskOp(entry: ScopeEntry, taskId: string, fn: () => Promise<void>): Promise<void> {
  const prev = entry.taskQueues.get(taskId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  entry.taskQueues.set(taskId, next);
  void next.finally(() => {
    if (entry.taskQueues.get(taskId) === next) {
      entry.taskQueues.delete(taskId);
    }
  });
  return next;
}

/**
 * Optimistically toggles task completion with independent UI animation and server sync.
 * Multiple distinct tasks can be completed rapidly in sequence without blocking one another,
 * while operations on the same task (e.g., complete -> immediate undo) serialize safely.
 */
export function toggleSharedTaskComplete(
  scope: TaskScope,
  taskId: string,
  completed: boolean,
  displayTitle: string,
  options: { animate?: boolean; showToast?: boolean; isUndo?: boolean } = {},
) {
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  if (!entry.data) return;

  const task = entry.data.tasks.find((item) => item.id === taskId);
  if (!task || task.cancelled_at) return;

  // Prevent duplicate toggle clicks on the exact same task when it's already in the target state.
  const currentlyDone = !!getTaskCompletedAt(entry.data, taskId, scope.userId);
  if (currentlyDone === completed) return;

  const previousCompletedAt = getTaskCompletedAt(entry.data, taskId, scope.userId);
  const nextCompletedAt = completed ? new Date().toISOString() : null;

  // Cancel any in-progress animation on this task cleanly.
  clearTaskTimers(entry, taskId);
  entry.completing.delete(taskId);

  const shouldAnimate = Boolean(
    completed && options.animate !== false && !prefersReducedMotion(),
  );

  // 1. Immediate Optimistic UI update.
  entry.data = applyTaskCompleted(entry.data, taskId, scope.userId, nextCompletedAt, 0);
  if (shouldAnimate) {
    entry.completing.set(taskId, "check");
    const t1 = globalThis.setTimeout(() => {
      if (entry.completing.get(taskId) === "check") {
        entry.completing.set(taskId, "collapse");
        emit(entry);
      }
    }, TASK_CHECK_MS);
    const t2 = globalThis.setTimeout(() => {
      clearTaskTimers(entry, taskId);
      if (entry.completing.has(taskId)) {
        entry.completing.delete(taskId);
        emit(entry);
      }
    }, TASK_CHECK_MS + TASK_COLLAPSE_MS);
    entry.completingTimers.set(taskId, [t1, t2]);
  }
  emit(entry);

  // 2. Unified shared capsule toast (4s with Undo bound specifically to this taskId).
  if (options.showToast !== false) {
    if (completed) {
      const label = shortTaskTitle(displayTitle);
      toast.show({
        message: label ? `‘${label}’ 완료` : "할 일을 완료했습니다.",
        tone: "success",
        duration: TASK_UNDO_TOAST_MS,
        action: {
          label: "실행 취소",
          onClick: () => {
            toggleSharedTaskComplete(scope, taskId, false, displayTitle, {
              animate: false,
              showToast: true,
              isUndo: true,
            });
          },
        },
      });
    } else if (options.isUndo) {
      toast.info("완료를 취소했습니다.");
    } else {
      toast.success("미완료 할 일로 복구했습니다.");
    }
  }

  // 3. Independent serialized server persistence for this task.
  entry.inFlightCount += 1;
  entry.pendingTasks.add(taskId);
  emit(entry);

  void enqueueTaskOp(entry, taskId, async () => {
    try {
      const latestTask = entry.data?.tasks.find((item) => item.id === taskId) ?? task;
      const runner = adapterFor(key).changeTask ?? changeSchoolTask;
      const result = await runner({
        workspace: scope.workspace,
        id: taskId,
        version: latestTask.version,
        command: "complete",
        completed,
      });

      if (!result.ok) {
        // Rollback cleanly on failure and surface unified error toast.
        clearTaskTimers(entry, taskId);
        entry.completing.delete(taskId);
        if (entry.data) {
          entry.data = applyTaskCompleted(entry.data, taskId, scope.userId, previousCompletedAt, 0);
        }
        toast.error(result.error || "완료 상태를 저장하지 못했습니다.");
        return;
      }

      // Personal tasks increment version in PostgreSQL on complete; mirror it so immediate undo/move matches expected_version.
      if (entry.data && latestTask.kind === "personal") {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((item) =>
            item.id === taskId ? { ...item, version: item.version + 1 } : item,
          ),
        };
      }
    } catch {
      clearTaskTimers(entry, taskId);
      entry.completing.delete(taskId);
      if (entry.data) {
        entry.data = applyTaskCompleted(entry.data, taskId, scope.userId, previousCompletedAt, 0);
      }
      toast.error("할 일 상태를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
      entry.pendingTasks.delete(taskId);
      emit(entry);
    }
  });
}

export async function moveSharedTaskToList(
  scope: TaskScope,
  task: SchoolTask,
  targetListId: string | null,
): Promise<Result> {
  if (task.kind !== "personal") {
    const error = "학교 배포 업무는 다른 목록으로 이동할 수 없습니다.";
    toast.error(error);
    return { ok: false, error };
  }
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  if (!entry.data) return { ok: false, error: "할 일 정보를 불러오지 못했습니다." };

  const previousListId = task.list_id ?? null;
  if (previousListId === targetListId) return { ok: true, data: undefined };

  entry.data = {
    ...entry.data,
    tasks: entry.data.tasks.map((item) =>
      item.id === task.id ? { ...item, list_id: targetListId } : item,
    ),
  };
  entry.inFlightCount += 1;
  entry.pendingTasks.add(task.id);
  emit(entry);

  let outcome: Result = { ok: true, data: undefined };
  await enqueueTaskOp(entry, task.id, async () => {
    try {
      const latestTask = entry.data?.tasks.find((item) => item.id === task.id) ?? task;
      const runner = adapterFor(key).changeTask ?? changeSchoolTask;
      const result = await runner({
        workspace: scope.workspace,
        id: task.id,
        version: latestTask.version,
        command: "move",
        list_id: targetListId,
      });
      outcome = result;
      if (!result.ok) {
        if (entry.data) {
          entry.data = {
            ...entry.data,
            tasks: entry.data.tasks.map((item) =>
              item.id === task.id ? { ...item, list_id: previousListId } : item,
            ),
          };
        }
        toast.error(result.error);
        return;
      }
      if (entry.data) {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((item) =>
            item.id === task.id ? { ...item, list_id: targetListId, version: item.version + 1 } : item,
          ),
        };
      }
      toast.success("목록을 이동했습니다.");
    } catch {
      outcome = { ok: false, error: "목록을 이동하지 못했습니다." };
      if (entry.data) {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((item) =>
            item.id === task.id ? { ...item, list_id: previousListId } : item,
          ),
        };
      }
      toast.error(outcome.error);
    } finally {
      entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
      entry.pendingTasks.delete(task.id);
      emit(entry);
    }
  });
  return outcome;
}

export async function saveSharedTask(
  scope: TaskScope,
  payload: SaveTaskPayload,
  authorName: string | null,
): Promise<Result<string>> {
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  entry.inFlightCount += 1;
  emit(entry);
  try {
    const runner = adapterFor(key).saveTask ?? saveSchoolTask;
    const result = await runner(payload);
    if (!result.ok) return result;

    if (entry.data) {
      const nowIso = new Date().toISOString();
      const existing = entry.data.tasks.find((item) => item.id === payload.id);
      const nextTask: SchoolTask = existing
        ? {
            ...existing,
            title: payload.title || existing.title,
            description: payload.description,
            department: payload.department,
            due_date: payload.due_date,
            due_time: payload.due_time,
            resources: payload.resources,
            submission_url: payload.submission_url,
            deadline_from_source: payload.deadline_from_source,
            list_id: payload.kind === "personal" ? (payload.list_id ?? null) : null,
            version: existing.version + 1,
            updated_at: nowIso,
          }
        : {
            id: result.data || payload.id,
            workspace_id: payload.workspace,
            academic_year_id: payload.year,
            owner_id: scope.userId,
            author_name: payload.kind === "distributed" ? authorName : null,
            kind: payload.kind,
            list_id: payload.kind === "personal" ? (payload.list_id ?? null) : null,
            title: payload.title,
            description: payload.description,
            department: payload.department,
            due_date: payload.due_date,
            due_time: payload.due_time,
            resources: payload.resources,
            submission_url: payload.submission_url,
            source_business_id: payload.source_business_id,
            deadline_from_source: payload.deadline_from_source,
            completed_at: null,
            cancelled_at: null,
            created_at: nowIso,
            updated_at: nowIso,
            version: 1,
          };

      const nextRecipients =
        !existing && payload.kind === "distributed" && payload.audience
          ? [
              ...entry.data.recipients,
              ...payload.audience.map((person) => {
                const dir = entry.data?.directory.find((d) => d.teacher_id === person.teacher_id);
                return {
                  workspace_id: payload.workspace,
                  academic_year_id: payload.year,
                  task_id: nextTask.id,
                  teacher_id: person.teacher_id,
                  user_id: person.user_id,
                  recipient_name: dir?.display_name ?? "교원",
                  assigned_at: nowIso,
                  completed_at: null,
                  removed_at: null,
                };
              }),
            ]
          : entry.data.recipients;

      entry.data = {
        ...entry.data,
        tasks: existing
          ? entry.data.tasks.map((item) => (item.id === nextTask.id ? nextTask : item))
          : [...entry.data.tasks, nextTask],
        recipients: nextRecipients,
      };
    }
    return result;
  } catch {
    return { ok: false, error: "할 일을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  } finally {
    entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
    emit(entry);
  }
}

export async function runSharedTaskCommand(
  scope: TaskScope,
  payload: Exclude<ChangeTaskPayload, { command: "complete" | "move" }>,
): Promise<Result> {
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  entry.inFlightCount += 1;
  entry.pendingTasks.add(payload.id);
  emit(entry);
  try {
    const runner = adapterFor(key).changeTask ?? changeSchoolTask;
    const result = await runner(payload);
    if (!result.ok) return result;

    if (entry.data) {
      const nowIso = new Date().toISOString();
      if (payload.command === "delete") {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.filter((t) => t.id !== payload.id),
          recipients: entry.data.recipients.filter((r) => r.task_id !== payload.id),
        };
      } else if (payload.command === "cancel") {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((t) =>
            t.id === payload.id ? { ...t, cancelled_at: nowIso, version: t.version + 1 } : t,
          ),
        };
      } else if (payload.command === "remove") {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((t) =>
            t.id === payload.id ? { ...t, version: t.version + 1 } : t,
          ),
          recipients: entry.data.recipients.map((r) =>
            r.task_id === payload.id && r.teacher_id === payload.teacher_id
              ? { ...r, removed_at: nowIso }
              : r,
          ),
        };
      } else if (payload.command === "redo") {
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((t) =>
            t.id === payload.id ? { ...t, version: t.version + 1 } : t,
          ),
          recipients: entry.data.recipients.map((r) =>
            r.task_id === payload.id && r.teacher_id === payload.teacher_id
              ? { ...r, completed_at: null }
              : r,
          ),
        };
      } else if (payload.command === "add") {
        const existingSet = new Set(
          entry.data.recipients
            .filter((r) => r.task_id === payload.id && !r.removed_at)
            .map((r) => r.teacher_id),
        );
        const restored = new Set(payload.audience.map((p) => p.teacher_id));
        const updated = entry.data.recipients.map((r) =>
          r.task_id === payload.id && restored.has(r.teacher_id) && r.removed_at
            ? { ...r, removed_at: null }
            : r,
        );
        const present = new Set(
          updated.filter((r) => r.task_id === payload.id).map((r) => r.teacher_id),
        );
        const additions = payload.audience
          .filter((p) => !existingSet.has(p.teacher_id) && !present.has(p.teacher_id))
          .map((p) => {
            const dir = entry.data?.directory.find((d) => d.teacher_id === p.teacher_id);
            return {
              workspace_id: scope.workspace,
              academic_year_id: scope.year,
              task_id: payload.id,
              teacher_id: p.teacher_id,
              user_id: p.user_id,
              recipient_name: dir?.display_name ?? "교원",
              assigned_at: nowIso,
              completed_at: null,
              removed_at: null,
            };
          });
        entry.data = {
          ...entry.data,
          tasks: entry.data.tasks.map((t) =>
            t.id === payload.id ? { ...t, version: t.version + 1 } : t,
          ),
          recipients: [...updated, ...additions],
        };
      }
    }
    return result;
  } catch {
    return { ok: false, error: "변경하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  } finally {
    entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
    entry.pendingTasks.delete(payload.id);
    emit(entry);
  }
}

export async function saveSharedTaskList(
  scope: TaskScope,
  input: { id?: string; name: string; icon: TaskListIcon },
): Promise<Result<string>> {
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  const id = input.id ?? crypto.randomUUID();
  const cleanName = input.name.trim();
  const previousLists = entry.data?.lists ? [...entry.data.lists] : [];
  const nowIso = new Date().toISOString();

  if (entry.data) {
    const existing = previousLists.find((item) => item.id === id);
    const nextLists: SchoolTaskList[] = existing
      ? previousLists.map((item) =>
          item.id === id ? { ...item, name: cleanName, icon: input.icon, updated_at: nowIso } : item,
        )
      : [
          ...previousLists,
          {
            id,
            workspace_id: scope.workspace,
            owner_id: scope.userId,
            name: cleanName,
            icon: input.icon,
            sort_order: previousLists.length,
            created_at: nowIso,
            updated_at: nowIso,
          },
        ];
    entry.data = { ...entry.data, lists: sortCustomTaskLists(nextLists) };
  }
  entry.inFlightCount += 1;
  emit(entry);

  try {
    const runner = adapterFor(key).saveList ?? saveSchoolTaskList;
    const result = await runner({ workspace: scope.workspace, id, name: cleanName, icon: input.icon });
    if (!result.ok) {
      if (entry.data) entry.data = { ...entry.data, lists: previousLists };
      toast.error(result.error);
      return result;
    }
    toast.success(input.id ? "목록을 수정했습니다." : "새 목록을 만들었습니다.");
    return result;
  } catch {
    if (entry.data) entry.data = { ...entry.data, lists: previousLists };
    const error = "목록을 저장하지 못했습니다.";
    toast.error(error);
    return { ok: false, error };
  } finally {
    entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
    emit(entry);
  }
}

export async function deleteSharedTaskList(
  scope: TaskScope,
  listId: string,
): Promise<Result> {
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  const previousData = entry.data ? cloneTaskData(entry.data) : null;

  if (entry.data) {
    entry.data = {
      ...entry.data,
      lists: (entry.data.lists ?? []).filter((item) => item.id !== listId),
      tasks: entry.data.tasks.map((task) =>
        task.kind === "personal" && task.list_id === listId ? { ...task, list_id: null } : task,
      ),
    };
  }
  entry.inFlightCount += 1;
  emit(entry);

  try {
    const runner = adapterFor(key).deleteList ?? deleteSchoolTaskList;
    const result = await runner({ workspace: scope.workspace, id: listId });
    if (!result.ok) {
      if (previousData) entry.data = previousData;
      toast.error(result.error);
      return result;
    }
    toast.success("목록을 삭제하고 업무를 개인 목록으로 이동했습니다.");
    return result;
  } catch {
    if (previousData) entry.data = previousData;
    const error = "목록을 삭제하지 못했습니다.";
    toast.error(error);
    return { ok: false, error };
  } finally {
    entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
    emit(entry);
  }
}

export async function reorderSharedTaskLists(
  scope: TaskScope,
  orderedIds: string[],
): Promise<Result> {
  const key = taskScopeKey(scope);
  const entry = getEntry(key);
  const previousLists = entry.data?.lists ? [...entry.data.lists] : [];

  if (entry.data) {
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    const nextLists = sortCustomTaskLists(
      previousLists.map((list) => ({
        ...list,
        sort_order: orderMap.get(list.id) ?? previousLists.length,
      })),
    );
    entry.data = { ...entry.data, lists: nextLists };
  }
  entry.inFlightCount += 1;
  emit(entry);

  try {
    const runner = adapterFor(key).reorderLists ?? reorderSchoolTaskLists;
    const result = await runner({ workspace: scope.workspace, orderedIds });
    if (!result.ok) {
      if (entry.data) entry.data = { ...entry.data, lists: previousLists };
      toast.error(result.error);
      return result;
    }
    return result;
  } catch {
    if (entry.data) entry.data = { ...entry.data, lists: previousLists };
    const error = "목록 순서를 변경하지 못했습니다.";
    toast.error(error);
    return { ok: false, error };
  } finally {
    entry.inFlightCount = Math.max(0, entry.inFlightCount - 1);
    emit(entry);
  }
}

export function resetSharedTaskStoreForTest() {
  for (const entry of scopes.values()) {
    for (const id of entry.completingTimers.keys()) {
      clearTaskTimers(entry, id);
    }
  }
  scopes.clear();
  previewAdapters.clear();
}

export async function updateTaskFlag(scope: TaskScope, taskId: string, manual: boolean) {
  const entry = getEntry(taskScopeKey(scope));
  entry.inFlightCount++;
  try {
    const saveFlag = adapterFor(taskScopeKey(scope)).flagTask ?? setPersonalTaskFlag;
    const result = await saveFlag(scope.workspace, taskId, manual);
    if (!result.ok) return toast.error(result.error);
    if (!entry.data) return;
    const flags = new Set(entry.data.flags);
    if (manual) flags.add(taskId);
    else flags.delete(taskId);
    entry.data = { ...entry.data, flags: Array.from(flags) };
  } catch {
    toast.error("긴급 표시를 저장하지 못했습니다.");
  } finally {
    entry.inFlightCount--;
    emit(entry);
  }
}
