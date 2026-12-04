"use client";
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addSubject } from "@/app/actions";
import type { Context } from "@/lib/models";
import {
  type CurriculumDocument,
  getCell,
  evaluateCell,
  withCell,
  isFreeSemester,
  isValidWeekCount,
} from "@/lib/curriculum-design";

import { moveCurriculumGridFocus, type GridDirection } from "@/lib/curriculum-grid-navigation";

export const formatDesignHours = (n: number) =>
  Number.isInteger(n) ? String(n) : String(Number(n.toFixed(5)));
export function HourInput({
  value,
  disabled,
  ariaLabel,
  cellKey,
  onChange,
  onPaste,
  onDraftChange,
  signed = false,
}: {
  signed?: boolean;
  value: number;
  disabled: boolean;
  ariaLabel: string;
  cellKey: string;
  onChange: (number: number) => void | boolean;
  onPaste?: (text: string) => boolean;
  onDraftChange: (dirty: boolean) => void;
}) {
  const [edit, setEdit] = useState({ source: value, text: formatDesignHours(value) });
  const draft = edit.source === value ? edit.text : formatDesignHours(value);
  const setDraft = (text: string) => setEdit({ source: value, text });
  const ref = useRef<HTMLInputElement>(null);
  const cancelBlur = useRef(false);
  const accept = () => {
    onDraftChange(false);
    if (cancelBlur.current) {
      cancelBlur.current = false;
      return;
    }
    if (!draft.trim()) {
      if (value !== 0) {
        if (onChange(0) === false) setDraft(formatDesignHours(value));
        else setDraft("0");
      } else {
        setDraft("0");
      }
      return;
    }
    const next = Number(draft);
    if (Number.isFinite(next) && next >= (signed?-2000:0) && next <= 2000) {
      if (next !== value && onChange(next) === false) setDraft(formatDesignHours(value));
    } else setDraft(formatDesignHours(value));
  };
  return (
    <input
      ref={ref}
      data-design-cell={cellKey}
      value={draft}
      type="text"
      inputMode="decimal"
      disabled={disabled}
      aria-label={ariaLabel}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setDraft(e.target.value);
        onDraftChange(e.target.value !== formatDesignHours(value));
      }}
      onBlur={accept}
      onKeyDown={(e) => {
        if(e.nativeEvent.isComposing||e.keyCode===229)return;
        if(e.key==="Escape"){
          e.preventDefault();
          cancelBlur.current=true;
          setDraft(formatDesignHours(value));
          ref.current?.blur();
          return;
        }
        if(e.altKey||e.metaKey||e.ctrlKey)return;
        const input=ref.current;
        if(!input)return;
        if(e.key==="Enter"){
          e.preventDefault();
          // Blur commits the current draft. Shift+Enter reverses direction.
          if(!moveCurriculumGridFocus(input,e.shiftKey?"up":"down"))input.blur();
          return;
        }
        const directions:Record<string,GridDirection>={ArrowUp:"up",ArrowDown:"down",ArrowLeft:"left",ArrowRight:"right"};
        const direction=directions[e.key];
        if(!direction||e.shiftKey||!/^\d+-\d+$/.test(cellKey))return;
        // A worksheet arrow always means move, not scroll or change the caret.
        e.preventDefault();
        moveCurriculumGridFocus(input,direction);
        // Tab remains native: auxiliary adjustment buttons and controls must
        // also be reachable by keyboard, and focus may leave the worksheet.
      }}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text");
        if (/[\t\n]/.test(text) && onPaste?.(text)) e.preventDefault();
      }}
    />
  );
}
export function WeekCountInput({
  value, disabled, ariaLabel, title, onChange,
}: {
  value: number;
  disabled: boolean;
  ariaLabel: string;
  title?: string;
  onChange: (count: number) => void;
}) {
  const [edit, setEdit] = useState({ source: value, text: String(value) });
  const draft = edit.source === value ? edit.text : String(value);
  const cancel = useRef(false);
  return (
    <span className="cv3-week-control">
      <input
        type="text"
        inputMode="numeric"
        maxLength={2}
        aria-label={ariaLabel}
        title={title ?? "1~52주 입력"}
        disabled={disabled}
        value={draft}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setEdit({ source: value, text: event.target.value })}
        onBlur={() => {
          const next = Number(draft);
          if (!cancel.current && /^\d+$/.test(draft) && isValidWeekCount(next)) {
            setEdit({ source: value, text: String(next) });
            if (next !== value) onChange(next);
          } else {
            setEdit({ source: value, text: String(value) });
          }
          cancel.current = false;
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            cancel.current = true;
            event.currentTarget.blur();
          } else if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      <span aria-hidden="true">주</span>
    </span>
  );
}

