"use client";

import { Activity, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Copy,
  Link2,
  List,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import { ReaderMoreMenu } from "../reader-controls";
import type { Context, Row } from "@/lib/models";
import { emptyAssessment, type AssessmentItem, type TeachingDocument } from "@/lib/teaching";
import { effectiveReportFormat, type ReportPolicy, type ReportFormatInput } from "@/lib/teaching-report";
import { emptyEvaluationDetail, type ReportFormat } from "@/lib/teaching-format";
import {
  assessmentComposition,
  assessmentTypes,
  fillRemainingAssessmentRatio,
} from "@/lib/assessment-composition";
import { changeAssessmentStandards, copyAssessment } from "@/lib/teaching-authoring";
import {
  linkWeeks,
  taskColumns,
  weekLinks,
  updateEvaluation,
  type Evaluation,
  type PlanTable,
} from "@/lib/operating-plan";
import { schoolAssessmentValueLimit, setSchoolAssessmentValue } from "@/lib/school-assessment-fields";
import { authoringSectionEnabled } from "@/lib/school-teaching-format";
import { linkedTeachingCalendar } from "@/lib/teaching-calendar-context";
import {
  assessmentMethodPresets,
  formatPresetSelections,
  parsePresetSelections,
  subjectCompetencyPresets,
} from "@/lib/rubric-scoring";
import { AssessmentSchedule, type LessonLinkSource } from "./assessment-links";
import { AssessmentTaskOptions } from "./assessment-task-options";
import { SchoolAssessmentRulesReference } from "./school-assessment-rules-reference";
import { AssessmentDesign } from "./assessment-design";
import { NationalReferenceBrowser } from "./national-reference-browser";
import { jumpToPlan } from "./operating-plan";
import { EvaluationPolicyFields } from "./evaluation-policy-fields";
import { StandardPicker } from "./standards-picker";
import { OperatingRubric, DocumentNumber } from "./operating-rubric";

type Props = {
  context: Context;
  course: Row<"teaching_courses">;
  semester: 1 | 2;
  doc: TeachingDocument;
  projected: TeachingDocument;
  table: PlanTable | null;
  onTable: (t: PlanTable) => void;
  lessonSource: LessonLinkSource;
  onChange: (doc: TeachingDocument) => void;
  onLesson: (id: string) => void;
  onAssessment: (id: string, semester: number) => void;
  policy?: ReportPolicy;
  format?: ReportFormatInput;
  onRefreshPolicy?: () => void;
  disabled: boolean;
  showAllFields?: boolean;
};

type Entry = {
  evaluation: Evaluation;
  units: TeachingDocument["units"];
  removed: { id: string; weeks: string[] }[];
};

type TocEntry = {
  id: string;
  label: string;
  level: 1 | 2;
};

const emptyDetail = () => ({
  lessons: null as number | null,
  unit_content: "",
  methods: "",
  competencies: "",
  standard_levels: [] as NonNullable<AssessmentItem["detail"]>["standard_levels"],
});

export function AssessmentPlan({ active, ...props }: Props & { active: boolean }) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  if (!active && !opened) return null;
  return (
    <Activity mode={active ? "visible" : "hidden"}>
      <AssessmentDocument {...props} />
    </Activity>
  );
}

