"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Activity, useState } from "react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Modal } from "@/components/common";
import type { Context, Row } from "@/lib/models";
import { emptyAssessment, reviewTeaching, type AssessmentItem, type TeachingDocument } from "@/lib/teaching";
import { effectiveReportFormat, type ReportPolicy, type ReportFormatInput } from "@/lib/teaching-report";
import { emptyEvaluationDetail, type ReportFormat } from "@/lib/teaching-format";
import {
  assessmentComposition,
  assessmentTypes,
  fillRemainingAssessmentRatio,
} from "@/lib/assessment-composition";
import {
  changeAssessmentStandards,
  copyAssessment,
  reviewAuthoring,
  type AuthoringIssue,
} from "@/lib/teaching-authoring";
import {
  differentWording,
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
import { AssessmentSchedule, type LessonLinkSource } from "./assessment-links";
import { AssessmentTaskOptions } from "./assessment-task-options";
import { AssessmentTypeTotals } from "./assessment-composition";
import { SchoolAssessmentRulesReference } from "./school-assessment-rules-reference";
import { AssessmentDesign } from "./assessment-design";
import { AssessmentStandardCoverage } from "./assessment-standard-coverage";
import { NationalReferenceBrowser } from "./national-reference-browser";
import { RubricEditor } from "./rubric-editor";
import { jumpToPlan } from "./operating-plan";
import { EvaluationPolicyFields } from "./evaluation-policy-fields";
import { AssessmentDetailFields, NarrativeRows } from "./report-fields";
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
  onReview: () => void;
  onPreview: () => void;
  policy?: ReportPolicy;
  format?: ReportFormatInput;
  onRefreshPolicy?: () => void;
  disabled: boolean;
  changed: boolean;
  save: () => void;
  showAllFields?: boolean;
};

