import Link from "next/link";
import { ChevronRight, ClipboardList } from "lucide-react";
import type { PlanOverviewRow, PlanSection, PlanState } from "@/lib/plan-overview";
import "./plan-overview.css";

const labels: Record<PlanSection, string> = {
  curriculum: "교육과정",
  calendar: "학사일정",
  plans: "월중·주간계획",
  timetable: "시간표",
  teaching: "교수학습·평가계획",
};

const states: Record<PlanState, string> = {
  shared: "공동 운영",
  empty: "미작성",
  draft: "작성 중",
  published: "최신 공개",
  changed: "수정 후 미공개",
  partial: "일부 공개",
  unknown: "확인 필요",
};

const date = (v: string) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
  }).format(new Date(v));

export function PlanOverview({
  rows,
  workspaceId,
  year,
}: {
  rows: PlanOverviewRow[];
  workspaceId: string;
  year: number;
}) {
  const publishing = rows.filter((r) => r.state !== "shared");
  const done = publishing.filter((r) => r.state === "published").length;

  return (
    <section className="plan-overview no-print" aria-labelledby="plan-overview-title">
      <header className="plan-overview-head">
        <div>
          <h3 id="plan-overview-title">
            <ClipboardList size={17} aria-hidden="true" />
            학교 계획 수립 현황
          </h3>
          <p className="muted">
            {year}학년도 저장본과 공개본 기준 현황입니다. 항목을 눌러 해당 관리 화면으로 이동할 수 있습니다.
          </p>
        </div>
        <div className="plan-overview-total">
          <strong>{done}</strong>
          <span>/ {publishing.length}개 최신 공개</span>
        </div>
      </header>
      <progress value={done} max={Math.max(1, publishing.length)} aria-label="최신 공개 영역 수" />
      <div className="plan-overview-rows">
        {rows.map((r) => (
          <Link
            className="plan-overview-row"
            key={r.section}
            href={`/app/${workspaceId}/${r.section}?year=${year}${r.state === "shared" ? "" : "&view=manage"}`}
          >
            <div>
              <strong>{labels[r.section]}</strong>
              <small>
                {r.detail} ·{" "}
                {r.state === "shared"
                  ? "학교 전체"
                  : r.owners.length
                    ? `담당 ${r.owners.join(", ")}`
                    : "담당 권한 확인"}
                {r.updatedAt
                  ? (r.section === "calendar" ? " · 최종 수정 " : " · 저장 ") + date(r.updatedAt)
                  : ""}
                {r.publishedAt ? " · 공개 " + date(r.publishedAt) : ""}
                {r.effectiveDate ? " · 적용 " + r.effectiveDate : ""}
              </small>
            </div>
            <span className="plan-overview-state" data-state={r.state}>
              {states[r.state]}
            </span>
            <ChevronRight size={15} aria-hidden="true" className="plan-overview-arrow" />
          </Link>
        ))}
      </div>
    </section>
  );
}
