"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { toast } from "@/lib/toast-store";
import {
  resolveSchoolTask,
  taskDeadlineLabel,
  type SchoolTask,
  type SchoolTaskList,
  type TaskSource,
} from "@/lib/school-tasks";
import {
  runSharedTaskCommand,
  saveSharedTask,
  type TaskScope,
} from "@/lib/task-client-store";

export function TaskInlinePanel({
  scope,
  yearNumber,
  today,
  task,
  lists,
  sources,
  completed,
  onToggleComplete,
  onClose,
}: {
  scope: TaskScope;
  yearNumber: number;
  today: string;
  task: SchoolTask;
  lists: SchoolTaskList[];
  sources: { current: Map<string, TaskSource>; history: Map<string, TaskSource> };
  completed: boolean;
  onToggleComplete: (id: string, nextCompleted: boolean) => void;
  onClose: () => void;
}) {
  const detail = resolveSchoolTask(task, sources, scope.year);
  const editable = task.kind === "personal" && task.owner_id === scope.userId;
  const [title, setTitle] = useState(task.title);
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  const [dueTime, setDueTime] = useState(task.due_time?.slice(0, 5) ?? "");
  const [description, setDescription] = useState(task.description ?? "");
  const [url, setUrl] = useState(task.resources[0]?.url ?? task.submission_url ?? "");
  const [listId, setListId] = useState(task.list_id ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!editable || saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      toast.warning("할 일 제목을 입력해 주세요.");
      return;
    }
    setSaving(true);
    try {
      const trimmedUrl = url.trim();
      const res = await saveSharedTask(
        scope,
        {
          workspace: scope.workspace,
          year: scope.year,
          id: task.id,
          version: task.version,
          kind: "personal",
          list_id: listId || null,
          title: trimmed,
          description: description.trim(),
          department: task.department ?? "",
          due_date: dueDate || null,
          due_time: dueDate && dueTime ? dueTime : null,
          resources: trimmedUrl ? [{ name: "관련 링크", url: trimmedUrl }] : [],
          submission_url: null,
          source_business_id: task.source_business_id ?? null,
          deadline_from_source: task.deadline_from_source ?? false,
        },
        null,
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("할 일을 저장했습니다.");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!editable || saving) return;
    const ok = await confirmDialog({
      title: "이 개인 할 일을 삭제하시겠습니까?",
      description: "삭제한 할 일은 되돌릴 수 없습니다.",
      confirmLabel: "삭제",
      tone: "destructive",
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await runSharedTaskCommand(scope, {
        workspace: scope.workspace,
        id: task.id,
        version: task.version,
        command: "delete",
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("할 일을 삭제했습니다.");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const readOnlyLink = task.resources[0]?.url || task.submission_url || "";

  return (
    <div className="ep-task-inline-panel" role="region" aria-label={`${task.title} 상세 편집`}>
      <div className="ep-task-inline-head">
        <span className="ep-task-inline-badge">
          {task.kind === "distributed"
            ? `${task.department || task.author_name || "학교 배포"} · 배포 업무`
            : "개인 할 일"}
        </span>
        {detail.dueDate && (
          <span className="ep-task-inline-deadline">
            {taskDeadlineLabel(detail.dueDate, detail.dueTime, today)}
          </span>
        )}
        <button
          type="button"
          className="ep-task-inline-close"
          aria-label="상세 패널 닫기"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {editable ? (
        <form className="ep-task-inline-form" onSubmit={(e) => void handleSave(e)}>
          <input
            type="text"
            aria-label="할 일 제목"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="할 일 제목"
            required
          />
          <div className="ep-task-inline-row">
            <label>
              <span>마감일</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
            <label>
              <span>시각</span>
              <input
                type="time"
                value={dueTime}
                disabled={!dueDate}
                onChange={(e) => setDueTime(e.target.value)}
              />
            </label>
            <label>
              <span>목록</span>
              <select
                value={listId}
                onChange={(e) => setListId(e.target.value)}
              >
                <option value="">개인</option>
                {lists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <textarea
            rows={2}
            aria-label="메모"
            value={description}
            maxLength={2000}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="메모 (선택)"
          />
          <input
            type="url"
            aria-label="관련 링크"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="관련 링크 https://... (선택)"
          />
          <div className="ep-task-inline-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => void handleDelete()}
            >
              <Trash2 size={14} aria-hidden="true" />
              삭제
            </Button>
            <div className="ep-task-inline-actions-right">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving}
                onClick={() => onToggleComplete(task.id, !completed)}
              >
                {completed ? "미완료로 되돌리기" : "완료 처리"}
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? "저장 중…" : "저장"}
              </Button>
            </div>
          </div>
        </form>
      ) : (
        <div className="ep-task-inline-readonly">
          {task.description && <p className="ep-task-inline-desc">{task.description}</p>}
          {readOnlyLink && (
            <a
              href={readOnlyLink}
              target="_blank"
              rel="noopener noreferrer"
              className="ep-task-inline-link"
            >
              관련 링크 열기 <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          )}
          {detail.source && (
            <Link
              href={`/app/${scope.workspace}/plans?year=${yearNumber}&date=${detail.source.date}`}
              className="ep-task-inline-link"
            >
              연결 일정: {detail.source.text} <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          )}
          <div className="ep-task-inline-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => onToggleComplete(task.id, !completed)}
            >
              {completed ? "미완료로 되돌리기" : "완료 처리"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
