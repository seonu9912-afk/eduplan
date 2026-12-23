"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  GripVertical,
  ListTodo,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { Modal } from "@/components/common";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { SearchField } from "@/components/ui/search-field";
import { StatusText } from "@/components/ui/workspace-content";
import type { Context } from "@/lib/models";
import { seoulClock } from "@/lib/school-operations";
import {
  compareActiveTasks,
  isWithinCompletedRetention,
  resolveSchoolTask,
  sortCustomTaskLists,
  taskPlanSources,
  type SchoolTask,
  type SchoolTaskList,
} from "@/lib/school-tasks";
import {
  deleteSharedTaskList,
  reorderSharedTaskLists,
  toggleSharedTaskComplete,
  useSharedTaskStore,
  type TaskScope,
} from "@/lib/task-client-store";
import { ReaderMoreMenu } from "./reader-controls";
import { TaskListIconGlyph } from "./task-icons";
import { TaskListSection } from "./task-list-section";
import { TaskModals, type TaskModalScreen } from "./task-modals";
import { SharedTaskRow, type SharedTaskRowItem } from "./task-row";
import "./my-tasks.css";

type NavSelection = "all" | "completed" | "distributed" | "personal" | `list:${string}`;

const sidebarListeners = new Set<() => void>();

function sidebarStorageKey(workspace: string, userId: string) {
  return `eduplan-task-sidebar-collapsed:${workspace}:${userId}`;
}

