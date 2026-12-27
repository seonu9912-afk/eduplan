"use client";
import { useRef, useState } from "react";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useCompactWorkspace } from "@/lib/mobile-workspace";
import type { Context } from "@/lib/models";
import {
  type CurriculumDocument,
  getCell,
  evaluateCell,
  withCell,
  isFreeSemester,
  isValidWeekCount,
  displayCurriculumHours,
} from "@/lib/curriculum-design";

export const formatDesignHours = displayCurriculumHours;
export function WeekCountInput({
  value, disabled, ariaLabel, title, onChange,
}: {
  value: number;
  disabled: boolean;
  ariaLabel: string;
  title?: string;
  onChange: (count: number) => void;
}) {
  const [edit, setEdit] = useState<{ source: number; text: string } | null>(null);
  const [editing,setEditing]=useState(false);
  const cancel = useRef(false);
  if (!editing) return (
    <button type="button" className="cv3-week-value" aria-label={ariaLabel+" 수정"}
      disabled={disabled} title={title} onClick={()=>setEditing(true)}>{value}주</button>
  );
  const draft = edit?.source === value ? edit.text : String(value);
  return (
    <span className="cv3-week-control">
      <input autoFocus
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
            if (draft.trim() !== formatDesignHours(value) && next !== value) onChange(next);
          }
          setEdit(null);
          setEditing(false);
          cancel.current = false;
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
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

export function AdjustmentEditor({
  detail,
  doc,
  subjects,
  onClose,
  onChange,
}: {
  detail: {
    trigger: HTMLButtonElement;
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
  const compact = useCompactWorkspace();
  const allowFree=isFreeSemester(doc,detail.grade,detail.semester)||doc.freeSemesters===undefined;
  const [kind, setKind] = useState(allowFree?"자유학기제 시수 조정":"일반 편성 조정");
  const cell = getCell(doc, detail.subjectId, detail.grade, detail.semester);
  // A portal would bypass the desktop workspace's hidden container on resize.
  if (!cell || compact !== false) return null;
  const calculation = evaluateCell(doc, cell);
  const update = (
    fn: (current: NonNullable<typeof cell>) => NonNullable<typeof cell>,
  ) =>
    onChange((source) =>
      withCell(source, detail.subjectId, detail.grade, detail.semester, fn),
    );
  // Edits apply directly to the worksheet, whose dirty guard and undo stack
  // stay active. There is no dialog-local form to discard when closing.
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="edu-dialog"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          detail.trigger.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <DialogTitle>학기 시수 조정</DialogTitle>
          <DialogDescription>
            {subjects.find((s) => s.id === detail.subjectId)?.name} ·{" "}
            {detail.grade}학년 {detail.semester}학기 · 변경하면 편성표에 바로 반영됩니다.
          </DialogDescription>
        </DialogHeader>
        <div className="edu-dialog-body form-stack">
          <p role="status">
            기본 {formatDesignHours(calculation.base)}시간 + 유형별 조정{" "}
            {formatDesignHours(calculation.adjustments)}시간 + 직접 조정{" "}
            {formatDesignHours(calculation.manual)}시간 ={" "}
            <strong>{formatDesignHours(calculation.total)}시간</strong>
          </p>
          {cell.adjustments.map((adj, index) => (
            <div key={adj.id} className="cv2-adjust-row">
              <label className="field">
                {index + 1}. {adj.kind}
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
              </label>
              <Button
                type="button"
                variant="destructive"
                aria-label={`${index + 1}. ${adj.kind} 삭제`}
                onClick={() => update((old) => ({
                  ...old,
                  adjustments: old.adjustments.filter((a) => a.id !== adj.id),
                }))}
              >
                삭제
              </Button>
            </div>
          ))}
          <div className="cv2-adjust-row">
            <label className="field">
              조정 유형
              <select value={kind} onChange={(event) => setKind(event.target.value)}>
                {[
                  "자유학기제 시수 조정",
                  "학교자율시간 관련 조정",
                  "일반 편성 조정",
                  "학교 자체 조정",
                ].filter(item => allowFree || !/자유학기/.test(item)).map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              disabled={cell.adjustments.length >= 20}
              onClick={() => {
                const adjustment = { id: crypto.randomUUID(), kind, hours: 0 };
                update((old) => ({
                  ...old,
                  adjustments: [...old.adjustments, adjustment],
                }));
              }}
            >
              조정 유형 추가
            </Button>
          </div>
          {cell.adjustments.length >= 20 && <p role="status">조정 내역은 20개까지 추가할 수 있습니다.</p>}
          <div className="form-footer">
            <Button type="button" onClick={onClose}>완료</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
