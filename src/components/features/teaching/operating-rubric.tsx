"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Merge, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { ReaderMoreMenu } from "../reader-controls";
import { emptyRubric, type AssessmentItem, type RubricElement } from "@/lib/teaching";
import { mergeRubricLevels, minimumLevelTotal, rubricSummary } from "@/lib/rubric-authoring";
import {
  deductionUnits,
  getRubricScoringMode,
  hasScoringContent,
  rubricElementBounds,
  rubricScoringModeLabels,
  switchRubricScoringMode,
  type DeductionUnit,
  type RubricScoringMode,
} from "@/lib/rubric-scoring";
import { RubricScoreDialog } from "./rubric-score-dialog";

export function DocumentNumber({
  name,
  value,
  onChange,
  max = 10000,
  disabled,
  placeholder,
}: {
  disabled?: boolean;
  name: string;
  value?: number | null;
  onChange: (n: number | null) => void;
  max?: number;
  placeholder?: string;
}) {
  return (
    <input
      type="number"
      disabled={disabled}
      aria-label={name}
      placeholder={placeholder}
      min={0}
      max={max}
      step="any"
      value={value ?? ""}
      onChange={(e) => {
        if (e.target.value === "") onChange(null);
        else if (
          Number.isFinite(e.target.valueAsNumber) &&
          e.target.valueAsNumber >= 0 &&
          e.target.valueAsNumber <= max
        )
          onChange(e.target.valueAsNumber);
      }}
    />
  );
}

/** Creates a default level-based rubric row with 4 standard horizontal levels (matching HWPX). */
export function createDefaultLevelRubric(): RubricElement {
  return {
    ...emptyRubric(),
    levels: [
      { id: crypto.randomUUID(), label: "수준 1", description: "", points: null },
      { id: crypto.randomUUID(), label: "수준 2", description: "", points: null },
      { id: crypto.randomUUID(), label: "수준 3", description: "", points: null },
      { id: crypto.randomUUID(), label: "수준 4", description: "", points: null },
    ],
  };
}

/**
 * Renders the HWPX-style rubric section (header, multi-mode rows, total/minimum footer)
 * directly inside the unified performance task table.
 */
