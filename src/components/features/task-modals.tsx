"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Field, Modal, useModalFormSaved } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { toast } from "@/lib/toast-store";
import {
  resolveSchoolTask,
  taskDeadlineLabel,
  type SchoolTask,
  type SchoolTaskList,
  type TaskListIcon,
  type TaskRecipient,
  type TaskSource,
  type TaskTeacher,
} from "@/lib/school-tasks";
import {
  moveSharedTaskToList,
  runSharedTaskCommand,
  saveSharedTask,
  saveSharedTaskList,
  toggleSharedTaskComplete,
  type TaskScope,
} from "@/lib/task-client-store";
import { ResourceLinks } from "./resource-links";
import { SchoolTaskForm, TaskAudiencePicker, useTaskAudience } from "./school-task-form";
import { TASK_LIST_ICON_OPTIONS } from "./task-icons";

export type TaskModalScreen =
  | { kind: "detail"; id: string }
  | { kind: "manage"; id?: string }
  | { kind: "form"; taskKind: SchoolTask["kind"]; id?: string; source?: string; listId?: string | null }
  | { kind: "list-form"; list?: SchoolTaskList };

const completedDate = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type TaskView = ReturnType<typeof resolveSchoolTask>;

export function TaskModals({
  scope,
  yearNumber,
  today,
  screen,
  onScreenChange,
  tasks,
  recipients,
  lists,
  directory,
  sender,
  sources,
}: {
  scope: TaskScope;
  yearNumber: number;
  today: string;
  screen: TaskModalScreen | null;
  onScreenChange: (next: TaskModalScreen | null) => void;
  tasks: SchoolTask[];
  recipients: TaskRecipient[];
  lists: SchoolTaskList[];
  directory: TaskTeacher[];
  sender?: TaskTeacher;
  sources: { current: Map<string, TaskSource>; history: Map<string, TaskSource> };
}) {
  const [busy, setBusy] = useState(false);

  const selectedId = screen && "id" in screen ? screen.id : undefined;
  const selected = selectedId ? tasks.find((task) => task.id === selectedId) : undefined;
  const detail = selected ? resolveSchoolTask(selected, sources, scope.year) : undefined;
  const editable = selected?.owner_id === scope.userId;
  const ownReceipts = new Map(
    recipients
      .filter((row) => row.user_id === scope.userId && !row.removed_at)
      .map((row) => [row.task_id, row]),
  );
  const authored = tasks.filter(
    (task) => task.kind === "distributed" && task.owner_id === scope.userId,
  );

  const modalTitle =
    screen?.kind === "form"
      ? screen.id
        ? "할 일 수정"
        : screen.taskKind === "personal"
          ? "개인 할 일 추가"
          : "업무 배포"
      : screen?.kind === "manage"
        ? "배포한 업무 관리"
        : screen?.kind === "list-form"
          ? screen.list
            ? "목록 수정"
            : "새 목록 만들기"
          : "할 일 상세";

  async function confirmAndRun(
    task: SchoolTask,
    command:
      | { command: "delete" | "cancel" }
      | { command: "remove" | "redo"; teacher_id: string },
  ) {
    const config = {
      delete: {
        title: "이 개인 할 일을 삭제하시겠습니까?",
        description: "삭제한 할 일은 되돌릴 수 없습니다.",
        confirmLabel: "삭제",
        tone: "destructive" as const,
        done: "삭제되었습니다.",
      },
      cancel: {
        title: "배포한 업무를 취소하시겠습니까?",
        description: "기존 배포와 완료 기록은 보존됩니다.",
        confirmLabel: "업무 취소",
        tone: "destructive" as const,
        done: "업무를 취소했습니다.",
      },
      remove: {
        title: "이 교원을 배포 대상에서 제외하시겠습니까?",
        description: "제외된 교원에게는 알림이 전송됩니다.",
        confirmLabel: "제외",
        tone: "destructive" as const,
        done: "배포 대상에서 제외했습니다.",
      },
      redo: {
        title: "이 교원에게 재수행을 요청하시겠습니까?",
        description: "해당 교원의 완료 상태가 미완료로 돌아갑니다.",
        confirmLabel: "재수행 요청",
        tone: "default" as const,
        done: "재수행을 요청했습니다.",
      },
    }[command.command];

    const confirmed = await confirmDialog({
      title: config.title,
      description: config.description,
      confirmLabel: config.confirmLabel,
      tone: config.tone,
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      const result = await runSharedTaskCommand(scope, {
        workspace: scope.workspace,
        id: task.id,
        version: task.version,
        ...command,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(config.done);
      if (command.command === "delete") onScreenChange(null);
    } finally {
      setBusy(false);
    }
  }

  const modalDescription =
    screen?.kind === "detail"
      ? "할 일 상세 정보를 확인합니다."
      : screen?.kind === "manage"
        ? "배포한 업무의 진행 현황을 관리합니다."
        : screen?.kind === "list-form"
          ? "개인 업무를 정리할 목록 이름과 아이콘을 설정합니다."
          : undefined;

  return (
    <Modal
      open={!!screen}
      onOpenChange={(show) => {
        if (!show) onScreenChange(null);
      }}
      title={modalTitle}
      description={modalDescription}
      wide={screen?.kind === "manage"}
    >
      {screen?.kind === "form" && (
        <SchoolTaskForm
          key={selected?.id ?? `${screen.taskKind}:${screen.listId ?? "personal"}`}
          workspace={scope.workspace}
          year={scope.year}
          kind={screen.taskKind}
          directory={directory}
          authorDepartment={sender?.department ?? ""}
          item={selected}
          initialSource={
            screen.source && sources.current.has(screen.source) ? screen.source : undefined
          }
          initialListId={screen.listId ?? null}
          lists={lists}
          sources={sources.current}
          onSaveTask={(payload) =>
            saveSharedTask(scope, payload, sender?.display_name ?? null)
          }
          onSaved={(savedId) =>
            onScreenChange(
              screen.taskKind === "distributed"
                ? { kind: "manage", id: selected?.id ?? savedId }
                : null,
            )
          }
          onBack={() =>
            onScreenChange(
              selected
                ? {
                    kind: screen.taskKind === "distributed" ? "manage" : "detail",
                    id: selected.id,
                  }
                : null,
            )
          }
        />
      )}

      {screen?.kind === "detail" && selected && detail && (
        <>
          <TaskInformation
            task={selected}
            detail={detail}
            lists={lists}
            workspace={scope.workspace}
            year={yearNumber}
            today={today}
          />
          {editable && selected.kind === "personal" && lists.length > 0 && (
            <TaskDetailMoveSelect
              scope={scope}
              task={selected}
              lists={lists}
              busy={busy}
              onBusyChange={setBusy}
            />
          )}
          <div className="task-actions">
            {!selected.cancelled_at &&
              (selected.kind === "personal" || ownReceipts.has(selected.id)) && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const isDone = Boolean(
                      selected.kind === "personal"
                        ? selected.completed_at
                        : ownReceipts.get(selected.id)?.completed_at,
                    );
                    toggleSharedTaskComplete(scope, selected.id, !isDone, detail.title, {
                      animate: false,
                      showToast: true,
                    });
                    if (!isDone) onScreenChange(null);
                  }}
                >
                  {(
                    selected.kind === "personal"
                      ? selected.completed_at
                      : ownReceipts.get(selected.id)?.completed_at
                  )
                    ? "완료 취소"
                    : "완료 처리"}
                </Button>
              )}
            {editable && selected.kind === "personal" && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    onScreenChange({ kind: "form", taskKind: "personal", id: selected.id })
                  }
                >
                  수정
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void confirmAndRun(selected, { command: "delete" })}
                >
                  삭제
                </Button>
              </>
            )}
            {editable && selected.kind === "distributed" && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => onScreenChange({ kind: "manage", id: selected.id })}
              >
                진행 현황 관리
              </Button>
            )}
          </div>
        </>
      )}

      {screen?.kind === "manage" &&
        (selected && detail && editable ? (
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onScreenChange({ kind: "manage" })}
            >
              배포 목록
            </Button>
            <TaskInformation
              task={selected}
              detail={detail}
              lists={lists}
              workspace={scope.workspace}
              year={yearNumber}
              today={today}
            />
            <TaskProgress
              key={selected.id}
              task={selected}
              recipients={recipients.filter((row) => row.task_id === selected.id)}
              directory={sender ? directory : []}
              pending={busy}
              onRecipientChange={(change) => void confirmAndRun(selected, change)}
              onAdd={async (audience) => {
                setBusy(true);
                try {
                  const res = await runSharedTaskCommand(scope, {
                    workspace: scope.workspace,
                    id: selected.id,
                    version: selected.version,
                    command: "add",
                    audience,
                  });
                  if (!res.ok) toast.error(res.error);
                  else toast.success("수신자를 추가했습니다.");
                } finally {
                  setBusy(false);
                }
              }}
            />
            {!selected.cancelled_at && (
              <div className="task-actions">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    onScreenChange({ kind: "form", taskKind: "distributed", id: selected.id })
                  }
                >
                  업무 수정
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void confirmAndRun(selected, { command: "cancel" })}
                >
                  업무 취소
                </Button>
              </div>
            )}
          </>
        ) : authored.length > 0 ? (
          <ul className="task-list task-authored">
            {authored
              .toSorted((a, b) => b.created_at.localeCompare(a.created_at))
              .map((task) => {
                const active = recipients.filter(
                  (row) => row.task_id === task.id && !row.removed_at,
                );
                return (
                  <li key={task.id}>
                    <button
                      className="task-row-detail"
                      type="button"
                      onClick={() => onScreenChange({ kind: "manage", id: task.id })}
                    >
                      <strong>{resolveSchoolTask(task, sources, scope.year).title}</strong>
                      <span>
                        {task.cancelled_at ? "취소 · " : ""}완료{" "}
                        {active.filter((row) => row.completed_at).length} / {active.length}명
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        ) : (
          <p className="task-hint">배포한 업무가 없습니다.</p>
        ))}

      {screen?.kind === "list-form" && (
        <TaskListEditorForm
          key={screen.list?.id ?? "new-list"}
          scope={scope}
          list={screen.list}
          onClose={() => onScreenChange(null)}
        />
      )}
    </Modal>
  );
}