export function QuickAddSubject({
  workspaceId,
  groupId,
  disabled,
  onCreated,
}: {
  workspaceId: string;
  groupId: string;
  disabled: boolean;
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function create() {
    const proposed = name.trim();
    if (!proposed) {
      setError("과목 이름을 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await addSubject({
        workspace_id: workspaceId,
        group_id: groupId,
        name: proposed,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setName("");
      setOpen(false);
      onCreated();
    } catch {
      setError("교과목을 추가하지 못했습니다. 다시 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cw3-inline-add no-print">
      {open && (
        <>
          <input
            aria-label="새 교과목 이름"
            placeholder="새 과목명"
            maxLength={60}
            autoFocus
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void create();
              }
              if (e.key === "Escape") {
                setOpen(false);
                setError("");
              }
            }}
          />
          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={() => void create()}
          >
            {busy ? "추가 중…" : "등록"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setOpen(false);
              setError("");
            }}
          >
            취소
          </button>
        </>
      )}
      {!open && (
        <button type="button" disabled={disabled} onClick={() => setOpen(true)}>
          <Plus size={12} />이 교과군에 과목 추가
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

export function AdjustmentEditor({
  detail,
  doc,
  subjects,
  onClose,
  onChange,
}: {
  detail: {
    planId: string;
    subjectId: string;
    grade: number;
    semester: number;
  };
  doc: CurriculumDocument;
  subjects: Context["subjects"];
  onClose: () => void;
  onChange: (fn: (source: CurriculumDocument) => CurriculumDocument) => void;
}) {
  const allowFree=isFreeSemester(doc,detail.grade,detail.semester)||doc.freeSemesters===undefined;
  const [kind, setKind] = useState(allowFree?"자유학기제 시수 조정":"일반 편성 조정");
  const cell = getCell(doc, detail.subjectId, detail.grade, detail.semester);
  if (!cell) return null;
  const update = (
    fn: (current: NonNullable<typeof cell>) => NonNullable<typeof cell>,
  ) =>
    onChange((source) =>
      withCell(source, detail.subjectId, detail.grade, detail.semester, fn),
    );
  return (
    <div className="cv2-modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="cv2-adjust-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="학기 시수 조정"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cv2-dialog-head">
          <h3>학기 시수 조정</h3>
          <button type="button" onClick={onClose}>
            닫기
          </button>
        </div>
        <p>
          {subjects.find((s) => s.id === detail.subjectId)?.name} ·{" "}
          {detail.grade}학년 {detail.semester}학기
        </p>
        <p>
          기본 {formatDesignHours(evaluateCell(doc, cell).base)}시간 + 유형별 조정{" "}
          {formatDesignHours(evaluateCell(doc, cell).adjustments)}시간 + 직접 조정{" "}
          {formatDesignHours(cell.manual)}시간 ={" "}
          <strong>{formatDesignHours(evaluateCell(doc, cell).total)}시간</strong>
        </p>
        <div className="cv2-adjust-list">
          {cell.adjustments.map((adj) => (
            <div key={adj.id}>
              <span>{adj.kind}</span>
              <input
                type="number"
                step="1"
                value={adj.hours}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value))
                    update((old) => ({
                      ...old,
                      adjustments: old.adjustments.map((a) =>
                        a.id === adj.id ? { ...a, hours: value } : a,
                      ),
                    }));
                }}
              />
              <button
                type="button"
                onClick={() =>
                  update((old) => ({
                    ...old,
                    adjustments: old.adjustments.filter((a) => a.id !== adj.id),
                  }))
                }
              >
                삭제
              </button>
            </div>
          ))}
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label="조정 유형"
          >
            {[
              "자유학기제 시수 조정",
              "학교자율시간 관련 조정",
              "일반 편성 조정",
              "학교 자체 조정",
            ].filter(item=>allowFree||!/자유학기/.test(item)).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              update((old) => ({
                ...old,
                adjustments: [
                  ...old.adjustments,
                  { id: crypto.randomUUID(), kind, hours: 0 },
                ],
              }))
            }
          >
            조정 유형 추가
          </button>
        </div>
        <Button onClick={onClose}>완료</Button>
      </section>
    </div>
  );
}