export function OperatingRubric({
  item,
  weighted,
  update,
  disabled,
  embedded = false,
}: {
  item: AssessmentItem;
  weighted: boolean;
  update: (patch: Partial<AssessmentItem>) => void;
  disabled: boolean;
  embedded?: boolean;
}) {
  const [scoreDialogId, setScoreDialogId] = useState("");
  const { rubric, stages = [] } = item;
  const selectedForScores = rubric.find((r) => r.id === scoreDialogId);

  const patchRow = (targetId: string, value: Partial<RubricElement>) =>
    update({
      rubric: rubric.map((row) => (row.id === targetId ? { ...row, ...value } : row)),
    });

  const replaceRow = (targetId: string, next: RubricElement) =>
    update({
      rubric: rubric.map((row) => (row.id === targetId ? next : row)),
    });

  const moveRow = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= rubric.length) return;
    const next = [...rubric];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    update({ rubric: next });
  };

  const removeRow = async (row: RubricElement) => {
    if (
      !(await confirmDialog({
        title: "평가요소를 삭제할까요?",
        description: `‘${row.element || "이름 없는 평가요소"}’와 해당 평가 기준이 삭제됩니다.`,
        confirmLabel: "삭제",
        tone: "destructive",
      }))
    ) {
      return;
    }
    update({ rubric: rubric.filter((x) => x.id !== row.id) });
  };

  const changeMode = async (row: RubricElement, nextMode: RubricScoringMode) => {
    if (getRubricScoringMode(row) === nextMode) return;
    if (hasScoringContent(row)) {
      const ok = await confirmDialog({
        title: `채점 방식을 ‘${rubricScoringModeLabels[nextMode]}’(으)로 변경할까요?`,
        description: "현재 작성된 평가 기준 내용은 새 채점 방식으로 초기화됩니다.",
        confirmLabel: "변경",
        tone: "destructive",
      });
      if (!ok) return;
    }
    replaceRow(row.id, switchRubricScoringMode(row, nextMode));
  };

  const addRow = () => {
    if (disabled || rubric.length >= 100) return;
    update({ rubric: [...rubric, createDefaultLevelRubric()] });
  };

  const summary = rubricSummary(rubric, item.points, weighted);
  const minTotal = minimumLevelTotal(rubric);

  // Compute consecutive stage grouping for vertical stage cell merging.
  const stageSpans = rubric.map((row, idx) => {
    if (!row.stage_id) return { skip: false, span: 1 };
    if (idx > 0 && rubric[idx - 1].stage_id === row.stage_id) {
      return { skip: true, span: 0 };
    }
    let span = 1;
    while (idx + span < rubric.length && rubric[idx + span].stage_id === row.stage_id) {
      span++;
    }
    return { skip: false, span };
  });

  const stageLabelFor = (row: RubricElement, idx: number) => {
    if (row.stage_id) {
      const stIndex = stages.findIndex((s) => s.id === row.stage_id);
      if (stIndex >= 0) {
        return stages[stIndex].title || String(stIndex + 1);
      }
    }
    return String(idx + 1);
  };

  const content = (
    <div className={embedded ? "doc-rubric-embedded" : "doc-rubric-standalone"}>
      <div className="doc-rubric-scroll">
        <table
          className="doc-rubric-table"
          aria-label={`${item.name || "평가과제"} 평가 기준 및 배점`}
        >
          <colgroup>
            <col style={{ width: "54px" }} />
            {weighted && <col style={{ width: "64px" }} />}
            <col style={{ width: "136px" }} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">단계</th>
              {weighted && <th scope="col">배점</th>}
              <th scope="col">평가요소</th>
              <th scope="col">평가 기준 및 배점</th>
            </tr>
          </thead>
          <tbody>
            {rubric.length === 0 ? (
              <tr>
                <td colSpan={weighted ? 4 : 3} className="doc-rubric-empty">
                  등록된 평가요소가 없습니다.
                  {!disabled && " 아래 ‘+ 평가요소 추가’로 수준별 평가 기준을 바로 작성하세요."}
                </td>
              </tr>
            ) : (
              rubric.map((row, idx) => {
                const mode = getRubricScoringMode(row);
                const bounds = rubricElementBounds(row, weighted);
                const stageMeta = stageSpans[idx];
                const prefix = `${idx + 1}번 요소 `;

                const editLevel = (
                  levelIdx: number,
                  patchLevel: Partial<RubricElement["levels"][number]>,
                ) =>
                  patchRow(row.id, {
                    levels: row.levels.map((l, j) => (j === levelIdx ? { ...l, ...patchLevel } : l)),
                  });

                const addLevel = () => {
                  if (row.levels.length >= 50) return;
                  patchRow(row.id, {
                    levels: [
                      ...row.levels,
                      {
                        id: crypto.randomUUID(),
                        label: `수준 ${row.levels.length + 1}`,
                        description: "",
                        points: null,
                      },
                    ],
                  });
                };

                const removeLastLevel = () => {
                  if (row.levels.length <= 1) return;
                  patchRow(row.id, { levels: row.levels.slice(0, -1) });
                };

                const mergeLastLevels = () => {
                  if (row.levels.length < 2) return;
                  const merged = mergeRubricLevels(row.levels, row.levels.length - 2);
                  if (merged) patchRow(row.id, { levels: merged });
                };

                return (
                  <tr key={row.id} className="doc-rubric-row" data-scoring-mode={mode}>
                    {!stageMeta.skip && (
                      <td className="doc-rubric-stage" rowSpan={stageMeta.span}>
                        {stageLabelFor(row, idx)}
                      </td>
                    )}
                    {weighted && (
                      <td className="doc-rubric-points">
                        <DocumentNumber
                          name={`${prefix}배점`}
                          disabled={disabled}
                          value={row.points}
                          onChange={(points) => {
                            if (mode === "deduction" && row.scoring?.mode === "deduction") {
                              patchRow(row.id, {
                                points,
                                scoring: { ...row.scoring, base_points: points },
                              });
                            } else if (mode === "free" && row.scoring?.mode === "free") {
                              patchRow(row.id, {
                                points,
                                scoring: { ...row.scoring, max_points: points },
                              });
                            } else {
                              patchRow(row.id, { points });
                            }
                          }}
                        />
                        {(bounds.maxMismatch || bounds.invalidScores > 0) && (
                          <span className="doc-rubric-warn" title="배점과 채점 기준 최고점을 확인하세요">
                            확인
                          </span>
                        )}
                      </td>
                    )}
                    <td className="doc-rubric-element">
                      <div className="doc-rubric-element-inner">
                        <textarea
                          rows={2}
                          aria-label={`${prefix}평가요소`}
                          maxLength={200}
                          placeholder="평가요소"
                          disabled={disabled}
                          value={row.element}
                          onChange={(e) => patchRow(row.id, { element: e.target.value })}
                        />
                        {mode !== "levels" && (
                          <span className="doc-rubric-mode-tag">{rubricScoringModeLabels[mode]}</span>
                        )}
                        {!disabled && (
                          <div className="doc-rubric-row-menu no-print">
                            <ReaderMoreMenu label={`${row.element || `${idx + 1}번 요소`} 설정`}>
                              {(close) => (
                                <>
                                  <div className="ep-page-more-note">채점 방식</div>
                                  {(["levels", "deduction", "cumulative", "free"] as const).map((m) => (
                                    <Button
                                      key={m}
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      aria-pressed={mode === m}
                                      onClick={() => {
                                        close();
                                        void changeMode(row, m);
                                      }}
                                    >
                                      {mode === m ? "✓ " : ""}
                                      {rubricScoringModeLabels[m]}
                                    </Button>
                                  ))}
                                  {mode === "levels" && (
                                    <>
                                      <div className="ep-page-more-note">평가 기준 편집</div>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={row.levels.length >= 50}
                                        onClick={() => {
                                          close();
                                          addLevel();
                                        }}
                                      >
                                        <Plus size={14} aria-hidden="true" />
                                        평가 기준 열 추가
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={row.levels.length <= 1}
                                        onClick={() => {
                                          close();
                                          removeLastLevel();
                                        }}
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                        마지막 기준 열 삭제
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={row.levels.length < 2}
                                        onClick={() => {
                                          close();
                                          mergeLastLevels();
                                        }}
                                      >
                                        <Merge size={14} aria-hidden="true" />
                                        인접 기준 병합
                                      </Button>
                                      {weighted && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            close();
                                            setScoreDialogId(row.id);
                                          }}
                                        >
                                          <SlidersHorizontal size={14} aria-hidden="true" />
                                          배점 일괄 설정
                                        </Button>
                                      )}
                                    </>
                                  )}
                                  {stages.length > 0 && (
                                    <>
                                      <div className="ep-page-more-note">평가 단계</div>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => {
                                          close();
                                          patchRow(row.id, { stage_id: null });
                                        }}
                                      >
                                        {!row.stage_id ? "✓ " : ""}단계 미지정
                                      </Button>
                                      {stages.map((st, sIdx) => (
                                        <Button
                                          key={st.id}
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            close();
                                            patchRow(row.id, { stage_id: st.id });
                                          }}
                                        >
                                          {row.stage_id === st.id ? "✓ " : ""}
                                          {st.title || `${sIdx + 1}단계`}
                                        </Button>
                                      ))}
                                    </>
                                  )}
                                  <div className="ep-page-more-note">행 관리</div>
                                  {idx > 0 && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        close();
                                        moveRow(idx, -1);
                                      }}
                                    >
                                      <ArrowUp size={14} aria-hidden="true" />
                                      위로 이동
                                    </Button>
                                  )}
                                  {idx < rubric.length - 1 && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        close();
                                        moveRow(idx, 1);
                                      }}
                                    >
                                      <ArrowDown size={14} aria-hidden="true" />
                                      아래로 이동
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      close();
                                      void removeRow(row);
                                    }}
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                    평가요소 삭제
                                  </Button>
                                </>
                              )}
                            </ReaderMoreMenu>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Criteria & Scoring Cell */}
                    <td className="doc-rubric-criteria-cell">
                      {mode === "levels" && (
                        <div
                          className="doc-levels-matrix"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(1, row.levels.length)}, minmax(120px, 1fr))`,
                          }}
                        >
                          {row.levels.map((level, j) => (
                            <div key={level.id} className="doc-level-col">
                              <input
                                type="text"
                                className="doc-level-label"
                                aria-label={`${prefix}${j + 1}수준 명칭`}
                                placeholder={`수준 ${j + 1}`}
                                maxLength={80}
                                disabled={disabled}
                                value={level.label}
                                onChange={(e) => editLevel(j, { label: e.target.value })}
                              />
                              <textarea
                                className="doc-level-desc"
                                rows={3}
                                aria-label={`${prefix}${j + 1}수준 평가 기준`}
                                placeholder={`수준 ${j + 1} 기준`}
                                maxLength={3000}
                                disabled={disabled}
                                value={level.description}
                                onChange={(e) => editLevel(j, { description: e.target.value })}
                              />
                              {weighted && (
                                <div className="doc-level-score">
                                  <DocumentNumber
                                    name={`${prefix}${j + 1}수준 배점`}
                                    placeholder="배점"
                                    disabled={disabled}
                                    value={level.points}
                                    onChange={(points) => editLevel(j, { points })}
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {mode === "deduction" && row.scoring?.mode === "deduction" && (() => {
                        const sc = row.scoring;
                        const updateSc = (patch: Partial<typeof sc>) =>
                          patchRow(row.id, {
                            points: patch.base_points !== undefined ? patch.base_points : row.points,
                            scoring: { ...sc, ...patch },
                          });
                        return (
                          <div className="doc-mode-editor">
                            {weighted && (
                              <div className="doc-mode-bar">
                                <label>
                                  기본 배점
                                  <DocumentNumber
                                    name={`${prefix}기본 배점`}
                                    disabled={disabled}
                                    value={sc.base_points ?? row.points}
                                    onChange={(base_points) => updateSc({ base_points })}
                                  />
                                </label>
                                <label>
                                  최저점
                                  <DocumentNumber
                                    name={`${prefix}최저점`}
                                    disabled={disabled}
                                    value={sc.floor_points ?? null}
                                    onChange={(floor_points) => updateSc({ floor_points })}
                                  />
                                </label>
                                <label>
                                  최대 감점 한도
                                  <DocumentNumber
                                    name={`${prefix}최대 감점 한도`}
                                    disabled={disabled}
                                    value={sc.max_deduction ?? null}
                                    onChange={(max_deduction) => updateSc({ max_deduction })}
                                  />
                                </label>
                              </div>
                            )}
                            <div className="doc-mode-rules">
                              {sc.rules.map((rule, rIdx) => (
                                <div key={rule.id} className="doc-mode-rule-row">
                                  <input
                                    type="text"
                                    aria-label={`${prefix}감점 조건 ${rIdx + 1}`}
                                    placeholder="감점 조건 (예: 기한 미준수, 오탈자)"
                                    maxLength={500}
                                    disabled={disabled}
                                    value={rule.condition}
                                    onChange={(e) =>
                                      updateSc({
                                        rules: sc.rules.map((r, k) =>
                                          k === rIdx ? { ...r, condition: e.target.value } : r,
                                        ),
                                      })
                                    }
                                  />
                                  <select
                                    aria-label={`${prefix}감점 단위 ${rIdx + 1}`}
                                    disabled={disabled}
                                    value={rule.unit}
                                    onChange={(e) =>
                                      updateSc({
                                        rules: sc.rules.map((r, k) =>
                                          k === rIdx
                                            ? { ...r, unit: e.target.value as DeductionUnit }
                                            : r,
                                        ),
                                      })
                                    }
                                  >
                                    {deductionUnits.map((u) => (
                                      <option key={u} value={u}>
                                        {u}
                                      </option>
                                    ))}
                                  </select>
                                  {weighted && (
                                    <>
                                      <span className="doc-mode-sign">-</span>
                                      <DocumentNumber
                                        name={`${prefix}감점 점수 ${rIdx + 1}`}
                                        disabled={disabled}
                                        value={rule.deduction}
                                        onChange={(deduction) =>
                                          updateSc({
                                            rules: sc.rules.map((r, k) =>
                                              k === rIdx ? { ...r, deduction } : r,
                                            ),
                                          })
                                        }
                                      />
                                    </>
                                  )}
                                  {!disabled && sc.rules.length > 1 && (
                                    <button
                                      type="button"
                                      className="doc-mode-remove no-print"
                                      aria-label="감점 조건 삭제"
                                      onClick={() =>
                                        updateSc({ rules: sc.rules.filter((_, k) => k !== rIdx) })
                                      }
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                              ))}
                              {!disabled && sc.rules.length < 30 && (
                                <button
                                  type="button"
                                  className="doc-inline-add no-print"
                                  onClick={() =>
                                    updateSc({
                                      rules: [
                                        ...sc.rules,
                                        {
                                          id: crypto.randomUUID(),
                                          condition: "",
                                          deduction: 1,
                                          unit: "건당",
                                        },
                                      ],
                                    })
                                  }
                                >
                                  + 감점 조건 추가
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {mode === "cumulative" && row.scoring?.mode === "cumulative" && (() => {
                        const sc = row.scoring;
                        const updateCriteria = (criteria: typeof sc.criteria) => {
                          const validSum = criteria.reduce(
                            (sum, c) => sum + (typeof c.points === "number" ? c.points : 0),
                            0,
                          );
                          patchRow(row.id, {
                            points: criteria.some((c) => c.points !== null) ? Number(validSum.toFixed(6)) : row.points,
                            scoring: { ...sc, criteria },
                          });
                        };
                        return (
                          <div className="doc-mode-editor">
                            <div className="doc-mode-rules">
                              {sc.criteria.map((crit, cIdx) => (
                                <div key={crit.id} className="doc-mode-rule-row">
                                  <input
                                    type="text"
                                    aria-label={`${prefix}충족 기준 ${cIdx + 1}`}
                                    placeholder="충족 기준 내용"
                                    maxLength={500}
                                    disabled={disabled}
                                    value={crit.condition}
                                    onChange={(e) =>
                                      updateCriteria(
                                        sc.criteria.map((c, k) =>
                                          k === cIdx ? { ...c, condition: e.target.value } : c,
                                        ),
                                      )
                                    }
                                  />
                                  {weighted && (
                                    <>
                                      <span className="doc-mode-sign">+</span>
                                      <DocumentNumber
                                        name={`${prefix}충족 기준 배점 ${cIdx + 1}`}
                                        disabled={disabled}
                                        value={crit.points}
                                        onChange={(points) =>
                                          updateCriteria(
                                            sc.criteria.map((c, k) => (k === cIdx ? { ...c, points } : c)),
                                          )
                                        }
                                      />
                                    </>
                                  )}
                                  {!disabled && sc.criteria.length > 1 && (
                                    <button
                                      type="button"
                                      className="doc-mode-remove no-print"
                                      aria-label="충족 기준 삭제"
                                      onClick={() =>
                                        updateCriteria(sc.criteria.filter((_, k) => k !== cIdx))
                                      }
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                              ))}
                              {!disabled && sc.criteria.length < 30 && (
                                <button
                                  type="button"
                                  className="doc-inline-add no-print"
                                  onClick={() =>
                                    updateCriteria([
                                      ...sc.criteria,
                                      { id: crypto.randomUUID(), condition: "", points: null },
                                    ])
                                  }
                                >
                                  + 충족 기준 추가
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {mode === "free" && row.scoring?.mode === "free" && (() => {
                        const sc = row.scoring;
                        const updateSc = (patch: Partial<typeof sc>) =>
                          patchRow(row.id, {
                            points: patch.max_points !== undefined ? patch.max_points : row.points,
                            scoring: { ...sc, ...patch },
                          });
                        return (
                          <div className="doc-mode-editor">
                            <textarea
                              className="doc-mode-free-text"
                              rows={3}
                              aria-label={`${prefix}자유 입력 평가 기준`}
                              placeholder="평가 기준 및 배점 방식을 자유롭게 작성하세요."
                              maxLength={3000}
                              disabled={disabled}
                              value={sc.content}
                              onChange={(e) => updateSc({ content: e.target.value })}
                            />
                            {weighted && (
                              <div className="doc-mode-bar">
                                <label>
                                  최고점
                                  <DocumentNumber
                                    name={`${prefix}최고점`}
                                    disabled={disabled}
                                    value={sc.max_points ?? row.points}
                                    onChange={(max_points) => updateSc({ max_points })}
                                  />
                                </label>
                                <label>
                                  최저점
                                  <DocumentNumber
                                    name={`${prefix}최저점`}
                                    disabled={disabled}
                                    value={sc.min_points}
                                    onChange={(min_points) => updateSc({ min_points })}
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {weighted && (
            <tfoot>
              <tr className="doc-rubric-total-row">
                <th scope="row">총점</th>
                <td
                  className="doc-rubric-total-value"
                  data-alert={summary.state !== "complete" && rubric.length > 0 ? "true" : undefined}
                >
                  {summary.total ?? 0}
                  {item.points != null && summary.total !== item.points && (
                    <small> / {item.points}</small>
                  )}
                </td>
                <td colSpan={2} className="doc-rubric-min-cell">
                  ※ 평가과제별 평가요소 최하점 합계: ({" "}
                  <strong>{minTotal === null ? "미정" : minTotal}</strong> )
                  {summary.missing > 0 && (
                    <span className="doc-rubric-summary-note"> · 배점 미입력 {summary.missing}개</span>
                  )}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {!disabled && (
        <div className="doc-rubric-footer-add no-print">
          <button
            type="button"
            className="doc-inline-add"
            disabled={rubric.length >= 100}
            onClick={addRow}
          >
            <Plus size={14} aria-hidden="true" />
            평가요소 추가
          </button>
        </div>
      )}
      {selectedForScores && !disabled && (
        <RubricScoreDialog
          key={selectedForScores.id}
          element={selectedForScores}
          onClose={() => setScoreDialogId("")}
          onApply={(levels) => {
            patchRow(selectedForScores.id, levels);
            setScoreDialogId("");
          }}
        />
      )}
    </div>
  );

  return content;
}