function readSidebarCollapsed(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(key: string, collapsed: boolean) {
  try {
    window.localStorage.setItem(key, collapsed ? "1" : "0");
  } catch {
    // Ignore storage access restrictions.
  }
  sidebarListeners.forEach((listener) => listener());
}

function subscribeSidebarCollapsed(listener: () => void) {
  sidebarListeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      sidebarListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith("eduplan-task-sidebar-collapsed:")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function MyTasks({
  context: c,
  today,
  compact = false,
  dashboard = false,
  standalone = false,
}: {
  context: Context;
  today: string;
  compact?: boolean;
  dashboard?: boolean;
  standalone?: boolean;
}) {
  const scope: TaskScope | null = c.year
    ? { workspace: c.workspace.id, year: c.year.id, userId: c.userId }
    : null;
  const store = useSharedTaskStore(scope, c.myTasks);
  const data = store.data;

  const sidebarKey = sidebarStorageKey(c.workspace.id, c.userId);
  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    () => (standalone ? readSidebarCollapsed(sidebarKey) : false),
    () => false,
  );

  const [clock, setClock] = useState(() => ({ date: today, time: "", nowMs: Date.parse(`${today}T12:00:00+09:00`) }));
  const [selection, setSelection] = useState<NavSelection>("all");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [homeExpanded, setHomeExpanded] = useState(false);
  const [draggingListId, setDraggingListId] = useState<string | null>(null);
  const [dragOverListId, setDragOverListId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const roster = data?.directory ?? [];
  const sender = roster.find((teacher) => teacher.user_id === c.userId);

  const [screen, setScreen] = useState<TaskModalScreen | null>(() => {
    if (c.taskFocus?.id && c.myTasks?.tasks.some((task) => task.id === c.taskFocus?.id)) {
      return { kind: "detail", id: c.taskFocus.id };
    }
    if (c.taskFocus?.source && c.myTasks?.directory.some((t) => t.user_id === c.userId)) {
      return { kind: "form", taskKind: "distributed", source: c.taskFocus.source };
    }
    return null;
  });

  // Keep KST clock fresh for overdue/today date calculations and 30-day history window.
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const kst = seoulClock(now);
      setClock({ date: kst.date, time: kst.time.slice(0, 5), nowMs: now.getTime() });
    };
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  const sources = useMemo(
    () => (c.year ? taskPlanSources(c.schoolPublications ?? [], c.year.year, today, c.sharedWork) : null),
    [c.schoolPublications, c.year, today, c.sharedWork],
  );

  if (!c.year || !scope || !sources || c.myTasks === undefined) return null;

  const yearNumber = c.year.year;
  const workspace = c.workspace.id;
  const taskHref = `/app/${workspace}/tasks?year=${yearNumber}`;

  const tasks = data?.tasks ?? [];
  const recipients = data?.recipients ?? [];
  const customLists = sortCustomTaskLists(data?.lists ?? []);
  const customListMap = new Map(customLists.map((list) => [list.id, list]));

  // If the currently selected custom list was deleted, fall back cleanly to "all".
  const activeSelection: NavSelection =
    selection.startsWith("list:") && !customListMap.has(selection.slice(5))
      ? "all"
      : selection;

  const ownReceipts = new Map(
    recipients
      .filter((row) => row.user_id === c.userId && !row.removed_at)
      .map((row) => [row.task_id, row]),
  );
  const authored = tasks.filter(
    (task) => task.kind === "distributed" && task.owner_id === c.userId,
  );

  // Build unified resolved records for all tasks belonging to this user.
  const myResolved = tasks
    .filter((task) => task.kind === "personal" || ownReceipts.has(task.id))
    .map((task) => {
      const detail = resolveSchoolTask(task, sources);
      const completedAt =
        task.kind === "personal" ? task.completed_at : ownReceipts.get(task.id)?.completed_at ?? null;
      return {
        task,
        detail,
        row: {
          task,
          title: detail.title,
          dueDate: detail.dueDate,
          dueTime: detail.dueTime,
          completedAt,
        } satisfies SharedTaskRowItem,
        completedAt,
      };
    });

  // Incomplete tasks (keep tasks mid-animation visible until collapse finishes).
  const activeEntries = myResolved
    .filter(
      ({ task, completedAt }) =>
        !task.cancelled_at && (!completedAt || store.completing.has(task.id)),
    )
    .sort((a, b) => compareActiveTasks(a, b, clock.date, clock.time));

  // Incomplete count excludes rows already marked completed (instant badge decrement on check).
  const trueIncompleteEntries = myResolved.filter(
    ({ task, completedAt }) => !task.cancelled_at && !completedAt,
  );

  // Recent 30-day completed history (never deletes distributed originals/records).
  const recentCompletedEntries = myResolved
    .filter(
      ({ task, completedAt }) =>
        !task.cancelled_at &&
        !!completedAt &&
        !store.completing.has(task.id) &&
        isWithinCompletedRetention(completedAt, clock.nowMs),
    )
    .sort(
      (a, b) =>
        Date.parse(b.completedAt!) - Date.parse(a.completedAt!) ||
        a.task.id.localeCompare(b.task.id),
    );

  function listBucketKey(task: SchoolTask): "distributed" | "personal" | `list:${string}` {
    if (task.kind === "distributed") return "distributed";
    if (task.list_id && customListMap.has(task.list_id)) return `list:${task.list_id}`;
    return "personal";
  }

  function listDisplayName(task: SchoolTask): string {
    if (task.kind === "distributed") return "학교 배포";
    if (task.list_id && customListMap.has(task.list_id)) {
      return customListMap.get(task.list_id)!.name;
    }
    return "개인";
  }

  const activeByBucket = new Map<string, SharedTaskRowItem[]>();
  for (const entry of activeEntries) {
    const key = listBucketKey(entry.task);
    const list = activeByBucket.get(key) ?? [];
    list.push(entry.row);
    activeByBucket.set(key, list);
  }

  const countByBucket = new Map<string, number>();
  for (const entry of trueIncompleteEntries) {
    const key = listBucketKey(entry.task);
    countByBucket.set(key, (countByBucket.get(key) ?? 0) + 1);
  }

  const searchTerm = query.trim().toLocaleLowerCase();
  const matchesSearch = (entry: (typeof myResolved)[number]) => {
    if (!searchTerm) return true;
    const listName = listDisplayName(entry.task);
    return [entry.detail.title, entry.task.department, entry.task.description, entry.task.author_name, listName]
      .some((value) => value?.toLocaleLowerCase().includes(searchTerm));
  };

  function toggleSidebar() {
    writeSidebarCollapsed(sidebarKey, !sidebarCollapsed);
  }

  function handleToggleComplete(task: SchoolTask, nextCompleted: boolean, title: string) {
    toggleSharedTaskComplete(scope!, task.id, nextCompleted, title, {
      animate: nextCompleted,
      showToast: true,
    });
  }

  async function handleDeleteCustomList(list: SchoolTaskList) {
    const confirmed = await confirmDialog({
      title: `‘${list.name}’ 목록을 삭제하시겠습니까?`,
      description:
        "이 목록의 할 일과 완료 내역은 삭제되지 않고 ‘개인’ 목록으로 이동합니다.",
      confirmLabel: "삭제",
      tone: "destructive",
    });
    if (!confirmed) return;
    await deleteSharedTaskList(scope!, list.id);
  }

  function handleMoveCustomList(listId: string, direction: -1 | 1) {
    const index = customLists.findIndex((item) => item.id === listId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= customLists.length) return;
    const nextOrder = [...customLists];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    void reorderSharedTaskLists(
      scope!,
      nextOrder.map((item) => item.id),
    );
  }

  function handleDropCustomList(sourceId: string, targetId: string) {
    if (!sourceId || sourceId === targetId) return;
    const fromIdx = customLists.findIndex((item) => item.id === sourceId);
    const toIdx = customLists.findIndex((item) => item.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const nextOrder = [...customLists];
    const [moved] = nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, moved);
    void reorderSharedTaskLists(
      scope!,
      nextOrder.map((item) => item.id),
    );
  }

  const hasManagement = Boolean(sender || authored.length > 0);

  // Ordered list descriptors shared across PC sidebar, mobile list menu, and All Lists view.
  const orderedLists = [
    {
      key: "distributed" as const,
      id: "distributed",
      kind: "distributed" as const,
      name: "학교 배포",
      icon: <ClipboardList size={16} aria-hidden="true" />,
      count: countByBucket.get("distributed") ?? 0,
      items: activeByBucket.get("distributed") ?? [],
      emptyText: "배포받은 업무가 없습니다.",
      canAdd: Boolean(sender),
      addLabel: "할 일 추가",
      custom: undefined as SchoolTaskList | undefined,
    },
    {
      key: "personal" as const,
      id: "personal",
      kind: "personal" as const,
      name: "개인",
      icon: <UserRound size={16} aria-hidden="true" />,
      count: countByBucket.get("personal") ?? 0,
      items: activeByBucket.get("personal") ?? [],
      emptyText: "등록된 할 일이 없습니다.",
      canAdd: true,
      addLabel: "할 일 추가",
      custom: undefined as SchoolTaskList | undefined,
    },
    ...customLists.map((list) => ({
      key: `list:${list.id}` as const,
      id: list.id,
      kind: "custom" as const,
      name: list.name,
      icon: <TaskListIconGlyph icon={list.icon} size={16} />,
      count: countByBucket.get(`list:${list.id}`) ?? 0,
      items: activeByBucket.get(`list:${list.id}`) ?? [],
      emptyText: "등록된 할 일이 없습니다.",
      canAdd: true,
      addLabel: "할 일 추가",
      custom: list,
    })),
  ];

  const currentLabel =
    activeSelection === "all"
      ? "전체"
      : activeSelection === "completed"
        ? "완료 내역"
        : orderedLists.find((item) => item.key === activeSelection)?.name ?? "전체";

  const currentIcon =
    activeSelection === "all" ? (
      <ListTodo size={16} aria-hidden="true" />
    ) : activeSelection === "completed" ? (
      <CheckCircle2 size={16} aria-hidden="true" />
    ) : (
      orderedLists.find((item) => item.key === activeSelection)?.icon ?? (
        <ListTodo size={16} aria-hidden="true" />
      )
    );

  // =========================================================================
  // HOME SCREEN TASKS WIDGET (dashboard / compact)
  // =========================================================================
  if (!standalone) {
    const homeLimit = compact ? 5 : 6;
    const visibleHomeItems = homeExpanded ? activeEntries : activeEntries.slice(0, homeLimit);
    const hasCustomOrDistributed =
      customLists.length > 0 || activeEntries.some((entry) => entry.task.kind === "distributed");

    return (
      <>
        <section
          id="my-tasks"
          className={`my-tasks ep-home-tasks no-print${compact ? " my-tasks-compact" : ""}`}
          data-dashboard={dashboard ? "true" : undefined}
          aria-label="나의 할 일"
        >
          <header className="ep-home-tasks-header">
            <div className="ep-home-tasks-heading">
              <ListTodo size={17} aria-hidden="true" />
              <h3>나의 할 일</h3>
              {data && trueIncompleteEntries.length > 0 && (
                <span
                  className="ep-home-tasks-count"
                  aria-label={`미완료 ${trueIncompleteEntries.length}건`}
                >
                  {trueIncompleteEntries.length}
                </span>
              )}
            </div>
            <div className="ep-home-tasks-actions">
              {dashboard && (
                <Link className="task-full-link" href={taskHref}>
                  전체 보기 <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              )}
              {hasManagement && (
                <ReaderMoreMenu className="ep-home-tasks-more" label="할 일 더보기">
                  {(close) => (
                    <>
                      {sender && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            close();
                            setScreen({ kind: "form", taskKind: "distributed" });
                          }}
                        >
                          <Send size={15} aria-hidden="true" />
                          업무 배포
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          close();
                          setScreen({ kind: "manage" });
                        }}
                      >
                        <ClipboardList size={15} aria-hidden="true" />
                        배포한 업무
                      </Button>
                    </>
                  )}
                </ReaderMoreMenu>
              )}
            </div>
          </header>

          {data ? (
            <div className="ep-home-tasks-body">
              {visibleHomeItems.length > 0 ? (
                <>
                  <ul className="ep-task-list">
                    {visibleHomeItems.map((entry) => {
                      const sourceMeta =
                        entry.task.kind === "distributed"
                          ? entry.task.department || "학교 배포"
                          : entry.task.list_id && customListMap.has(entry.task.list_id)
                            ? customListMap.get(entry.task.list_id)!.name
                            : hasCustomOrDistributed
                              ? "개인"
                              : undefined;
                      return (
                        <SharedTaskRow
                          key={entry.task.id}
                          item={entry.row}
                          today={clock.date}
                          clockTime={clock.time}
                          phase={store.completing.get(entry.task.id)}
                          metaLabel={sourceMeta}
                          onToggleComplete={handleToggleComplete}
                          onOpenDetail={(id) => setScreen({ kind: "detail", id })}
                        />
                      );
                    })}
                  </ul>
                  {activeEntries.length > homeLimit && (
                    <button
                      type="button"
                      className="ep-task-expand-btn"
                      aria-expanded={homeExpanded}
                      onClick={() => setHomeExpanded((prev) => !prev)}
                    >
                      {homeExpanded
                        ? "접기"
                        : `나머지 할 일 ${activeEntries.length - homeLimit}건 더보기`}
                    </button>
                  )}
                </>
              ) : (
                <p className="ep-task-list-empty">등록된 할 일이 없습니다.</p>
              )}
              <footer className="ep-task-list-footer ep-home-tasks-footer">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ep-task-list-add"
                  onClick={() => setScreen({ kind: "form", taskKind: "personal", listId: null })}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>할 일 추가</span>
                </Button>
              </footer>
            </div>
          ) : (
            <p className="task-hint" role="status">
              할 일을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
            </p>
          )}
        </section>

        <TaskModals
          scope={scope}
          yearNumber={yearNumber}
          today={clock.date}
          screen={screen}
          onScreenChange={setScreen}
          tasks={tasks}
          recipients={recipients}
          lists={customLists}
          directory={roster}
          sender={sender}
          sources={sources}
        />
      </>
    );
  }

  // =========================================================================
  // STANDALONE MY TASKS PAGE (PC + MOBILE)
  // =========================================================================
  const searchMatchingActive = searchTerm ? activeEntries.filter(matchesSearch) : [];
  const searchMatchingCompleted = searchTerm ? recentCompletedEntries.filter(matchesSearch) : [];

  const renderListCard = (list: (typeof orderedLists)[number], isSingle: boolean) => {
    const customIndex = list.custom
      ? customLists.findIndex((item) => item.id === list.custom!.id)
      : -1;
    const filteredItems = searchTerm
      ? list.items.filter((row) => {
          const matched = searchMatchingActive.some((entry) => entry.task.id === row.task.id);
          return matched;
        })
      : list.items;

    return (
      <TaskListSection
        key={list.key}
        id={list.id}
        kind={list.kind}
        name={list.name}
        icon={list.icon}
        count={searchTerm ? filteredItems.length : list.count}
        items={filteredItems}
        today={clock.date}
        clockTime={clock.time}
        completing={store.completing}
        emptyText={searchTerm ? "검색 조건에 맞는 할 일이 없습니다." : list.emptyText}
        canAdd={list.canAdd && !searchTerm}
        addLabel={list.addLabel}
        single={isSingle}
        onAdd={() => {
          if (list.kind === "distributed") {
            setScreen({ kind: "form", taskKind: "distributed" });
          } else {
            setScreen({
              kind: "form",
              taskKind: "personal",
              listId: list.kind === "custom" ? list.id : null,
            });
          }
        }}
        onToggleComplete={handleToggleComplete}
        onOpenDetail={(id) => setScreen({ kind: "detail", id })}
        onManageDistributed={
          list.kind === "distributed" && hasManagement
            ? () => setScreen({ kind: "manage" })
            : undefined
        }
        onEditList={
          list.custom ? () => setScreen({ kind: "list-form", list: list.custom }) : undefined
        }
        onDeleteList={list.custom ? () => void handleDeleteCustomList(list.custom!) : undefined}
        onMoveListUp={
          list.custom && customIndex > 0
            ? () => handleMoveCustomList(list.custom!.id, -1)
            : undefined
        }
        onMoveListDown={
          list.custom && customIndex >= 0 && customIndex < customLists.length - 1
            ? () => handleMoveCustomList(list.custom!.id, 1)
            : undefined
        }
      />
    );
  };

  const renderSidebarNavItems = (inMobileSheet: boolean) => (
    <div className="ep-task-nav-groups">
      <div className="ep-task-nav-group" role="group" aria-label="기본 보기">
        <button
          type="button"
          className="ep-task-nav-item"
          aria-current={activeSelection === "all" ? "page" : undefined}
          onClick={() => {
            setSelection("all");
            if (inMobileSheet) setMobileMenuOpen(false);
          }}
        >
          <ListTodo size={16} aria-hidden="true" />
          <span className="ep-task-nav-label">전체</span>
          <span className="ep-task-nav-count">{trueIncompleteEntries.length}</span>
        </button>
        <button
          type="button"
          className="ep-task-nav-item"
          aria-current={activeSelection === "completed" ? "page" : undefined}
          onClick={() => {
            setSelection("completed");
            if (inMobileSheet) setMobileMenuOpen(false);
          }}
        >
          <CheckCircle2 size={16} aria-hidden="true" />
          <span className="ep-task-nav-label">완료 내역</span>
          <span className="ep-task-nav-count">{recentCompletedEntries.length}</span>
        </button>
      </div>

      <hr className="ep-task-nav-divider" />

      <div className="ep-task-nav-group" role="group" aria-label="나의 목록">
        <div className="ep-task-nav-heading">나의 목록</div>
        {orderedLists.map((list) => {
          const isCustom = list.kind === "custom" && !!list.custom;
          const customIdx = isCustom
            ? customLists.findIndex((item) => item.id === list.custom!.id)
            : -1;
          const selected = activeSelection === list.key;
          return (
            <div
              key={list.key}
              className="ep-task-nav-row"
              data-custom={isCustom ? "true" : undefined}
              data-dragging={draggingListId === list.id ? "true" : undefined}
              data-drag-over={dragOverListId === list.id ? "true" : undefined}
              draggable={isCustom && !inMobileSheet}
              onDragStart={(event) => {
                if (!isCustom) return;
                setDraggingListId(list.id);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", list.id);
              }}
              onDragOver={(event) => {
                if (!isCustom || !draggingListId || draggingListId === list.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDragOverListId(list.id);
              }}
              onDragLeave={() => {
                if (dragOverListId === list.id) setDragOverListId(null);
              }}
              onDrop={(event) => {
                if (!isCustom) return;
                event.preventDefault();
                const sourceId = draggingListId || event.dataTransfer.getData("text/plain");
                setDraggingListId(null);
                setDragOverListId(null);
                if (sourceId) handleDropCustomList(sourceId, list.id);
              }}
              onDragEnd={() => {
                setDraggingListId(null);
                setDragOverListId(null);
              }}
            >
              <button
                type="button"
                className="ep-task-nav-item"
                aria-current={selected ? "page" : undefined}
                onClick={() => {
                  setSelection(list.key);
                  if (inMobileSheet) setMobileMenuOpen(false);
                }}
              >
                {isCustom && !inMobileSheet && (
                  <GripVertical
                    size={13}
                    className="ep-task-nav-drag"
                    aria-hidden="true"
                  />
                )}
                {list.icon}
                <span className="ep-task-nav-label">{list.name}</span>
                <span className="ep-task-nav-count">{list.count}</span>
              </button>
              {isCustom && inMobileSheet && (
                <div className="ep-task-mobile-list-actions">
                  {customIdx > 0 && (
                    <button
                      type="button"
                      aria-label={`${list.name} 위로 이동`}
                      onClick={() => handleMoveCustomList(list.custom!.id, -1)}
                    >
                      <ArrowUp size={15} aria-hidden="true" />
                    </button>
                  )}
                  {customIdx < customLists.length - 1 && (
                    <button
                      type="button"
                      aria-label={`${list.name} 아래로 이동`}
                      onClick={() => handleMoveCustomList(list.custom!.id, 1)}
                    >
                      <ArrowDown size={15} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`${list.name} 수정`}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setScreen({ kind: "list-form", list: list.custom });
                    }}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${list.name} 삭제`}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleDeleteCustomList(list.custom!);
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          className="ep-task-nav-item ep-task-nav-new"
          onClick={() => {
            if (inMobileSheet) setMobileMenuOpen(false);
            setScreen({ kind: "list-form" });
          }}
        >
          <Plus size={16} aria-hidden="true" />
          <span className="ep-task-nav-label">새 목록</span>
        </button>
      </div>
    </div>
  );

  const visibleSearchLists = searchTerm
    ? orderedLists.filter((list) =>
        list.items.some((row) =>
          searchMatchingActive.some((entry) => entry.task.id === row.task.id),
        ),
      )
    : orderedLists;

  const boardColumnHint =
    visibleSearchLists.length <= 1
      ? "1"
      : visibleSearchLists.length === 2
        ? "2"
        : "3";

  return (
    <>
      <section
        id="my-tasks"
        className="my-tasks ep-tasks-page no-print"
        aria-label="나의 할 일"
      >
        {/* Top Bar (PC + Mobile) */}
        <header className="ep-tasks-topbar">
          <div className="ep-tasks-topbar-left">
            {data && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ep-tasks-sidebar-toggle"
                aria-label={sidebarCollapsed ? "목록 사이드바 펼치기" : "목록 사이드바 접기"}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
                onClick={toggleSidebar}
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen size={18} aria-hidden="true" />
                ) : (
                  <PanelLeftClose size={18} aria-hidden="true" />
                )}
              </Button>
            )}
            <h1 className="ep-tasks-page-title">나의 할 일</h1>
            {data && (
              <button
                type="button"
                className="ep-tasks-mobile-picker"
                aria-haspopup="dialog"
                aria-expanded={mobileMenuOpen}
                aria-label={`목록 선택: ${currentLabel}`}
                onClick={() => setMobileMenuOpen(true)}
              >
                {currentIcon}
                <span>{currentLabel}</span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          {data && (
            <div className="ep-tasks-topbar-right">
              <div
                className="ep-tasks-search-wrap"
                data-open={searchOpen || !!searchTerm ? "true" : undefined}
              >
                {searchOpen || searchTerm ? (
                  <div className="ep-tasks-search-expanded">
                    <SearchField
                      ref={searchInputRef}
                      compact
                      aria-label="모든 목록 할 일 검색"
                      placeholder="모든 목록에서 검색"
                      value={query}
                      onValueChange={setQuery}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          setQuery("");
                          setSearchOpen(false);
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="검색 닫기"
                      onClick={() => {
                        setQuery("");
                        setSearchOpen(false);
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="할 일 검색 열기"
                    title="할 일 검색"
                    onClick={() => setSearchOpen(true)}
                  >
                    <Search size={18} aria-hidden="true" />
                  </Button>
                )}
              </div>

              {hasManagement && (
                <ReaderMoreMenu className="ep-tasks-topbar-more" label="할 일 관리 메뉴">
                  {(close) => (
                    <>
                      {sender && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            close();
                            setScreen({ kind: "form", taskKind: "distributed" });
                          }}
                        >
                          <Send size={15} aria-hidden="true" />
                          업무 배포
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          close();
                          setScreen({ kind: "manage" });
                        }}
                      >
                        <ClipboardList size={15} aria-hidden="true" />
                        배포한 업무 관리
                      </Button>
                    </>
                  )}
                </ReaderMoreMenu>
              )}
            </div>
          )}
        </header>

        {/* Mobile expandable search row */}
        {data && (searchOpen || searchTerm) && (
          <div className="ep-tasks-mobile-search">
            <SearchField
              compact
              aria-label="모바일 할 일 검색"
              placeholder="모든 목록에서 검색"
              value={query}
              onValueChange={setQuery}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setQuery("");
                  setSearchOpen(false);
                }
              }}
            />
          </div>
        )}

        {data ? (
          <div
            className="ep-tasks-shell"
            data-sidebar-collapsed={sidebarCollapsed ? "true" : undefined}
          >
            {/* PC Internal Sidebar */}
            {!sidebarCollapsed && (
              <aside className="ep-tasks-sidebar" aria-label="할 일 목록 탐색">
                {renderSidebarNavItems(false)}
              </aside>
            )}

            {/* Main Content */}
            <div className="ep-tasks-main">
              <StatusText visuallyHidden aria-atomic="true">
                {currentLabel}
                {searchTerm ? ` 검색 결과` : ""}
              </StatusText>

              {activeSelection === "completed" ? (
                <section
                  className="ep-task-list-card ep-task-completed-section"
                  data-single="true"
                  aria-label="완료 내역"
                >
                  <header className="ep-task-list-header">
                    <div className="ep-task-list-title-wrap">
                      <span className="ep-task-list-icon" aria-hidden="true">
                        <CheckCircle2 size={16} />
                      </span>
                      <h2 className="ep-task-list-title">완료 내역</h2>
                      <span className="ep-task-list-count">
                        {(searchTerm ? searchMatchingCompleted : recentCompletedEntries).length}
                      </span>
                    </div>
                    <span className="ep-task-retention-note">최근 30일 보관</span>
                  </header>
                  <div className="ep-task-list-body">
                    {(searchTerm ? searchMatchingCompleted : recentCompletedEntries).length > 0 ? (
                      <ul className="ep-task-list">
                        {(searchTerm ? searchMatchingCompleted : recentCompletedEntries).map(
                          (entry) => (
                            <SharedTaskRow
                              key={entry.task.id}
                              item={entry.row}
                              today={clock.date}
                              clockTime={clock.time}
                              history
                              metaLabel={listDisplayName(entry.task)}
                              onToggleComplete={handleToggleComplete}
                              onOpenDetail={(id) => setScreen({ kind: "detail", id })}
                            />
                          ),
                        )}
                      </ul>
                    ) : (
                      <p className="ep-task-list-empty">
                        {searchTerm
                          ? "검색 조건에 맞는 완료 내역이 없습니다."
                          : "최근 30일 이내에 완료한 할 일이 없습니다."}
                      </p>
                    )}
                  </div>
                </section>
              ) : searchTerm ? (
                visibleSearchLists.length > 0 ? (
                  <div
                    className="ep-tasks-board"
                    data-columns={boardColumnHint}
                    aria-label="검색 결과"
                  >
                    {visibleSearchLists.map((list) => renderListCard(list, false))}
                  </div>
                ) : (
                  <div className="ep-tasks-search-empty">
                    <p>‘{query.trim()}’에 해당하는 할 일이 없습니다.</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQuery("");
                        searchInputRef.current?.focus();
                      }}
                    >
                      검색 초기화
                    </Button>
                  </div>
                )
              ) : activeSelection === "all" ? (
                <div
                  className="ep-tasks-board"
                  data-columns={boardColumnHint}
                  aria-label="전체 할 일 목록"
                >
                  {orderedLists.map((list) => renderListCard(list, false))}
                </div>
              ) : (
                <div className="ep-tasks-single-wrap">
                  {orderedLists
                    .filter((list) => list.key === activeSelection)
                    .map((list) => renderListCard(list, true))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="task-hint" role="status">
            할 일을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
          </p>
        )}
      </section>

      {/* Mobile List Picker Sheet */}
      <Modal
        open={mobileMenuOpen}
        onOpenChange={setMobileMenuOpen}
        presentation="sheet"
        title="할 일 목록"
        description="조회하거나 관리할 목록을 선택하세요."
      >
        <div className="ep-tasks-mobile-sheet-nav">{renderSidebarNavItems(true)}</div>
      </Modal>

      <TaskModals
        scope={scope}
        yearNumber={yearNumber}
        today={clock.date}
        screen={screen}
        onScreenChange={setScreen}
        tasks={tasks}
        recipients={recipients}
        lists={customLists}
        directory={roster}
        sender={sender}
        sources={sources}
      />
    </>
  );
}
