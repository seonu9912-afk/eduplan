"use client";

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ClipboardList, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReaderMoreMenu } from "./reader-controls";
import { SharedTaskRow, type SharedTaskRowItem } from "./task-row";
import type { TaskCompletionPhase } from "@/lib/task-client-store";
import type { SchoolTask } from "@/lib/school-tasks";

export type TaskListSectionKind = "distributed" | "personal" | "custom";

export function TaskListSection({
  id,
  kind,
  name,
  icon,
  count,
  items,
  today,
  clockTime,
  completing,
  emptyText,
  canAdd,
  addLabel = "할 일 추가",
  onAdd,
  onToggleComplete,
  onOpenDetail,
  onManageDistributed,
  onEditList,
  onDeleteList,
  onMoveListUp,
  onMoveListDown,
  single = false,
}: {
  id: string;
  kind: TaskListSectionKind;
  name: string;
  icon: ReactNode;
  count: number;
  items: SharedTaskRowItem[];
  today: string;
  clockTime: string;
  completing: ReadonlyMap<string, TaskCompletionPhase>;
  emptyText: string;
  canAdd: boolean;
  addLabel?: string;
  onAdd?: () => void;
  onToggleComplete: (task: SchoolTask, completed: boolean, title: string) => void;
  onOpenDetail: (taskId: string) => void;
  onManageDistributed?: () => void;
  onEditList?: () => void;
  onDeleteList?: () => void;
  onMoveListUp?: () => void;
  onMoveListDown?: () => void;
  single?: boolean;
}) {
  const hasMenu =
    (kind === "distributed" && !!onManageDistributed) ||
    (kind === "custom" && (!!onEditList || !!onDeleteList || !!onMoveListUp || !!onMoveListDown));

  return (
    <section
      className="ep-task-list-card"
      data-list-kind={kind}
      data-list-id={id}
      data-single={single ? "true" : undefined}
      aria-label={name}
    >
      <header className="ep-task-list-header">
        <div className="ep-task-list-title-wrap">
          <span className="ep-task-list-icon" aria-hidden="true">
            {icon}
          </span>
          <h2 className="ep-task-list-title">{name}</h2>
          <span className="ep-task-list-count" aria-label={`미완료 ${count}건`}>
            {count}
          </span>
        </div>
        {hasMenu && (
          <ReaderMoreMenu className="ep-task-list-more" label={`${name} 목록 더보기`}>
            {(close) => (
              <>
                {kind === "distributed" && onManageDistributed && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      close();
                      onManageDistributed();
                    }}
                  >
                    <ClipboardList size={15} aria-hidden="true" />
                    배포한 업무 관리
                  </Button>
                )}
                {kind === "custom" && onEditList && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      close();
                      onEditList();
                    }}
                  >
                    <Pencil size={15} aria-hidden="true" />
                    목록 수정
                  </Button>
                )}
                {kind === "custom" && onMoveListUp && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      close();
                      onMoveListUp();
                    }}
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                    앞으로 이동
                  </Button>
                )}
                {kind === "custom" && onMoveListDown && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      close();
                      onMoveListDown();
                    }}
                  >
                    <ArrowDown size={15} aria-hidden="true" />
                    뒤로 이동
                  </Button>
                )}
                {kind === "custom" && onDeleteList && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="ep-task-menu-danger"
                    onClick={() => {
                      close();
                      onDeleteList();
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    목록 삭제
                  </Button>
                )}
              </>
            )}
          </ReaderMoreMenu>
        )}
      </header>

      <div className="ep-task-list-body">
        {items.length > 0 ? (
          <ul className="ep-task-list">
            {items.map((item) => {
              // Inside "학교 배포", omit redundant "학교 배포" label; show department or author when helpful.
              const metaLabel =
                kind === "distributed"
                  ? item.task.department || item.task.author_name || undefined
                  : undefined;
              return (
                <SharedTaskRow
                  key={item.task.id}
                  item={item}
                  today={today}
                  clockTime={clockTime}
                  phase={completing.get(item.task.id)}
                  metaLabel={metaLabel}
                  onToggleComplete={onToggleComplete}
                  onOpenDetail={onOpenDetail}
                />
              );
            })}
          </ul>
        ) : (
          <p className="ep-task-list-empty">{emptyText}</p>
        )}
      </div>

      {canAdd && onAdd && (
        <footer className="ep-task-list-footer">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ep-task-list-add"
            onClick={onAdd}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{addLabel}</span>
          </Button>
        </footer>
      )}
    </section>
  );
}
