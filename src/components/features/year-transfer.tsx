"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CopyPlus } from "lucide-react";
import { applyYearTransfer, previewYearTransfer } from "@/app/year-transfer-actions";
import { InlineNotice, Modal, useMutation } from "@/components/common";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import type { Context } from "@/lib/models";
import { canPlan, type PlanningDomain } from "@/lib/planning-completion";
import {
  transferKinds,
  transferLabels,
  type TransferKind,
  type TransferPreview,
} from "@/lib/year-transfer";
import "./year-transfer.css";

const domains: Record<TransferKind, PlanningDomain> = {
  "work-settings": "plans",
  "work-events": "plans",
  periods: "calendar",
  bell: "timetable",
  events: "calendar",
};

export function YearTransfer({ context: c }: { context: Context }) {
  const m = useMutation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState(
    c.years
      .filter((y) => y.year < (c.year?.year ?? 0))
      .sort((a, b) => b.year - a.year)[0]?.year ?? 0,
  );
  const [kind, setKind] = useState<TransferKind>("work-settings");
  const [preview, setPreview] = useState<TransferPreview | null>(null);

  if (c.role !== "admin" || !c.year) return null;
  const years = c.years
    .filter((y) => y.year < c.year!.year)
    .sort((a, b) => b.year - a.year);
  const target = c.year.year;
  const input = { workspaceId: c.workspace.id, source, target, kind };
  const shared = domains[kind] === "plans" && !!c.sharedWork;
  const allowed = (k: TransferKind) =>
    (domains[k] === "plans" && c.sharedWork) || canPlan(c, domains[k]);
  const count = preview?.items.filter((i) => i.state === "add").length ?? 0;

  return (
    <section className="year-transfer">
      <div className="year-transfer-row">
        <div className="year-transfer-copy">
          <h4>
            <CopyPlus size={16} aria-hidden="true" />
            이전 학년도 자료 가져오기
          </h4>
          <p>
            부서·운영 업무, 시정표, 학기·행사 등 선택한 기준 자료만 {target}학년도 저장본에 추가합니다. 기존 공개본·학급 수·권한은 유지되며 덮어쓰지 않습니다.
          </p>
          {!years.length && (
            <p className="field-hint">등록된 이전 학년도가 없습니다.</p>
          )}
        </div>
        <div className="year-transfer-action">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!years.length}
            onClick={() => {
              setPreview(null);
              setOpen(true);
            }}
          >
            자료 가져오기
          </Button>
        </div>
      </div>

      {years.length > 0 && (
        <div className="ep-rollover-checklist" aria-label="새 학년도 이관 체크리스트">
          <span className="ep-rollover-label">새 학년도 이관 순서 바로가기</span>
          <div className="ep-rollover-links">
            <Link href={`/app/${c.workspace.id}/curriculum?year=${target}&view=manage`}>
              1. 교육과정 편성·복사
            </Link>
            <Link href={`/app/${c.workspace.id}/teachers?year=${target}`}>
              2. 교직원 명부 · 업무분장 가져오기
            </Link>
            <Link href={`/app/${c.workspace.id}/calendar?year=${target}&view=manage`}>
              3. 학사일정 확인·공개
            </Link>
            <Link href={`/app/${c.workspace.id}/plans?year=${target}&view=manage`}>
              4. 전년도 업무 일정 불러오기
            </Link>
          </div>
        </div>
      )}

      <Modal
        open={open}
        onOpenChange={(v) => {
          if (!m.pending) setOpen(v);
        }}
        title="이전 학년도 자료 가져오기"
        description="항목별 미리보기를 확인한 뒤 저장본에만 추가합니다. 기존 공개본과 원본 학년도 자료는 변경되지 않습니다."
        wide
      >
        <div className="year-transfer-form">
          <div className="year-transfer-years">
            <label>
              원본 학년도
              <select
                disabled={m.pending}
                value={source}
                onChange={(e) => {
                  setSource(Number(e.target.value));
                  setPreview(null);
                }}
              >
                {years.map((y) => (
                  <option key={y.id} value={y.year}>
                    {y.year}학년도
                  </option>
                ))}
              </select>
            </label>
            <ArrowRight size={18} aria-hidden="true" />
            <strong>{target}학년도 (대상)</strong>
          </div>
          <label>
            가져올 자료
            <select
              disabled={m.pending}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as TransferKind);
                setPreview(null);
              }}
            >
              {transferKinds.map((k) => (
                <option key={k} value={k} disabled={!allowed(k)}>
                  {transferLabels[k]}
                  {!allowed(k) ? " (권한 필요)" : ""}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={m.pending || !source || !allowed(kind)}
            onClick={() => {
              setPreview(null);
              m.execute(
                () => previewYearTransfer(input),
                setPreview,
                "이관 미리보기를 확인하세요.",
              );
            }}
          >
            미리보기
          </Button>
          {preview && (
            <>
              <p>{preview.note}</p>
              <strong>
                추가 {count}건 · 제외 {preview.items.length - count}건
              </strong>
              <div
                className="year-transfer-preview"
                role="region"
                aria-label="이관 예정 자료"
                tabIndex={0}
              >
                {preview.items.length ? (
                  preview.items.map((i, n) => (
                    <div key={n}>
                      <span>
                        <b>{i.label}</b>
                        <small>{i.detail}</small>
                      </span>
                      <span data-state={i.state}>
                        {i.state === "add" ? "추가" : "제외"}
                      </span>
                    </div>
                  ))
                ) : (
                  <p>원본 자료가 없습니다.</p>
                )}
              </div>
              <Button
                type="button"
                disabled={m.pending || !count}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: `${target}학년도로 자료 ${count}건을 가져올까요?`,
                    description: shared
                      ? "선택한 자료가 해당 학년도 공유 일정·설정에 추가됩니다. 기존 자료는 삭제되지 않습니다."
                      : "선택한 자료가 해당 학년도 저장본에 추가됩니다. 공개는 각 업무 관리 화면에서 별도로 진행합니다.",
                    confirmLabel: `${count}건 추가`,
                  });
                  if (!ok) return;
                  m.execute(
                    () => applyYearTransfer({ ...input, stamp: preview.stamp }),
                    () => {
                      setPreview(null);
                      toast.success(
                        shared
                          ? "이전 학년도 자료를 공유했습니다."
                          : "이전 학년도 자료를 저장본에 추가했습니다.",
                      );
                    },
                    shared
                      ? "자료를 공유했습니다."
                      : "자료를 추가했습니다. 각 업무 관리 화면에서 확인한 뒤 공개하세요.",
                  );
                }}
              >
                {shared ? "공유 일정·설정에" : "저장본에"} {count}건 추가
              </Button>
            </>
          )}
          <InlineNotice mutation={m} />
        </div>
      </Modal>
    </section>
  );
}
