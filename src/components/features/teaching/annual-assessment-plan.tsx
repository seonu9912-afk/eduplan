"use client";

import { useState } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { ReaderMoreMenu } from "../reader-controls";
import { StandardPicker } from "./standards-picker";
import { DocumentNumber } from "./operating-rubric";
import { assessmentComposition, assessmentTypes } from "@/lib/assessment-composition";
import { changeAssessmentStandards } from "@/lib/teaching-authoring";
import { emptyAssessment, type AssessmentItem, type TeachingDocument } from "@/lib/teaching";
import { updateEvaluation, type Evaluation } from "@/lib/operating-plan";
import type { Context, Row } from "@/lib/models";

const typeDisplayLabel = (t: AssessmentItem["type"]) =>
  t === "정기시험" ? "지필평가(정기시험)" : t;

type Props = {
  context: Context;
  course: Row<"teaching_courses">;
  doc: TeachingDocument;
  disabled: boolean;
  onChange: (doc: TeachingDocument) => void;
  onOpenSemesterAssessment: (semester: 1 | 2, itemId?: string) => void;
};

export function AnnualAssessmentPlan({
  context: c,
  course,
  doc,
  disabled,
  onChange,
  onOpenSemesterAssessment,
}: Props) {
  const [resolved, setResolved] = useState<Row<"achievement_standards">[]>([]);
  const [standardTarget, setStandardTarget] = useState<{
    semester: 1 | 2;
    itemId: string;
  } | null>(null);

  const standards = [
    ...(c.teaching?.standards ?? []),
    ...resolved.filter((s) => !(c.teaching?.standards ?? []).some((t) => t.id === s.id)),
  ];
  const standardContext = c.teaching
    ? { ...c, teaching: { ...c.teaching, standards } }
    : c;
  const standardById = new Map(standards.map((s) => [s.id, s]));

  const evalBySemester = (sem: 1 | 2): Evaluation | undefined =>
    doc.evaluations.find((ev) => ev.semester === sem);

  const hasDetailedData = (item: AssessmentItem) =>
    item.rubric.length > 0 ||
    (item.detail?.standard_levels?.length ?? 0) > 0 ||
    !!item.detail?.methods?.trim() ||
    !!item.detail?.competencies?.trim() ||
    !!item.task?.trim() ||
    !!item.evidence?.trim();

  const patchEvaluation = (sem: 1 | 2, patch: Partial<Evaluation>) => {
    if (disabled) return;
    const ev = evalBySemester(sem);
    if (!ev) return;
    onChange(updateEvaluation(doc, { ...ev, ...patch }));
  };

  const updateItem = (sem: 1 | 2, itemId: string, patch: Partial<AssessmentItem>) => {
    const ev = evalBySemester(sem);
    if (!ev) return;
    patchEvaluation(sem, {
      items: ev.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
    });
  };

  const addTask = (sem: 1 | 2) => {
    if (disabled) return;
    const ev = evalBySemester(sem);
    if (!ev || ev.items.length >= 200) return;
    const created: AssessmentItem = {
      ...emptyAssessment(),
      type: "수행평가",
      points: 100,
    };
    patchEvaluation(sem, { items: [...ev.items, created] });
  };

  const moveTask = (sem: 1 | 2, index: number, delta: -1 | 1) => {
    if (disabled) return;
    const ev = evalBySemester(sem);
    if (!ev) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= ev.items.length) return;
    const items = [...ev.items];
    const [moved] = items.splice(index, 1);
    items.splice(nextIdx, 0, moved);
    patchEvaluation(sem, { items });
  };

  const deleteTask = async (sem: 1 | 2, item: AssessmentItem) => {
    if (disabled) return;
    const ev = evalBySemester(sem);
    if (!ev) return;
    const linkedUnitCount = doc.units.filter((u) =>
      (u.assessment_links ?? []).some((l) => l.assessment_id === item.id),
    ).length;
    const detailsWarn = hasDetailedData(item)
      ? " 작성된 수행평가 세부계획과 루브릭도 함께 삭제됩니다."
      : "";
    const linksWarn = linkedUnitCount
      ? ` 교수학습계획 ${linkedUnitCount}개 주차의 평가 연계도 함께 해제됩니다.`
      : "";
    const confirmed = await confirmDialog({
      title: `‘${item.name || "이름 없는 평가과제"}’을(를) 삭제할까요?`,
      description: `${sem}학기 평가계획에서 제거됩니다.${detailsWarn}${linksWarn}`,
      confirmLabel: "삭제",
      tone: "destructive",
    });
    if (!confirmed) return;
    patchEvaluation(sem, { items: ev.items.filter((a) => a.id !== item.id) });
  };

  const moveSemester = async (fromSem: 1 | 2, item: AssessmentItem) => {
    if (disabled) return;
    const toSem: 1 | 2 = fromSem === 1 ? 2 : 1;
    const sourceEv = evalBySemester(fromSem);
    const targetEv = evalBySemester(toSem);
    if (!sourceEv || !targetEv || targetEv.items.length >= 200) return;
    const warn =
      hasDetailedData(item) ||
      doc.units.some((u) => (u.assessment_links ?? []).some((l) => l.assessment_id === item.id))
        ? " 기존 세부계획과 루브릭은 이동 후에도 유지되지만, 이전 학기 교수학습계획과의 연계는 다시 확인해야 합니다."
        : "";
    const confirmed = await confirmDialog({
      title: `‘${item.name || "이름 없는 평가과제"}’을(를) ${toSem}학기로 이동할까요?`,
      description: `${fromSem}학기에서 ${toSem}학기 평가계획으로 이동합니다.${warn}`,
      confirmLabel: `${toSem}학기로 이동`,
    });
    if (!confirmed) return;
    let nextDoc = updateEvaluation(doc, {
      ...sourceEv,
      items: sourceEv.items.filter((a) => a.id !== item.id),
    });
    const nextTarget = nextDoc.evaluations.find((ev) => ev.semester === toSem) ?? targetEv;
    nextDoc = updateEvaluation(nextDoc, {
      ...nextTarget,
      items: [...nextTarget.items, item],
    });
    onChange(nextDoc);
  };

  const activePickerItem = standardTarget
    ? evalBySemester(standardTarget.semester)?.items.find((a) => a.id === standardTarget.itemId)
    : undefined;

  const semesters: (1 | 2)[] = [1, 2];

  return (
    <div className="annual-assessment-plan" aria-label="연간 평가계획">
      <header className="annual-plan-header">
        <div>
          <h2>
            {c.year?.year}학년도 {course.grade}학년 {course.subject_name} 연간 평가계획
          </h2>
          <p className="muted-small">
            {course.semester === 0
              ? "1·2학기 평가과제를 한 화면에서 설계합니다. 등록한 평가과제는 각 학기 평가계획과 교수학습계획에 자동으로 연동됩니다."
              : `${course.semester}학기 평가과제를 설계합니다. 등록한 평가과제는 ${course.semester}학기 평가계획과 교수학습계획에 자동으로 연동됩니다.`}
          </p>
        </div>
        <div className="annual-plan-meta">
          <span>지도교사 <strong>{course.teacher_name}</strong></span>
          {doc.report?.weekly_hours != null && (
            <span>주당 시수 <strong>{doc.report.weekly_hours}시간</strong></span>
          )}
        </div>
      </header>

      <div className="annual-plan-semesters">
        {semesters.map((sem) => {
          const ev = evalBySemester(sem);
          if (!ev) {
            return (
              <section key={sem} className="annual-semester-block annual-semester-unavailable">
                <div className="annual-semester-head">
                  <h3>{sem}학기 평가계획</h3>
                  <span className="muted-small">
                    이 문서는 {course.semester}학기 단독 문서입니다. 1·2학기 통합 관리는 연간 문서에서 이용할 수 있습니다.
                  </span>
                </div>
              </section>
            );
          }

          const comp = assessmentComposition(ev);
          const weighted = comp.weighted;
          const canMoveAcrossSemesters = doc.evaluations.length === 2;

          return (
            <section
              key={sem}
              className="annual-semester-block"
              aria-label={`${sem}학기 연간 평가계획`}
            >
              <div className="annual-semester-head">
                <div className="annual-semester-title">
                  <h3>{sem}학기</h3>
                  <span className="annual-semester-count">{ev.items.length}개 과제</span>
                  {weighted ? (
                    <span
                      className="annual-ratio-badge"
                      data-state={comp.state === "complete" ? "ok" : comp.state === "over" ? "over" : "pending"}
                    >
                      반영 비율 합계 {comp.sum ?? 0}%
                      {comp.state === "complete"
                        ? " (100% 충족)"
                        : comp.state === "over"
                          ? " (100% 초과)"
                          : ""}
                    </span>
                  ) : (
                    <span className="annual-ratio-badge" data-state="neutral">
                      비율 없는 평가
                    </span>
                  )}
                </div>
                <div className="annual-semester-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onOpenSemesterAssessment(sem)}
                  >
                    {sem}학기 세부 평가계획
                    <ExternalLink size={14} aria-hidden="true" />
                  </Button>
                  {!disabled && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={ev.items.length >= 200}
                      onClick={() => addTask(sem)}
                    >
                      <Plus size={15} aria-hidden="true" />
                      평가과제 추가
                    </Button>
                  )}
                </div>
              </div>

              <div className="annual-table-scroll">
                <table className="annual-plan-table" aria-label={`${sem}학기 평가과제 표`}>
                  <colgroup>
                    <col style={{ width: "22%" }} />
                    <col style={{ width: "14%" }} />
                    <col style={{ width: "11%" }} />
                    <col style={{ width: "9%" }} />
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "14%" }} />
                    <col style={{ width: "18%" }} />
                    {!disabled && <col style={{ width: "44px" }} />}
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">평가과제명</th>
                      <th scope="col">평가 종류</th>
                      <th scope="col">평가 시기</th>
                      <th scope="col">반영 비율</th>
                      <th scope="col">만점</th>
                      <th scope="col">관련 성취기준</th>
                      <th scope="col">평가 내용</th>
                      {!disabled && <th scope="col" aria-label="작업" />}
                    </tr>
                  </thead>
                  <tbody>
                    {ev.items.length === 0 ? (
                      <tr>
                        <td colSpan={disabled ? 7 : 8} className="annual-table-empty">
                          등록된 {sem}학기 평가과제가 없습니다.
                          {!disabled && " 상단의 ‘평가과제 추가’ 버튼으로 과제를 설계하세요."}
                        </td>
                      </tr>
                    ) : (
                      ev.items.map((item, idx) => {
                        const codes = item.standard_ids
                          .map((id) => standardById.get(id)?.code)
                          .filter(Boolean);
                        return (
                          <tr key={item.id}>
                            <td>
                              <input
                                type="text"
                                className="annual-cell-input annual-cell-title"
                                aria-label={`${sem}학기 ${idx + 1}번 평가과제명`}
                                placeholder="예: 품사, 한 학기 한 권 읽기"
                                maxLength={200}
                                disabled={disabled}
                                value={item.name}
                                onChange={(e) => updateItem(sem, item.id, { name: e.target.value })}
                              />
                            </td>
                            <td>
                              <select
                                className="annual-cell-select"
                                aria-label={`${sem}학기 ${idx + 1}번 평가 종류`}
                                disabled={disabled}
                                value={item.type}
                                onChange={(e) =>
                                  updateItem(sem, item.id, {
                                    type: e.target.value as AssessmentItem["type"],
                                  })
                                }
                              >
                                {assessmentTypes.map((t) => (
                                  <option key={t} value={t}>
                                    {typeDisplayLabel(t)}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                type="text"
                                className="annual-cell-input annual-cell-center"
                                aria-label={`${sem}학기 ${idx + 1}번 평가 시기`}
                                placeholder="3월, 수시"
                                maxLength={100}
                                disabled={disabled}
                                value={item.period}
                                onChange={(e) => updateItem(sem, item.id, { period: e.target.value })}
                              />
                            </td>
                            <td className="annual-cell-num">
                              {weighted ? (
                                <div className="annual-num-wrap">
                                  <DocumentNumber
                                    name={`${sem}학기 ${idx + 1}번 반영 비율`}
                                    value={item.ratio}
                                    max={100}
                                    disabled={disabled}
                                    onChange={(ratio) => updateItem(sem, item.id, { ratio })}
                                  />
                                  <span>%</span>
                                </div>
                              ) : (
                                <span className="muted-small">—</span>
                              )}
                            </td>
                            <td className="annual-cell-num">
                              {weighted ? (
                                <DocumentNumber
                                  name={`${sem}학기 ${idx + 1}번 만점`}
                                  value={item.points}
                                  max={10000}
                                  disabled={disabled}
                                  onChange={(points) => updateItem(sem, item.id, { points })}
                                />
                              ) : (
                                <span className="muted-small">—</span>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="annual-standards-trigger"
                                disabled={disabled}
                                onClick={() => setStandardTarget({ semester: sem, itemId: item.id })}
                              >
                                {codes.length > 0
                                  ? codes.join(", ")
                                  : item.standard_ids.length > 0
                                    ? `${item.standard_ids.length}개 연결`
                                    : "선택"}
                              </button>
                            </td>
                            <td>
                              <input
                                type="text"
                                className="annual-cell-input"
                                aria-label={`${sem}학기 ${idx + 1}번 평가 내용`}
                                placeholder="평가 단원·내용"
                                maxLength={3000}
                                disabled={disabled}
                                value={item.detail?.unit_content || item.element}
                                onChange={(e) =>
                                  updateItem(sem, item.id, {
                                    element: e.target.value,
                                    detail: item.detail
                                      ? { ...item.detail, unit_content: e.target.value }
                                      : undefined,
                                  })
                                }
                              />
                            </td>
                            {!disabled && (
                              <td className="annual-cell-actions">
                                <ReaderMoreMenu label={`${item.name || `${idx + 1}번 과제`} 작업`}>
                                  {(close) => (
                                    <>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => {
                                          close();
                                          onOpenSemesterAssessment(sem, item.id);
                                        }}
                                      >
                                        <ExternalLink size={14} aria-hidden="true" />
                                        세부계획 편집
                                      </Button>
                                      {idx > 0 && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          onClick={() => {
                                            close();
                                            moveTask(sem, idx, -1);
                                          }}
                                        >
                                          <ArrowUp size={14} aria-hidden="true" />
                                          위로 이동
                                        </Button>
                                      )}
                                      {idx < ev.items.length - 1 && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          onClick={() => {
                                            close();
                                            moveTask(sem, idx, 1);
                                          }}
                                        >
                                          <ArrowDown size={14} aria-hidden="true" />
                                          아래로 이동
                                        </Button>
                                      )}
                                      {canMoveAcrossSemesters && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          onClick={() => {
                                            close();
                                            void moveSemester(sem, item);
                                          }}
                                        >
                                          <ArrowLeftRight size={14} aria-hidden="true" />
                                          {sem === 1 ? "2학기로 이동" : "1학기로 이동"}
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => {
                                          close();
                                          void deleteTask(sem, item);
                                        }}
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                        과제 삭제
                                      </Button>
                                    </>
                                  )}
                                </ReaderMoreMenu>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {ev.items.length > 0 && weighted && (
                    <tfoot>
                      <tr>
                        <th scope="row" colSpan={3}>
                          {sem}학기 합계
                        </th>
                        <td className="annual-cell-num">
                          <strong
                            className={
                              comp.state === "complete"
                                ? "annual-sum-ok"
                                : comp.state === "over"
                                  ? "annual-sum-over"
                                  : ""
                            }
                          >
                            {comp.sum ?? 0}%
                          </strong>
                        </td>
                        <td colSpan={disabled ? 3 : 4} className="annual-tfoot-note">
                          {comp.state === "complete"
                            ? "반영 비율 합계가 100%입니다."
                            : "작성 중에는 100%가 아니더라도 임시 저장할 수 있습니다."}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {standardTarget && activePickerItem && (
        <Drawer
          open
          onOpenChange={(open) => {
            if (!open) setStandardTarget(null);
          }}
          title={`${activePickerItem.name || "평가과제"} · 관련 성취기준 선택`}
          description="국가 공통 자료를 참고하거나 기존 학교 등록 자료를 선택하세요."
          size="lg"
          trackFormChanges={false}
        >
          <StandardPicker
            context={standardContext}
            subject={course.subject_name}
            grade={course.grade}
            disabled={disabled}
            value={activePickerItem.standard_ids}
            onChange={(ids) =>
              updateItem(
                standardTarget.semester,
                activePickerItem.id,
                changeAssessmentStandards(activePickerItem, ids),
              )
            }
            label="관련 성취기준 선택"
            showDescriptions
            inline
            onDone={() => setStandardTarget(null)}
            onResolvedStandard={(s) =>
              setResolved((prev) => (prev.some((t) => t.id === s.id) ? prev : [...prev, s]))
            }
          />
        </Drawer>
      )}
    </div>
  );
}