function AssessmentDocument(props: Props) {
  const { context, course, semester, doc, projected, onChange, onTable, table, disabled } = props;
  const [resolved, remember] = useState<Row<"achievement_standards">[]>([]);
  const contextStandards = context.teaching!.standards;
  const standards = useMemo(
    () => [
      ...contextStandards,
      ...resolved.filter((s) => !contextStandards.some((t) => s.id === t.id)),
    ],
    [contextStandards, resolved],
  );
  const c = { ...context, teaching: { ...context.teaching!, standards } };
  const standardById = useMemo(() => new Map(standards.map((s) => [s.id, s])), [standards]);

  const [history, setHistory] = useState<{ version: number; after?: Evaluation; entries: Entry[] }>({
    version: course.version,
    entries: [],
  });
  const [activeTocId, setActiveTocId] = useState<string>("doc-purpose");
  const [tocOpenTablet, setTocOpenTablet] = useState(true);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  // On-demand modals keeping the main document clean like a real HWP document
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [areaReferenceOpen, setAreaReferenceOpen] = useState(false);
  const [standardModalItemId, setStandardModalItemId] = useState<string | null>(null);
  const [levelRefItemId, setLevelRefItemId] = useState<string | null>(null);
  const [optionsModalItemId, setOptionsModalItemId] = useState<string | null>(null);
  const [linking, setLinking] = useState<{ item: AssessmentItem; selected: string[] } | null>(null);

  const ev = doc.evaluations.find((e) => e.semester === semester);
  const format = effectiveReportFormat(doc, props.format);
  const enabled = (key: ReportFormat["sections"][number]["key"]) =>
    authoringSectionEnabled(
      props.format?.kind === "ready" ? props.format.format : null,
      key,
      props.showAllFields,
    );

  const showPurpose = enabled("purpose");
  const showPolicy = enabled("policy");
  const showCriteria = (ev?.mode ?? "weighted") === "weighted" && enabled("criteria");
  const showSemesterLevels = enabled("semester_levels");
  const showAdditional = enabled("additional");

  // Build hierarchical Table of Contents automatically synced with sections & task list
  const tocItems = useMemo<TocEntry[]>(() => {
    const list: TocEntry[] = [];
    if (showPurpose) list.push({ id: "doc-purpose", label: "Ⅰ. 평가 목적 및 방향", level: 1 });
    if (showPolicy) list.push({ id: "doc-policy", label: "Ⅱ. 평가 방침 및 유의사항", level: 1 });
    if (showCriteria || showSemesterLevels) {
      list.push({ id: "doc-criteria", label: "Ⅲ. 평가 기준", level: 1 });
      if (showCriteria) list.push({ id: "doc-score-bands", label: "기준 성취율 및 성취도", level: 2 });
      if (showSemesterLevels) list.push({ id: "doc-semester-levels", label: "학기 단위 성취수준", level: 2 });
    }
    list.push({ id: "doc-overview", label: "Ⅳ. 평가 종류와 반영 비율", level: 1 });
    list.push({ id: "doc-tasks", label: "Ⅴ. 수행평가 세부계획", level: 1 });
    for (const [idx, item] of (ev?.items ?? []).entries()) {
      list.push({
        id: "op-" + item.id,
        label: `${idx + 1}. ${item.name.trim() || `평가과제 ${idx + 1}`}`,
        level: 2,
      });
    }
    if (showAdditional) {
      list.push({ id: "doc-additional", label: "기타 평가계획 항목", level: 1 });
    }
    return list;
  }, [showPurpose, showPolicy, showCriteria, showSemesterLevels, showAdditional, ev?.items]);

  // Observe section headings to highlight current TOC position while scrolling
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !tocItems.length) return;
    const ids = tocItems.map((item) => item.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (!elements.length) return;

    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const firstVisible = ids.find((id) => visible.has(id));
        if (firstVisible) setActiveTocId(firstVisible);
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: 0 },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [tocItems]);

  if (!ev) return <p role="alert">이 학기의 평가계획을 확인하세요.</p>;

  const detail = ev.detail ?? emptyEvaluationDetail();
  const composition = assessmentComposition(ev);
  const { weighted, sum, remainder } = composition;
  const weeks = table ? weekLinks(table) : [];
  const canLink = !!table && taskColumns(table).length > 0;
  const historyRows = history.version === course.version && history.after === ev ? history.entries : [];

  const change = (next: Partial<Evaluation>, removed: Entry["removed"] = []) => {
    if (disabled) return;
    const updated = updateEvaluation(doc, { ...ev, ...next });
    setHistory({
      version: course.version,
      after: updated.evaluations.find((e) => e.semester === semester),
      entries: [...historyRows.slice(-29), { evaluation: ev, units: doc.units, removed }],
    });
    onChange(updated);
  };

  const updateItem = (item: AssessmentItem, patch: Partial<AssessmentItem>) =>
    change({ items: ev.items.map((a) => (a.id === item.id ? { ...a, ...patch } : a)) });

  const linkRows = (id: string) => weeks.filter((w) => w.ids.includes(id));

  async function removeTask(item: AssessmentItem) {
    if (!ev || disabled) return;
    const removed = [{ id: item.id, weeks: linkRows(item.id).map((w) => w.id) }];
    const labels = weeks.filter((w) => w.ids.includes(item.id)).map((w) => w.label);
    const ok = await confirmDialog({
      title: `‘${item.name || "이름 없는 과제"}’을(를) 삭제할까요?`,
      description:
        "해당 평가과제와 루브릭이 삭제됩니다." +
        (labels.length ? ` 함께 해제할 주차: ${labels.join(", ")}` : "") +
        " 저장 전에는 실행 취소할 수 있습니다.",
      confirmLabel: "삭제",
      tone: "destructive",
    });
    if (!ok) return;
    if (table && labels.length) {
      onTable(linkWeeks(table, item.id, new Set()));
    }
    change({ items: ev.items.filter((a) => a.id !== item.id) }, removed);
  }

  const undo = () => {
    const previous = historyRows.at(-1);
    if (!previous) return;
    if (table && canLink) {
      let updated = table;
      for (const item of previous.removed) {
        if (item.weeks.length) updated = linkWeeks(updated, item.id, new Set(item.weeks));
      }
      for (const added of ev.items.filter(
        (item) => !previous.evaluation.items.some((old) => old.id === item.id),
      )) {
        if (linkRows(added.id).length) updated = linkWeeks(updated, added.id, new Set());
      }
      if (updated !== table) onTable(updated);
    }
    const restored = updateEvaluation({ ...doc, units: previous.units }, previous.evaluation);
    onChange(restored);
    setHistory({
      ...history,
      after: restored.evaluations.find((e) => e.semester === semester),
      entries: historyRows.slice(0, -1),
    });
  };

  const addTask = (source?: AssessmentItem) => {
    const item = source
      ? copyAssessment(source)
      : { ...emptyAssessment(), type: "수행평가" as const, points: 100 };
    if (source) item.name = (source.name.slice(0, 194) + " (복사)").trim();
    const items = [...ev.items];
    items.splice(source ? items.indexOf(source) + 1 : items.length, 0, item);
    change({ items });
    requestAnimationFrame(() => document.getElementById("op-name-" + item.id)?.focus());
  };

  const moveTask = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= ev.items.length) return;
    const items = [...ev.items];
    const [moved] = items.splice(index, 1);
    items.splice(target, 0, moved);
    change({ items });
  };

  const handleTocSelect = (id: string) => {
    setActiveTocId(id);
    setMobileTocOpen(false);
    jumpToPlan(id);
  };

  const renderTocList = () => (
    <nav className="assessment-toc-nav" aria-label="평가계획 문서 목차">
      <div className="assessment-toc-heading">문서 목차</div>
      <ul className="assessment-toc-list">
        {tocItems.map((entry) => (
          <li key={entry.id} data-level={entry.level}>
            <button
              type="button"
              className="assessment-toc-link"
              aria-current={activeTocId === entry.id ? "location" : undefined}
              onClick={() => handleTocSelect(entry.id)}
            >
              {entry.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );

  const standardModalItem = standardModalItemId
    ? ev.items.find((a) => a.id === standardModalItemId)
    : undefined;
  const levelRefItem = levelRefItemId ? ev.items.find((a) => a.id === levelRefItemId) : undefined;
  const optionsModalItem = optionsModalItemId
    ? ev.items.find((a) => a.id === optionsModalItemId)
    : undefined;

  return (
    <div
      className="assessment-doc-layout"
      data-tablet-toc={tocOpenTablet ? "open" : "closed"}
      aria-label="평가계획 문서"
    >
      {/* PC / Tablet Left Sticky Document TOC */}
      <aside className="assessment-doc-toc no-print" aria-label="문서 목차 사이드바">
        {renderTocList()}
      </aside>

      {/* Right Continuous Document Canvas */}
      <div className="assessment-doc-main">
        {/* Compact document utility bar (mobile/tablet TOC toggle, mode, undo, school rules) */}
        <div className="assessment-doc-utility no-print">
          <div className="assessment-doc-utility-left">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="assessment-toc-toggle-tablet"
              onClick={() => setTocOpenTablet((v) => !v)}
            >
              <List size={15} aria-hidden="true" />
              {tocOpenTablet ? "목차 숨기기" : "목차 보기"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="assessment-toc-toggle-mobile"
              onClick={() => setMobileTocOpen(true)}
            >
              <List size={15} aria-hidden="true" />
              문서 목차
            </Button>
          </div>
          <div className="assessment-doc-utility-right">
            {!disabled && (
              <label className="assessment-mode-inline">
                <span className="ep-screen-reader-title">평가 운영 방식</span>
                <select
                  aria-label="평가 운영 방식"
                  value={ev.mode}
                  onChange={(e) => change({ mode: e.target.value as Evaluation["mode"] })}
                >
                  <option value="weighted">반영비율 사용</option>
                  <option value="descriptive">비율 없는 평가 (자유학기 등)</option>
                </select>
              </label>
            )}
            {c.year && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRulesModalOpen(true)}
              >
                <BookOpen size={14} aria-hidden="true" />
                학교 공통 기준
              </Button>
            )}
            {!disabled && historyRows.length > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={undo}>
                <RotateCcw size={14} aria-hidden="true" />
                실행 취소
              </Button>
            )}
          </div>
        </div>

        <fieldset className="assessment-doc-paper" disabled={disabled}>
          {/* Document Header */}
          <header className="doc-header">
            <p className="doc-header-sub">
              {c.year?.year}학년도 {course.grade}학년 {semester}학기
            </p>
            <h2>
              {course.subject_name}과 {format.assessment_title}
            </h2>
            <p className="doc-header-meta">
              <span>지도교사 {course.teacher_name}</span>
              {doc.report?.weekly_hours != null && <span>주당 시수 {doc.report.weekly_hours}시간</span>}
            </p>
          </header>

          {/* Ⅰ. 평가 목적 및 방향 */}
          {showPurpose && (
            <section id="doc-purpose" tabIndex={-1} className="doc-section">
              <h3 className="doc-section-heading">
                <span className="doc-num">Ⅰ</span> 평가 목적 및 방향
              </h3>
              <EvaluationPolicyFields
                year={c.year?.year}
                showPurpose
                showPolicy={false}
                value={detail}
                editable={!disabled}
                policyInput={props.policy}
                onRefreshPolicy={props.onRefreshPolicy}
                onChange={(nextDetail) => change({ detail: nextDetail })}
              />
            </section>
          )}

          {/* Ⅱ. 평가 방침 및 유의사항 */}
          {showPolicy && (
            <section id="doc-policy" tabIndex={-1} className="doc-section">
              <h3 className="doc-section-heading">
                <span className="doc-num">Ⅱ</span> 평가 방침 및 유의사항
              </h3>
              <EvaluationPolicyFields
                year={c.year?.year}
                showPurpose={false}
                showPolicy
                value={detail}
                editable={!disabled}
                policyInput={props.policy}
                onRefreshPolicy={props.onRefreshPolicy}
                onChange={(nextDetail) => change({ detail: nextDetail })}
              />
            </section>
          )}

          {/* Ⅲ. 평가 기준 */}
          {(showCriteria || showSemesterLevels) && (
            <section id="doc-criteria" tabIndex={-1} className="doc-section">
              <h3 className="doc-section-heading">
                <span className="doc-num">Ⅲ</span> 평가 기준
              </h3>

              {/* 1. 기준 성취율 및 성취도 */}
              {showCriteria && (
                <div id="doc-score-bands" tabIndex={-1} className="doc-subsection">
                  <div className="doc-subsection-head">
                    <h4>1. 기준 성취율 및 성취도</h4>
                    {!disabled && detail.score_bands.length === 0 && (
                      <button
                        type="button"
                        className="doc-inline-add no-print"
                        onClick={() =>
                          change({
                            detail: {
                              ...detail,
                              score_bands: [
                                { label: "A", description: "90% 이상 ~ 100%" },
                                { label: "B", description: "80% 이상 ~ 90% 미만" },
                                { label: "C", description: "70% 이상 ~ 80% 미만" },
                                { label: "D", description: "60% 이상 ~ 70% 미만" },
                                { label: "E", description: "60% 미만" },
                              ],
                            },
                          })
                        }
                      >
                        기본 A~E 채우기
                      </button>
                    )}
                  </div>
                  <table className="doc-table doc-bands-table" aria-label="기준 성취율 및 성취도">
                    <colgroup>
                      <col style={{ width: "65%" }} />
                      <col style={{ width: "35%" }} />
                      {!disabled && <col style={{ width: "36px" }} />}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">기준 성취율</th>
                        <th scope="col">성취도</th>
                        {!disabled && <th scope="col" aria-label="삭제" />}
                      </tr>
                    </thead>
                    <tbody>
                      {detail.score_bands.map((band, idx) => (
                        <tr key={idx}>
                          <td>
                            <input
                              type="text"
                              aria-label={`기준 성취율 ${idx + 1}`}
                              placeholder="예: 90% 이상 ~ 100%"
                              maxLength={200}
                              value={band.description}
                              onChange={(e) =>
                                change({
                                  detail: {
                                    ...detail,
                                    score_bands: detail.score_bands.map((r, n) =>
                                      n === idx ? { ...r, description: e.target.value } : r,
                                    ),
                                  },
                                })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="doc-cell-center doc-cell-bold"
                              aria-label={`성취도 ${idx + 1}`}
                              placeholder="A"
                              maxLength={60}
                              value={band.label}
                              onChange={(e) =>
                                change({
                                  detail: {
                                    ...detail,
                                    score_bands: detail.score_bands.map((r, n) =>
                                      n === idx ? { ...r, label: e.target.value } : r,
                                    ),
                                  },
                                })
                              }
                            />
                          </td>
                          {!disabled && (
                            <td className="doc-row-action-cell">
                              <button
                                type="button"
                                className="doc-row-remove no-print"
                                aria-label={`성취도 ${idx + 1} 삭제`}
                                onClick={() =>
                                  change({
                                    detail: {
                                      ...detail,
                                      score_bands: detail.score_bands.filter((_, n) => n !== idx),
                                    },
                                  })
                                }
                              >
                                ×
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!disabled && detail.score_bands.length < 30 && (
                    <button
                      type="button"
                      className="doc-inline-add no-print"
                      onClick={() =>
                        change({
                          detail: {
                            ...detail,
                            score_bands: [...detail.score_bands, { label: "", description: "" }],
                          },
                        })
                      }
                    >
                      + 성취도 행 추가
                    </button>
                  )}
                </div>
              )}

              {/* 2. 학기 단위 성취수준 */}
              {showSemesterLevels && (
                <div id="doc-semester-levels" tabIndex={-1} className="doc-subsection">
                  <div className="doc-subsection-head">
                    <h4>
                      {showCriteria ? "2." : "1."} {course.grade}학년 {semester}학기 학기 단위 성취수준
                    </h4>
                    <div className="doc-subsection-actions no-print">
                      <button
                        type="button"
                        className="doc-inline-add"
                        onClick={() => setAreaReferenceOpen(true)}
                      >
                        영역별 성취수준 참고
                      </button>
                      {!disabled && detail.semester_levels.length === 0 && (
                        <button
                          type="button"
                          className="doc-inline-add"
                          onClick={() => {
                            const labels =
                              weighted && detail.score_bands.length
                                ? detail.score_bands.map((b) => b.label || "수준")
                                : ["A", "B", "C", "D", "E"];
                            change({
                              detail: {
                                ...detail,
                                semester_levels: labels.map((label) => ({ label, description: "" })),
                              },
                            });
                          }}
                        >
                          수준 행 생성
                        </button>
                      )}
                    </div>
                  </div>
                  <table className="doc-table doc-levels-table" aria-label="학기 단위 성취수준">
                    <colgroup>
                      <col style={{ width: "72px" }} />
                      <col />
                      {!disabled && <col style={{ width: "36px" }} />}
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">성취수준</th>
                        <th scope="col">
                          {course.grade}학년 {semester}학기 학기 단위 성취수준
                        </th>
                        {!disabled && <th scope="col" aria-label="삭제" />}
                      </tr>
                    </thead>
                    <tbody>
                      {detail.semester_levels.length === 0 ? (
                        <tr>
                          <td colSpan={disabled ? 2 : 3} className="doc-table-empty">
                            등록된 학기 단위 성취수준이 없습니다.
                          </td>
                        </tr>
                      ) : (
                        detail.semester_levels.map((row, idx) => (
                          <tr key={idx}>
                            <td>
                              <input
                                type="text"
                                className="doc-cell-center doc-cell-bold"
                                aria-label={`학기 성취수준 ${idx + 1} 등급`}
                                maxLength={160}
                                value={row.label}
                                onChange={(e) =>
                                  change({
                                    detail: {
                                      ...detail,
                                      semester_levels: detail.semester_levels.map((r, n) =>
                                        n === idx ? { ...r, label: e.target.value } : r,
                                      ),
                                    },
                                  })
                                }
                              />
                            </td>
                            <td>
                              <textarea
                                rows={2}
                                aria-label={`학기 성취수준 ${idx + 1} 내용`}
                                maxLength={10000}
                                placeholder="해당 수준의 학기 단위 성취수준 진술을 입력하세요."
                                value={row.description}
                                onChange={(e) =>
                                  change({
                                    detail: {
                                      ...detail,
                                      semester_levels: detail.semester_levels.map((r, n) =>
                                        n === idx ? { ...r, description: e.target.value } : r,
                                      ),
                                    },
                                  })
                                }
                              />
                            </td>
                            {!disabled && (
                              <td className="doc-row-action-cell">
                                <button
                                  type="button"
                                  className="doc-row-remove no-print"
                                  aria-label={`학기 성취수준 ${idx + 1} 삭제`}
                                  onClick={() =>
                                    change({
                                      detail: {
                                        ...detail,
                                        semester_levels: detail.semester_levels.filter(
                                          (_, n) => n !== idx,
                                        ),
                                      },
                                    })
                                  }
                                >
                                  ×
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  {!disabled && detail.semester_levels.length < 30 && (
                    <button
                      type="button"
                      className="doc-inline-add no-print"
                      onClick={() =>
                        change({
                          detail: {
                            ...detail,
                            semester_levels: [
                              ...detail.semester_levels,
                              { label: "", description: "" },
                            ],
                          },
                        })
                      }
                    >
                      + 성취수준 행 추가
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Ⅳ. 평가 종류와 반영 비율 */}
          <section id="doc-overview" tabIndex={-1} className="doc-section">
            <div className="doc-section-head">
              <h3 className="doc-section-heading">
                <span className="doc-num">Ⅳ</span> 평가 종류와 반영 비율
              </h3>
              <div className="doc-section-meta no-print">
                {weighted && (
                  <span
                    className="doc-ratio-summary"
                    data-alert={composition.state !== "complete" ? "true" : undefined}
                  >
                    합계 {sum ?? 0}%
                    {composition.state === "complete"
                      ? " · 100% 충족"
                      : composition.state === "over"
                        ? " · 100% 초과"
                        : ""}
                  </span>
                )}
                {!disabled && remainder && (
                  <button
                    type="button"
                    className="doc-inline-add"
                    onClick={async () => {
                      if (
                        await confirmDialog(
                          `반영비율이 비어 있는 과제에 남은 ${remainder.ratio}%를 입력할까요?`,
                        )
                      ) {
                        change(fillRemainingAssessmentRatio(ev));
                      }
                    }}
                  >
                    남은 {remainder.ratio}% 채우기
                  </button>
                )}
                {!disabled && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={ev.items.length >= 200}
                    onClick={() => addTask()}
                  >
                    <Plus size={14} aria-hidden="true" />
                    평가과제 추가
                  </Button>
                )}
              </div>
            </div>

            {ev.items.length === 0 ? (
              <p className="doc-table-empty">
                등록된 평가과제가 없습니다. 연간 평가계획에서 과제를 등록하거나 우측 상단의 ‘평가과제 추가’로 시작하세요.
              </p>
            ) : (
              <div className="doc-table-scroll">
                <table
                  className="doc-table doc-overview-table"
                  aria-label="평가 종류와 반영 비율 표"
                  style={{ minWidth: 140 + ev.items.length * 190 }}
                >
                  <colgroup>
                    <col style={{ width: "136px" }} />
                    {ev.items.map((a) => (
                      <col key={a.id} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">항목</th>
                      {ev.items.map((a, idx) => (
                        <th key={a.id} scope="col" className="doc-overview-col-head">
                          <div className="doc-col-head-inner">
                            <input
                              id={"op-name-" + a.id}
                              type="text"
                              className="doc-cell-center doc-cell-bold"
                              aria-label={`평가과제 ${idx + 1} 이름`}
                              placeholder={`평가과제 ${idx + 1}`}
                              maxLength={200}
                              value={a.name}
                              onChange={(e) => updateItem(a, { name: e.target.value })}
                            />
                            {!disabled && (
                              <div className="doc-col-menu no-print">
                                <ReaderMoreMenu label={`${a.name || `평가과제 ${idx + 1}`} 관리`}>
                                  {(close) => (
                                    <>
                                      {idx > 0 && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            close();
                                            moveTask(idx, -1);
                                          }}
                                        >
                                          <ArrowLeft size={14} aria-hidden="true" />
                                          앞으로 이동
                                        </Button>
                                      )}
                                      {idx < ev.items.length - 1 && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            close();
                                            moveTask(idx, 1);
                                          }}
                                        >
                                          <ArrowRight size={14} aria-hidden="true" />
                                          뒤로 이동
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={ev.items.length >= 200}
                                        onClick={() => {
                                          close();
                                          addTask(a);
                                        }}
                                      >
                                        <Copy size={14} aria-hidden="true" />
                                        과제 복사
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                          close();
                                          void removeTask(a);
                                        }}
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                        과제 삭제
                                      </Button>
                                    </>
                                  )}
                                </ReaderMoreMenu>
                              </div>
                            )}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">평가 종류</th>
                      {ev.items.map((a, idx) => (
                        <td key={a.id}>
                          <select
                            className="doc-cell-center"
                            aria-label={`평가과제 ${idx + 1} 평가 종류`}
                            value={a.type}
                            onChange={(e) =>
                              updateItem(a, { type: e.target.value as AssessmentItem["type"] })
                            }
                          >
                            {assessmentTypes.map((t) => (
                              <option key={t} value={t}>
                                {t === "정기시험" ? "지필평가(정기시험)" : t}
                              </option>
                            ))}
                          </select>
                        </td>
                      ))}
                    </tr>
                    {weighted && (
                      <>
                        <tr>
                          <th scope="row">반영 비율</th>
                          {ev.items.map((a, idx) => (
                            <td key={a.id}>
                              <div className="doc-num-unit">
                                <DocumentNumber
                                  name={`평가과제 ${idx + 1} 반영 비율`}
                                  value={a.ratio}
                                  max={100}
                                  disabled={disabled}
                                  onChange={(ratio) => updateItem(a, { ratio })}
                                />
                                <span>%</span>
                              </div>
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row">만점</th>
                          {ev.items.map((a, idx) => (
                            <td key={a.id}>
                              <div className="doc-num-unit">
                                <DocumentNumber
                                  name={`평가과제 ${idx + 1} 만점`}
                                  value={a.points}
                                  max={10000}
                                  disabled={disabled}
                                  onChange={(points) => updateItem(a, { points })}
                                />
                                <span>점</span>
                              </div>
                            </td>
                          ))}
                        </tr>
                      </>
                    )}
                    <tr>
                      <th scope="row">평가 시기</th>
                      {ev.items.map((a, idx) => (
                        <td key={a.id}>
                          <input
                            type="text"
                            className="doc-cell-center"
                            aria-label={`평가과제 ${idx + 1} 평가 시기`}
                            placeholder="예: 9~10월, 수시"
                            maxLength={100}
                            value={a.period}
                            onChange={(e) => updateItem(a, { period: e.target.value })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">평가 방법</th>
                      {ev.items.map((a, idx) => (
                        <td key={a.id}>
                          <input
                            type="text"
                            className="doc-cell-center"
                            aria-label={`평가과제 ${idx + 1} 평가 방법`}
                            placeholder="프로젝트, 독서 활동"
                            maxLength={2000}
                            value={a.method}
                            onChange={(e) => updateItem(a, { method: e.target.value })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">교육과정 성취기준</th>
                      {ev.items.map((a) => {
                        const codes = a.standard_ids
                          .map((id) => standardById.get(id)?.code)
                          .filter(Boolean);
                        return (
                          <td key={a.id} className="doc-cell-center">
                            <button
                              type="button"
                              className="doc-cell-trigger"
                              disabled={disabled}
                              onClick={() => setStandardModalItemId(a.id)}
                            >
                              {codes.length > 0 ? codes.join(", ") : "성취기준 선택"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th scope="row">평가 내용(단원명)</th>
                      {ev.items.map((a, idx) => (
                        <td key={a.id}>
                          <textarea
                            rows={2}
                            aria-label={`평가과제 ${idx + 1} 평가 내용`}
                            placeholder="단원명 및 평가 내용"
                            maxLength={3000}
                            value={a.detail?.unit_content || a.element}
                            onChange={(e) =>
                              updateItem(a, {
                                element: e.target.value,
                                detail: {
                                  ...emptyDetail(),
                                  ...a.detail,
                                  unit_content: e.target.value,
                                },
                              })
                            }
                          />
                        </td>
                      ))}
                    </tr>
                    {ev.school_fields?.map((field) => (
                      <tr key={field.id}>
                        <th scope="row">{field.name}</th>
                        {ev.items.map((a, idx) => (
                          <td key={a.id}>
                            <textarea
                              rows={2}
                              maxLength={schoolAssessmentValueLimit}
                              aria-label={`평가과제 ${idx + 1} ${field.name}`}
                              value={a.school_values?.[field.id] ?? ""}
                              onChange={(e) =>
                                updateItem(a, {
                                  school_values: setSchoolAssessmentValue(
                                    a.school_values,
                                    field.id,
                                    e.target.value,
                                  ),
                                })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Ⅴ. 수행평가 세부계획 — Unified Integrated Table per Task */}
          <section id="doc-tasks" tabIndex={-1} className="doc-section">
            <h3 className="doc-section-heading">
              <span className="doc-num">Ⅴ</span> 수행평가 세부계획
            </h3>

            {ev.items.length === 0 ? (
              <p className="doc-table-empty">평가과제를 추가하면 세부계획 표가 여기에 표시됩니다.</p>
            ) : (
              ev.items.map((item, idx) => {
                const patch = (changes: Partial<AssessmentItem>) => updateItem(item, changes);
                const itemDetail = { ...emptyDetail(), ...item.detail };
                const patchDetail = (dPatch: Partial<typeof itemDetail>) =>
                  patch({ detail: { ...itemDetail, ...dPatch } });
                const taskName = item.name.trim() || `평가과제 ${idx + 1}`;
                const linkedWeeks = linkRows(item.id);
                const taskStandards = standards.filter((s) => item.standard_ids.includes(s.id));

                // Parse checkboxes for 평가 유형 & 교과 역량 while preserving custom entries
                const methodSelection = parsePresetSelections(
                  itemDetail.methods || item.method,
                  assessmentMethodPresets,
                );
                const compSelection = parsePresetSelections(
                  itemDetail.competencies,
                  subjectCompetencyPresets,
                );

                const togglePreset = (
                  kind: "methods" | "competencies",
                  preset: string,
                ) => {
                  if (disabled) return;
                  const current = kind === "methods" ? methodSelection : compSelection;
                  const nextSelected = current.selected.includes(preset)
                    ? current.selected.filter((v) => v !== preset)
                    : [...current.selected, preset];
                  const nextValue = formatPresetSelections(nextSelected, current.custom);
                  if (kind === "methods") {
                    patch({ method: nextValue, detail: { ...itemDetail, methods: nextValue } });
                  } else {
                    patchDetail({ competencies: nextValue });
                  }
                };

                // Group standard_levels cleanly by standard_id (preserving unassigned rows too)
                const levelRows = itemDetail.standard_levels;

                return (
                  <article key={item.id} id={"op-" + item.id} tabIndex={-1} className="doc-task-block">
                    <div className="doc-task-header">
                      <h4 className="doc-task-title">
                        <span className="doc-task-idx">{idx + 1}.</span> {taskName}
                        <span className="doc-task-type-pill">{item.type}</span>
                      </h4>
                      <div className="doc-task-header-tools no-print">
                        {linkedWeeks.length > 0 && (
                          <span className="doc-task-week-chips">
                            {linkedWeeks.map((w) => (
                              <button
                                key={w.id}
                                type="button"
                                className="doc-week-chip"
                                onClick={() => props.onLesson(w.id)}
                              >
                                {w.label}
                              </button>
                            ))}
                          </span>
                        )}
                        {!disabled && (
                          <ReaderMoreMenu label={`${taskName} 세부 설정`}>
                            {(close) => (
                              <>
                                {table && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={!canLink}
                                    onClick={() => {
                                      close();
                                      setLinking({ item, selected: linkedWeeks.map((w) => w.id) });
                                    }}
                                  >
                                    <Link2 size={14} aria-hidden="true" />
                                    관련 수업 주차 연결
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    close();
                                    setOptionsModalItemId(item.id);
                                  }}
                                >
                                  <Settings2 size={14} aria-hidden="true" />
                                  단계·문항 배점·기본점수 설정
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={ev.items.length >= 200}
                                  onClick={() => {
                                    close();
                                    addTask(item);
                                  }}
                                >
                                  <Copy size={14} aria-hidden="true" />
                                  과제 복사
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    close();
                                    void removeTask(item);
                                  }}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                  과제 삭제
                                </Button>
                              </>
                            )}
                          </ReaderMoreMenu>
                        )}
                      </div>
                    </div>

                    {/* Unified Performance Task Document Table (matching HWPX layout) */}
                    <div className="doc-unified-task-wrap">
                      <table
                        className="doc-table doc-unified-task-table"
                        aria-label={`${taskName} 세부계획 표`}
                      >
                        <colgroup>
                          <col style={{ width: "120px" }} />
                          <col />
                          <col style={{ width: "92px" }} />
                          <col style={{ width: "110px" }} />
                          <col style={{ width: "68px" }} />
                          <col style={{ width: "86px" }} />
                        </colgroup>
                        <tbody>
                          {/* Row 1: 평가 시기 | 반영 비율 | 차시 */}
                          <tr>
                            <th scope="row">평가 시기</th>
                            <td>
                              <input
                                type="text"
                                className="doc-cell-center"
                                aria-label={`${taskName} 평가 시기`}
                                placeholder="예: 9~10월, 수시"
                                maxLength={100}
                                value={item.period}
                                onChange={(e) => patch({ period: e.target.value })}
                              />
                            </td>
                            <th scope="row">반영 비율</th>
                            <td>
                              {weighted ? (
                                <div className="doc-num-unit">
                                  <span>(</span>
                                  <DocumentNumber
                                    name={`${taskName} 반영 비율`}
                                    value={item.ratio}
                                    max={100}
                                    disabled={disabled}
                                    onChange={(ratio) => patch({ ratio })}
                                  />
                                  <span>) %</span>
                                </div>
                              ) : (
                                <span className="muted-small">해당 없음</span>
                              )}
                            </td>
                            <th scope="row">차시</th>
                            <td>
                              <DocumentNumber
                                name={`${taskName} 차시`}
                                value={itemDetail.lessons}
                                max={10000}
                                disabled={disabled}
                                onChange={(lessons) => patchDetail({ lessons })}
                              />
                            </td>
                          </tr>

                          {/* Row 2: 평가 유형 (Checkboxes) */}
                          <tr>
                            <th scope="row">평가 유형</th>
                            <td colSpan={5} className="doc-checkbox-cell">
                              <div className="doc-checkbox-grid" role="group" aria-label={`${taskName} 평가 유형`}>
                                {assessmentMethodPresets.map((preset) => {
                                  const checked = methodSelection.selected.includes(preset);
                                  return (
                                    <label key={preset} className="doc-checkbox-item" data-checked={checked || undefined}>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={disabled}
                                        onChange={() => togglePreset("methods", preset)}
                                      />
                                      <span>{preset}</span>
                                    </label>
                                  );
                                })}
                                {methodSelection.custom.map((custom) => (
                                  <label key={custom} className="doc-checkbox-item" data-checked="true">
                                    <input
                                      type="checkbox"
                                      checked
                                      disabled={disabled}
                                      onChange={() => {
                                        const nextMethods = formatPresetSelections(
                                          methodSelection.selected,
                                          methodSelection.custom.filter((c) => c !== custom),
                                        );
                                        patch({
                                          method: nextMethods,
                                          detail: { ...itemDetail, methods: nextMethods },
                                        });
                                      }}
                                    />
                                    <span>{custom}</span>
                                  </label>
                                ))}
                              </div>
                            </td>
                          </tr>

                          {/* Row 3: 성취기준 */}
                          <tr>
                            <th scope="row">성취기준</th>
                            <td colSpan={5} className="doc-standards-cell">
                              <div className="doc-standards-list">
                                {taskStandards.length > 0 ? (
                                  taskStandards.map((s) => (
                                    <p key={s.id} className="doc-standard-line">
                                      <strong>[{s.code}]</strong> {s.content}
                                    </p>
                                  ))
                                ) : (
                                  <span className="muted-small">연결된 성취기준이 없습니다.</span>
                                )}
                              </div>
                              {!disabled && (
                                <button
                                  type="button"
                                  className="doc-inline-add no-print"
                                  onClick={() => setStandardModalItemId(item.id)}
                                >
                                  성취기준 선택
                                </button>
                              )}
                            </td>
                          </tr>

                          {/* Row 4: 성취기준별 성취수준 */}
                          <tr>
                            <th scope="row">
                              성취기준별
                              <br />
                              성취수준
                            </th>
                            <td colSpan={5} className="doc-std-levels-cell">
                              <div className="doc-std-levels-inner">
                                {levelRows.length > 0 ? (
                                  <table className="doc-subtable" aria-label={`${taskName} 성취기준별 성취수준`}>
                                    <colgroup>
                                      <col style={{ width: "56px" }} />
                                      <col />
                                      {!disabled && <col style={{ width: "32px" }} />}
                                    </colgroup>
                                    <tbody>
                                      {levelRows.map((lv, lIdx) => {
                                        const linkedStd = lv.standard_id
                                          ? standardById.get(lv.standard_id)
                                          : undefined;
                                        const prevStdId =
                                          lIdx > 0 ? levelRows[lIdx - 1].standard_id : undefined;
                                        const showStdBanner =
                                          linkedStd &&
                                          taskStandards.length > 1 &&
                                          lv.standard_id !== prevStdId;
                                        return (
                                          <tr key={lIdx}>
                                            <td className="doc-cell-center doc-cell-bold">
                                              <input
                                                type="text"
                                                className="doc-cell-center doc-cell-bold"
                                                aria-label={`${taskName} 성취수준 ${lIdx + 1} 등급`}
                                                maxLength={160}
                                                value={lv.label}
                                                onChange={(e) =>
                                                  patchDetail({
                                                    standard_levels: levelRows.map((r, k) =>
                                                      k === lIdx ? { ...r, label: e.target.value } : r,
                                                    ),
                                                  })
                                                }
                                              />
                                            </td>
                                            <td>
                                              {showStdBanner && (
                                                <div className="doc-std-level-code">
                                                  [{linkedStd.code}] {linkedStd.content}
                                                </div>
                                              )}
                                              <textarea
                                                rows={2}
                                                aria-label={`${taskName} 성취수준 ${lIdx + 1} 진술`}
                                                maxLength={10000}
                                                value={lv.description}
                                                onChange={(e) =>
                                                  patchDetail({
                                                    standard_levels: levelRows.map((r, k) =>
                                                      k === lIdx
                                                        ? { ...r, description: e.target.value }
                                                        : r,
                                                    ),
                                                  })
                                                }
                                              />
                                            </td>
                                            {!disabled && (
                                              <td className="doc-row-action-cell">
                                                <button
                                                  type="button"
                                                  className="doc-row-remove no-print"
                                                  aria-label={`성취수준 ${lIdx + 1} 삭제`}
                                                  onClick={() =>
                                                    patchDetail({
                                                      standard_levels: levelRows.filter(
                                                        (_, k) => k !== lIdx,
                                                      ),
                                                    })
                                                  }
                                                >
                                                  ×
                                                </button>
                                              </td>
                                            )}
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                ) : (
                                  <p className="doc-std-levels-empty">
                                    등록된 성취기준별 성취수준이 없습니다.
                                  </p>
                                )}
                                {!disabled && (
                                  <div className="doc-std-levels-actions no-print">
                                    <button
                                      type="button"
                                      className="doc-inline-add"
                                      onClick={() => setLevelRefItemId(item.id)}
                                    >
                                      공식 성취수준 불러오기
                                    </button>
                                    {levelRows.length < 50 && (
                                      <button
                                        type="button"
                                        className="doc-inline-add"
                                        onClick={() =>
                                          patchDetail({
                                            standard_levels: [
                                              ...levelRows,
                                              {
                                                label: "",
                                                description: "",
                                                standard_id: taskStandards[0]?.id ?? null,
                                                origin: { kind: "teacher" },
                                              },
                                            ],
                                          })
                                        }
                                      >
                                        + 수준 행 추가
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Row 5: 교과 역량 (Checkboxes) */}
                          <tr>
                            <th scope="row">교과 역량</th>
                            <td colSpan={5} className="doc-checkbox-cell">
                              <div className="doc-checkbox-grid" role="group" aria-label={`${taskName} 교과 역량`}>
                                {subjectCompetencyPresets.map((preset) => {
                                  const checked = compSelection.selected.includes(preset);
                                  return (
                                    <label key={preset} className="doc-checkbox-item" data-checked={checked || undefined}>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={disabled}
                                        onChange={() => togglePreset("competencies", preset)}
                                      />
                                      <span>{preset}</span>
                                    </label>
                                  );
                                })}
                                {compSelection.custom.map((custom) => (
                                  <label key={custom} className="doc-checkbox-item" data-checked="true">
                                    <input
                                      type="checkbox"
                                      checked
                                      disabled={disabled}
                                      onChange={() =>
                                        patchDetail({
                                          competencies: formatPresetSelections(
                                            compSelection.selected,
                                            compSelection.custom.filter((c) => c !== custom),
                                          ),
                                        })
                                      }
                                    />
                                    <span>{custom}</span>
                                  </label>
                                ))}
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Seamless Integrated Rubric Matrix right inside the same unified task container */}
                      <OperatingRubric
                        item={item}
                        weighted={weighted}
                        update={patch}
                        disabled={disabled}
                        embedded
                      />
                    </div>
                  </article>
                );
              })
            )}
          </section>

          {/* 기타 학교별 평가계획 항목 */}
          {showAdditional && (
            <section id="doc-additional" tabIndex={-1} className="doc-section">
              <h3 className="doc-section-heading">
                <span className="doc-num">Ⅵ</span> 기타 평가계획 항목
              </h3>
              <div className="doc-additional-body">
                {detail.additional.map((row, idx) => (
                  <div key={idx} className="doc-additional-item">
                    <div className="doc-additional-head">
                      <input
                        type="text"
                        className="doc-additional-title"
                        aria-label={`추가 항목 ${idx + 1} 제목`}
                        placeholder="항목 제목"
                        maxLength={160}
                        value={row.label}
                        onChange={(e) =>
                          change({
                            detail: {
                              ...detail,
                              additional: detail.additional.map((r, n) =>
                                n === idx ? { ...r, label: e.target.value } : r,
                              ),
                            },
                          })
                        }
                      />
                      {!disabled && (
                        <button
                          type="button"
                          className="doc-row-remove no-print"
                          aria-label={`추가 항목 ${idx + 1} 삭제`}
                          onClick={() =>
                            change({
                              detail: {
                                ...detail,
                                additional: detail.additional.filter((_, n) => n !== idx),
                              },
                            })
                          }
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      aria-label={`추가 항목 ${idx + 1} 내용`}
                      placeholder="내용을 입력하세요."
                      maxLength={10000}
                      value={row.description}
                      onChange={(e) =>
                        change({
                          detail: {
                            ...detail,
                            additional: detail.additional.map((r, n) =>
                              n === idx ? { ...r, description: e.target.value } : r,
                            ),
                          },
                        })
                      }
                    />
                  </div>
                ))}
                {!disabled && detail.additional.length < 30 && (
                  <button
                    type="button"
                    className="doc-inline-add no-print"
                    onClick={() =>
                      change({
                        detail: {
                          ...detail,
                          additional: [...detail.additional, { label: "", description: "" }],
                        },
                      })
                    }
                  >
                    + 학교별 평가계획 항목 추가
                  </button>
                )}
                <div className="doc-notes-block">
                  <label>
                    <span>평가계획 비고</span>
                    <textarea
                      rows={2}
                      value={ev.notes}
                      maxLength={5000}
                      placeholder="기타 안내 및 비고 사항"
                      onChange={(e) => change({ notes: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            </section>
          )}
        </fieldset>
      </div>

      {/* Mobile On-Demand Document TOC Sheet */}
      <Modal
        open={mobileTocOpen}
        onOpenChange={setMobileTocOpen}
        presentation="sheet"
        title="문서 목차"
        description="이동할 항목을 선택하세요."
      >
        {renderTocList()}
      </Modal>

      {/* School Common Assessment Rules Drawer */}
      {c.year && (
        <Drawer
          open={rulesModalOpen}
          onOpenChange={setRulesModalOpen}
          title="학교 공통 평가 기준 및 성취율"
          size="lg"
          trackFormChanges={false}
        >
          <SchoolAssessmentRulesReference
            workspace={c.workspace.id}
            yearId={c.year.id}
            year={c.year.year}
            evaluation={ev}
            editable={!disabled}
            onApplyBands={(score_bands) => {
              change({ detail: { ...detail, score_bands } });
              setRulesModalOpen(false);
            }}
          />
        </Drawer>
      )}

      {/* Area Achievement Level National Reference Drawer */}
      <Drawer
        open={areaReferenceOpen}
        onOpenChange={setAreaReferenceOpen}
        title="영역별 성취수준 참고 자료"
        size="lg"
        trackFormChanges={false}
      >
        <NationalReferenceBrowser
          context={c}
          subject={course.subject_name}
          grade={course.grade}
          mode="areas"
          editable={!disabled}
        />
      </Drawer>

      {/* Standard Picker Drawer for a Task */}
      {standardModalItem && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open) setStandardModalItemId(null);
          }}
          title={`${standardModalItem.name || "평가과제"} · 성취기준 선택`}
          description="국가 공통 자료를 참고하거나 기존 학교 등록 자료를 선택하세요."
          size="lg"
          trackFormChanges={false}
        >
          <StandardPicker
            context={c}
            subject={course.subject_name}
            grade={course.grade}
            disabled={disabled}
            value={standardModalItem.standard_ids}
            onChange={(ids) =>
              updateItem(standardModalItem, changeAssessmentStandards(standardModalItem, ids))
            }
            label="성취기준 선택"
            showDescriptions
            inline
            onDone={() => setStandardModalItemId(null)}
            onResolvedStandard={(s) =>
              remember((prev) => (prev.some((t) => t.id === s.id) ? prev : [...prev, s]))
            }
          />
        </Drawer>
      )}

      {/* Official Standard Achievement Levels Lookup Drawer */}
      {levelRefItem && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open) setLevelRefItemId(null);
          }}
          title={`${levelRefItem.name || "평가과제"} · 성취기준별 성취수준 불러오기`}
          size="lg"
          trackFormChanges={false}
          footer={
            <Button type="button" onClick={() => setLevelRefItemId(null)}>
              닫기
            </Button>
          }
        >
          <div className="form-stack">
            <NationalReferenceBrowser
              context={c}
              subject={course.subject_name}
              grade={course.grade}
              mode="levels"
              selectedStandards={standards.filter((s) => levelRefItem.standard_ids.includes(s.id))}
              levelRows={levelRefItem.detail?.standard_levels ?? []}
              onLevels={(standard_levels) =>
                updateItem(levelRefItem, {
                  detail: { ...emptyDetail(), ...levelRefItem.detail, standard_levels },
                })
              }
              editable={!disabled}
            />
          </div>
        </Drawer>
      )}

      {/* Secondary Task Options Drawer (stages, written/response breakdown, score policy, legacy links) */}
      {optionsModalItem && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open) setOptionsModalItemId(null);
          }}
          title={`${optionsModalItem.name || "평가과제"} · 세부 운영 및 배점 설정`}
          size="lg"
          trackFormChanges={false}
          footer={
            <Button type="button" onClick={() => setOptionsModalItemId(null)}>
              닫기
            </Button>
          }
        >
          <div className="form-stack">
            <AssessmentDesign
              item={optionsModalItem}
              name={optionsModalItem.name || "평가과제"}
              editable={!disabled}
              onChange={(patch) => updateItem(optionsModalItem, patch)}
            />
            <AssessmentTaskOptions
              item={optionsModalItem}
              index={ev.items.findIndex((a) => a.id === optionsModalItem.id)}
              editable={!disabled}
              weighted={weighted}
              change={(patch) => updateItem(optionsModalItem, patch)}
            />
            {!table && (
              <AssessmentSchedule
                item={optionsModalItem}
                units={projected.units}
                calendar={linkedTeachingCalendar(c, semester, course.grade)}
                editable={!disabled && props.lessonSource === "legacy"}
                lessonLinkSource={props.lessonSource}
                onChange={(units) => {
                  setHistory({ version: course.version, entries: [] });
                  onChange({ ...doc, units });
                }}
                onOpen={props.onLesson}
                onOpenTable={() => props.onLesson("")}
              />
            )}
            <label>
              평가 유의사항 / 비고
              <textarea
                rows={2}
                maxLength={3000}
                disabled={disabled}
                value={optionsModalItem.notes}
                onChange={(e) => updateItem(optionsModalItem, { notes: e.target.value })}
              />
            </label>
          </div>
        </Drawer>
      )}

      {/* Lesson Week Linkage Drawer */}
      {linking && table && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open) setLinking(null);
          }}
          size="sm"
          title={`${linking.item.name || "과제"} · 관련 수업 주차 연결`}
          footer={
            <>
              <Button type="button" variant="outline" onClick={() => setLinking(null)}>
                취소
              </Button>
              <Button
                type="button"
                disabled={disabled}
                onClick={() => {
                  onTable(linkWeeks(table, linking.item.id, new Set(linking.selected)));
                  setLinking(null);
                }}
              >
                주차 연결 적용 ({linking.selected.length})
              </Button>
            </>
          }
        >
          <div className="form-stack">
            <p className="muted-small">
              여러 주를 선택할 수 있습니다. 평가 차시와 직접 작성한 문장은 유지됩니다.
            </p>
            {weeks.map((w) => (
              <label key={w.id} className="op-choice">
                <input
                  type="checkbox"
                  checked={linking.selected.includes(w.id)}
                  onChange={(e) =>
                    setLinking({
                      ...linking,
                      selected: e.target.checked
                        ? [...linking.selected, w.id]
                        : linking.selected.filter((id) => id !== w.id),
                    })
                  }
                />
                {w.label}　{w.title || w.period}
              </label>
            ))}
          </div>
        </Drawer>
      )}
    </div>
  );
}
