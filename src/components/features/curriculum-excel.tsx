"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { MergeModeModal } from "@/components/ui/merge-mode-modal";
import { getMergePreference } from "@/lib/merge-preference";
import { toast } from "@/lib/toast-store";
import { layoutOf, visibleColumns } from "@/lib/curriculum-layout";
import type { GridSource } from "@/lib/curriculum-grid";
import type { MergeDecisionRequest, RibbonAction, startCurriculum } from "@/lib/sheet-engine/curriculum";
import { termId } from "@/lib/curriculum-sheet";
import type { TableRow } from "@/lib/dynamic-table";
import "./curriculum-excel.css";

type Controller = ReturnType<typeof startCurriculum>;
type Props = {
  source: GridSource;
  userId?: string | null;
  titleBar?: ReactNode;
  change: (doc: GridSource["doc"]) => void;
  history: { undo: boolean; redo: boolean; move: (undo: boolean) => void };
  remove: (rows: TableRow[]) => Promise<void>;
  ribbon: (action: RibbonAction) => void;
  editable: boolean;
  canClose: boolean;
  focusTarget?: { subjectId: string; colId?: string; seq: number } | null;
  flushEditRef?: React.MutableRefObject<(() => void) | null>;
  adjust: (trigger: HTMLButtonElement, subjectId: string, grade: number, semester: number) => void;
};

export function CurriculumExcel(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const controller = useRef<Controller | null>(null);
  const [mountNonce, remount] = useState(0);
  const [readyKey, setReadyKey] = useState("");
  const [selection, select] = useState({ row: 2, col: 0, height: 1, width: 1, address: "A3" });
  const [pendingMerge, setPendingMerge] = useState<Extract<MergeDecisionRequest, { kind: "numeric" }> | null>(null);
  const position = useRef(selection);
  const { editable, canClose, source, focusTarget, userId, titleBar, flushEditRef } = props;
  const closed = !!source.doc.closed;
  const planId = source.planId;
  const signature = source.model.columns.map(termId).join("|");
  const sessionKey = `${planId}:${signature}:${mountNonce}`;
  const ready = readyKey === sessionKey;

  useLayoutEffect(() => {
    latest.current = props;
    controller.current?.sync(props.source);
  });

  useEffect(() => {
    controller.current?.setAccess({ editable, closed, canClose });
  }, [editable, closed, canClose]);

  useEffect(() => {
    if (!focusTarget) return;
    controller.current?.focusCell(focusTarget.subjectId, focusTarget.colId);
  }, [focusTarget]);

  useEffect(() => {
    if (!flushEditRef) return;
    flushEditRef.current = () => controller.current?.flushNow();
    return () => {
      flushEditRef.current = null;
    };
  }, [flushEditRef]);

  useEffect(() => {
    let active = true;
    let rafId = 0;
    void import("@/lib/sheet-engine/curriculum")
      .then(({ startCurriculum }) => {
        if (!active || !host.current) return;
        controller.current = startCurriculum(
          host.current,
          latest.current.source,
          {
            editable: latest.current.editable,
            canClose: latest.current.canClose,
            ribbon: (action) => {
              const current = latest.current;
              if (action !== "adjust") {
                current.ribbon(action);
                return;
              }
              const { doc, table, model } = current.source;
              const id = visibleColumns(table, layoutOf(doc.sheet?.layout))[position.current.col]?.id;
              const term = model.columns.find((c) => termId(c) === id);
              const row = table.rows[position.current.row - 2];
              const trigger = host.current?.querySelector<HTMLButtonElement>('[data-u-command="eduplan.adjust"]');
              if (!term || !model.allRows.some((r) => !r.isDraft && r.subject.id === row?.id) || !trigger) {
                toast.warning("저장된 과목의 시수 셀을 선택한 다음 시수 조정을 누르세요.", {
                  key: "curriculum-excel-adjust",
                });
                return;
              }
              current.adjust(trigger, row.id, term.grade, term.semester);
            },
            change: (next) => {
              latest.current.change(next);
            },
            remove: (rows) => latest.current.remove(rows),
            select: (next) => {
              position.current = next;
              select(position.current);
            },
            requestMerge: (request) => {
              if (request.kind === "text-confirm") {
                const kept = request.normalPreview ?? "(빈 값)";
                void confirmDialog({
                  title: "다른 내용이 가려집니다",
                  description: `병합하면 첫 셀 값("${kept}")만 표시됩니다. 나머지 원본 값은 유지되며 병합을 해제하면 모두 복원됩니다.`,
                  confirmLabel: "일반 병합",
                }).then((ok) => {
                  if (ok) request.apply();
                  else request.cancel();
                });
                return;
              }
              const pref = getMergePreference(latest.current.userId);
              if (pref === "normal" || pref === "sum") {
                request.apply(pref);
                return;
              }
              setPendingMerge(request);
            },
            error: (message) => {
              toast.error(message, { key: "curriculum-excel-error" });
            },
            reset: (message) => {
              if (message) toast.error(message, { key: "curriculum-excel-error" });
              remount((n) => n + 1);
            },
            history: (undo) => latest.current.history.move(undo),
          },
          position.current,
        );
        setReadyKey(sessionKey);
        rafId = requestAnimationFrame(() => {
          host.current
            ?.querySelectorAll('[aria-label="ui.ribbon.menu"]')
            .forEach((el) => el.setAttribute("aria-label", "리본 메뉴"));
        });
      })
      .catch(() => {
        if (active) {
          setReadyKey(sessionKey);
          toast.show({
            key: "curriculum-excel-load-error",
            tone: "error",
            message: "엑셀 편집기를 열지 못했습니다. 기본 표에서 계속 편집할 수 있습니다.",
            action: { label: "기본 표로 열기", onClick: () => latest.current.ribbon("classic") },
          });
        }
      });
    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      controller.current?.dispose();
      controller.current = null;
    };
  }, [planId, signature, mountNonce, sessionKey]);

  return (
    <div className="curriculum-excel">
      {titleBar}
      <div className="curriculum-excel-stage" aria-label="교육과정 엑셀 편집기" role="region">
        <div key={mountNonce} ref={host} className="curriculum-excel-host" />
        {!ready && (
          <div className="curriculum-excel-loading" role="status" aria-live="polite">
            엑셀 편집기를 준비하는 중…
          </div>
        )}
      </div>
      <output aria-label="선택 범위" className="sr-only">
        {selection.address}
      </output>
      <MergeModeModal
        open={!!pendingMerge}
        userId={userId}
        normalPreview={pendingMerge?.normalPreview ?? null}
        sumPreview={pendingMerge?.sumPreview ?? 0}
        onSelect={(mode) => {
          const req = pendingMerge;
          setPendingMerge(null);
          req?.apply(mode);
        }}
        onCancel={() => {
          const req = pendingMerge;
          setPendingMerge(null);
          req?.cancel();
        }}
      />
    </div>
  );
}
