"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Link2, Plus, Printer, RotateCcw, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { ListTable, ListTableSurface } from "@/components/ui/workspace-content";
import { toast } from "@/lib/toast-store";
import type { Context } from "@/lib/models";
import {
  applySupportCellEdit,
  computeAnnualStaffingSummary,
  demandKey,
  formatWeeklyAverage,
  scenarioSchema,
  semesterSubjectKey,
  staffingReport,
  type QuotaEntry,
  type ScenarioRecord,
  type StaffingScenario,
} from "@/lib/staffing";

type SheetTab = "sem1" | "sem2" | "stats";

function fmtNum(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function StaffingSheetWorkspace({
  context: c,
  scenario,
  dirty,
  pending,
  comparison,
  onComparisonChange,
  onUpdate,
  onReset,
  onSave,
}: {
  context: Context;
  scenario: StaffingScenario;
  dirty: boolean;
  pending: boolean;
  comparison: string;
  onComparisonChange: (id: string) => void;
  onUpdate: (next: StaffingScenario) => void;
  onReset: () => Promise<void>;
  onSave: (parsed: StaffingScenario) => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<SheetTab>("sem1");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingSupport, setEditingSupport] = useState<Record<string, string>>({});
  const [highlightSubjectId, setHighlightSubjectId] = useState<string | null>(null);
  const [newVirtual, setNewVirtual] = useState({
    subjectId: c.subjects[0]?.id ?? "",
    name: "",
    weekly: "2",
    sections: "1",
  });

  const receiveInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const summary = useMemo(
    () => computeAnnualStaffingSummary(c, scenario),
    [c, scenario],
  );
  const semester: 1 | 2 = activeTab === "sem2" ? 2 : 1;
  const currentSheet = semester === 1 ? summary.sem1 : summary.sem2;
  const baselineReport = useMemo(() => staffingReport(c, semester), [c, semester]);

  const saved: ScenarioRecord | undefined = c.operations?.scenarios.find(
    (x) => x.id === comparison,
  );
  const savedTermReport = saved?.document.reports.find((x) => x.semester === semester);

  const subjectLookup = useMemo(
    () => currentSheet.columns.map((col) => ({ id: col.id, name: col.name })),
    [currentSheet.columns],
  );

  function jumpToReceiveCell(targetSubjectId: string) {
    setHighlightSubjectId(targetSubjectId);
    const key = semesterSubjectKey(semester, targetSubjectId);
    window.requestAnimationFrame(() => {
      const el = receiveInputRefs.current[key];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        el.focus();
        el.select();
      }
    });
    window.setTimeout(() => {
      setHighlightSubjectId((cur) => (cur === targetSubjectId ? null : cur));
    }, 1800);
  }

  function updateQuota(subjectId: string, patch: Partial<QuotaEntry>) {
    const prev = scenario.quota?.[subjectId] ?? {};
    onUpdate({
      ...scenario,
      quota: {
        ...(scenario.quota ?? {}),
        [subjectId]: { ...prev, ...patch },
      },
    });
  }

  function reorderColumn(subjectId: string, direction: -1 | 1) {
    const currentOrder = currentSheet.columns.map((col) => col.id);
    const index = currentOrder.indexOf(subjectId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= currentOrder.length) return;
    const nextOrder = [...currentOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    onUpdate({ ...scenario, subjectOrder: nextOrder });
  }

  function commitSupportCell(toSubjectId: string, rawText: string) {
    const key = semesterSubjectKey(semester, toSubjectId);
    const result = applySupportCellEdit(
      scenario,
      semester,
      toSubjectId,
      rawText,
      subjectLookup,
    );
    onUpdate(result.scenario);
    setEditingSupport((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    if (result.warnings.length > 0) {
      toast.warning(result.warnings[0], { key: "staffing-support-warning" });
    }
  }

  async function handleSave() {
    const parsed = scenarioSchema.safeParse(scenario);
    if (!parsed.success) {
      toast.warning(parsed.error.issues[0]?.message ?? "수급안 입력값을 확인하세요.", {
        key: "staffing-save-validation",
      });
      return;
    }
    await onSave(parsed.data);
  }

  const creativeSubjects = useMemo(() => {
    const groupById = new Map(c.groups.map((g) => [g.id, g.name]));
    const anyDoc = Object.values(c.operations?.designs ?? {})[0];
    return c.subjects.filter(
      (s) =>
        anyDoc?.subjectMeta?.[s.id]?.area === "creative" ||
        /창의적|창체/.test(groupById.get(s.group_id) ?? ""),
    );
  }, [c.groups, c.operations?.designs, c.subjects]);

  return (
    <section className="ep-staffing-workspace" aria-label="교원 수급 편집 시트">
      {/* Consolidated top ribbon inside the staffing workspace — zero scattered bars outside */}
      <div className="ep-staffing-ribbon no-print" role="toolbar" aria-label="교원 수급 작업 도구">
        <div className="ep-staffing-ribbon-group">
          <label className="ep-staffing-name-field">
            <span className="sr-only">편성안 이름</span>
            <input
              aria-label="편성안 이름"
              placeholder="가상 편성안 이름"
              maxLength={100}
              value={scenario.name}
              onChange={(e) => onUpdate({ ...scenario, name: e.target.value })}
            />
          </label>
          <span className="muted-small" role="status">
            기준:{" "}
            {currentSheet.referenceSource === "draft"
              ? "교육과정 작업본"
              : currentSheet.referenceSource === "published"
                ? "교육과정 공개본"
                : "편성 원본 없음"}
            {dirty ? " · 미저장 변경" : ""}
          </span>
        </div>

        <div className="ep-staffing-ribbon-group">
          <Button
            size="sm"
            loading={pending}
            disabled={!dirty}
            onClick={() => void handleSave()}
          >
            <Save size={14} /> 가상안 저장
          </Button>
          <label className="ep-staffing-compare-select">
            <span className="sr-only">저장안 비교</span>
            <select
              aria-label="저장안 비교"
              value={comparison}
              onChange={(e) => onComparisonChange(e.target.value)}
            >
              <option value="">선택</option>
              {c.operations?.scenarios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {saved && (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={async () => {
                if (
                  !dirty ||
                  (await confirmDialog({
                    title: "저장안으로 새 검토를 시작할까요?",
                    description:
                      "기존 저장안 스냅샷은 그대로 보존되며, 현재 작업 중인 입력이 선택한 저장안 기준으로 채워집니다.",
                    confirmLabel: "불러오기",
                  }))
                ) {
                  onUpdate(structuredClone(saved.document.scenario));
                }
              }}
            >
              저장안으로 검토 시작
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSettingsOpen(true)}
          >
            <Link2 size={14} /> 표시과목·학급 설정
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => void onReset()}
          >
            <RotateCcw size={14} /> 원본 기준 초기화
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer size={14} /> 분석표 인쇄
          </Button>
        </div>
      </div>

      <div className="ep-coordinator-callout no-print" role="note" style={{ margin: "0 10px 8px" }}>
        <span>
          <strong>시뮬레이션 안내:</strong> 교원 수급 가상안 저장은 시간표 배당을 직접 덮어쓰지 않으며, 실제 수업 배당은 <strong>시간표 편성</strong>에서 확정합니다.
          {currentSheet.referenceSource === "draft" && (
            <> 현재 시수는 <strong>교육과정 작업본(미공개 변경 포함)</strong> 기준으로 계산되고 있습니다.</>
          )}
        </span>
      </div>

      {/* Review & warning summary strip (non-blocking, with jump-to-cell buttons) */}
      {(currentSheet.issues.length > 0 || currentSheet.reviewItems.length > 0) && (
        <details className="ep-staffing-review no-print" open={currentSheet.reviewItems.length > 0}>
          <summary>
            수급안 검토 {currentSheet.reviewItems.length + currentSheet.issues.length}건
            {activeTab !== "stats" && (
              <span className="muted-small">
                {" "}
                · 교내 지원 합계: 지원할 {fmtNum(currentSheet.totalIntraGiven)} = 지원받을{" "}
                {fmtNum(currentSheet.totalIntraReceived)}
              </span>
            )}
          </summary>
          <ul>
            {currentSheet.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
            {currentSheet.reviewItems.map((item, idx) => (
              <li key={`${item.subjectId}-${idx}`} className="ep-staffing-review-row">
                <span>{item.message}</span>
                {activeTab !== "stats" && (
                  <button
                    type="button"
                    className="ep-link-btn"
                    onClick={() => jumpToReceiveCell(item.subjectId)}
                  >
                    셀 이동
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Main Sheet Area: 1학기 / 2학기 Transposed Editable Sheet OR 수급 통계표 */}
      {activeTab !== "stats" ? (
        <div className="ep-staffing-sheet-scroll">
          <table
            className="ep-staffing-grid"
            aria-label={`${semester}학기 교원 수급안 시트`}
          >
            <thead>
              <tr>
                <th scope="col" className="ep-staffing-sticky-col">
                  항목 ({semester}학기)
                </th>
                {currentSheet.columns.map((col, idx) => (
                  <th
                    key={col.id}
                    scope="col"
                    className={
                      highlightSubjectId === col.id ? "ep-staffing-col-highlight" : undefined
                    }
                  >
                    <div className="ep-staffing-col-head">
                      <span>
                        {col.name}
                        {col.creative && <small> 창체</small>}
                        {col.estimated && <small> 추정</small>}
                      </span>
                      <span className="ep-staffing-col-order no-print">
                        <button
                          type="button"
                          aria-label={`${col.name} 열 왼쪽으로 이동`}
                          disabled={idx === 0}
                          onClick={() => reorderColumn(col.id, -1)}
                        >
                          <ArrowLeft size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label={`${col.name} 열 오른쪽으로 이동`}
                          disabled={idx === currentSheet.columns.length - 1}
                          onClick={() => reorderColumn(col.id, 1)}
                        >
                          <ArrowRight size={12} />
                        </button>
                      </span>
                    </div>
                  </th>
                ))}
                <th scope="col" className="ep-staffing-total-col">
                  합계
                </th>
              </tr>
            </thead>
            <tbody>
              {/* Per-grade weekly hours & section count rows */}
              {c.grades.map((grade) => (
                <tr key={`grade-${grade}`} className="ep-staffing-grade-row">
                  <th scope="row" className="ep-staffing-sticky-col">
                    {grade}학년 주당 (
                    {scenario.classCounts[String(grade)] ??
                      c.classes.filter((x) => x.grade === grade).length}
                    반)
                  </th>
                  {currentSheet.columns.map((col) => {
                    const gb = col.gradeBreakdown[grade];
                    const singleSubjectId =
                      col.memberSubjectIds.length === 1 ? col.memberSubjectIds[0] : null;
                    const key = singleSubjectId
                      ? demandKey(singleSubjectId, grade, semester)
                      : "";
                    return (
                      <td key={col.id} className="ep-staffing-num">
                        {singleSubjectId ? (
                          <div className="ep-staffing-grade-input">
                            <input
                              type="number"
                              min={0}
                              max={40}
                              step="0.5"
                              aria-label={`${col.name} ${grade}학년 ${semester}학기 가상 주당 시수`}
                              value={gb?.weekly ?? ""}
                              placeholder="—"
                              onChange={(e) => {
                                const raw = e.target.value;
                                const nextWeekly = { ...scenario.weekly };
                                if (raw === "") delete nextWeekly[key];
                                else nextWeekly[key] = Number(raw);
                                onUpdate({ ...scenario, weekly: nextWeekly });
                              }}
                            />
                            <small title="개설 반 수 (분반/선택)">
                              ×{gb?.classes ?? 0}
                            </small>
                          </div>
                        ) : (
                          <span>{fmtNum(gb?.total ?? 0)}</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="ep-staffing-total-col">
                    {fmtNum(
                      currentSheet.columns.reduce(
                        (s, col) => s + (col.gradeBreakdown[grade]?.total ?? 0),
                        0,
                      ),
                    )}
                  </td>
                </tr>
              ))}

              {/* Course Demand (수업시수) */}
              <tr className="ep-staffing-calc-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  수업시수 (교과 수요)
                </th>
                {currentSheet.columns.map((col) => (
                  <td
                    key={col.id}
                    className="ep-staffing-num"
                    aria-label={`${col.name} 수업시수`}
                  >
                    <strong>
                      {fmtNum(col.courseDemand + col.creativeIncluded)}
                    </strong>
                    {col.incomplete && <small> +미정</small>}
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  <strong>
                    {fmtNum(
                      currentSheet.totalCourseDemand +
                        currentSheet.totalCreativeIncluded,
                    )}
                  </strong>
                </td>
              </tr>

              {/* Reverse-computed 지원할 교과명 (click to jump to receiving subject) */}
              <tr>
                <th scope="row" className="ep-staffing-sticky-col">
                  지원할 교과명 (자동)
                </th>
                {currentSheet.columns.map((col) => (
                  <td key={col.id} className="ep-staffing-support-given">
                    {col.intraGivenList.length === 0 ? (
                      <span className="muted-small">—</span>
                    ) : (
                      <div className="ep-support-chips">
                        {col.intraGivenList.map((rel) => (
                          <button
                            key={rel.supportId}
                            type="button"
                            className="ep-support-chip"
                            title={`${rel.name}의 지원받을 교과명 셀로 이동`}
                            onClick={() => jumpToReceiveCell(rel.subjectId)}
                          >
                            {rel.name}({rel.hours})
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                ))}
                <td className="ep-staffing-total-col muted-small">역산 자동</td>
              </tr>

              {/* 지원할 시수 */}
              <tr className="ep-staffing-calc-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  지원할 시수
                </th>
                {currentSheet.columns.map((col) => (
                  <td key={col.id} className="ep-staffing-num">
                    {fmtNum(col.intraGivenHours)}
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  <strong>{fmtNum(currentSheet.totalIntraGiven)}</strong>
                </td>
              </tr>

              {/* Editable 지원받을 교과명 (ONLY editable side for intra-school support) */}
              <tr className="ep-staffing-input-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  지원받을 교과명 (입력)
                </th>
                {currentSheet.columns.map((col) => {
                  const cellKey = semesterSubjectKey(semester, col.id);
                  const currentValue =
                    editingSupport[cellKey] ??
                    scenario.supportRawDraft?.[cellKey] ??
                    (col.intraReceivedList.length ? col.intraReceivedText : "");
                  return (
                    <td
                      key={col.id}
                      className={
                        highlightSubjectId === col.id
                          ? "ep-staffing-col-highlight"
                          : undefined
                      }
                    >
                      <input
                        ref={(el) => {
                          receiveInputRefs.current[cellKey] = el;
                        }}
                        type="text"
                        className="ep-staffing-support-input"
                        aria-label={`${col.name} ${semester}학기 지원받을 교과명`}
                        placeholder="예: 국어(4), 체육(2)"
                        value={currentValue}
                        onChange={(e) =>
                          setEditingSupport((prev) => ({
                            ...prev,
                            [cellKey]: e.target.value,
                          }))
                        }
                        onBlur={(e) => commitSupportCell(col.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            commitSupportCell(col.id, e.currentTarget.value);
                          } else if (e.key === "Escape") {
                            setEditingSupport((prev) => {
                              const copy = { ...prev };
                              delete copy[cellKey];
                              return copy;
                            });
                          }
                        }}
                      />
                    </td>
                  );
                })}
                <td className="ep-staffing-total-col muted-small">받는 쪽 입력</td>
              </tr>

              {/* 지원받을 시수 */}
              <tr className="ep-staffing-calc-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  지원받을 시수
                </th>
                {currentSheet.columns.map((col) => (
                  <td key={col.id} className="ep-staffing-num">
                    {fmtNum(col.intraReceivedHours)}
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  <strong>{fmtNum(currentSheet.totalIntraReceived)}</strong>
                </td>
              </tr>

              {/* 타교에서 받을 시수 */}
              <tr className="ep-staffing-input-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  타교에서 받을 시수 (−)
                </th>
                {currentSheet.columns.map((col) => {
                  const key = semesterSubjectKey(semester, col.id);
                  return (
                    <td key={col.id} className="ep-staffing-num">
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step="0.5"
                        aria-label={`${col.name} ${semester}학기 타교에서 받을 시수`}
                        value={col.externalIn || ""}
                        placeholder="0"
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const next = { ...(scenario.externalIn ?? {}) };
                          if (!e.target.value || val === 0) delete next[key];
                          else next[key] = val;
                          onUpdate({ ...scenario, externalIn: next });
                        }}
                      />
                    </td>
                  );
                })}
                <td className="ep-staffing-total-col">
                  {fmtNum(currentSheet.totalExternalIn)}
                </td>
              </tr>

              {/* 타교에 지원할 시수 */}
              <tr className="ep-staffing-input-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  타교에 지원할 시수 (+)
                </th>
                {currentSheet.columns.map((col) => {
                  const key = semesterSubjectKey(semester, col.id);
                  return (
                    <td key={col.id} className="ep-staffing-num">
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step="0.5"
                        aria-label={`${col.name} ${semester}학기 타교에 지원할 시수`}
                        value={col.externalOut || ""}
                        placeholder="0"
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const next = { ...(scenario.externalOut ?? {}) };
                          if (!e.target.value || val === 0) delete next[key];
                          else next[key] = val;
                          onUpdate({ ...scenario, externalOut: next });
                        }}
                      />
                    </td>
                  );
                })}
                <td className="ep-staffing-total-col">
                  {fmtNum(currentSheet.totalExternalOut)}
                </td>
              </tr>

              {/* 담당시수 */}
              <tr className="ep-staffing-emphasis-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  담당시수
                </th>
                {currentSheet.columns.map((col) => (
                  <td
                    key={col.id}
                    aria-label={`${col.name} 담당시수`}
                    className={`ep-staffing-num${
                      col.requestedQuota <= 0 && col.assignedLoad > 0
                        ? " operations-warning"
                        : ""
                    }`}
                  >
                    <strong>{fmtNum(col.assignedLoad)}</strong>
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  <strong>{fmtNum(currentSheet.totalAssignedLoad)}</strong>
                </td>
              </tr>

              {/* 기존 정원 (annual shared) */}
              <tr className="ep-staffing-input-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  기존 정원 (연간 공통)
                </th>
                {currentSheet.columns.map((col) => (
                  <td key={col.id} className="ep-staffing-num">
                    <input
                      type="number"
                      min={0}
                      max={150}
                      step={1}
                      aria-label={`${col.name} 기존 정원`}
                      value={col.existingQuota}
                      onChange={(e) =>
                        updateQuota(col.id, { existing: Math.max(0, Number(e.target.value) || 0) })
                      }
                    />
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  {currentSheet.totalExistingQuota}명
                </td>
              </tr>

              {/* 정원 증감 요청 (annual shared) */}
              <tr className="ep-staffing-input-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  정원 증감 요청 (연간)
                </th>
                {currentSheet.columns.map((col) => (
                  <td key={col.id} className="ep-staffing-num">
                    <input
                      type="number"
                      min={-150}
                      max={150}
                      step={1}
                      aria-label={`${col.name} 정원 증감 요청`}
                      value={col.quotaDelta}
                      onChange={(e) =>
                        updateQuota(col.id, { delta: Number(e.target.value) || 0 })
                      }
                    />
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  {currentSheet.totalQuotaDelta > 0 ? "+" : ""}
                  {currentSheet.totalQuotaDelta}명
                </td>
              </tr>

              {/* 요청정원 */}
              <tr className="ep-staffing-calc-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  요청정원
                </th>
                {currentSheet.columns.map((col) => (
                  <td
                    key={col.id}
                    className="ep-staffing-num"
                    aria-label={`${col.name} 요청정원`}
                  >
                    <strong>{col.requestedQuota}</strong>
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  <strong>{currentSheet.totalRequestedQuota}명</strong>
                </td>
              </tr>

              {/* 주당평균수업시수 */}
              <tr className="ep-staffing-emphasis-row">
                <th scope="row" className="ep-staffing-sticky-col">
                  주당평균수업시수
                </th>
                {currentSheet.columns.map((col) => (
                  <td
                    key={col.id}
                    className="ep-staffing-num"
                    aria-label={`${col.name} 주당평균수업시수`}
                  >
                    <strong className="no-print">
                      {formatWeeklyAverage(col.weeklyAverage, "screen")}
                    </strong>
                    <strong className="print-only" aria-hidden="true">
                      {formatWeeklyAverage(col.weeklyAverage, "original")}
                    </strong>
                  </td>
                ))}
                <td className="ep-staffing-total-col">
                  <strong>
                    {formatWeeklyAverage(
                      currentSheet.totalRequestedQuota > 0
                        ? currentSheet.totalAssignedLoad / currentSheet.totalRequestedQuota
                        : null,
                      "screen",
                    )}
                  </strong>
                </td>
              </tr>

              {/* Optional saved comparison row */}
              {savedTermReport && (
                <tr className="ep-staffing-compare-row">
                  <th scope="row" className="ep-staffing-sticky-col">
                    비교 저장안 ({saved?.name})
                  </th>
                  {currentSheet.columns.map((col) => {
                    const prevTotal = col.memberSubjectIds.reduce(
                      (sum, sid) =>
                        sum +
                        (savedTermReport.rows.find((r) => r.subjectId === sid)
                          ?.totalWeekly ?? 0),
                      0,
                    );
                    const diff = col.courseDemand + col.creativeIncluded - prevTotal;
                    return (
                      <td key={col.id} className="ep-staffing-num">
                        <span>{fmtNum(prevTotal)}</span>
                        {diff !== 0 && (
                          <small> ({diff > 0 ? "+" : ""}{fmtNum(diff)})</small>
                        )}
                      </td>
                    );
                  })}
                  <td className="ep-staffing-total-col">
                    {fmtNum(
                      savedTermReport.rows.reduce((s, r) => s + r.totalWeekly, 0),
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* Annual Shared Quota & Statistics Tab (수급 통계표) */
        <div className="ep-staffing-stats-view">
          <ListTableSurface className="operations-scroll">
            <ListTable
              className="operations-table ep-staffing-stats-table"
              aria-label="연간 교원 수급 통계표"
            >
              <thead>
                <tr>
                  <th>표시과목</th>
                  <th>기존 정원</th>
                  <th>결원</th>
                  <th>현원</th>
                  <th>정원 증감</th>
                  <th>요청정원</th>
                  <th>수석</th>
                  <th>감축 1순위</th>
                  <th>감축 2순위</th>
                  <th>증원 후보</th>
                  <th>1학기 담당/평균</th>
                  <th>2학기 담당/평균</th>
                  <th>연간 평균</th>
                  <th>현재 인력 가용 시수</th>
                  <th>실제 시간표 배정</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.name}</th>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={150}
                        aria-label={`${row.name} 기존 정원`}
                        value={row.existingQuota}
                        onChange={(e) =>
                          updateQuota(row.id, {
                            existing: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={150}
                        aria-label={`${row.name} 결원`}
                        value={row.vacancy}
                        onChange={(e) =>
                          updateQuota(row.id, {
                            vacancy: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </td>
                    <td>
                      <strong>{row.currentStaff}</strong>
                    </td>
                    <td>
                      <input
                        type="number"
                        min={-150}
                        max={150}
                        aria-label={`${row.name} 정원 증감`}
                        value={row.quotaDelta}
                        onChange={(e) =>
                          updateQuota(row.id, {
                            delta: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </td>
                    <td>
                      <strong>{row.requestedQuota}</strong>
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        aria-label={`${row.name} 수석`}
                        value={row.masterCount}
                        onChange={(e) =>
                          updateQuota(row.id, {
                            master: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${row.name} 추후 감축 1순위`}
                        checked={row.reduceRank1}
                        onChange={(e) =>
                          updateQuota(row.id, { reduceRank1: e.target.checked })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${row.name} 추후 감축 2순위`}
                        checked={row.reduceRank2}
                        onChange={(e) =>
                          updateQuota(row.id, { reduceRank2: e.target.checked })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${row.name} 증원 후보`}
                        checked={row.increaseCandidate}
                        onChange={(e) =>
                          updateQuota(row.id, {
                            increaseCandidate: e.target.checked,
                          })
                        }
                      />
                    </td>
                    <td>
                      {fmtNum(row.sem1Load)} / {formatWeeklyAverage(row.sem1Avg, "screen")}
                    </td>
                    <td>
                      {fmtNum(row.sem2Load)} / {formatWeeklyAverage(row.sem2Avg, "screen")}
                    </td>
                    <td>
                      <strong>{formatWeeklyAverage(row.annualAvg, "screen")}</strong>
                    </td>
                    <td>
                      {fmtNum(row.rosterCapacity)}시간{" "}
                      <small className="muted-small">(목표 {fmtNum(row.rosterTarget)})</small>
                    </td>
                    <td>{row.assignedTimetableHours}시간</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">합계</th>
                  <td>{summary.totals.existingQuota}</td>
                  <td>{summary.totals.vacancy}</td>
                  <td>
                    <strong>{summary.totals.currentStaff}</strong>
                  </td>
                  <td>
                    {summary.totals.quotaDelta > 0 ? "+" : ""}
                    {summary.totals.quotaDelta}
                  </td>
                  <td>
                    <strong>{summary.totals.requestedQuota}</strong>
                  </td>
                  <td>{summary.totals.masterCount}</td>
                  <td colSpan={3} className="muted-small">
                    추후 후보는 요청정원에 중복 반영하지 않음
                  </td>
                  <td>{fmtNum(summary.totals.sem1Load)}</td>
                  <td>{fmtNum(summary.totals.sem2Load)}</td>
                  <td>
                    {formatWeeklyAverage(
                      summary.totals.requestedQuota > 0
                        ? (summary.totals.sem1Load + summary.totals.sem2Load) /
                            (2 * summary.totals.requestedQuota)
                        : null,
                      "screen",
                    )}
                  </td>
                  <td colSpan={2} className="muted-small">
                    기준 원본({baselineReport.rows.length}개 과목)
                  </td>
                </tr>
              </tfoot>
            </ListTable>
          </ListTableSurface>
          {saved && (
            <p className="muted-small" style={{ marginTop: "8px" }}>
              선택한 저장안({saved.name})은 저장 당시의 두 학기 계산값과 원본 버전을 보존합니다.
              최신 교육과정 원본으로 재검토하려면 리본의 &lsquo;저장안으로 검토 시작&rsquo;을 누르세요.
            </p>
          )}
        </div>
      )}

      {/* Bottom Excel-style sheet tabs: 1학기 / 2학기 / 수급 통계표 */}
      <div
        className="ep-sheet-tabs no-print"
        role="tablist"
        aria-label="교원 수급 시트 탭"
      >
        {(
          [
            ["sem1", "1학기"],
            ["sem2", "2학기"],
            ["stats", "수급 통계표"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={activeTab === id ? "ep-sheet-tab active" : "ep-sheet-tab"}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Settings Drawer: Grade Class Counts, Certificate Mapping, Creative Inclusion, Virtual Courses */}
      <Drawer
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        size="lg"
        title="표시과목·학급 수·가상 수업 설정"
        description="교육과정 원본을 수정하지 않고 수급안의 학급 수, 자격증 표시과목 대응, 창체 산입 여부, 가상 수업을 조정합니다."
      >
        <div className="form-stack">
          <div className="panel" style={{ padding: "12px", display: "grid", gap: "8px" }}>
            <strong>학년별 가상 학급 수</strong>
            <div className="form-two">
              {c.grades.map((g) => (
                <label key={g}>
                  {g}학년 학급 수
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step={1}
                    aria-label={`${g}학년 가상 학급 수`}
                    value={
                      scenario.classCounts[String(g)] ??
                      c.classes.filter((x) => x.grade === g).length
                    }
                    onChange={(e) =>
                      onUpdate({
                        ...scenario,
                        classCounts: {
                          ...scenario.classCounts,
                          [String(g)]: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <label className="ep-choice-field">
              <input
                type="checkbox"
                checked={Boolean(scenario.useTotalEstimate)}
                onChange={(e) =>
                  onUpdate({ ...scenario, useTotalEstimate: e.target.checked })
                }
              />
              주당 입력 없는 총시수 과목을 주수로 환산해 수급 추정에 포함 (시간표 자동 배정 안 함)
            </label>
          </div>

          {creativeSubjects.length > 0 && (
            <div className="panel" style={{ padding: "12px", display: "grid", gap: "8px" }}>
              <strong>수급에 산입할 창의적 체험활동</strong>
              <p className="muted-small">
                선택한 창체 활동만 담당시수에 산입합니다.
              </p>
              <div className="operations-checks">
                {creativeSubjects.map((sub) => {
                  const checked = (scenario.includedCreativeIds ?? []).includes(sub.id);
                  return (
                    <label key={sub.id} className="ep-choice-field">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const prev = scenario.includedCreativeIds ?? [];
                          onUpdate({
                            ...scenario,
                            includedCreativeIds: e.target.checked
                              ? [...prev, sub.id]
                              : prev.filter((id) => id !== sub.id),
                          });
                        }}
                      />
                      {sub.name}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="panel" style={{ padding: "12px", display: "grid", gap: "8px" }}>
            <strong>실제 과목 → 자격증 표시과목 대응</strong>
            <p className="muted-small">
              실제 편성 과목명과 교원 자격증 표시과목이 다를 때 한 번 지정하면 수급 시트에서 같은 열로 합산됩니다.
            </p>
            <div className="form-stack">
              {c.subjects.slice(0, 30).map((sub) => {
                const current = scenario.certificateMap?.[sub.id];
                return (
                  <div
                    key={sub.id}
                    className="heading-actions"
                    style={{ justifyContent: "space-between" }}
                  >
                    <span>{sub.name}</span>
                    <select
                      aria-label={`${sub.name} 표시과목 대응`}
                      value={current?.certificateId ?? sub.id}
                      onChange={(e) => {
                        const targetId = e.target.value;
                        const nextMap = { ...(scenario.certificateMap ?? {}) };
                        if (targetId === sub.id) {
                          delete nextMap[sub.id];
                        } else {
                          const targetSub = c.subjects.find((x) => x.id === targetId);
                          nextMap[sub.id] = {
                            certificateId: targetId,
                            certificateName: targetSub?.name ?? targetId,
                          };
                        }
                        onUpdate({
                          ...scenario,
                          certificateMap: Object.keys(nextMap).length ? nextMap : undefined,
                        });
                      }}
                    >
                      <option value={sub.id}>그대로 ({sub.name})</option>
                      {c.subjects
                        .filter((x) => x.id !== sub.id)
                        .map((target) => (
                          <option key={target.id} value={target.id}>
                            {target.name} 열로 합산
                          </option>
                        ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel" style={{ padding: "12px", display: "grid", gap: "8px" }}>
            <strong>가상 수업 추가 ({semester}학기)</strong>
            <p className="muted-small">
              제외된 교육과정 과목과 구분되는 가상 개설 수업(예: 선택·분반 추가)을 시뮬레이션합니다.
            </p>
            <div className="heading-actions">
              <select
                aria-label="가상 수업 표시과목"
                value={newVirtual.subjectId}
                onChange={(e) =>
                  setNewVirtual((v) => ({ ...v, subjectId: e.target.value }))
                }
              >
                {c.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="가상 수업명"
                value={newVirtual.name}
                onChange={(e) =>
                  setNewVirtual((v) => ({ ...v, name: e.target.value }))
                }
              />
              <input
                type="number"
                min={0}
                max={40}
                step="0.5"
                style={{ width: "70px" }}
                aria-label="가상 수업 주당 시수"
                value={newVirtual.weekly}
                onChange={(e) =>
                  setNewVirtual((v) => ({ ...v, weekly: e.target.value }))
                }
              />
              <input
                type="number"
                min={1}
                max={80}
                step={1}
                style={{ width: "64px" }}
                aria-label="가상 수업 반 수"
                value={newVirtual.sections}
                onChange={(e) =>
                  setNewVirtual((v) => ({ ...v, sections: e.target.value }))
                }
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!newVirtual.subjectId || !newVirtual.name.trim()) {
                    toast.warning("과목과 가상 수업명을 입력해 주세요.");
                    return;
                  }
                  const entry = {
                    id: crypto.randomUUID(),
                    semester,
                    subjectId: newVirtual.subjectId,
                    name: newVirtual.name.trim(),
                    weekly: Number(newVirtual.weekly) || 0,
                    sections: Number(newVirtual.sections) || 1,
                  };
                  onUpdate({
                    ...scenario,
                    virtualCourses: [...(scenario.virtualCourses ?? []), entry],
                  });
                  setNewVirtual((v) => ({ ...v, name: "" }));
                }}
              >
                <Plus size={14} /> 추가
              </Button>
            </div>
            {(scenario.virtualCourses ?? []).length > 0 && (
              <ul className="form-stack">
                {(scenario.virtualCourses ?? []).map((vc) => (
                  <li
                    key={vc.id}
                    className="heading-actions"
                    style={{ justifyContent: "space-between" }}
                  >
                    <span>
                      {vc.semester}학기 ·{" "}
                      {c.subjects.find((s) => s.id === vc.subjectId)?.name ?? vc.subjectId} ·{" "}
                      <strong>{vc.name}</strong> ({vc.weekly}시간 × {vc.sections}반)
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`${vc.name} 가상 수업 삭제`}
                      onClick={() =>
                        onUpdate({
                          ...scenario,
                          virtualCourses: (scenario.virtualCourses ?? []).filter(
                            (x) => x.id !== vc.id,
                          ),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Drawer>
    </section>
  );
}
