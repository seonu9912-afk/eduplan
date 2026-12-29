"use client";

import { useState, type ReactNode } from "react";
import { Flag } from "lucide-react";
import type { TaskCompletionPhase } from "@/lib/task-client-store";
import { taskDateDisplay, type SchoolTask } from "@/lib/school-tasks";

const completedAtFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
});

export type SharedTaskRowItem = {
  task: SchoolTask;
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  completedAt: string | null | undefined;
};

/**
 * Single shared task row used by My Tasks (all view, individual list view, completed history)
 * and the Home dashboard tasks widget. Guarantees identical circular checkbox, layout density,
 * and two-phase completion animation (check -> smooth row collapse) across every screen.
 */
export function SharedTaskRow({
  item,
  today,
  clockTime,
  phase,
  disabled = false,
  history = false,
  metaLabel,
  onToggleComplete,
  onOpenDetail,
  flag,
  children,
}: {
  flag?: { urgent: boolean; manual: boolean; toggle: () => Promise<unknown> };
  item: SharedTaskRowItem;
  today: string;
  clockTime: string;
  phase?: TaskCompletionPhase;
  disabled?: boolean;
  history?: boolean;
  /** Optional concise auxiliary text (e.g., department/author in distributed list, or list/source name in Home/History). */
  metaLabel?: string;
  onToggleComplete: (task: SchoolTask, nextCompleted: boolean, title: string) => void;
  onOpenDetail: (taskId: string) => void;
  children?: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const { task, title, dueDate, dueTime, completedAt } = item;
  const checked = !!completedAt || !!phase;
  const dateInfo = !history && !task.cancelled_at
    ? taskDateDisplay(dueDate, dueTime, today, clockTime)
    : null;
  const completedLabel =
    history && completedAt ? `${completedAtFormat.format(new Date(completedAt))} 완료` : "";
  const hasMeta = Boolean(dateInfo || metaLabel || completedLabel || task.cancelled_at);

  return (
    <li
      className="ep-task-row"
      data-task-id={task.id}
      data-complete={checked ? "true" : undefined}
      data-history={history ? "true" : undefined}
      data-phase={phase}
      data-deadline={dateInfo?.tone}
    >
      <div className="ep-task-row-inner">
        <label className="ep-task-check" onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            aria-label={history ? `${title} 완료 취소` : `${title} 완료`}
            checked={checked}
            disabled={disabled || !!phase || !!task.cancelled_at}
            onChange={(event) => onToggleComplete(task, event.target.checked, title)}
          />
          <span className="ep-task-circle" aria-hidden="true">
            <svg viewBox="0 0 12 12" fill="none">
              <path
                d="M2.5 6.3 4.9 8.7 9.5 3.6"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </label>
        <button
          type="button"
          className="ep-task-detail-btn"
          onClick={() => onOpenDetail(task.id)}
        >
          <span className="ep-task-title">{title}</span>
          {hasMeta && (
            <span className="ep-task-meta">
              {dateInfo && (
                <time
                  className="ep-task-date"
                  data-tone={dateInfo.tone}
                  dateTime={dueDate ?? undefined}
                >
                  {dateInfo.tone === "overdue" && <span className="sr-only">기한 경과 </span>}
                  {dateInfo.text}
                </time>
              )}
              {completedLabel && (
                <time className="ep-task-completed-at" dateTime={completedAt ?? undefined}>
                  {completedLabel}
                </time>
              )}
              {metaLabel && <span className="ep-task-submeta">{metaLabel}</span>}
              {task.cancelled_at && <span className="ep-task-cancelled">취소</span>}
            </span>
          )}
        </button>
        {flag && <button type="button" className="ep-task-flag" data-urgent={flag.urgent}
          aria-label={title + " 수동 긴급 지정"} aria-pressed={flag.manual} disabled={saving || checked}
          title={flag.urgent && !flag.manual ? "기한에 따라 자동 긴급 상태입니다." : "수동 긴급 지정"}
          onClick={async () => {
            setSaving(true);
            try { await flag.toggle(); } finally { setSaving(false); }
          }}>
          <Flag size={16} fill={flag.urgent ? "currentColor" : "none"} aria-hidden />
          {flag.urgent && <span className="sr-only">긴급</span>}
        </button>}
      </div>
      {children}
    </li>
  );
}