type Entry = {
  evaluation: Evaluation;
  units: TeachingDocument["units"];
  removed: { id: string; weeks: string[] }[];
};
// Keep undo and disclosure state when switching tabs. Effects that load school
// rules and reference data only run while the assessment document is visible.
export function AssessmentPlan({ active, ...props }: Props & { active: boolean }) {
  // Avoid building a second document (including all rubric cells) on week-only visits.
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
  const { context, course, semester, doc, projected, onChange, onTable, table, disabled, changed, save } = props;
  const [resolved, remember] = useState<Row<"achievement_standards">[]>([]);
  const standards = [
    ...context.teaching!.standards,
    ...resolved.filter((s) => !context.teaching!.standards.some((t) => s.id === t.id)),
  ];
  const c = { ...context, teaching: { ...context.teaching!, standards } };
  const [linking, setLinking] = useState<{ item: AssessmentItem; selected: string[] } | null>(null);
  const [history, setHistory] = useState<{ version: number; after?: Evaluation; entries: Entry[] }>({
    version: course.version,
    entries: [],
  });
  const [bulk, setBulk] = useState<string[] | null>(null);
  const [vertical, setVertical] = useState<string[]>([]);
  const [areaReference, setAreaReference] = useState(false);
  const ev = doc.evaluations.find((e) => e.semester === semester);
  if (!ev) return <p role="alert">이 학기의 평가계획을 확인하세요.</p>;
  const detail = ev.detail ?? emptyEvaluationDetail();
  const composition = assessmentComposition(ev);
  const { weighted, sum, remainder } = composition;
  const format = effectiveReportFormat(doc, props.format);
  const enabled = (key: ReportFormat["sections"][number]["key"]) =>
    authoringSectionEnabled(props.format?.kind === "ready" ? props.format.format : null, key, props.showAllFields);
  const hasPolicy = enabled("purpose") || enabled("policy");
  const hasLevels = (weighted && enabled("criteria")) || enabled("semester_levels");
  const weeks = table ? weekLinks(table) : [];
  const canLink = !!table && taskColumns(table).length > 0;
  const issues: AuthoringIssue[] = [
    ...reviewTeaching(projected, course, c.year!.year, c.semesters, standards, c.schoolType),
    ...reviewAuthoring(projected, standards),
  ];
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
  const update = (item: AssessmentItem, patch: Partial<AssessmentItem>) =>
    change({ items: ev.items.map((a) => (a.id === item.id ? { ...a, ...patch } : a)) });
  const linkRows = (id: string) => weeks.filter((w) => w.ids.includes(id));
  async function clearItems(items: AssessmentItem[], reset = false) {
    if (!ev || disabled) return;
    const ids = new Set(items.map((a) => a.id));
    const removed = items.map((a) => ({ id: a.id, weeks: linkRows(a.id).map((w) => w.id) }));
    const labels = weeks.filter((w) => w.ids.some((id) => ids.has(id))).map((w) => w.label);
    const prompt = reset
      ? semester + "학기 평가계획 내용을 초기화할까요? 다른 학기와 기존 제출본은 유지됩니다."
      : (items.length === 1
          ? "‘" + (items[0].name || "이름 없는 과제") + "’ 과제"
          : "선택한 " + items.length + "개 과제") + "와 채점기준을 삭제할까요?";
    if (
      !(await confirmDialog(prompt +
          (labels.length ? " 함께 해제할 주차 · " + labels.join(", ") : "") +
          " 저장 전에는 실행 취소할 수 있습니다.",))
    )
      return;
    if (table && labels.length)
      onTable(removed.filter((a) => a.weeks.length).reduce((t, a) => linkWeeks(t, a.id, new Set()), table));
    change(
      {
        items: ev.items.filter((a) => !ids.has(a.id)),
        ...(reset ? { notes: "", detail: emptyEvaluationDetail(), status: "작성 중" as const } : {}),
      },
      removed,
    );
    setBulk(null);
  }
  const undo = () => {
    const previous = historyRows.at(-1);
    if (!previous) return;
    if (table && canLink) {
      let updated = table;
      for (const item of previous.removed)
        if (item.weeks.length) updated = linkWeeks(updated, item.id, new Set(item.weeks));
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
    const item = source ? copyAssessment(source) : emptyAssessment();
    if (source) item.name = (source.name.slice(0, 194) + " (복사)").trim();
    const items = [...ev.items];
    items.splice(source ? items.indexOf(source) + 1 : items.length, 0, item);
    change({ items });
    requestAnimationFrame(() => document.getElementById("op-name-" + item.id)?.focus());
  };
  const move = (index: number, by: number) => {
    const items = [...ev.items];
    items.splice(index + by, 0, ...items.splice(index, 1));
    change({ items });
  };
  const disabledSections = format.sections.filter((s) => !s.enabled);
  const mismatch = weeks.flatMap((w) =>
    w.ids.flatMap((id) => {
      const item = ev.items.find((a) => a.id === id);
      if (!item) return [{ w, id, text: "삭제되었거나 다른 학기의 과제 연결 확인" }];
      const codes = (s: string): string[] => s.match(/\[[^\]]+\]/g) ?? [];
      const itemCodes = codes(item.element);
      const sourceCodes = codes(w.standards.join(" "));
      const wording = w.standards.some((text) => differentWording(text, item.element));
      const conflict =
        wording ||
        (itemCodes.length && sourceCodes.length && !sourceCodes.some((code) => itemCodes.includes(code))) ||
        (item.standard_ids.length &&
          w.standards.some((s) => c.teaching!.standards.some((r) => r.id === s)) &&
          !item.standard_ids.some((s) => w.standards.includes(s)));
      return conflict
        ? [
            {
              w,
              id,
              text:
                (item.name || "과제") +
                (wording ? " · 같은 코드의 성취기준 문장이 다릅니다." : " · 수업과 평가의 성취기준 확인"),
            },
          ]
        : [];
    }),
  );
  const label = (s: string, n: number) => s + " " + (n + 1);
  return (
    <div className="operating-plan assessment-workspace" aria-label="평가계획 문서">
      <div className="op-bar">
        <nav aria-label="평가계획 목차" className="ep-page-tabs op-toc">
          {hasPolicy && (
            <button type="button" onClick={() => jumpToPlan("op-policy")}>
              평가 방침
            </button>
          )}
          {hasLevels && (
            <button type="button" onClick={() => jumpToPlan("op-levels")}>
              성취수준
            </button>
          )}
          <button type="button" onClick={() => jumpToPlan("op-composition")}>
            평가 구성표
          </button>
          {ev.items.map((a, i) => (
            <button type="button" key={a.id} title={a.name} onClick={() => jumpToPlan("op-" + a.id)}>
              과제 {i + 1}
            </button>
          ))}
          <button type="button" onClick={() => jumpToPlan("op-review")}>
            점검·제출
          </button>
        </nav>
        <span className="op-state">{changed ? "저장 필요" : "저장 v" + course.version}</span>
        <Button type="button" size="sm" disabled={disabled || !changed} onClick={save}>
          문서 저장
        </Button>
      </div>
      <fieldset className="op-paper" disabled={disabled}>
        <div className="op-title">
          <div>
            <p>
              {c.year?.year}학년도　{semester}학기　{course.grade}학년
            </p>
            <h2>
              {course.subject_name} {format.assessment_title}
            </h2>
          </div>
          <label>
            평가 운영 방식
            <select
              aria-label="평가 운영 방식"
              value={ev.mode}
              onChange={(e) => change({ mode: e.target.value as Evaluation["mode"] })}
            >
              <option value="weighted">반영비율 사용</option>
              <option value="descriptive">비율 없는 평가 (자유학기 등)</option>
            </select>
          </label>
          <Button type="button" variant="outline" size="sm" disabled={!historyRows.length} onClick={undo}>
            평가 입력 실행 취소
          </Button>
        </div>
        {c.year && (
          <Disclosure compact label="학교 공통 평가 기준 및 성취율 가져오기">
            <SchoolAssessmentRulesReference
              workspace={c.workspace.id}
              yearId={c.year.id}
              year={c.year.year}
              evaluation={ev}
              editable={!disabled}
              onApplyBands={(score_bands) => change({ detail: { ...detail, score_bands } })}
            />
          </Disclosure>
        )}
        {disabledSections.length > 0 && (
          <p className="notice">출력 양식에서 제외된 항목 · {disabledSections.map((s) => s.title).join(", ")}</p>
        )}
        {hasPolicy && (
          <section id="op-policy" tabIndex={-1}>
            <h3>
              <span>01</span> 평가 목적 및 방침
            </h3>
            <EvaluationPolicyFields
              year={c.year?.year}
              showPurpose={enabled("purpose")}
              showPolicy={enabled("policy")}
              value={detail}
              editable={!disabled}
              policyInput={props.policy}
              onRefreshPolicy={props.onRefreshPolicy}
              onChange={(detail) => change({ detail })}
            />
          </section>
        )}
        {hasLevels && (
          <section id="op-levels" tabIndex={-1}>
            <h3>
              <span>02</span> 평가 기준 및 성취수준
            </h3>
            {weighted && enabled("criteria") && (
              <NarrativeRows
                name="기준 성취율"
                label="성취도"
                description="성취율"
                editable={!disabled}
                value={detail.score_bands}
                onChange={(score_bands) => change({ detail: { ...detail, score_bands } })}
              />
            )}
            {enabled("semester_levels") && (
              <>
                <div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAreaReference((v) => !v)}>
                    {areaReference ? "영역별 참고 자료 닫기" : "영역별 성취수준 참고"}
                  </Button>
                </div>
                {areaReference && (
                  <NationalReferenceBrowser
                    context={c}
                    subject={course.subject_name}
                    grade={course.grade}
                    mode="areas"
                    editable={!disabled}
                  />
                )}
                <NarrativeRows
                  name="학기 단위 성취수준"
                  editable={!disabled}
                  value={detail.semester_levels}
                  levelAuthoring
                  scoreBandLabels={weighted ? detail.score_bands.map((r) => r.label) : undefined}
                  onChange={(semester_levels) => change({ detail: { ...detail, semester_levels } })}
                />
              </>
            )}
          </section>
        )}
        <section id="op-composition" tabIndex={-1}>
          <div className="op-line">
            <h3>
              <span>03</span> 평가의 종류와 반영비율
            </h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={ev.items.length >= 200}
              onClick={() => addTask()}
            >
              평가과제 추가
            </Button>
          </div>
          <div className="op-line">
            <strong>{ev.items.length}개 과제</strong>
            {remainder && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  if ((await confirmDialog("반영비율이 비어 있는 과제에 남은 " + remainder.ratio + "%를 입력할까요?")))
                    change(fillRemainingAssessmentRatio(ev));
                }}
              >
                남은 {remainder.ratio}% 입력
              </Button>
            )}
            {weighted ? (
              <span className="op-total" data-alert={composition.state !== "complete"}>
                반영비율 합계 {sum}%{" "}
                {composition.missingRatios
                  ? "· 미입력 " + composition.missingRatios + "개"
                  : composition.state === "complete"
                    ? "· 100% 충족"
                    : "· " + Number(Math.abs(100 - sum!).toFixed(6)) + "%p " + (sum! > 100 ? "초과" : "부족")}
              </span>
            ) : (
              <span>점수·비율 없는 평가</span>
            )}
          </div>
          {!!ev.items.length && (
            <Disclosure compact label="평가 유형별 합계">
              <AssessmentTypeTotals result={composition} />
            </Disclosure>
          )}
          {!weighted && <p className="muted-small">이전에 입력한 배점과 비율은 유지됩니다.</p>}
          {ev.items.length > 0 && (
            <div className="op-scroll">
              <table
                className="op-grid op-composition"
                aria-label="평가 구성표"
                style={{ minWidth: 154 + ev.items.length * 215 }}
              >
                <colgroup>
                  <col style={{ width: 152 }} />
                  {ev.items.map((a) => (
                    <col key={a.id} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th>영역</th>
                    {ev.items.map((a, i) => (
                      <th key={a.id}>
                        <input
                          id={"op-name-" + a.id}
                          aria-label={label("과제명", i)}
                          value={a.name}
                          placeholder={"과제 " + (i + 1)}
                          maxLength={200}
                          onChange={(e) => update(a, { name: e.target.value })}
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>평가 종류</th>
                    {ev.items.map((a, i) => (
                      <td key={a.id}>
                        <select
                          aria-label={label("평가 종류", i)}
                          value={a.type}
                          onChange={(e) => update(a, { type: e.target.value as AssessmentItem["type"] })}
                        >
                          {assessmentTypes.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                    ))}
                  </tr>
                  {weighted &&
                    (["ratio", "points"] as const).map((k) => (
                      <tr key={k}>
                        <th>{k === "ratio" ? "반영비율 (%)" : "만점 (점)"}</th>
                        {ev.items.map((a, i) => (
                          <td key={a.id}>
                            <DocumentNumber
                              name={label(k === "ratio" ? "반영비율" : "만점", i)}
                              value={a[k]}
                              max={k === "ratio" ? 100 : 10000}
                              onChange={(v) => update(a, { [k]: v })}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  {(["method", "period"] as const).map((k) => (
                    <tr key={k}>
                      <th>{k === "method" ? "평가 방법" : "평가 시기"}</th>
                      {ev.items.map((a, i) => (
                        <td key={a.id}>
                          <textarea
                            rows={1}
                            maxLength={k === "period" ? 100 : 2000}
                            placeholder={k === "period" ? "예) 9~10월, 수시" : "평가 방법"}
                            aria-label={label(k === "method" ? "평가 방법" : "평가 시기", i)}
                            value={a[k]}
                            onChange={(e) => update(a, { [k]: e.target.value })}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th>차시</th>
                    {ev.items.map((a, i) => (
                      <td key={a.id}>
                        <DocumentNumber
                          name={label("차시", i)}
                          value={a.detail?.lessons}
                          onChange={(lessons) =>
                            update(a, {
                              detail: {
                                unit_content: "",
                                methods: "",
                                competencies: "",
                                standard_levels: [],
                                ...a.detail,
                                lessons,
                              },
                            })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                  {ev.school_fields?.map((field) => (
                    <tr key={field.id}>
                      <th>{field.name}</th>
                      {ev.items.map((a, i) => (
                        <td key={a.id}>
                          <textarea
                            rows={2}
                            maxLength={schoolAssessmentValueLimit}
                            aria-label={label(field.name, i)}
                            value={a.school_values?.[field.id] ?? ""}
                            onChange={(e) =>
                              update(a, {
                                school_values: setSchoolAssessmentValue(a.school_values, field.id, e.target.value),
                              })
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th>세부계획</th>
                    {ev.items.map((a, i) => (
                      <td key={a.id}>
                        <Button type="button" variant="ghost" size="sm" onClick={() => jumpToPlan("op-" + a.id)}>
                          과제 {i + 1} 보기 ↓
                        </Button>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>과제 관리</th>
                    {ev.items.map((a, i) => (
                      <td key={a.id}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={label("앞으로 이동", i)}
                          disabled={!i}
                          onClick={() => move(i, -1)}
                        >
                          ←
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={label("뒤로 이동", i)}
                          disabled={i + 1 === ev.items.length}
                          onClick={() => move(i, 1)}
                        >
                          →
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={ev.items.length >= 200}
                          onClick={() => addTask(a)}
                        >
                          복사
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => clearItems([a])}>
                          삭제
                        </Button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <div className="op-line">
            {!!ev.items.length && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setBulk([])}>
                선택 삭제
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => clearItems(ev.items, true)}>
              내용 초기화
            </Button>
          </div>
        </section>
        {ev.items.map((item, i) => {
          const patch = (changes: Partial<AssessmentItem>) => update(item, changes);
          const selected = linkRows(item.id);
          const name = item.name || "과제 " + (i + 1);
          const taskStandards = standards.filter((s) => item.standard_ids.includes(s.id));
          const isVertical = vertical.includes(item.id);
          return (
            <section key={item.id} id={"op-" + item.id} tabIndex={-1} className="op-task">
              <div className="op-line">
                <h3>
                  <span>04.{i + 1}</span> {name}
                </h3>
                <Button type="button" size="sm" variant="ghost" onClick={() => jumpToPlan("op-composition")}>
                  구성표 ↑
                </Button>
              </div>
              <div className="op-task-meta">
                <span>
                  시기 <b>{item.period || [item.start, item.end].filter(Boolean).join(" ~ ") || "미정"}</b>
                </span>
                {weighted && (
                  <span>
                    반영비율 <b>{item.ratio == null ? "미정" : item.ratio + "%"}</b>
                  </span>
                )}
                <span>
                  운영 <b>{item.detail?.lessons == null ? "미정" : item.detail.lessons + "차시"}</b>
                </span>
                {weighted && (
                  <span>
                    만점 <b>{item.points == null ? "미정" : item.points + "점"}</b>
                  </span>
                )}
              </div>
              <div className="op-line" id={"op-links-" + item.id} tabIndex={-1}>
                <strong>관련 수업</strong>
                {table ? (
                  <>
                    {selected.map((w) => (
                      <Button
                        key={w.id}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => props.onLesson(w.id)}
                      >
                        {w.label} →
                      </Button>
                    ))}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canLink}
                      onClick={() => setLinking({ item, selected: selected.map((w) => w.id) })}
                    >
                      주차 연결
                    </Button>
                    {!canLink && <small>주차표에 평가 연결 열을 추가하세요.</small>}
                  </>
                ) : (
                  <AssessmentSchedule
                    item={item}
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
              </div>
              <AssessmentTaskOptions
                item={item}
                index={i}
                editable={!disabled}
                weighted={weighted}
                change={patch}
              />
              <Disclosure compact label="평가 내용·성취기준 및 진행 단계">
                <div className="form-stack">
                  <label>
                    평가 내용·원문 성취기준
                    <textarea
                      rows={2}
                      maxLength={3000}
                      value={item.element}
                      onChange={(e) => patch({ element: e.target.value })}
                    />
                  </label>
                  <StandardPicker
                    context={c}
                    subject={course.subject_name}
                    grade={course.grade}
                    disabled={disabled}
                    value={item.standard_ids}
                    onChange={(ids) => patch(changeAssessmentStandards(item, ids))}
                    label={name + " 성취기준 연결"}
                    showDescriptions
                    onResolvedStandard={(s) =>
                      remember((prev) => (prev.some((t) => t.id === s.id) ? prev : [...prev, s]))
                    }
                  />
                  <AssessmentStandardCoverage
                    item={item}
                    units={projected.units}
                    standards={standards}
                    editable={!disabled}
                    onChange={patch}
                    onRubric={() => jumpToPlan("op-rubric-" + item.id)}
                    onSchedule={() => jumpToPlan("op-links-" + item.id)}
                  />
                  <AssessmentDesign item={item} name={name} editable={!disabled} onChange={patch} />
                  <label>
                    비고
                    <textarea
                      rows={2}
                      maxLength={3000}
                      value={item.notes}
                      onChange={(e) => patch({ notes: e.target.value })}
                    />
                  </label>
                </div>
              </Disclosure>
              <AssessmentDetailFields
                context={c}
                subject={course.subject_name}
                grade={course.grade}
                name={name}
                item={item}
                weighted={weighted}
                standards={taskStandards}
                editable={!disabled}
                onChange={(detail) => patch({ detail })}
              />
              <div id={"op-rubric-" + item.id} tabIndex={-1} className="op-rubric-area">
                <div className="op-line">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setVertical(isVertical ? vertical.filter((id) => id !== item.id) : [...vertical, item.id])
                    }
                  >
                    {isVertical ? "배점표로 보기" : "채점 요소별로 편집"}
                  </Button>
                </div>
                {isVertical ? (
                  <RubricEditor
                    name={i + 1 + "번 평가"}
                    expectedPoints={item.points}
                    value={item.rubric}
                    stages={item.stages ?? []}
                    standards={taskStandards}
                    weighted={weighted}
                    editable={!disabled}
                    onChange={(rubric) => patch({ rubric })}
                  />
                ) : (
                  <OperatingRubric item={item} weighted={weighted} update={patch} disabled={disabled} />
                )}
              </div>
            </section>
          );
        })}
        <section id="op-review" tabIndex={-1}>
          <h3>
            <span>05</span> 추가 사항 및 제출 전 점검
          </h3>
          {enabled("additional") && (
            <>
              <NarrativeRows
                name="추가 사항"
                label="제목"
                editable={!disabled}
                value={detail.additional}
                onChange={(additional) => change({ detail: { ...detail, additional } })}
              />
              <label>
                평가계획 비고
                <textarea
                  rows={2}
                  value={ev.notes}
                  maxLength={5000}
                  onChange={(e) => change({ notes: e.target.value })}
                />
              </label>
            </>
          )}
          <p>
            평가과제 {ev.items.length}개 ·{" "}
            {table && (
              <>
                주차 {weeks.length}행 · 수업 연결 {weeks.reduce((n, w) => n + w.ids.length, 0)}곳 ·{" "}
              </>
            )}
            점검 {issues.length + mismatch.length}건
          </p>
          {mismatch.map(({ w, id, text }) => (
            <div className="op-line" key={w.id + id}>
              {text}
              <Button variant="outline" type="button" size="sm" onClick={() => props.onLesson(w.id)}>
                {w.label}
              </Button>
              {ev.items.some((a) => a.id === id) && (
                <Button variant="outline" type="button" size="sm" onClick={() => jumpToPlan("op-" + id)}>
                  과제 보기
                </Button>
              )}
            </div>
          ))}
          {!!issues.length && (
            <Disclosure compact label={"점검 결과 " + issues.length + "건"}>
              <ul>
                {issues.map((issue, i) => (
                  <li key={i}>
                    {issue.level} · {issue.message}
                    {(issue.unit_id || issue.assessment_id) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() =>
                          issue.unit_id
                            ? props.onLesson(issue.unit_id)
                            : props.onAssessment(issue.assessment_id!, issue.semester ?? semester)
                        }
                      >
                        위치로 이동
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          <div className="op-line">
            <Button type="button" disabled={!changed} onClick={save}>
              전체 저장
            </Button>
            <Button type="button" variant="outline" onClick={props.onPreview}>
              인쇄 미리보기
            </Button>
            <Button type="button" variant="outline" onClick={props.onReview}>
              제출·출력 및 변경 이력
            </Button>
          </div>
        </section>
      </fieldset>
      {bulk && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setBulk(null);
          }}
          title="삭제할 과제 선택"
        >
          <div className="form-stack">
            <label className="op-choice">
              <input
                type="checkbox"
                checked={bulk.length === ev.items.length}
                onChange={(e) => setBulk(e.target.checked ? ev.items.map((a) => a.id) : [])}
              />
              전체 선택
            </label>
            {ev.items.map((a, i) => (
              <label key={a.id} className="op-choice">
                <input
                  type="checkbox"
                  checked={bulk.includes(a.id)}
                  onChange={(e) => setBulk(e.target.checked ? [...bulk, a.id] : bulk.filter((id) => id !== a.id))}
                />
                {i + 1}. {a.name || "이름 없는 과제"}
              </label>
            ))}
            <Button
              type="button"
              disabled={disabled || !bulk.length}
              onClick={() => clearItems(ev.items.filter((a) => bulk.includes(a.id)))}
            >
              {bulk.length}개 삭제
            </Button>
          </div>
        </Modal>
      )}
      {linking && table && (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setLinking(null);
          }}
          title={(linking.item.name || "과제") + " · 주차 연결"}
        >
          <div className="form-stack">
            <p>여러 주를 선택할 수 있습니다. 평가 차시와 직접 작성한 문장은 유지됩니다.</p>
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
          </div>
        </Modal>
      )}
    </div>
  );
}
