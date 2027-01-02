"use client";

import { useState } from "react";
import { Modal } from "@/components/common";
import { setMergePreference } from "@/lib/merge-preference";

export type MergeModeModalProps = {
  open: boolean;
  userId?: string | null;
  normalPreview: string | number | null;
  sumPreview: number;
  onSelect: (mode: "normal" | "sum") => void;
  onCancel: () => void;
};

/** Compact centered merge-mode picker for summable numeric ranges.
 * Each option is a full clickable preview button; no separate Confirm button. */
export function MergeModeModal({
  open,
  userId,
  normalPreview,
  sumPreview,
  onSelect,
  onCancel,
}: MergeModeModalProps) {
  const [remember, setRemember] = useState(false);

  function choose(mode: "normal" | "sum") {
    if (remember && userId) {
      setMergePreference(userId, mode);
    }
    setRemember(false);
    onSelect(mode);
  }

  return (
    <Modal
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setRemember(false);
          onCancel();
        }
      }}
      title="셀 병합 방식"
      description="병합된 셀에 표시할 방식을 선택하세요. 해제하면 모든 원본 값이 복원됩니다."
    >
      <div className="ep-merge-modal" data-testid="merge-mode-modal">
        <div className="ep-merge-options" role="group" aria-label="병합 방식 선택">
          <button
            type="button"
            className="ep-merge-option"
            data-merge-mode="normal"
            onClick={() => choose("normal")}
          >
            <span className="ep-merge-option-head">
              <strong>일반 병합</strong>
              <span className="ep-merge-preview">{normalPreview ?? "—"}</span>
            </span>
            <span className="ep-merge-option-desc">첫 셀 값을 표시하고 원본은 그대로 유지</span>
          </button>
          <button
            type="button"
            className="ep-merge-option"
            data-merge-mode="sum"
            onClick={() => choose("sum")}
          >
            <span className="ep-merge-option-head">
              <strong><span aria-hidden="true" className="mr-2 text-primary">1+1</span>합산 병합</strong>
              <span className="ep-merge-preview">{sumPreview}</span>
            </span>
            <span className="ep-merge-option-desc">선택 숫자의 합계를 표시하고 원본은 그대로 유지</span>
          </button>
        </div>
        {userId && (
          <label className="ep-merge-remember">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span>앞으로 이 방식으로 병합</span>
          </label>
        )}
      </div>
    </Modal>
  );
}
