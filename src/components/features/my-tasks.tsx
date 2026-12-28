"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  GripVertical,
  ListTodo,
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
import { MiniCalendar } from "@/components/ui/mini-calendar";
import { SearchField } from "@/components/ui/search-field";
import { StatusText } from "@/components/ui/workspace-content";
import { dateLabel } from "@/lib/domain";
import type { Context } from "@/lib/models";
import { seoulClock } from "@/lib/school-operations";
import {
  urgentTask,
  isWithinCompletedRetention,
  resolveSchoolTask,
  sortCustomTaskLists,
  taskDeadlineLabel,
  taskPlanSources,
  type SchoolTask,
  type SchoolTaskList,
} from "@/lib/school-tasks";
import {
  deleteSharedTaskList,
  reorderSharedTaskLists,
  toggleSharedTaskComplete,
  updateTaskFlag,
  useSharedTaskStore,
  type TaskScope,
} from "@/lib/task-client-store";
import { ReaderMoreMenu } from "./reader-controls";
import { TaskListIconGlyph } from "./task-icons";
import { QuickTask } from "./quick-task";
import { TaskInlinePanel } from "./task-inline-panel";
import { TaskModals, type TaskModalScreen } from "./task-modals";
import { SharedTaskRow, type SharedTaskRowItem } from "./task-row";
import "./my-tasks.css";