function TaskDetailMoveSelect({
  scope,
  task,
  lists,
  busy,
  onBusyChange,
}: {
  scope: TaskScope;
  task: SchoolTask;
  lists: SchoolTaskList[];
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const markSaved = useModalFormSaved();
  return (
    <div className="ep-task-move-row">
      <label htmlFor="ep-task-detail-move-list">목록 이동</label>
      <select
        id="ep-task-detail-move-list"
        value={task.list_id ?? ""}
        disabled={busy}
        onChange={async (event) => {
          const nextListId = event.target.value || null;
          onBusyChange(true);
          try {
            await moveSharedTaskToList(scope, task, nextListId);
            markSaved();
          } finally {
            onBusyChange(false);
          }
        }}
      >
        <option value="">개인</option>
        {lists.map((list) => (
          <option key={list.id} value={list.id}>
            {list.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function TaskListEditorForm({
  scope,
  list,
  onClose,
}: {
  scope: TaskScope;
  list?: SchoolTaskList;
  onClose: () => void;
}) {
  const fieldId = useId();
  const markSaved = useModalFormSaved();
  const [name, setName] = useState(list?.name ?? "");
  const [icon, setIcon] = useState<TaskListIcon>(list?.icon ?? "list");
  const [saving, setSaving] = useState(false);

  return (
    <form
      className="form-stack ep-task-list-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!name.trim()) {
          toast.warning("목록 이름을 입력해 주세요.");
          return;
        }
        setSaving(true);
        try {
          const result = await saveSharedTaskList(scope, {
            id: list?.id,
            name: name.trim(),
            icon,
          });
          if (result.ok) {
            markSaved();
            onClose();
          }
        } finally {
          setSaving(false);
        }
      }}
    >
      <Field label="목록 이름" id={`${fieldId}-name`}>
        <input
          id={`${fieldId}-name`}
          name="name"
          value={name}
          maxLength={60}
          placeholder="예: 수업 준비, 담임 업무, 연구 활동"
          onChange={(event) => setName(event.target.value)}
          required
          autoFocus
        />
      </Field>
      <fieldset className="ep-task-icon-fieldset">
        <legend>아이콘</legend>
        <div className="ep-task-icon-grid" role="radiogroup" aria-label="목록 아이콘 선택">
          {TASK_LIST_ICON_OPTIONS.map(({ id, label, icon: Icon }) => {
            const active = icon === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={label}
                title={label}
                className="ep-task-icon-option"
                data-selected={active ? "true" : undefined}
                onClick={() => setIcon(id)}
              >
                <Icon size={18} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="task-actions">
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          취소
        </Button>
        <Button type="submit" loading={saving}>
          {list ? "저장" : "만들기"}
        </Button>
      </div>
    </form>
  );
}

function TaskInformation({
  task,
  detail,
  lists,
  workspace,
  year,
  today,
}: {
  task: SchoolTask;
  detail: TaskView;
  lists: SchoolTaskList[];
  workspace: string;
  year: number;
  today: string;
}) {
  const due = taskDeadlineLabel(detail.dueDate, detail.dueTime, today);
  const listName =
    task.kind === "distributed"
      ? "학교 배포"
      : lists.find((item) => item.id === task.list_id)?.name ?? "개인";

  return (
    <div className="task-information">
      <h3>{detail.title}</h3>
      <dl>
        <div>
          <dt>목록</dt>
          <dd>{listName}</dd>
        </div>
        {task.department && (
          <div>
            <dt>담당 부서</dt>
            <dd>{task.department}</dd>
          </div>
        )}
        {task.author_name && (
          <div>
            <dt>배포자</dt>
            <dd>{task.author_name}</dd>
          </div>
        )}
        {due && (
          <div>
            <dt>마감</dt>
            <dd>
              {due}
              {task.deadline_from_source && " · 공개 업무계획 날짜 연동"}
            </dd>
          </div>
        )}
        {task.cancelled_at && (
          <div>
            <dt>상태</dt>
            <dd>취소</dd>
          </div>
        )}
      </dl>
      {task.description && <p className="task-description">{task.description}</p>}
      {task.resources.length > 0 && (
        <section className="task-resources">
          <h4>관련 자료</h4>
          <ResourceLinks value={task.resources} />
        </section>
      )}
      {task.submission_url && (
        <ResourceLinks value={[{ name: "제출 링크", url: task.submission_url }]} />
      )}
      {detail.source && (
        <Link
          className="task-source-link"
          href={`/app/${workspace}/plans?${new URLSearchParams({
            year: String(year),
            date: detail.source.date,
            workItem: detail.source.id,
          })}`}
        >
          <ArrowUpRight size={15} />
          원본 업무계획 보기
        </Link>
      )}
      {detail.sourceMissing && (
        <p className="task-hint" role="status">
          현재 공개 업무계획에서 원본 일정이 삭제되었거나 취소되었습니다. 이 업무와 수행 기록은 유지됩니다.
        </p>
      )}
      {task.kind === "distributed" && (
        <p className="task-hint">
          완료는 교원 본인의 수행 표시입니다. 제출·검토 여부는 제출처에서 확인하세요.
        </p>
      )}
    </div>
  );
}

function TaskProgress({
  task,
  recipients,
  directory,
  pending,
  onRecipientChange,
  onAdd,
}: {
  task: SchoolTask;
  recipients: TaskRecipient[];
  directory: TaskTeacher[];
  pending: boolean;
  onRecipientChange: (change: { command: "remove" | "redo"; teacher_id: string }) => void;
  onAdd: (audience: { teacher_id: string; user_id: string }[]) => void;
}) {
  const [incomplete, setIncomplete] = useState(false);
  const active = recipients.filter((row) => !row.removed_at);
  const removed = recipients.filter((row) => !!row.removed_at);
  const existing = new Set(active.map((row) => row.teacher_id));
  const addDirectory = directory.filter((row) => !existing.has(row.teacher_id));
  const selection = useTaskAudience(addDirectory);
  const done = active.filter((row) => row.completed_at).length;
  const percent = active.length ? Math.round((done / active.length) * 100) : 0;

  return (
    <section className="task-progress" aria-label="수신자별 진행 현황">
      <strong>
        완료 {done}명 / 전체 {active.length}명 · 미완료 {active.length - done}명
      </strong>
      <progress aria-label="완료 비율" value={percent} max={100} />
      <span>{percent}%</span>
      <label className="task-option">
        <input
          type="checkbox"
          checked={incomplete}
          onChange={(event) => setIncomplete(event.target.checked)}
        />
        미완료만 보기
      </label>
      <ul className="task-list">
        {active
          .filter((row) => !incomplete || !row.completed_at)
          .map((row) => (
            <li key={row.teacher_id} className="task-progress-person">
              <div>
                <strong>{row.recipient_name}</strong>
                <span>
                  {row.completed_at ? (
                    <>
                      완료 ·{" "}
                      <time dateTime={row.completed_at}>
                        {completedDate.format(new Date(row.completed_at))}
                      </time>
                    </>
                  ) : (
                    "미완료"
                  )}
                </span>
              </div>
              {!task.cancelled_at && (
                <div className="task-actions">
                  {row.completed_at && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        onRecipientChange({ command: "redo", teacher_id: row.teacher_id })
                      }
                    >
                      재수행 요청
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      onRecipientChange({ command: "remove", teacher_id: row.teacher_id })
                    }
                  >
                    제외
                  </Button>
                </div>
              )}
            </li>
          ))}
      </ul>
      {removed.length > 0 && (
        <Disclosure compact label={`제외된 수신자 (${removed.length})`}>
          <ul className="task-list">
            {removed.map((row) => (
              <li key={row.teacher_id}>
                {row.recipient_name} ·{" "}
                {row.completed_at ? (
                  <>
                    완료 ·{" "}
                    <time dateTime={row.completed_at}>
                      {completedDate.format(new Date(row.completed_at))}
                    </time>
                  </>
                ) : (
                  "미완료"
                )}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {!task.cancelled_at && addDirectory.length > 0 && (
        <Disclosure compact label="수신자 추가">
          <TaskAudiencePicker
            directory={addDirectory}
            value={selection.target}
            onChange={selection.setTarget}
          />
          <Button
            type="button"
            loading={pending}
            disabled={!selection.audience.length}
            onClick={() => onAdd(selection.audience)}
          >
            선택한 수신자 추가
          </Button>
        </Disclosure>
      )}
    </section>
  );
}
