"use client";
import { useState } from "react";
import { ChevronDown, Copy, Merge, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { alertDialog, confirmDialog } from "@/components/ui/feedback-dialog";
import { emptyRubric, type RubricElement } from "@/lib/teaching";
import { maxRubricLevels, mergeRubricLevels } from "@/lib/rubric-authoring";
import { RubricScoreDialog } from "./rubric-score-dialog";
import {RubricOverview} from "./rubric-overview";
export function RubricEditor({
  value,
  stages,
  standards,
  onChange,
  weighted,
  editable,
  name,
  expectedPoints,
}: {
  value: RubricElement[];
  stages: { id: string; title: string }[];
  standards: {
    id: string;
    code: string;
    content: string;
    curriculum_version: string;
  }[];
  onChange: (v: RubricElement[]) => void;
  weighted: boolean;
  editable: boolean;
  name: string;
  expectedPoints?: number | null;
}) {
  const [openId, setOpenId] = useState<string | null>(value[0]?.id ?? null);
  const [scoreId, setScoreId] = useState<string | null>(null);
  const scoreElement = value.find(r => r.id === scoreId);
  const update = (id: string, next: Partial<RubricElement>) =>
    onChange(value.map((r) => (r.id === id ? { ...r, ...next } : r)));
  return (
    <div className="rubric-editor">
      <div className="section-title">
        <div>
          <h3>평가 요소별 채점기준</h3>
          <p>
            {weighted
              ? "요소마다 수준 수와 점수 간격을 다르게 설정할 수 있습니다."
              : "점수 없이 수준별 판단 기준을 작성합니다."}
          </p>
        </div>
        {editable && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={value.length>=100}
            onClick={() => { const item = emptyRubric(); onChange([...value, item]); setOpenId(item.id); }}
          >
            <Plus /> 평가 요소 추가
          </Button>
        )}
      </div>
      <RubricOverview value={value} weighted={weighted} expectedPoints={expectedPoints} editable={editable} onChange={onChange} onOpen={setOpenId} onScores={setScoreId}/>
      {weighted && editable && scoreElement && (
        <RubricScoreDialog key={scoreElement.id} element={scoreElement}
          onClose={() => setScoreId(null)}
          onApply={patch => {
            update(scoreElement.id, patch);
            setOpenId(scoreElement.id);
            setScoreId(null);
          }}
        />
      )}
      {value
        .map((r, i) => ({ r, i }))
        .sort(
          (a, b) =>
            (stages.findIndex((s) => s.id === a.r.stage_id) + 1 ||
              stages.length + 1) -
            (stages.findIndex((s) => s.id === b.r.stage_id) + 1 ||
              stages.length + 1),
        )
        .map(({ r, i }) => (
          <section className="rubric-element" key={r.id}>
            <button type="button" className="rubric-element-toggle" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)}><span>{i+1}. {r.element || "새 평가 요소"}<small>평정수준 {r.levels.length}개</small></span>{weighted && <b>{r.points ?? "—"}점</b>}<ChevronDown size={16}/></button>
            <div className="rubric-element-body" hidden={openId !== r.id}>
            <label>
              과제 진행 단계
              <select
                aria-label={`${name} ${i + 1}번 요소 진행 단계`}
                disabled={!editable}
                value={r.stage_id ?? ""}
                onChange={(e) =>
                  update(r.id, { stage_id: e.target.value || null })
                }
              >
                <option value="">단계 미지정</option>
                {stages.map((s, n) => (
                  <option key={s.id} value={s.id}>
                    {n + 1}. {s.title || "단계명 미입력"}
                  </option>
                ))}
              </select>
            </label>
            <div className="rubric-element-heading">
              <label>
                평가 요소명
                <input
                  aria-label={`${name} ${i + 1}번 평가 요소명`}
                  value={r.element}
                  disabled={!editable}
                  maxLength={200}
                  onChange={(e) => update(r.id, { element: e.target.value })}
                />
              </label>
              {weighted && (
                <label>
                  요소 배점
                  <input
                    aria-label={`${name} ${i + 1}번 요소 배점`}
                    type="number"
                    min={0}
                    max={10000}
                    step="any"
                    value={r.points ?? ""}
                    disabled={!editable}
                    onChange={(e) =>
                      update(r.id, {
                        points:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              )}
              {editable && (
                <button
                  type="button"
                  aria-label={`${name} ${i + 1}번 평가 요소 삭제`}
                  onClick={async () => {
                    if (
                      (await confirmDialog("평가 요소와 평정수준별 판단 기준을 삭제할까요?",))
                    )
                      onChange(value.filter((x) => x.id !== r.id));
                  }}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
            {editable && weighted && (
              <div className="teaching-actions">
                <Button type="button" variant="outline" size="sm" onClick={() => setScoreId(r.id)}>
                  세부 배점 설정
                </Button>
                {!r.levels.length && <span className="muted-small">예) 40 / 35 / 25 / 10</span>}
              </div>
            )}
            <div className="table-scroll">
              <table className="rubric-table" aria-label="평정수준별 판단 기준">
                <thead>
                  <tr>
                    <th>평정수준</th>
                    <th>
                      {weighted ? "점수별 판단 기준" : "수준별 판단 기준"}
                    </th>
                    {weighted && <th>점수</th>}
                    <th>편집</th>
                  </tr>
                </thead>
                <tbody>
                  {r.levels.map((l, j) => (
                    <tr key={l.id}>
                      <td data-label="평정수준">
                        <input
                          aria-label={`${name} 요소${i + 1} 단계${j + 1} 수준`}
                          value={l.label}
                          disabled={!editable}
                          maxLength={100}
                          onChange={(e) =>
                            update(r.id, {
                              levels: r.levels.map((x) =>
                                x.id === l.id
                                  ? { ...x, label: e.target.value }
                                  : x,
                              ),
                            })
                          }
                        />
                      </td>
                      <td data-label="판단 기준">
                        <textarea
                          aria-label={`${name} 요소${i + 1} 단계${j + 1} 기준`}
                          value={l.description}
                          disabled={!editable}
                          maxLength={3000}
                          placeholder="근거·정확성·구체성 등 수준을 구분하는 수행을 적어 주세요."
                          rows={2}
                          onChange={(e) =>
                            update(r.id, {
                              levels: r.levels.map((x) =>
                                x.id === l.id
                                  ? { ...x, description: e.target.value }
                                  : x,
                              ),
                            })
                          }
                        />
                      </td>
                      {weighted && (
                        <td data-label="점수">
                          <input
                            aria-label={`${name} 요소${i + 1} 단계${j + 1} 점수`}
                            type="number"
                            min={0}
                            max={10000}
                            step="any"
                            value={l.points ?? ""}
                            disabled={!editable}
                            onChange={(e) =>
                              update(r.id, {
                                levels: r.levels.map((x) =>
                                  x.id === l.id
                                    ? {
                                        ...x,
                                        points:
                                          e.target.value === ""
                                            ? null
                                            : Number(e.target.value),
                                      }
                                    : x,
                                ),
                              })
                            }
                          />
                        </td>
                      )}
                      <td data-label="편집">
                        {editable && (
                          <div className="rubric-level-actions">
                            <Button type="button" size="icon-sm" variant="ghost"
                              aria-label={`${name} 요소${i + 1} 단계${j + 1} 복사`}
                              title="아래에 수준 복사" disabled={r.levels.length >= maxRubricLevels}
                              onClick={() => {
                                const levels = [...r.levels];
                                levels.splice(j + 1, 0, { ...l, id: crypto.randomUUID() });
                                update(r.id, { levels });
                              }}><Copy /></Button>
                            <Button type="button" size="icon-sm" variant="ghost"
                              aria-label={`${name} 요소${i + 1} 단계${j + 1} 다음 수준과 병합`}
                              title="다음 수준과 병합" disabled={j + 1 === r.levels.length}
                              onClick={async () => {
                                const levels = mergeRubricLevels(r.levels, j);
                                if (!levels) {
                                  await alertDialog({
                                    title: "수준을 병합할 수 없습니다",
                                    description: "병합할 수준명은 100자, 판단 기준은 3,000자 이내로 줄여 주세요.",
                                  });
                                  return;
                                }
                                const keep = levels[j].points;
                                const score = !weighted || keep === null ? "" : ` 병합한 수준은 ${keep}점을 사용합니다.`;
                                if (await confirmDialog({
                                  title: `${j + 1}번째와 ${j + 2}번째 수준을 합칠까요?`,
                                  description: `이름과 판단 기준이 하나로 합쳐집니다.${score}`,
                                  confirmLabel: "병합",
                                })) {
                                  update(r.id, { levels });
                                }
                              }}><Merge /></Button>
                            <Button type="button" size="icon-sm" variant="ghost"
                              aria-label={`${name} 요소${i + 1} 단계${j + 1} 삭제`} title="수준 삭제"
                              onClick={async () => {
                                if ((l.label || l.description || l.points !== null) &&
                                    !(await confirmDialog({
                                      title: "이 수준과 판단 기준을 삭제할까요?",
                                      description: "입력한 수준명과 판단 기준이 삭제됩니다.",
                                      confirmLabel: "삭제",
                                      tone: "destructive",
                                    }))) return;
                                update(r.id, { levels: r.levels.filter(x => x.id !== l.id) });
                              }}><Trash2 /></Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editable && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={r.levels.length>=maxRubricLevels}
                onClick={() =>
                  update(r.id, {
                    levels: [
                      ...r.levels,
                      {
                        id: crypto.randomUUID(),
                        label: "",
                        description: "",
                        points: null,
                      },
                    ],
                  })
                }
              >
                + 평정수준 추가
              </Button>
            )}
            <fieldset className="criterion-standards" disabled={!editable}>
              <legend>이 요소로 확인할 성취기준</legend>
              {standards.length ? (
                standards.map((s) => (
                  <label key={s.id}>
                    <input
                      type="checkbox"
                      checked={r.standard_ids?.includes(s.id) ?? false}
                      aria-label={`${name} ${i + 1}번 요소 ${s.code}`}
                      onChange={(e) =>
                        update(r.id, {
                          standard_ids: e.target.checked
                            ? [...(r.standard_ids ?? []), s.id]
                            : r.standard_ids?.filter((id) => id !== s.id),
                        })
                      }
                    />
                    <span>
                      <b>{s.code}</b> ({s.curriculum_version}) {s.content}
                    </span>
                  </label>
                ))
              ) : (
                <p className="muted">평가과제에 성취기준을 먼저 연결하세요.</p>
              )}
            </fieldset>
            <label>
              확인할 증거
              <textarea
                aria-label={`${name} ${i + 1}번 요소 확인할 증거`}
                disabled={!editable}
                rows={2}
                maxLength={3000}
                value={r.evidence ?? ""}
                placeholder="어떤 기록·발표·결과물에서 이 요소를 확인하나요?"
                onChange={(e) => update(r.id, { evidence: e.target.value })}
              />
            </label>
            <label>
              요소 비고
              <textarea
                aria-label={`${name} ${i + 1}번 요소 비고`}
                value={r.note}
                disabled={!editable}
                maxLength={1000}
                rows={2}
                onChange={(e) => update(r.id, { note: e.target.value })}
              />
            </label>
            </div>
          </section>
        ))}
      {!value.length && (
        <p className="muted">
          평가 요소를 추가한 뒤 필요한 만큼 수준과 평가기준을 작성하세요.
        </p>
      )}
    </div>
  );
}