type NavSelection = "all" | "completed" | "distributed" | "personal" | `list:${string}`;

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

  const [clock, setClock] = useState(() => ({ date: today, time: "", nowMs: Date.parse(`${today}T12:00:00+09:00`) }));
  const [selection, setSelection] = useState<NavSelection>("all");
  const [miniMonth, setMiniMonth] = useState(() => today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [inlineOpenId, setInlineOpenId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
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
  const flagged = new Set(data?.flags);
  const myResolved = tasks
    .filter((task) => task.kind === "personal" || ownReceipts.has(task.id))
    .map((task) => {
      const detail = resolveSchoolTask(task, sources, scope.year);
      const completedAt =
        task.kind === "personal" ? task.completed_at : ownReceipts.get(task.id)?.completed_at ?? null;
      return {
        task,
        detail,
        flag: {
          urgent: urgentTask(detail.dueDate, clock.date, flagged.has(task.id)),
          manual: flagged.has(task.id),
          toggle: () => updateTaskFlag(scope,task.id,!flagged.has(task.id)),
        },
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
    );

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
      custom: undefined as SchoolTaskList | undefined,
    },
    {
      key: "personal" as const,
      id: "personal",
      kind: "personal" as const,
      name: "개인",
      icon: <UserRound size={16} aria-hidden="true" />,
      count: countByBucket.get("personal") ?? 0,
      custom: undefined as SchoolTaskList | undefined,
    },
    ...customLists.map((list) => ({
      key: `list:${list.id}` as const,
      id: list.id,
      kind: "custom" as const,
      name: list.name,
      icon: <TaskListIconGlyph icon={list.icon} size={16} />,
      count: countByBucket.get(`list:${list.id}`) ?? 0,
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
    // Keep urgent work visible in the short home list without sorting either group by deadline.
    const homeItems = [
      ...activeEntries.filter(entry => entry.flag.urgent),
      ...activeEntries.filter(entry => !entry.flag.urgent),
    ];
    const visibleHomeItems = homeExpanded ? homeItems : homeItems.slice(0, homeLimit);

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
                      const sourceMeta = entry.task.kind === "distributed"
                        ? entry.task.department || entry.task.author_name || "학교 배포"
                        : undefined;
                      return (
                        <SharedTaskRow
                          key={entry.task.id}
                          item={entry.row}
                          flag={entry.flag}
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
              {list.custom && !inMobileSheet && (
                <ReaderMoreMenu label={list.name+" 목록 더보기"}>
                  {close => <>
                    {customIdx > 0 && <Button variant="ghost" onClick={()=>{
                      close();
                      handleMoveCustomList(list.id,-1);
                    }}><ArrowUp size={15}/>앞으로 이동</Button>}
                    {customIdx < customLists.length-1 && <Button variant="ghost" onClick={()=>{
                      close();
                      handleMoveCustomList(list.id,1);
                    }}><ArrowDown size={15}/>뒤로 이동</Button>}
                    <Button variant="ghost" onClick={()=>{
                      close();
                      setScreen({kind:"list-form",list:list.custom});
                    }}><Pencil size={15}/>목록 수정</Button>
                    <Button variant="ghost" onClick={()=>{
                      close();
                      void handleDeleteCustomList(list.custom!);
                    }}><Trash2 size={15}/>목록 삭제</Button>
                  </>}
                </ReaderMoreMenu>
              )}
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

  const deadlineDates = new Set(
    trueIncompleteEntries
      .map((entry) => entry.detail.dueDate)
      .filter((day): day is string => Boolean(day)),
  );
  const upcomingDeadlines = [...trueIncompleteEntries]
    .filter((entry) => Boolean(entry.detail.dueDate))
    .sort((a, b) =>
      (a.detail.dueDate ?? "9999-99-99").localeCompare(
        b.detail.dueDate ?? "9999-99-99",
      ),
    )
    .slice(0, 8);

  const urgentTotalCount = trueIncompleteEntries.filter((e) => e.flag.urgent).length;
  const normalTotalCount = trueIncompleteEntries.length - urgentTotalCount;
  const completedTotalCount = recentCompletedEntries.length;
  const totalTrackedCount = trueIncompleteEntries.length + completedTotalCount;
  const completionRate = totalTrackedCount
    ? Math.round((completedTotalCount / totalTrackedCount) * 100)
    : 0;

  const selected = (entry: (typeof myResolved)[number]) =>
    matchesSearch(entry) &&
    (activeSelection === "all" ||
      activeSelection === "completed" ||
      listBucketKey(entry.task) === activeSelection) &&
    (!selectedDate || entry.detail.dueDate === selectedDate);
  const active = activeEntries.filter(selected);
  const completed = recentCompletedEntries.filter(selected);

  function handleOpenTask(id: string) {
    if (mobile) {
      setScreen({ kind: "detail", id });
      return;
    }
    setInlineOpenId((prev) => (prev === id ? null : id));
  }

  function renderTaskSection(title: string, entries: typeof myResolved, history = false) {
    const content = entries.length ? (
      <ul className="ep-task-list">
        {entries.map(({ task, row, flag, completedAt }) => (
          <SharedTaskRow
            key={task.id}
            item={row}
            today={clock.date}
            clockTime={clock.time}
            history={history}
            phase={store.completing.get(task.id)}
            flag={history ? undefined : flag}
            metaLabel={
              task.kind === "distributed"
                ? task.department || task.author_name || "학교 배포"
                : undefined
            }
            onToggleComplete={handleToggleComplete}
            onOpenDetail={handleOpenTask}
          >
            {!mobile && inlineOpenId === task.id && (
              <TaskInlinePanel
                key={`${task.id}-${task.version}`}
                scope={scope!}
                yearNumber={yearNumber}
                today={clock.date}
                task={task}
                lists={customLists}
                sources={sources!}
                completed={Boolean(completedAt)}
                onToggleComplete={(_, nextDone) =>
                  handleToggleComplete(task, nextDone, row.title)
                }
                onClose={() => setInlineOpenId(null)}
              />
            )}
          </SharedTaskRow>
        ))}
      </ul>
    ) : (
      <p className="ep-task-list-empty">표시할 할 일이 없습니다.</p>
    );
    const label = (
      <>
        <span className="ep-task-section-name">{title}</span>
        <span className="ep-task-list-count">{entries.length}</span>
        {history && <small className="ep-task-retention-note">최근 30일</small>}
      </>
    );
    return (
      <section className="ep-task-section" aria-label={title}>
        <header className="ep-task-section-header">
          <h2 className="ep-task-section-title">{label}</h2>
        </header>
        {content}
      </section>
    );
  }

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
          <div className="ep-tasks-shell ep-tasks-shell--three-col">
            {/* Column 1 (PC): Mini Calendar & Upcoming Deadlines */}
            <aside className="ep-tasks-col-calendar" aria-label="미니 달력 및 마감 일정">
              <div className="ep-tasks-side-card">
                <MiniCalendar
                  month={miniMonth}
                  onMonthChange={setMiniMonth}
                  today={clock.date}
                  selectedDate={selectedDate}
                  onSelectDate={(day) =>
                    setSelectedDate((prev) => (prev === day ? null : day))
                  }
                  markedDates={deadlineDates}
                  ariaLabel="할 일 마감 미니 달력"
                />
              </div>

              <section className="ep-tasks-side-card ep-tasks-upcoming-card" aria-label="다가오는 마감 일정">
                <div className="ep-tasks-card-head">
                  <h2>
                    <CalendarDays size={15} aria-hidden="true" />
                    다가오는 마감 일정
                  </h2>
                  <span>{upcomingDeadlines.length}건</span>
                </div>
                {upcomingDeadlines.length ? (
                  <ul className="ep-tasks-upcoming-list">
                    {upcomingDeadlines.map((entry) => {
                      const dueDate = entry.detail.dueDate!;
                      const isSelected = selectedDate === dueDate;
                      return (
                        <li key={entry.task.id}>
                          <button
                            type="button"
                            className="ep-tasks-upcoming-item"
                            data-urgent={entry.flag.urgent ? "true" : undefined}
                            data-selected={isSelected ? "true" : undefined}
                            onClick={() => {
                              setMiniMonth(dueDate.slice(0, 7));
                              setSelectedDate(dueDate);
                              setSelection("all");
                              setInlineOpenId(entry.task.id);
                            }}
                          >
                            <span className="ep-tasks-upcoming-date">
                              {taskDeadlineLabel(dueDate, entry.detail.dueTime, clock.date)}
                            </span>
                            <span className="ep-tasks-upcoming-title">
                              {entry.task.title}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="ep-task-list-empty">다가오는 마감 일정이 없습니다.</p>
                )}
              </section>
            </aside>

            {/* Column 2 (PC): Task Status Summary (Urgent / Normal / Completed + Rate) & Lists */}
            <aside className="ep-tasks-sidebar ep-tasks-col-lists" aria-label="업무 현황 및 목록">
              <section className="ep-tasks-side-card ep-tasks-stats-card" aria-label="업무 현황">
                <div className="ep-tasks-card-head">
                  <h2>업무 현황</h2>
                  <strong className="ep-tasks-rate-value">완료율 {completionRate}%</strong>
                </div>
                <div className="ep-tasks-rate-bar" role="progressbar" aria-valuenow={completionRate} aria-valuemin={0} aria-valuemax={100} aria-label="할 일 완료율">
                  <span style={{ width: `${completionRate}%` }} />
                </div>
                <div className="ep-tasks-stats-grid">
                  <div className="ep-tasks-stat" data-tone="urgent">
                    <span>긴급</span>
                    <strong>{urgentTotalCount}</strong>
                  </div>
                  <div className="ep-tasks-stat" data-tone="normal">
                    <span>일반</span>
                    <strong>{normalTotalCount}</strong>
                  </div>
                  <div className="ep-tasks-stat" data-tone="done">
                    <span>완료</span>
                    <strong>{completedTotalCount}</strong>
                  </div>
                </div>
              </section>

              <div className="ep-tasks-side-card ep-tasks-lists-card">
                {renderSidebarNavItems(false)}
              </div>
            </aside>

            {/* Column 3 (PC) / Main Content (Mobile): Quick Input + Urgent & Normal Tasks */}
            <div className="ep-tasks-main">
              <StatusText visuallyHidden aria-atomic="true">
                {currentLabel}
                {selectedDate ? ` ${dateLabel(selectedDate)} 필터` : ""}
                {searchTerm ? ` 검색 결과` : ""}
              </StatusText>

              {selectedDate && (
                <div className="ep-tasks-date-filter-bar" role="status">
                  <span>
                    <CalendarDays size={14} aria-hidden="true" />
                    <strong>{dateLabel(selectedDate)}</strong> 마감 할 일만 표시 중
                  </span>
                  <button
                    type="button"
                    className="ep-tasks-date-filter-clear"
                    onClick={() => setSelectedDate(null)}
                  >
                    전체 날짜 보기
                  </button>
                </div>
              )}

              {activeSelection !== "completed" && (
                <div
                  className="ep-task-compose"
                  data-has-quick-input={activeSelection !== "distributed" ? "true" : undefined}
                >
                  {activeSelection !== "distributed" && (
                    <QuickTask
                      key={scope.workspace + scope.userId}
                      scope={scope}
                      listId={activeSelection.startsWith("list:") ? activeSelection.slice(5) : null}
                      defaultDate={selectedDate}
                    />
                  )}
                  {sender && (
                    <Button
                      type="button"
                      variant="outline"
                      className="ep-task-distribute-btn"
                      onClick={() => setScreen({ kind: "form", taskKind: "distributed" })}
                    >
                      <Send size={15} aria-hidden="true" />
                      업무 배포
                    </Button>
                  )}
                </div>
              )}
              <div className="ep-tasks-stream">
                {activeSelection === "completed" ? (
                  renderTaskSection("완료", completed, true)
                ) : (
                  <>
                    {(active.some((entry) => entry.flag.urgent) || !mobile) &&
                      renderTaskSection(
                        "긴급",
                        active.filter((entry) => entry.flag.urgent),
                      )}
                    {renderTaskSection(
                      mobile && !active.some((entry) => entry.flag.urgent) ? "할 일" : "일반",
                      active.filter((entry) => !entry.flag.urgent),
                    )}
                  </>
                )}
              </div>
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
