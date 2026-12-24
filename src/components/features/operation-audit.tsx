"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AuditCheck } from "@/lib/operation-audit";
import "./operation-audit.css";

const states = {
  error: "연결 오류",
  warning: "확인 필요",
  unknown: "점검 불가",
  ok: "정상",
} as const;

const severityRank: Record<AuditCheck["state"], number> = {
  error: 0,
  warning: 1,
  unknown: 2,
  ok: 3,
};

const icons = {
  ok: CheckCircle2,
  warning: AlertCircle,
  error: XCircle,
  unknown: HelpCircle,
};

export function OperationAudit({
  rows,
  workspaceId,
  year,
}: {
  rows: AuditCheck[];
  workspaceId: string;
  year: number;
}) {
  const [filter, setFilter] = useState<AuditCheck["scope"] | "all">("all");
  const filtered = rows
    .filter((r) => filter === "all" || r.scope === filter)
    .sort((a, b) => severityRank[a.state] - severityRank[b.state]);

  const attentionRows = filtered.filter((r) => r.state !== "ok");
  const okRows = filtered.filter((r) => r.state === "ok");
  const errorCount = filtered.filter((r) => r.state === "error").length;
  const warningCount = filtered.filter((r) => r.state === "warning").length;
  const unknownCount = filtered.filter((r) => r.state === "unknown").length;

  const renderRow = (r: AuditCheck) => {
    const Icon = icons[r.state];
    return (
      <details key={r.id} className="operation-audit-row" open={r.state === "error"}>
        <summary>
          <Icon size={16} data-state={r.state} aria-hidden="true" />
          <span>
            <strong>{r.label}</strong>
            <small>
              {r.scope === "draft" ? "저장본" : "공개본"} · {states[r.state]}
              {r.count ? ` · ${r.count}건` : ""}
            </small>
          </span>
          <ChevronRight size={14} aria-hidden="true" className="operation-audit-chevron" />
        </summary>
        <div className="operation-audit-details">
          {r.details.length ? (
            <ul>
              {r.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          ) : (
            <p>점검한 규칙 범위에서 이상이 발견되지 않았습니다.</p>
          )}
          {r.count > r.details.length && (
            <p>나머지 {r.count - r.details.length}건은 관련 관리 화면에서 확인하세요.</p>
          )}
          <Link href={`/app/${workspaceId}/${r.area}?year=${year}&view=manage`}>
            관련 관리 화면 열기
          </Link>
        </div>
      </details>
    );
  };

  return (
    <section className="operation-audit no-print" aria-labelledby="operation-audit-title">
      <div className="operation-audit-head">
        <div>
          <h3 id="operation-audit-title">
            <ShieldCheck size={17} aria-hidden="true" />
            시스템 점검
          </h3>
          <p className="muted">
            저장본과 공개본의 데이터 연결 상태를 점검합니다. 이상 항목을 우선 표시합니다.
          </p>
        </div>
        <div className="operation-audit-tabs" role="group" aria-label="점검 범위">
          {(["all", "draft", "published"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
            >
              {s === "all" ? "전체" : s === "draft" ? "저장본" : "공개본"}
            </button>
          ))}
        </div>
      </div>

      <div className="operation-audit-summary" role="status">
        {attentionRows.length === 0 ? (
          <span className="operation-audit-pill" data-state="ok">
            <CheckCircle2 size={14} aria-hidden="true" />
            점검 항목 {okRows.length}건 모두 정상
          </span>
        ) : (
          <>
            {errorCount > 0 && (
              <span className="operation-audit-pill" data-state="error">
                <XCircle size={14} aria-hidden="true" />
                연결 오류 {errorCount}건
              </span>
            )}
            {warningCount > 0 && (
              <span className="operation-audit-pill" data-state="warning">
                <AlertCircle size={14} aria-hidden="true" />
                확인 필요 {warningCount}건
              </span>
            )}
            {unknownCount > 0 && (
              <span className="operation-audit-pill" data-state="unknown">
                <HelpCircle size={14} aria-hidden="true" />
                점검 불가 {unknownCount}건
              </span>
            )}
            <span className="operation-audit-pill" data-state="ok">
              정상 {okRows.length}건
            </span>
          </>
        )}
      </div>

      {attentionRows.length > 0 && (
        <div className="operation-audit-list" aria-label="확인이 필요한 점검 항목">
          {attentionRows.map(renderRow)}
        </div>
      )}

      {okRows.length > 0 && (
        <details className="operation-audit-ok-group">
          <summary>
            <span>정상 항목 {okRows.length}건 보기</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="operation-audit-list">{okRows.map(renderRow)}</div>
        </details>
      )}
    </section>
  );
}
