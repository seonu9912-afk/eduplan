"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Trash2, X } from "lucide-react";
import type { Context, Result } from "@/lib/models";
import { orderedCurriculumSubjectsV3 } from "@/lib/curriculum-standards";
import { deleteSubject } from "@/app/actions";
import {
  renameCurriculumSubjectV4,
  reorderCurriculumSubjectsV4,
} from "@/app/curriculum-subject-v4-actions";

export function CurriculumRowSubjectV4({
  context: c,
  subjectId,
  disabled,
  canDelete = false,
  onSaved,
}: {
  context: Context;
  subjectId: string;
  disabled: boolean;
  canDelete?: boolean;
  onSaved: () => void;
}) {
  const subject = c.subjects.find((s) => s.id === subjectId);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(subject?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!subject) return <span>등록되지 않은 과목</span>;
  const groupId = subject.group_id;
  const subjectName = subject.name;
  const group = orderedCurriculumSubjectsV3(c.subjects, c.groups).filter(
    (row) => row.group_id === subject.group_id,
  );
  const index = group.findIndex((row) => row.id === subject.id);
  async function save(task: () => Promise<Result<unknown>>) {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      const result = await task();
      if (!result.ok) {
        setError(result.error);
        return;
      }
    } catch {
      setError("처리 결과를 확인하지 못했습니다. 최신 과목 목록을 확인해 주세요.");
      return;
    } finally {
      setBusy(false);
    }
    setEditing(false);
    onSaved();
  }
  function rename() {
    if (!name.trim()) return;
    return save(() => renameCurriculumSubjectV4({
      workspaceId: c.workspace.id,
      subjectId,
      name: name.trim(),
    }));
  }
  function cancelRename() {
    setEditing(false);
    setName(subjectName);
    setError("");
  }
  function move(step: -1 | 1) {
    if (index + step < 0 || index + step >= group.length) return;
    const ids = group.map((row) => row.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    return save(() => reorderCurriculumSubjectsV4({
      workspaceId: c.workspace.id,
      groupId,
      ordered: ids,
    }));
  }
  async function remove() {
    if (busy || disabled || !canDelete) return;
    if (
      !(await confirmDialog(`‘${subjectName}’ 과목을 학교 과목 목록에서 삭제할까요? 모든 입학년도의 시수·수업 연결과 저장·확정 이력을 먼저 확인합니다.`,))
    )
      return;
    return save(() => deleteSubject({
      target: c.workspace.id,
      target_subject: subjectId,
      expected_plans: c.plans.map((p) => ({ id: p.id, version: p.version })),
    }));
  }
  return (
    <span className="cv4-subject-inline">
      {editing ? (
        <span className="cv4-subject-edit">
          <input
            autoFocus
            disabled={busy || disabled}
            value={name}
            maxLength={60}
            aria-label="교과목 이름 변경"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter") {
                e.preventDefault();
                void rename();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                cancelRename();
              }
            }}
          />
          <button
            type="button"
            disabled={busy || disabled || !name.trim()}
            title="이름 저장"
            onClick={() => void rename()}
          >
            <Check size={12} />
          </button>
          <button
            type="button"
            title="취소"
            disabled={busy}
            onClick={cancelRename}
          >
            <X size={12} />
          </button>
        </span>
      ) : (
        <>
          <span className="cv4-subject-label">{subject.name}</span>
          {!disabled && (
            <span className="cv4-subject-actions no-print">
              <button
                type="button"
                disabled={busy}
                title="과목 이름 수정"
                aria-label={`${subjectName} 과목 이름 수정`}
                onClick={() => {
                  setError("");
                  setName(subjectName);
                  setEditing(true);
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                disabled={busy || index === 0}
                title="위로 이동"
                aria-label={`${subjectName} 위로 이동`}
                onClick={() => void move(-1)}
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button"
                disabled={busy || index === group.length - 1}
                title="아래로 이동"
                aria-label={`${subjectName} 아래로 이동`}
                onClick={() => void move(1)}
              >
                <ArrowDown size={12} />
              </button>
              {canDelete && (
                <button
                  type="button"
                  disabled={busy}
                  title="과목 삭제 (미편성 과목)"
                  aria-label={`${subject.name} 삭제`}
                  onClick={() => void remove()}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </span>
          )}
        </>
      )}
      {error && (
        <small className="cv4-subject-error" role="alert">
          {error}
        </small>
      )}
    </span>
  );
}
