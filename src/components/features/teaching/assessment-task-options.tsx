"use client";
import { Disclosure } from "@/components/ui/disclosure";
import type { AssessmentItem } from "@/lib/teaching";
import { AssessmentPeriodField } from "./assessment-period-field";
import { AssessmentScorePolicyFields } from "./assessment-score-policy-fields";

export function AssessmentTaskOptions({
  item: a,
  index: i,
  editable,
  weighted,
  change,
}: {
  item: AssessmentItem;
  index: number;
  editable: boolean;
  weighted: boolean;
  change: (patch: Partial<AssessmentItem>) => void;
}) {
  return (
    <>
      <Disclosure compact label="평가 일정 및 문항별 배점">
        <div className="form-stack">
          <AssessmentPeriodField
            label={i + 1 + "번 평가 시기"}
            value={a.period}
            editable={editable}
            onChange={(period) => change({ period })}
          />
          <label>
            횟수
            <input
              aria-label={i + 1 + "번 평가 횟수"}
              type="number"
              min={1}
              max={100}
              value={a.count ?? ""}
              disabled={!editable}
              onChange={(e) => change({ count: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </label>
          <Disclosure
            compact
            label={a.start || a.end ? "저장된 상세 날짜" : "상세 날짜 (선택)"}
            className="assessment-period-dates"
          >
            <p className="muted-small">
              월 단위 계획만으로도 작성할 수 있어요. 날짜가 정해진 경우에만 입력하세요.
            </p>
            <div className="assessment-fields">
              <label>
                시작일
                <input
                  aria-label={`${i + 1}번 평가 시작일`}
                  type="date"
                  value={a.start}
                  disabled={!editable}
                  onChange={(e) => change({ start: e.target.value })}
                />
              </label>
              <label>
                종료일
                <input
                  aria-label={`${i + 1}번 평가 종료일`}
                  type="date"
                  value={a.end}
                  disabled={!editable}
                  onChange={(e) => change({ end: e.target.value })}
                />
              </label>
            </div>
          </Disclosure>
          {weighted && (
            <>
              {(a.type === "정기시험" || a.type === "수행평가") && (
                <>
                  {(["response", "essay"] as const).map((category) => {
                    const isResponse = category === "response";
                    const label = isResponse ? "서답형 전체" : "서·논술형";
                    const points = isResponse ? a.response_points : a.written_points;
                    const mode =
                      (isResponse ? a.response_points_mode : a.written_points_mode) ??
                      (points == null ? "undecided" : "exact");
                    const patch = (mode: "exact" | "minimum" | "undecided", points: number | null) =>
                      isResponse
                        ? { response_points_mode: mode, response_points: points }
                        : { written_points_mode: mode, written_points: points };
                    return (
                      <div key={category} className="assessment-allocation report-field-grid">
                        <label>
                          {label} 배점 입력 방식
                          <select
                            aria-label={label + " 배점 입력 방식"}
                            value={mode}
                            disabled={!editable}
                            onChange={(e) => {
                              const next = e.target.value as typeof mode;
                              change(patch(next, next === "undecided" ? null : (points ?? null)));
                            }}
                          >
                            <option value="undecided">미정</option>
                            <option value="exact">확정 배점</option>
                            <option value="minimum">최소 배점 (이상)</option>
                          </select>
                        </label>
                        {mode !== "undecided" && (
                          <label>
                            {label} {mode === "minimum" ? "최소 " : ""}배점
                            <input
                              aria-label={label + " 배점"}
                              type="number"
                              min={0}
                              max={10000}
                              step="any"
                              value={points ?? ""}
                              disabled={!editable}
                              onChange={(e) => {
                                const n = e.target.value === "" ? null : e.target.valueAsNumber;
                                if (n === null || (Number.isFinite(n) && n >= 0 && n <= 10000))
                                  change(patch(mode, n));
                              }}
                            />
                            <small>해당 문항이 없으면 확정 0점으로 입력하세요.</small>
                          </label>
                        )}
                        {mode !== "undecided" && points != null && a.points != null && points > a.points && (
                          <p role="alert" className="notice notice-error">
                            {label} 배점은 총배점을 초과할 수 없습니다.
                          </p>
                        )}
                        {mode !== "undecided" &&
                          points != null &&
                          a.points != null &&
                          a.points > 0 &&
                          points <= a.points &&
                          a.ratio != null && (
                            <p className="muted-small">
                              학기말 {label} 반영 비율: {Number(((a.ratio * points) / a.points).toFixed(6))}%
                              {mode === "minimum" ? " 이상" : ""}
                            </p>
                          )}
                      </div>
                    );
                  })}
                  {a.response_points != null &&
                    (a.response_points_mode ?? "exact") === "exact" &&
                    a.written_points != null &&
                    a.written_points_mode !== "undecided" &&
                    a.written_points > a.response_points && (
                      <p role="alert" className="assessment-wide notice notice-error">
                        서·논술형 배점은 확정 서답형 전체 배점을 초과할 수 없습니다.
                      </p>
                    )}
                  <p className="assessment-wide muted-small">
                    서답형 전체에 포함되는 서·논술형 배점은 별도 기록합니다. 두 점수를 합산하지 않으며, 서·논술형
                    이외의 배점을 선택형으로 추정하지 않습니다.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </Disclosure>
      <AssessmentScorePolicyFields
        item={a}
        weighted={weighted}
        editable={editable}
        onChange={(score_policy) => change({ score_policy })}
      />
    </>
  );
}
