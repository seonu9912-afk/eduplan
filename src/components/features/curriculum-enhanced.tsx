"use client";
import { canPlan } from "@/lib/planning-completion";
import "./curriculum-display.css";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Save,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Download,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import { addDays } from "@/lib/domain";
import { PublicationFields } from "./publication-fields";
import type { Context, Row } from "@/lib/models";
import {
  orderedCurriculumGroups,
  orderedCurriculumSubjects,
} from "@/lib/curriculum-group-order";
import { addSubject } from "@/app/actions";
import { isCreativeGroup } from "@/lib/middle-curriculum";
import { CurriculumInsights, CurriculumScenario } from "./curriculum-workbench";
import { CohortChoiceManager } from "./curriculum-choice-manager-v4";
import { CurriculumRowSubjectV4 } from "./curriculum-subject-row-v4";
import { operatingWeekReview, reviewCohort } from "@/lib/curriculum-workbench";
import {
  type CurriculumDocument,
  type WeekRule,
  initializeDesign,
  initializeCohortSelection,
  getCell,
  evaluateCell,
  withCell,
  withFinalHours,
  withWeeklyHours,
  withPairedHours,
  pairedWeekly,
  freeSemesterKeys, freeSemesterKey, isFreeSemester, freeAdjustmentHours, semesterScenarios, withFreeSemesters, withScenarioHours, type ScenarioHourField,
  nationalGroupTotals,
  matchGroup,
  withWeeks,
  withTermWeeks,
  weekRule,
  validateDocument,
  curriculumVersion,
  sportsHoursByGrade,
  canExcludeSubject,
  withSubjectExcluded,
} from "@/lib/curriculum-design";
import {
  loadCurriculumDesign,
  claimCurriculumDesign,
  saveCurriculumDesign,
  confirmCurriculumDesign,
} from "@/app/curriculum-design-actions";

type Plan = Row<"curriculum_plans">;
export const curriculumDesignActions = {
  load: loadCurriculumDesign,
  claim: claimCurriculumDesign,
  save: saveCurriculumDesign,
  confirm: confirmCurriculumDesign,
};
export type CurriculumDesignActions = typeof curriculumDesignActions;
export type CurriculumSelectionControls = {
  document: CurriculumDocument;
  editable: boolean;
  select: (subjectId: string, selected: boolean) => void;
};
type View = "cohort" | "operating";
type EditorState = {
  doc: CurriculumDocument;
  planVersion: number;
  docVersion: number;
  locked: boolean;
  loading: boolean;
  dirty: boolean;
  saving: boolean;
  revision: number;
  status: string;
  history: CurriculumDocument[];
  future: CurriculumDocument[];
  needsResave: boolean;
  snapshots: { id: string; version: number; confirmed_at: string }[];
};
type Column = {
  grade: number;
  semester: number;
  plan: Plan | undefined;
  field: ScenarioHourField | "year";
};
const format = (n: number) =>
  Number.isInteger(n) ? String(n) : String(Number(n.toFixed(5)));
function HourInput({
  value,
  disabled,
  ariaLabel,
  cellKey,
  onChange,
  onPaste,
  onDraftChange,
  signed = false,
}: {
  signed?: boolean;
  value: number;
  disabled: boolean;
  ariaLabel: string;
  cellKey: string;
  onChange: (number: number) => void | boolean;
  onPaste?: (text: string) => boolean;
  onDraftChange: (dirty: boolean) => void;
}) {
  const [edit, setEdit] = useState({ source: value, text: format(value) });
  const draft = edit.source === value ? edit.text : format(value);
  const setDraft = (text: string) => setEdit({ source: value, text });
  const ref = useRef<HTMLInputElement>(null);
  const cancelBlur = useRef(false);
  const accept = () => {
    onDraftChange(false);
    if (cancelBlur.current) {
      cancelBlur.current = false;
      return;
    }
    if (!draft.trim()) {
      setDraft(format(value));
      return;
    }
    const next = Number(draft);
    if (Number.isFinite(next) && next >= (signed?-2000:0) && next <= 2000) {
      if (next !== value && onChange(next) === false) setDraft(format(value));
    } else setDraft(format(value));
  };
  return (
    <input
      ref={ref}
      data-design-cell={cellKey}
      value={draft}
      type="text"
      inputMode="decimal"
      disabled={disabled}
      aria-label={ariaLabel}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setDraft(e.target.value);
        onDraftChange(e.target.value !== format(value));
      }}
      onBlur={accept}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const match = /^(\d+)-(\d+)$/.exec(cellKey);
          const next = match
            ? ref.current?.closest("table")?.querySelector<HTMLInputElement>(
                '[data-design-cell="' +
                  (Number(match[1]) + 1) +
                  "-" +
                  Number(match[2]) +
                  '"]',
              )
            : null;
          if (next && !next.disabled) {
            next.focus();
            next.select();
          } else ref.current?.blur();
          return;
        }
        if (e.key === "Escape") {
          cancelBlur.current = true;
          setDraft(format(value));
          ref.current?.blur();
          return;
        }
        const offset: Record<string, [number, number]> = {
          ArrowUp: [-1, 0],
          ArrowDown: [1, 0],
          ArrowLeft: [0, -1],
          ArrowRight: [0, 1],
        };
        const delta = offset[e.key];
        if (!delta || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return;
        const match = /^(\d+)-(\d+)$/.exec(cellKey);
        if (!match) return;
        const found = ref.current?.closest("table")?.querySelector<HTMLInputElement>(
          '[data-design-cell="' +
            (Number(match[1]) + delta[0]) +
            "-" +
            (Number(match[2]) + delta[1]) +
            '"]',
        );
        if (found && !found.disabled) {
          e.preventDefault();
          found.focus();
          found.select();
        }
      }}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text");
        if (/[\t\n]/.test(text) && onPaste?.(text)) e.preventDefault();
      }}
    />
  );
}
function QuickAddSubject({
  workspaceId,
  groupId,
  disabled,
  onCreated,
}: {
  workspaceId: string;
  groupId: string;
  disabled: boolean;
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function create() {
    const proposed = name.trim();
    if (!proposed) {
      setError("과목 이름을 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await addSubject({
        workspace_id: workspaceId,
        group_id: groupId,
        name: proposed,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setName("");
      setOpen(false);
      onCreated();
    } catch {
      setError("교과목을 추가하지 못했습니다. 다시 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cw3-inline-add no-print">
      {open && (
        <>
          <input
            aria-label="새 교과목 이름"
            placeholder="새 과목명"
            maxLength={60}
            autoFocus
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void create();
              }
              if (e.key === "Escape") {
                setOpen(false);
                setError("");
              }
            }}
          />
          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={() => void create()}
          >
            {busy ? "추가 중…" : "등록"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setOpen(false);
              setError("");
            }}
          >
            취소
          </button>
        </>
      )}
      {!open && (
        <button type="button" disabled={disabled} onClick={() => setOpen(true)}>
          <Plus size={12} />이 교과군에 과목 추가
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
export function CurriculumEnhanced({
  context: c,
  view,
  cohort,
  onDirtyChange,
  simpleStep,
  actions = curriculumDesignActions,
  catalogEditable = true,
  renderSubjects,
  onSelectionCount,
}: {
  context: Context;
  view: View;
  cohort: number;
  onDirtyChange: (dirty: boolean) => void;
  simpleStep?: "subjects" | "hours" | "review";
  actions?: CurriculumDesignActions;
  catalogEditable?: boolean;
  renderSubjects?: (controls: CurriculumSelectionControls) => ReactNode;
  onSelectionCount?: (count: number) => void;
}) {
  const router = useRouter();
  const currentYear = c.year?.year ?? cohort;
  const selectedPlan = c.plans.find((p) => p.cohort_year === cohort);
  const credits = selectedPlan?.unit === "credits";
  const unit = credits ? "학점" : "시간";
  const duration = c.grades.length + "개년";
  const middle = c.schoolType === "중학교" && !credits;
  const plans =
    view === "cohort"
      ? c.plans.filter((p) => p.cohort_year === cohort)
      : c.grades
          .map((grade) =>
            c.plans.find((p) => p.cohort_year === currentYear - grade + 1),
          )
          .filter((p): p is Plan => !!p);
  const planKey = plans
    .map((p) => p.id)
    .sort()
    .join("|");
  const [states, setStates] = useState<Record<string, EditorState>>({});
  const [hasDraft, setHasDraft] = useState(false);
  const draftCells = useRef(new Set<string>());
  const [reload, setReload] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [publicationPlan, setPublicationPlan] = useState<Plan | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publicationError, setPublicationError] = useState("");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [showNational, setShowNational] = useState(false);
  const [inputMode, setViewMode] = useState<
    "weekly" | "semester" | "yearly" | "national"
  >(credits ? "semester" : "weekly");
  const viewMode = simpleStep === "review" ? "semester" : inputMode;
  const paired = simpleStep === "hours" && !credits;
  const [gradeFilter,setGradeFilter]=useState(0);
  const [catalogOpen,setCatalogOpen]=useState(false);
  const displayGrades=paired && gradeFilter ? c.grades.filter(g=>g===gradeFilter) : c.grades;
  const [mobileGrade, setMobileGrade] = useState(c.grades[0] ?? 1);
  const [mobileSemester, setMobileSemester] = useState(1);
  const [mobileGroup, setMobileGroup] = useState("");
  const [wideMobile, setWideMobile] = useState(false);
  const [weeksOpen, setWeeksOpen] = useState(false);
  const [exporting, setExporting] = useState<"classic" | "modern" | null>(null);
  const [adjustFor, setAdjustFor] = useState<{
    planId: string;
    subjectId: string;
    grade: number;
    semester: number;
  } | null>(null);
  const statesRef = useRef(states);
  const contextRef = useRef(c);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const active = useRef(true);
  const savingIds = useRef(new Set<string>());
  const editable = canPlan(c,"curriculum");
  const plansRef = useRef(plans);
  useEffect(() => {
    statesRef.current = states;
  }, [states]);
  useEffect(() => {
    contextRef.current = c;
  }, [c]);
  useEffect(() => {
    plansRef.current = plans;
  }, [plans]);
  useEffect(() => {
    onDirtyChange(
      hasDraft ||
        Object.values(states).some((item) => item.dirty || item.saving),
    );
  }, [states, hasDraft, onDirtyChange]);
  useEffect(() => {
    let inScope = true;
    active.current = true;
    void Promise.all(
      plans.map(async (plan) => {
        const loaded = await actions
          .load({ planId: plan.id })
          .catch(() => ({
            ok: false as const,
            error:
              "편성 자료를 불러오지 못했습니다. 다시 불러오기를 눌러 주세요.",
          }));
        if (!inScope) return;
        if (!loaded.ok) {
          setErrors((prev) => [...prev, loaded.error]);
          return;
        }
        const doc = (simpleStep ? initializeCohortSelection : initializeDesign)(
          c,
          plan,
          loaded.data.document,
        );
        const problems = validateDocument(c, doc);
        if (problems.length)
          setErrors((prev) => [...prev, ...problems.slice(0, 8)]);
        const needsResave =
          !!loaded.data.document &&
          plan.version === loaded.data.planVersion &&
          doc.cells.some((cell) => {
            const saved =
              c.hours.find(
                (h) =>
                  h.plan_id === plan.id &&
                  h.subject_id === cell.subjectId &&
                  h.grade === cell.grade &&
                  h.semester === cell.semester,
              )?.hours ?? 0;
            return Math.abs(saved - evaluateCell(doc, cell).total) > 0.000001;
          });
        const lock = editable
          ? await actions
              .claim({ planId: plan.id })
              .catch(() => ({
                ok: false as const,
                error: "편집권을 확인하지 못했습니다.",
              }))
          : null;
        if (!inScope) return;
        if (lock && !lock.ok) setErrors((prev) => [...prev, lock.error]);
        setStates((prev) => ({
          ...prev,
          [plan.id]: {
            doc,
            planVersion: loaded.data.planVersion,
            docVersion: loaded.data.documentVersion,
            locked: !editable || (!!lock?.ok && lock.data.acquired),
            loading: false,
            dirty: false,
            saving: false,
            revision: 0,
            status:
              lock?.ok && !lock.data.acquired
                ? "다른 교사가 편집 중 · 조회 전용"
                : "",
            history: [],
            future: [],
            snapshots: loaded.data.snapshots,
            needsResave,
          },
        }));
      }),
    );
    return () => {
      inScope = false;
      active.current = false;
      for (const timer of Object.values(timers.current)) clearTimeout(timer);
      timers.current = {};
      // Lease expiry is a safe fallback when the browser closes unexpectedly.
    };
    // Documents are identified by plan ID. Refreshes do not discard in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, reload]);
  useEffect(() => {
    if (!editable) return;
    const interval = setInterval(() => {
      for (const plan of plansRef.current) {
        if (statesRef.current[plan.id]?.locked)
          void actions
            .claim({ planId: plan.id })
            .catch(() => ({ ok: false as const }))
            .then((result) => {
              if (!result.ok || !result.data.acquired)
                setStates((old) =>
                  old[plan.id]
                    ? {
                        ...old,
                        [plan.id]: {
                          ...old[plan.id],
                          locked: false,
                          status:
                            "편집권이 만료되었습니다. 다시 편집권을 요청해 주세요.",
                        },
                      }
                    : old,
                );
            });
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [editable, planKey, actions]);

  useEffect(() => {
    setStates((old) =>
      Object.fromEntries(
        Object.entries(old).map(([id, state]) => {
          const plan = plansRef.current.find((p) => p.id === id);
          return [
            id,
            plan
              ? {
                  ...state,
                  doc: (simpleStep
                    ? initializeCohortSelection
                    : initializeDesign)(c, plan, state.doc),
                }
              : state,
          ];
        }),
      ),
    );
    // Catalog refreshes may add rows but must not reload the saved document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.subjects]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (
        draftCells.current.size ||
        Object.values(statesRef.current).some(
          (state) => state.dirty || state.saving,
        )
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);

  async function saveOne(planId: string, explicit = false) {
    const start = statesRef.current[planId];
    if (
      !start ||
      (!start.dirty && !explicit) ||
      start.saving ||
      !start.locked ||
      savingIds.current.has(planId)
    )
      return;
    const problems = validateDocument(contextRef.current, start.doc);
    if (problems.length) {
      setErrors(problems.slice(0, 15));
      setStates((old) => ({
        ...old,
        [planId]: {
          ...old[planId],
          status: "입력값 확인 필요 · 저장하지 않음",
        },
      }));
      return;
    }
    setStates((old) => ({
      ...old,
      [planId]: {
        ...old[planId],
        dirty: true,
        saving: true,
        status: "저장 중…",
      },
    }));
    savingIds.current.add(planId);
    const result = await actions
      .save({
        planId,
        expectedPlanVersion: start.planVersion,
        expectedDocVersion: start.docVersion,
        document: start.doc,
      })
      .catch(() => ({
        ok: false as const,
        error:
          "연결이 끊어져 저장하지 못했습니다. 입력 내용은 유지됩니다. 다시 저장해 주세요.",
      }))
      .finally(() => savingIds.current.delete(planId));
    if (!active.current) return;
    setStates((old) => {
      if (!old[planId]) return old;
      const latest = old[planId];
      const same = latest.revision === start.revision;
      return {
        ...old,
        [planId]: {
          ...latest,
          saving: false,
          ...(result.ok
            ? {
                planVersion: result.data.planVersion,
                docVersion: result.data.documentVersion,
                needsResave: false,
              }
            : {}),
          dirty: !same || !result.ok,
          status: result.ok
            ? same
              ? "자동 저장 완료"
              : "추가 변경사항 저장 대기"
            : "저장 실패 · " + result.error,
        },
      };
    });
    if (result.ok) {
      setErrors([]);
      if (statesRef.current[planId]?.revision !== start.revision)
        timers.current[planId] = setTimeout(() => void saveOne(planId), 1100);
      else router.refresh();
    } else setErrors((before) => [...before.slice(-9), result.error]);
  }
  function schedule(planId: string) {
    if (timers.current[planId]) clearTimeout(timers.current[planId]);
    timers.current[planId] = setTimeout(() => void saveOne(planId), 1000);
  }
  function mutate(
    planId: string,
    fn: (doc: CurriculumDocument) => CurriculumDocument,
  ) {
    const before = statesRef.current[planId];
    if (!editable || !before?.locked) return;
    setStates((old) => {
      const state = old[planId];
      if (!state) return old;
      const changed = fn(state.doc);
      return {
        ...old,
        [planId]: {
          ...state,
          doc: changed,
          dirty: true,
          revision: state.revision + 1,
          status: "변경사항 자동 저장 예정",
          history: [...state.history.slice(-19), state.doc],
          future: [],
        },
      };
    });
    schedule(planId);
  }
  async function reacquire(plan: Plan, force = false) {
    const result = await actions
      .claim({ planId: plan.id, force })
      .catch(() => ({
        ok: false as const,
        error: "편집권 요청에 실패했습니다. 다시 시도해 주세요.",
      }));
    if (result.ok && result.data.acquired) {
      setStates((old) =>
        old[plan.id]
          ? {
              ...old,
              [plan.id]: {
                ...old[plan.id],
                locked: true,
                status: "편집권을 획득했습니다.",
              },
            }
          : old,
      );
    } else
      setErrors((old) => [
        ...old.slice(-7),
        result.ok ? "다른 교사가 편집 중입니다." : result.error,
      ]);
  }
  async function confirm(plan: Plan, startsOn: string, note: string) {
    const state = statesRef.current[plan.id];
    if (
      !state ||
      state.dirty ||
      state.saving ||
      state.needsResave ||
      !state.locked
    ) {
      setPublicationError("저장을 완료한 뒤 공개해 주세요.");
      return;
    }
    setPublishing(true);
    setPublicationError("");
    const result = await actions
      .confirm({
        planId: plan.id,
        expectedPlanVersion: state.planVersion,
        expectedDocVersion: state.docVersion,
        startsOn,
        note,
      })
      .catch(() => ({
        ok: false as const,
        error: "확정본 생성에 실패했습니다. 저장 상태를 확인해 주세요.",
      }));
    setPublishing(false);
    if (result.ok) {
      setPublicationPlan(null);
      setStates((prev) => ({
        ...prev,
        [plan.id]: {
          ...prev[plan.id],
          status: `${startsOn} 적용 공개본 저장 완료`,
          snapshots: [
            {
              id: result.data.id,
              version: result.data.version,
              confirmed_at: new Date().toISOString(),
            },
            ...prev[plan.id].snapshots,
          ],
        },
      }));
    } else setPublicationError(result.error);
  }
  function historyMove(planId: string, undo: boolean) {
    const state = statesRef.current[planId];
    if (!state || !state.locked) return;
    const stack = undo ? state.history : state.future;
    const previous = stack.at(-1);
    if (!previous) return;
    setStates((old) => {
      const item = old[planId];
      return {
        ...old,
        [planId]: {
          ...item,
          doc: previous,
          revision: item.revision + 1,
          dirty: true,
          status: "실행 취소/재실행 자동 저장 대기",
          history: undo
            ? item.history.slice(0, -1)
            : [...item.history, item.doc],
          future: undo ? [...item.future, item.doc] : item.future.slice(0, -1),
        },
      };
    });
    schedule(planId);
  }
  const columns: Column[] = displayGrades.flatMap<Column>((grade): Column[] => {
    const target = plans.find(
      (p) =>
        p.cohort_year ===
        (view === "cohort" ? cohort : currentYear - grade + 1),
    );
    if(paired) return [1,2].flatMap(semester=>{
      const doc=target?states[target.id]?.doc:undefined;
      const fields:ScenarioHourField[]=middle&&doc&&isFreeSemester(doc,grade,semester)?["total","weekly","freeTotal","freeAdjustment","freeWeekly"]:["total","weekly"];
      return fields.map(field=>({grade,semester,plan:target,field}));
    });
    if (viewMode === "yearly")
      return [{ grade, semester: 0, plan: target, field: "year" as const }];
    const field =
      viewMode === "weekly" ? ("weekly" as const) : ("total" as const);
    return [1, 2].map((semester) => ({ grade, semester, plan: target, field }));
  });
  // Show even empty national-order groups so teachers can add a first subject.
  const groupList = orderedCurriculumGroups(c.groups).map((group) => group.id);
  // Only this entering cohort may exclude a subject. Operating-year views keep
  // the shared catalog visible because they combine multiple entering cohorts.
  const excludedIds =
    view === "cohort" && plans[0]
      ? (states[plans[0].id]?.doc.excludedSubjectIds ?? [])
      : [];
  const excludedSet = new Set(excludedIds);
  const visibleSubjects = orderedCurriculumSubjects(
    c.subjects,
    c.groups,
  ).filter(
    (subject) =>
      (paired || !collapsed.includes(subject.group_id)) && !excludedSet.has(subject.id),
  );
  const pendingEdit =
    hasDraft || Object.values(states).some((item) => item.dirty || item.saving);
  const allLoaded = plans.every((p) => !!states[p.id]);
  const selectedCount =
    allLoaded && plans.length
      ? c.subjects.filter((subject) => !excludedSet.has(subject.id)).length
      : 0;
  useEffect(() => {
    onSelectionCount?.(selectedCount);
  }, [onSelectionCount, selectedCount]);
  async function exportSheet(layout: "classic" | "modern") {
    if (!allLoaded || !plans.length || exporting) return;
    setExporting(layout);
    try {
      const { downloadCurriculumWorkbook } = await import(
        "@/lib/curriculum-export"
      );
      await downloadCurriculumWorkbook({
        context: c,
        view,
        cohort,
        layout,
        documents: Object.fromEntries(
          plans.map((plan) => [plan.id, states[plan.id].doc]),
        ),
      });
    } catch (error) {
      setErrors((old) => [
        ...old.slice(-7),
        error instanceof Error
          ? error.message
          : "엑셀 파일을 생성하지 못했습니다.",
      ]);
    } finally {
      setExporting(null);
    }
  }
  const totalOf = (subjectId: string, column: Column) => {
    const doc = column.plan ? states[column.plan.id]?.doc : null;
    const cell = getCell(doc, subjectId, column.grade, column.semester);
    if (column.field === "year") {
      if (!doc) return null;
      return [1, 2].reduce((sum, semester) => {
        const item = getCell(doc, subjectId, column.grade, semester);
        return sum + (item ? evaluateCell(doc, item).total : 0);
      }, 0);
    }
    if(paired&&cell&&doc&&middle){
      const scenario=semesterScenarios(doc,cell);
      if(column.field==="total")return scenario.normal;
      if(column.field==="weekly")return scenario.normalWeekly;
      if(column.field==="freeTotal")return scenario.adjusted;
      if(column.field==="freeWeekly")return scenario.adjustedWeekly;
      if(column.field==="freeAdjustment")return scenario.adjustment;
    }
    return !cell || !doc
      ? null
      : column.field === "weekly"
        ? (paired ? pairedWeekly(doc,cell) : cell.weekly)
        : evaluateCell(doc, cell).total;
  };
  const subjectSemesterHours = (
    subjectId: string,
    grade: number,
    semester: number,
  ) => {
    const source = plans.find(
      (plan) =>
        plan.cohort_year ===
        (view === "cohort" ? cohort : currentYear - grade + 1),
    );
    const doc = source ? states[source.id]?.doc : null;
    const cell = getCell(doc, subjectId, grade, semester);
    return doc && cell ? evaluateCell(doc, cell).total : 0;
  };
  const subjectAllHours = (subjectId: string) =>
    c.grades.reduce(
      (sum, grade) =>
        sum +
        [1, 2].reduce(
          (hours, semester) =>
            hours + subjectSemesterHours(subjectId, grade, semester),
          0,
        ),
      0,
    );
  function updateValue(subjectId: string, column: Column, next: number) {
    if (!column.plan || column.field === "year") return false;
    if(paired&&middle){
      const current=statesRef.current[column.plan.id]?.doc;
      if(!current||withScenarioHours(current,subjectId,column.grade,column.semester,column.field,next)===current){
        setErrors(["시수 입력 범위와 자유학기 지정 여부를 확인해 주세요. 기존 값은 변경하지 않았습니다."]);return false;
      }
    }
    mutate(column.plan.id, (doc) =>
      paired ? (middle?withScenarioHours(doc,subjectId,column.grade,column.semester,column.field as ScenarioHourField,next):withPairedHours(doc,subjectId,column.grade,column.semester,column.field as "weekly"|"total",next)) :
      column.field === "weekly"
        ? withWeeklyHours(doc, subjectId, column.grade, column.semester, next)
        : withFinalHours(doc, subjectId, column.grade, column.semester, next),
    );
  }
  function pasteCells(text: string, row: number, col: number, tableSubjects: typeof visibleSubjects, tableColumns: Column[]) {
    const reject = () => {
      setErrors([
        "붙여넣기 범위와 숫자를 확인해 주세요. 표 밖·교과/창체 경계를 넘거나 편집할 수 없는 셀이 포함되어 변경하지 않았습니다.",
      ]);
      return true;
    };
    const data = text
      .replace(/\r/g, "")
      .replace(/\n+$/, "")
      .split("\n")
      .map((line) => line.split("\t"));
    if (
      !data.length ||
      data.length > tableSubjects.length - row ||
      data.some(
        (cells) =>
          cells.length !== data[0].length ||
          cells.length > tableColumns.length - col,
      )
    )
      return reject();
    const scope = tableSubjects.slice(row, row + data.length);
    const creative = scope.length
      ? isCreativeGroup(
          c.groups.find((g) => g.id === scope[0].group_id)?.name ?? "",
        )
      : false;
    if (
      scope.some(
        (subject) =>
          isCreativeGroup(
            c.groups.find((g) => g.id === subject.group_id)?.name ?? "",
          ) !== creative,
      )
    )
      return reject();
    const updates = new Map<
      string,
      { subjectId: string; col: Column; number: number }[]
    >();
    for (let i = 0; i < data.length; i++)
      for (let j = 0; j < data[i].length; j++) {
        const n = Number(data[i][j].replace(/,/g, ""));
        const column = tableColumns[col + j];
        if (
          !Number.isFinite(n) ||
          (n < 0 && column.field !== "freeAdjustment") || n < -2000 ||
          n > 2000 ||
          !column.plan ||
          column.field === "year" ||
          !statesRef.current[column.plan.id]?.locked ||
          ((column.field === "weekly"||column.field==="freeWeekly") && n > 100) || (column.field==="freeAdjustment"&&!Number.isInteger(n))
        )
          return reject();
        const list = updates.get(column.plan.id) ?? [];
        list.push({
          subjectId: tableSubjects[row + i].id,
          col: column,
          number: n,
        });
        updates.set(column.plan.id, list);
      }
    for (const [planId, items] of updates)
      mutate(planId, (doc) => {
        let next = doc;
        for (const item of items)
          next = paired ? (middle?withScenarioHours(next,item.subjectId,item.col.grade,item.col.semester,item.col.field as ScenarioHourField,item.number):withPairedHours(next,item.subjectId,item.col.grade,item.col.semester,item.col.field as "weekly"|"total",item.number)) :
            item.col.field === "weekly"
              ? withWeeklyHours(
                  next,
                  item.subjectId,
                  item.col.grade,
                  item.col.semester,
                  item.number,
                )
              : withFinalHours(
                  next,
                  item.subjectId,
                  item.col.grade,
                  item.col.semester,
                  item.number,
                );
        return next;
      });
    return true;
  }
  const firstPlan = view === "cohort" ? plans[0] : undefined;
  const firstDoc = firstPlan ? states[firstPlan.id]?.doc : null;
  const detailedReview = firstDoc && showNational ? reviewCohort(c, firstDoc) : null;
  const operatingWeek =
    view === "operating"
      ? operatingWeekReview(
          c,
          currentYear,
          Object.fromEntries(
            plans.flatMap((plan) =>
              states[plan.id] ? [[plan.id, states[plan.id].doc]] : [],
            ),
          ),
        )
      : null;
  const canChangeOperatingWeeks =
    plans.length === c.grades.length &&
    plans.every((plan) => !!states[plan.id]?.locked && !states[plan.id].saving);
  function applyOperatingWeeks(patch: Partial<WeekRule>) {
    if (!operatingWeek || !canChangeOperatingWeeks) return;
    const next = { ...operatingWeek.rule, ...patch };
    for (const plan of plans)
      mutate(plan.id, (doc) => withWeeks(doc, currentYear, next, c));
  }
  const isCreativeSubject = (subject: Context["subjects"][number]) =>
    isCreativeGroup(
      c.groups.find((group) => group.id === subject.group_id)?.name ?? "",
    );
  const regularSubjects = c.subjects.filter(
    (subject) => !isCreativeSubject(subject),
  );
  const creativeSubjects = c.subjects.filter(isCreativeSubject);
  // Creative activities use the existing direct-total editing path.
  const columnsFor = (creative: boolean) => columns.map((col): Column =>
    creative && simpleStep === "hours" && !paired && col.field === "weekly"
      ? { ...col, field: "total" }
      : col,
  );
  const hourInputLabel = (subjectName: string, col: Column) =>
    `${subjectName} ${col.grade}학년 ${col.semester}학기 ${credits ? "학점" : col.field === "weekly" ? "주당 시수" : col.field==="freeTotal"?"자유학기 총시수":col.field==="freeWeekly"?"자유학기 주당 시수":col.field==="freeAdjustment"?"자유학기 조정 시수":"최종 시수"}`;
  const normalSubjectHours=(subjectId:string)=>firstDoc?firstDoc.cells.filter(cell=>cell.subjectId===subjectId).reduce((sum,cell)=>sum+semesterScenarios(firstDoc,cell).normal,0):subjectAllHours(subjectId);
  const signedHours=(n:number)=>(n>0?"+":"")+format(n);
  const renderHoursTable = (creative: boolean) => {
    const referenceColumns = paired && middle && view === "cohort" && curriculumVersion(cohort).id === "2022";
    const referenceRules = referenceColumns && firstDoc ? nationalGroupTotals(c,firstDoc) : [];
    const normalReferenceRules=referenceColumns&&firstDoc?nationalGroupTotals(c,{...firstDoc,cells:firstDoc.cells.map(cell=>({...cell,adjustments:cell.adjustments.filter(item=>!(/자유학기/.test(item.kind)))}))}):[];
    const tableColumns = columnsFor(creative);
    const tableSubjects = visibleSubjects.filter((subject) => isCreativeSubject(subject) === creative);
    const scopedSubjects = (
      creative ? creativeSubjects : regularSubjects
    ).filter((subject) => !excludedSet.has(subject.id));
    return (
      <div
        id={
          creative
            ? "curriculum-creative-hours-table"
            : "curriculum-weekly-table"
        }
        className={`cv2-table-scroll ${wideMobile ? "" : "desktop-only"}`}
        role="region"
        tabIndex={0}
        aria-label={
          creative
            ? "창의적 체험활동 별도 시수 편성표"
            : "교과 시수 엑셀식 편성표"
        }
      >
        <p className="sr-only">
          교과군별 표는 각각 독립된 본문 그룹이며, 모든 주당·최종 시수 셀을 직접
          편집할 수 있습니다.
        </p>
        <table className={"cv2-table"+(paired?" cv2-paired-table":"")} data-input-unit={credits ? "credits" : paired?"paired":tableColumns[0]?.field ?? "total"}>
          <thead>
            <tr>
              <th className="cv2-group-head" rowSpan={paired?3:2}>
                교과(군)
              </th>
              <th className="cv2-subject-head" rowSpan={paired?3:2}>
                교과목·활동
              </th>
              {referenceColumns && <>
                <th rowSpan={3} className="cv2-reference-head">기준<br/>시수</th>
                <th colSpan={2} className="cv2-reference-head">학기제</th>
                <th colSpan={2} className="cv2-reference-head">자유학기제</th>
              </>}
              {displayGrades.map((g) => (
                <th key={g} colSpan={paired ? tableColumns.filter(col=>col.grade===g).length : viewMode === "yearly" ? 1 : 2} className={paired?"cv2-paired-grade":undefined} data-grade={paired?g:undefined}>
                  {g}학년{" "}
                  <small>
                    {view === "cohort" ? cohort + g - 1 : currentYear}학년도
                  </small>
                </th>
              ))}
              {!referenceColumns && <th rowSpan={paired?3:2} className="cv2-total-head">
                {duration} 합계
              </th>}
            </tr>
            {paired && <tr className="cv2-paired-term-row">
              {referenceColumns && [0,1].map(i=><Fragment key={i}><th rowSpan={2} className="cv2-reference-head">편성<br/>시수</th><th rowSpan={2} className="cv2-reference-head">20%<br/>증감</th></Fragment>)}
              {tableColumns.filter(col=>col.field==="weekly"||col.field==="freeWeekly").map(col=>{
                const free=col.field==="freeWeekly";
                const state=col.plan?states[col.plan.id]:null;
                const rule=state?weekRule(state.doc,col.grade,col.semester):null;
                return <th colSpan={free?3:2} key={col.grade+"-"+col.semester+"-"+col.field} className={(col.semester===2?"cv2-grade-end":"cv2-term-end")+(free?" cv2-free-heading":"")} data-grade={col.grade}>
                  <span>{free?"자유학기 ":""}{col.semester}학기</span>
                  {rule && col.plan && !free && !creative && editable && state?.locked
                    ? <select aria-label={col.grade+"학년 "+col.semester+"학기 편성 주수"} title={rule.status==="confirmed"?"확정 주수":"잠정 주수"} value={rule.count} disabled={state.saving} onChange={event=>{
                        const count=Number(event.target.value) as 16|17;
                        mutate(col.plan!.id,doc=>withTermWeeks(doc,doc.cohortYear+col.grade-1,col.semester as 1|2,{...rule,count},c));
                      }}><option value={16}>16주</option><option value={17}>17주</option></select>
                    : rule && <small>{rule.count}주</small>}
                </th>;
              })}
            </tr>}
            <tr>
              {tableColumns.map((col, i) => (
                <th key={i} data-grade={paired?col.grade:undefined} data-hour-kind={paired?col.field:undefined} className={(col.field === "weekly" ? "" : "cv2-derived-head")+(paired&&col.field==="weekly"?(col.semester===2?" cv2-grade-end":" cv2-term-end"):"")}>
                  {paired ? (col.field==="weekly"||col.field==="freeWeekly"?"주당 시수":col.field==="freeAdjustment"?"조정":"총시수") : <>
                    {col.field === "year" ? "연간" : col.semester + "학기"}
                    <small className="cv2-column-unit">{credits ? "학점" : col.field === "weekly" ? "주당" : "총시수"}</small>
                  </>}
                </th>
              ))}
            </tr>
          </thead>
          {groupList
            .filter(
              (groupId) =>
                isCreativeGroup(
                  c.groups.find((group) => group.id === groupId)?.name ?? "",
                ) === creative &&
                (!simpleStep ||
                  scopedSubjects.some(
                    (subject) => subject.group_id === groupId,
                  )),
            )
            .map((groupId) => {
              const subjects = scopedSubjects.filter(
                (row) => row.group_id === groupId,
              );
              const group = c.groups.find((g) => g.id === groupId);
              const folded = !paired && collapsed.includes(groupId);
              const reference = referenceRules.find(item=>item.key===matchGroup(group?.name??""));
              const normalReference=normalReferenceRules.find(item=>item.key===matchGroup(group?.name??""));
              return (
                <tbody key={groupId} className="cv2-body-group">
                  {(!paired || !subjects.length) && <tr className="cv2-group-row">
                    <th colSpan={tableColumns.length + (referenceColumns ? 7 : 3)}>
                      <div className="cw3-group-header">
                        <button
                          type="button"
                          aria-expanded={!folded}
                          onClick={() =>
                            setCollapsed((list) =>
                              folded
                                ? list.filter((id) => id !== groupId)
                                : [...list, groupId],
                            )
                          }
                        >
                          {folded ? (
                            <ChevronRight size={14} />
                          ) : (
                            <ChevronDown size={14} />
                          )}
                          {group?.name ?? "기타 교과군"}{" "}
                          <small>({subjects.length}과목)</small>
                        </button>
                        {subjects.length > 0 && (
                          <span className="cw3-group-sum">
                            소계{" "}
                            <strong>
                              {subjects
                                .reduce(
                                  (sum, subject) =>
                                    sum + subjectAllHours(subject.id),
                                  0,
                                )
                                .toLocaleString()}
                              {unit}
                            </strong>
                          </span>
                        )}
                        {paired && middle && firstDoc && curriculumVersion(cohort).id==="2022" && (()=>{
                          const rule=nationalGroupTotals(c,firstDoc).find(item=>item.key===matchGroup(group?.name??""));
                          return rule?<span className="cw3-group-sum">기준 {rule.hours} · 편성 {rule.actual} · 증감 {rule.diff>0?"+":""}{rule.diff}</span>:null;
                        })()}
                        {editable && catalogEditable && !simpleStep && (
                          <QuickAddSubject
                            workspaceId={c.workspace.id}
                            groupId={groupId}
                            disabled={pendingEdit || !allLoaded}
                            onCreated={() => router.refresh()}
                          />
                        )}
                      </div>
                    </th>
                  </tr>}
                  {!folded &&
                    subjects.map((subject, subjectIndex) => {
                      const r = tableSubjects.findIndex(
                        (s) => s.id === subject.id,
                      );
                      return (
                        <tr key={subject.id}>
                          {(!paired || subjectIndex === 0) && <td className="cv2-group-cell" rowSpan={paired ? subjects.length : 1}>
                            <span className="cv2-merged-label">{group?.name ?? "기타"}</span>
                          </td>}
                          <th scope="row" className="cv2-subject-cell">
                            <CurriculumRowSubjectV4
                              context={c}
                              subjectId={subject.id}
                              disabled={
                                !editable ||
                                !catalogEditable ||
                                pendingEdit ||
                                !!simpleStep
                              }
                              onSaved={() => router.refresh()}
                            />
                          </th>
                          {referenceColumns && <>
                            {subjectIndex===0 && <td rowSpan={subjects.length} className="cv2-reference-cell">{reference?.hours ?? "—"}</td>}
                            <td className="cv2-reference-cell">{normalSubjectHours(subject.id).toLocaleString()}</td>
                            {subjectIndex===0 && <td rowSpan={subjects.length} className="cv2-reference-cell">{normalReference?signedHours(normalReference.diff):"—"}</td>}
                            <td className="cv2-reference-cell">{subjectAllHours(subject.id).toLocaleString()}</td>
                            {subjectIndex===0 && <td rowSpan={subjects.length} className="cv2-reference-cell">{reference ? signedHours(reference.diff) : "—"}</td>}
                          </>}
                          {tableColumns.map((col, k) => {
                            const cellValue = totalOf(subject.id, col);
                            const state = col.plan ? states[col.plan.id] : null;
                            const adjustment = getCell(state?.doc,subject.id,col.grade,col.semester)?.adjustments.filter(item=>!middle||!/자유학기/.test(item.kind)).reduce((sum,item)=>sum+item.hours,0) ?? 0;
                            const eligible =
                              simpleStep !== "review" &&
                              editable &&
                              !!state?.locked &&
                              cellValue !== null;
                            return (
                              <td
                                key={k}
                                data-grade={paired?col.grade:undefined}
                                data-hour-kind={paired?col.field:undefined}
                                className={
                                  (col.field === "total" ? "cv2-total-cell" : "")+(paired&&col.field==="weekly"?(col.semester===2?" cv2-grade-end":" cv2-term-end"):"")
                                }
                              >
                                {cellValue === null ? (
                                  "—"
                                ) : col.field === "year" ||
                                  simpleStep === "review" ? (
                                  <span className="cv2-year-sum">
                                    {format(cellValue)}
                                  </span>
                                ) : (
                                  <HourInput
                                    key={subject.id + "-" + col.grade + "-" + col.semester + "-" + col.field}
                                    cellKey={r + "-" + k}
                                    value={cellValue}
                                    signed={col.field==="freeAdjustment"}
                                    disabled={!eligible}
                                    ariaLabel={hourInputLabel(subject.name, col)}
                                    onDraftChange={(dirty) => {
                                      const key = (creative ? "creative-" : "subject-") + r + "-" + k;
                                      if (dirty) draftCells.current.add(key);
                                      else draftCells.current.delete(key);
                                      setHasDraft(draftCells.current.size > 0);
                                    }}
                                    onChange={(value) =>
                                      updateValue(subject.id, col, value)
                                    }
                                    onPaste={(text) => pasteCells(text, r, k, tableSubjects, tableColumns)}
                                  />
                                )}
                                {!credits &&
                                  (!paired || col.field === "total") &&
                                  col.field !== "year" &&
                                  eligible && (
                                    <button
                                      className={"cv2-adjust-btn"+(paired&&adjustment!==0?" cv2-adjust-value":"")}
                                      aria-label={subject.name+" "+col.grade+"학년 "+col.semester+"학기 조정 시수 설정"}
                                      title="학기별 조정 시수 설정"
                                      onClick={() =>
                                        setAdjustFor({
                                          planId: col.plan!.id,
                                          subjectId: subject.id,
                                          grade: col.grade,
                                          semester: col.semester,
                                        })
                                      }
                                    >
                                      {paired&&adjustment!==0?(adjustment>0?"+":"")+adjustment:"조정"}
                                    </button>
                                  )}
                              </td>
                            );
                          })}
                          {!referenceColumns && <td className="cv2-row-sum">
                            {subjectAllHours(subject.id).toLocaleString()}
                          </td>}
                        </tr>
                      );
                    })}
                </tbody>
              );
            })}
          <tfoot>
            <tr>
              <th colSpan={2}>
                {creative ? "창체" : "교과"} ·{" "}
                {credits
                  ? "학기·학년별 학점"
                  : paired ? "시수 소계" : tableColumns[0]?.field === "weekly"
                    ? "학기별 주당시수 합계"
                    : "학기·학년별 총시수"}
              </th>
              {referenceColumns && <><td>{creative?306:3060}</td><td>{scopedSubjects.reduce((sum,subject)=>sum+normalSubjectHours(subject.id),0).toLocaleString()}</td><td>{signedHours(scopedSubjects.reduce((sum,subject)=>sum+normalSubjectHours(subject.id),0)-(creative?306:3060))}</td><td>{scopedSubjects.reduce((sum,subject)=>sum+subjectAllHours(subject.id),0).toLocaleString()}</td><td>{signedHours(scopedSubjects.reduce((sum,subject)=>sum+subjectAllHours(subject.id),0)-(creative?306:3060))}</td></>}
              {tableColumns.map((col, k) => (
                <td
                  key={k}
                  data-grade={paired?col.grade:undefined}
                  data-hour-kind={paired?col.field:undefined}
                  className={col.field === "total" ? "cv2-total-cell" : ""}
                >
                  {Number(scopedSubjects.reduce((sum,subject)=>sum+(totalOf(subject.id,col)??0),0).toFixed(4)).toLocaleString()}
                </td>
              ))}
              {!referenceColumns && <td>
                {scopedSubjects
                  .reduce(
                    (sum, subject) => sum + subjectAllHours(subject.id),
                    0,
                  )
                  .toLocaleString()}
              </td>}
            </tr>
            {paired && creative && <tr className="cv2-paired-grand-total">
              <th colSpan={2}>교과·창체 전체 합계</th>
              {referenceColumns && <><td>3366</td><td>{c.subjects.filter(s=>!excludedSet.has(s.id)).reduce((sum,s)=>sum+normalSubjectHours(s.id),0).toLocaleString()}</td><td>{signedHours(c.subjects.filter(s=>!excludedSet.has(s.id)).reduce((sum,s)=>sum+normalSubjectHours(s.id),0)-3366)}</td><td>{c.subjects.filter(s=>!excludedSet.has(s.id)).reduce((sum,s)=>sum+subjectAllHours(s.id),0).toLocaleString()}</td><td>{signedHours(c.subjects.filter(s=>!excludedSet.has(s.id)).reduce((sum,s)=>sum+subjectAllHours(s.id),0)-3366)}</td></>}
              {tableColumns.map((col,k)=><td key={k} data-grade={col.grade} data-hour-kind={col.field} className={col.field==="weekly"?(col.semester===2?"cv2-grade-end":"cv2-term-end"):undefined}>{Number(c.subjects.filter(s=>!excludedSet.has(s.id)).reduce((sum,s)=>sum+(totalOf(s.id,col)??0),0).toFixed(4)).toLocaleString()}</td>)}
              {!referenceColumns && <td>{c.subjects.filter(s=>!excludedSet.has(s.id)).reduce((sum,s)=>sum+subjectAllHours(s.id),0).toLocaleString()}</td>}
            </tr>}
          </tfoot>
        </table>
      </div>
    );
  };
  return (
    <div className={"cv2" + (simpleStep ? " cv2-step-" + simpleStep : "") + (paired ? " cv2-paired-editor" : "")}>
      {paired && <div className="cv2-paired-workbar no-print">
        <div className="cv2-modebar" role="group" aria-label="학년별 편성 보기">
          {[0,...c.grades].map(grade=><button type="button" key={grade} aria-pressed={gradeFilter===grade} className={gradeFilter===grade?"active":""} onClick={()=>{setGradeFilter(grade);if(grade)setMobileGrade(grade);}}>{grade===0?"전체":grade+"학년"}</button>)}
        </div>
        <div className="cv2-paired-tools">
          {renderSubjects && <button type="button" aria-expanded={catalogOpen || selectedCount===0} aria-controls="cv2-catalog-panel" onClick={()=>setCatalogOpen(open=>!open)} disabled={selectedCount===0 || !allLoaded}><Plus size={14}/>과목 추가·제외</button>}
          <button type="button" aria-expanded={weeksOpen} onClick={()=>setWeeksOpen(open=>!open)}>편성 설정<ChevronDown size={14}/></button>
        </div>
      </div>}
      {(!simpleStep || simpleStep === "hours" && !paired) && <div
        className="cv2-modebar no-print"
        role="group"
        aria-label="교육과정 편성 보기 방식"
      >
        {(
          [
            ["weekly", "주당시수 편집"],
            ["semester", "학기시수 보기·조정"],
            ["yearly", "학년별 합계"],
            ["national", "국가 기준 비교"],
          ] as const
        )
          .filter(
            ([key]) =>
              !(credits && key === "weekly") &&
              ((middle && !simpleStep) || key !== "national"),
          )
          .map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={viewMode === key ? "active" : ""}
              onClick={() => {
                setViewMode(key);
                if (key === "national") setShowNational(true);
              }}
            >
              {credits && key === "semester" ? "학기별 학점 편집" : label}
            </button>
          ))}
        <span>
          {credits
            ? "입력 단위: 학점 · 시수로 자동 환산하지 않습니다."
            : "기본 입력은 주당시수 · 학기 총시수 직접 수정 시 차액은 조정 시수로 기록"}
        </span>
      </div>}
      <div className="cv2-toolbar no-print">
        {!simpleStep && <div>
          <strong>
            {view === "cohort"
              ? cohort + "학년도 입학생 · " + duration
              : currentYear + "학년도 · 1~" + c.grades.length + "학년"}
          </strong>
          <p>
            {credits
              ? "학기별 학점을 직접 수정하면 합계가 자동 계산·저장됩니다."
              : "주당 시수와 학기 총시수를 표에서 직접 수정하면 자동 계산·저장됩니다. 기존 학사일정과 시간표는 변경하지 않습니다."}
          </p>
        </div>}
        <div className="cv2-actions">
          <button
            type="button"
            disabled={Object.values(states).some((s) => s.saving)}
            onClick={() => {
              if (
                !pendingEdit ||
                window.confirm(
                  "저장하지 않은 변경사항을 버리고 최신 저장본을 불러올까요?",
                )
              ) {
                setErrors([]);
                setReload((n) => n + 1);
              }
            }}
          >
            최신 저장본 다시 불러오기
          </button>
          {allLoaded && plans.length > 0 && (!simpleStep || simpleStep === "review") && (
            <div className="cv2-export-buttons">
              <button
                type="button"
                disabled={!!exporting}
                onClick={() => void exportSheet("classic")}
              >
                <Download size={13} />
                {exporting === "classic" ? "생성 중…" : "원본형 엑셀"}
              </button>
              <button
                type="button"
                disabled={!!exporting}
                onClick={() => void exportSheet("modern")}
              >
                <Download size={13} />
                {exporting === "modern" ? "생성 중…" : "현대화 엑셀"}
              </button>
              {simpleStep === "review" && (
                <button type="button" onClick={() => window.print()}>
                  교육과정표 인쇄
                </button>
              )}
            </div>
          )}
          {plans.map((p) => {
            const item = states[p.id];
            return (
              <div className="cv2-plan-state" key={p.id}>
                <span>
                  {!simpleStep && `${p.cohort_year} 입학: `}
                  {item
                    ? item.saving
                      ? "저장 중…"
                      : item.dirty
                        ? item.status || "저장 대기"
                        : item.status || "연결됨"
                    : "불러오는 중…"}
                </span>
                {item?.needsResave && (
                  <span role="status">
                    저장된 연계 시수와 화면 계산이 다릅니다. 편성값을 검토한 뒤
                    ‘현재 편성 다시 저장’을 눌러 주세요.
                  </span>
                )}
                {item && !item.locked && editable && (
                  <button onClick={() => void reacquire(p)}>편집권 요청</button>
                )}
                {item && !item.locked && c.role === "admin" && (
                  <button onClick={() => void reacquire(p, true)}>
                    관리자 회수
                  </button>
                )}
                {item?.locked && editable && (
                  <>
                    <button
                      disabled={item.saving}
                      onClick={() => void saveOne(p.id, true)}
                    >
                      <Save size={13} />
                      {item.dirty ? "저장" : "현재 편성 다시 저장"}
                    </button>
                    {simpleStep !== "review" && (
                      <>
                        <button
                          disabled={!item.history.length}
                          onClick={() => historyMove(p.id, true)}
                        >
                          실행 취소
                        </button>
                        <button
                          disabled={!item.future.length}
                          onClick={() => historyMove(p.id, false)}
                        >
                          재실행
                        </button>
                      </>
                    )}
                    {(!simpleStep || simpleStep === "review") && (
                      <button
                        disabled={item.dirty || item.saving || item.needsResave}
                        onClick={() => {
                          setPublicationError("");
                          setPublicationPlan(p);
                        }}
                      >
                        <ShieldCheck size={13} />
                        확정·공개
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <Modal open={!!publicationPlan} onOpenChange={(open) => {
        if (!open && !publishing) setPublicationPlan(null);
      }} title="교육과정 공개" description="저장한 교육과정표가 적용 시작일부터 학교 구성원에게 표시됩니다.">
        {publicationPlan && <form className="form-stack" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          if (!publishing) void confirm(publicationPlan, String(fields.get("startsOn")), String(fields.get("note")));
        }}>
          <PublicationFields start={`${publicationPlan.cohort_year}-03-01`}
            end={addDays(`${publicationPlan.cohort_year + c.grades.length}-03-01`, -1)} />
          {publicationError && <p role="alert" className="notice notice-error">{publicationError}</p>}
          <Button type="submit" disabled={publishing}>{publishing ? "공개본 저장 중…" : "공개본 저장"}</Button>
        </form>}
      </Modal>
      {errors.length > 0 && (
        <div className="cv2-errors" role="alert">
          <button onClick={() => setErrors([])} aria-label="오류 메시지 닫기">
            ×
          </button>
          {errors.slice(-8).map((error, i) => (
            <p key={i}>{error}</p>
          ))}
        </div>
      )}
      {plans.length === 0 && (
        <p className="cv2-empty">
          연결할 입학년도 편성표가 없습니다. 먼저 ‘편성표 만들기’에서 해당
          입학년도를 생성해 주세요.
        </p>
      )}
      {plans.length > 0 && !allLoaded && (
        <p className="cv2-empty">
          교육과정 편성 자료와 편집 상태를 불러오는 중입니다.
        </p>
      )}
      {plans.length > 0 && allLoaded && (
        <>
          {simpleStep === "subjects" && firstPlan && firstDoc ? (
            renderSubjects?.({
              document: firstDoc,
              editable:
                editable &&
                states[firstPlan.id].locked &&
                !states[firstPlan.id].saving,
              select: (subjectId, selected) => {
                if (!selected && !canExcludeSubject(firstDoc, subjectId))
                  return;
                mutate(firstPlan.id, (doc) =>
                  withSubjectExcluded(doc, subjectId, !selected),
                );
              },
            })
          ) : (
            <>
              {simpleStep==="hours" && firstPlan && firstDoc && renderSubjects && <details id="cv2-catalog-panel" className="cv5-weeks-settings cv2-compact-catalog no-print" open={paired?(catalogOpen||selectedCount===0):selectedCount===0?true:undefined}>
                <summary className="cv5-weeks-toggle" onClick={event=>{if(paired){event.preventDefault();if(selectedCount>0)setCatalogOpen(open=>!open);}}}>편성 과목 관리 <small>{selectedCount}개 선택</small></summary>
                {renderSubjects({document:firstDoc,editable:editable&&states[firstPlan.id].locked&&!states[firstPlan.id].saving,select:(subjectId,selected)=>{
                  if(!selected&&!canExcludeSubject(firstDoc,subjectId))return;
                  mutate(firstPlan.id,doc=>withSubjectExcluded(doc,subjectId,!selected));
                }})}
              </details>}
              {middle && !simpleStep && (
                <CurriculumInsights
                  context={c}
                  view={view}
                  cohort={cohort}
                  documents={Object.fromEntries(
                    plans.map((plan) => [plan.id, states[plan.id].doc]),
                  )}
                />
              )}
              {!credits && (!simpleStep || simpleStep === "hours") && (
                <div className="cv5-weeks-settings no-print">
                  {simpleStep === "hours" && !paired && (
                    <button
                      type="button"
                      className="cv5-weeks-toggle"
                      aria-expanded={weeksOpen}
                      onClick={() => setWeeksOpen((v) => !v)}
                    >
                      {weeksOpen
                        ? "학기별 수업 주수 접기"
                        : "학기별 수업 주수 변경 (필요할 때만)"}
                      <ChevronDown size={14} />
                    </button>
                  )}
                  {(simpleStep !== "hours" || weeksOpen) && (
                    <div className="cv2-weeks">
                      {paired && middle && firstPlan && firstDoc && <fieldset className="cv2-free-settings">
                        <legend>자유학기 운영 학년·학기</legend>
                        <div className="cv2-free-term-options">
                          {c.grades.flatMap(grade=>[1,2].map(semester=>{
                            const key=freeSemesterKey(grade,semester);
                            const selected=freeSemesterKeys(firstDoc).includes(key);
                            const hasHours=firstDoc.cells.some(cell=>cell.grade===grade&&cell.semester===semester&&freeAdjustmentHours(cell)!==0);
                            return <label key={key} data-grade={grade}><input type="checkbox" checked={selected} disabled={!editable||!states[firstPlan.id]?.locked||hasHours} onChange={event=>mutate(firstPlan.id,doc=>withFreeSemesters(doc,event.target.checked?[...freeSemesterKeys(doc),key]:freeSemesterKeys(doc).filter(item=>item!==key)))}/>{grade}학년 {semester}학기{hasHours&&<small>조정값 있음</small>}</label>;
                          }))}
                        </div>
                        <small>선택한 학기에 자유학기 총시수·조정·주당 시수 열이 표시됩니다. 기존 조정값이 있는 학기는 조정값을 0으로 만든 후 해제할 수 있습니다. 운영 가능 학기 수는 학교의 적용 기준을 확인하세요.</small>
                      </fieldset>}
                      <strong>편성 기준 주수</strong>
                      {view === "operating" && operatingWeek ? (
                        <>
                          <label>
                            <span>
                              {currentYear}학년도 · 운영 1~{c.grades.length}학년
                              공통
                            </span>
                            <select
                              aria-label="운영 학년도 공통 수업 주수"
                              value={operatingWeek.rule.count}
                              disabled={!canChangeOperatingWeeks}
                              onChange={(e) =>
                                applyOperatingWeeks({
                                  count: Number(e.target.value) as 16 | 17,
                                })
                              }
                            >
                              <option value="16">16주</option>
                              <option value="17">17주</option>
                            </select>
                            <select
                              aria-label="운영 학년도 주수 확정 상태"
                              value={operatingWeek.rule.status}
                              disabled={!canChangeOperatingWeeks}
                              onChange={(e) =>
                                applyOperatingWeeks({
                                  status: e.target.value as WeekRule["status"],
                                })
                              }
                            >
                              <option value="confirmed">확정</option>
                              <option value="provisional">잠정</option>
                            </select>
                          </label>
                          <span className="cw3-weeks-help">
                            {operatingWeek.conflict
                              ? "학년별 주수가 서로 다릅니다. 위 값을 변경하면 연결된 입학년도 문서에 공통 적용됩니다."
                              : "운영 학년도 1~3학년에 같은 주수가 적용되어 있습니다."}
                            {!canChangeOperatingWeeks &&
                              " · 모든 학년 편성 문서 및 편집권이 필요합니다."}
                          </span>
                        </>
                      ) : (
                        plans.map((plan) => {
                          const state = states[plan.id];
                          return c.grades.flatMap((grade) =>
                            [1, 2].map((semester) => {
                              const year = plan.cohort_year + grade - 1;
                              const rule = weekRule(state.doc, grade, semester);
                              return (
                                <label
                                  key={plan.id + "-" + year + ":" + semester}
                                >
                                  <span>
                                    {year}학년도 {grade}학년 {semester}학기
                                  </span>
                                  <select
                                    value={rule.count}
                                    disabled={!state.locked}
                                    onChange={(e) =>
                                      mutate(plan.id, (doc) =>
                                        withTermWeeks(
                                          doc,
                                          year,
                                          semester as 1 | 2,
                                          {
                                            ...rule,
                                            count: Number(e.target.value) as
                                              | 16
                                              | 17,
                                          },
                                          c,
                                        ),
                                      )
                                    }
                                  >
                                    <option value="16">16주</option>
                                    <option value="17">17주</option>
                                  </select>
                                  <select
                                    value={rule.status}
                                    disabled={!state.locked}
                                    onChange={(e) =>
                                      mutate(plan.id, (doc) =>
                                        withTermWeeks(
                                          doc,
                                          year,
                                          semester as 1 | 2,
                                          {
                                            ...rule,
                                            status: e.target
                                              .value as WeekRule["status"],
                                          },
                                          c,
                                        ),
                                      )
                                    }
                                  >
                                    <option value="confirmed">확정</option>
                                    <option value="provisional">잠정</option>
                                  </select>
                                </label>
                              );
                            }),
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
              {middle && view === "cohort" && firstPlan && firstDoc && (
                <CurriculumScenario
                  context={c}
                  document={firstDoc}
                  canApply={
                    editable &&
                    !!states[firstPlan.id]?.locked &&
                    !states[firstPlan.id].saving
                  }
                  onApply={(subjectId, grade, semester, weekly) =>
                    mutate(firstPlan.id, (doc) =>
                      withWeeklyHours(doc, subjectId, grade, semester, weekly),
                    )
                  }
                />
              )}
              <section className="cv6-hours-area">
                <div className="cv6-area-heading">
                  <strong>교과 시수 편성</strong>
                  <span>
                    {credits ? "학점" : paired ? "주당 · 총시수" : viewMode === "weekly" ? "주당 시수" : "총시수"} · {duration}{" "}
                    {regularSubjects
                      .reduce(
                        (sum, subject) => sum + subjectAllHours(subject.id),
                        0,
                      )
                      .toLocaleString()}
                    {unit}
                  </span>
                </div>
                <div className="mobile-only no-print">
                  <button
                    type="button"
                    onClick={() => setWideMobile(!wideMobile)}
                  >
                    {wideMobile ? (simpleStep === "review" ? "학년별로 보기" : "과목별 편집으로 보기") : "전체 편성표 보기"}
                  </button>
                  {!wideMobile && (
                    <>
                      <div className="mobile-view-toolbar">
                        <label>
                          학년
                          <select
                            value={mobileGrade}
                            onChange={(e) =>
                              {const grade=Number(e.target.value);setMobileGrade(grade);if(paired&&gradeFilter)setGradeFilter(grade);}
                            }
                          >
                            {c.grades.map((g) => (
                              <option key={g} value={g}>
                                {g}학년
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          학기
                          <select
                            value={mobileSemester}
                            onChange={(e) =>
                              setMobileSemester(Number(e.target.value))
                            }
                          >
                            <option value={1}>1학기</option>
                            <option value={2}>2학기</option>
                          </select>
                        </label>
                        <label>
                          교과군
                          <select
                            value={mobileGroup}
                            onChange={(e) => setMobileGroup(e.target.value)}
                          >
                            <option value="">전체 (창체 포함)</option>
                            {c.groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className={`mobile-card-list${simpleStep === "review" ? " curriculum-mobile-review" : paired?" cv2-paired-mobile-list":""}`}>
                        {c.subjects
                          .filter(
                            (subject) =>
                              !excludedSet.has(subject.id) &&
                              (!mobileGroup ||
                                subject.group_id === mobileGroup),
                          )
                          .map((subject) => {
                            const col = columnsFor(isCreativeSubject(subject)).find(
                              (col) =>
                                col.grade === mobileGrade &&
                                (col.semester === mobileSemester ||
                                  col.field === "year"),
                            );
                            if (!col) return null;
                            const value = totalOf(subject.id, col),
                              state = col.plan ? states[col.plan.id] : null;
                            const eligible =
                              simpleStep !== "review" &&
                              editable &&
                              !!state?.locked &&
                              value !== null &&
                              col.field !== "year";
                            return (
                              <article
                                className="mobile-edit-card"
                                key={subject.id}
                              >
                                <h3>{subject.name}</h3>
                                <p>
                                  {
                                    c.groups.find(
                                      (g) => g.id === subject.group_id,
                                    )?.name
                                  }{" "}
                                  · {col.grade}학년 {col.semester}학기
                                </p>
                                <label className={simpleStep === "review" ? "curriculum-review-value" : undefined}>
                                  {credits
                                    ? col.field === "year" ? "연간 학점" : "학기 학점"
                                    : col.field === "weekly"
                                      ? "주당 시수"
                                      : col.field === "year"
                                        ? "연간 시수"
                                        : "학기 총시수"}
                                  {value === null ? (
                                    <span>원본 확인 필요</span>
                                  ) : simpleStep === "review" ? (
                                    <strong>{format(value)}{unit}</strong>
                                  ) : (
                                    <HourInput
                                      cellKey={`mobile-${subject.id}-${col.grade}-${col.semester}`}
                                      value={value}
                                      disabled={!eligible}
                                      ariaLabel={hourInputLabel(subject.name, col)}
                                      onDraftChange={(dirty) => {
                                        const key = `mobile-${subject.id}`;
                                        if (dirty) draftCells.current.add(key);
                                        else draftCells.current.delete(key);
                                        setHasDraft(
                                          draftCells.current.size > 0,
                                        );
                                      }}
                                      onChange={(value) =>
                                        updateValue(subject.id, col, value)
                                      }
                                    />
                                  )}
                                </label>
                                {paired && col.field==="total" && value!==null && <label>주당 시수
                                  <HourInput cellKey={`mobile-total-${subject.id}-${col.grade}-${col.semester}`}
                                    value={totalOf(subject.id,{...col,field:"weekly"})??0} disabled={!eligible}
                                    ariaLabel={hourInputLabel(subject.name,{...col,field:"weekly"})}
                                    onDraftChange={dirty=>{
                                      const key=`mobile-total-${subject.id}`;
                                      if(dirty)draftCells.current.add(key);else draftCells.current.delete(key);
                                      setHasDraft(draftCells.current.size>0);
                                    }}
                                    onChange={value=>updateValue(subject.id,{...col,field:"weekly"},value)}/>
                                </label>}
                                {paired && middle && state && isFreeSemester(state.doc,col.grade,col.semester) && (["freeTotal","freeAdjustment","freeWeekly"] as const).map(field=><label key={field}>{field==="freeTotal"?"자유학기 총시수":field==="freeAdjustment"?"자유학기 조정 시수":"자유학기 주당 시수"}
                                  <HourInput cellKey={`mobile-${field}-${subject.id}-${col.grade}-${col.semester}`} value={totalOf(subject.id,{...col,field})??0} signed={field==="freeAdjustment"} disabled={!eligible} ariaLabel={hourInputLabel(subject.name,{...col,field})} onDraftChange={dirty=>{
                                    const key=`mobile-${field}-${subject.id}`;if(dirty)draftCells.current.add(key);else draftCells.current.delete(key);setHasDraft(draftCells.current.size>0);
                                  }} onChange={value=>updateValue(subject.id,{...col,field},value)}/>
                                </label>)}
                                <p className={paired?"cv2-mobile-total-summary":undefined}>
                                  학기{" "}
                                  {format(
                                    subjectSemesterHours(
                                      subject.id,
                                      col.grade,
                                      col.semester,
                                    ),
                                  )}
                                  {unit} · {duration} 합계{" "}
                                  {format(subjectAllHours(subject.id))}
                                  {unit}
                                </p>
                                {!credits && eligible && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAdjustFor({
                                        planId: col.plan!.id,
                                        subjectId: subject.id,
                                        grade: col.grade,
                                        semester: col.semester,
                                      })
                                    }
                                  >
                                    학기 조정 시수
                                  </button>
                                )}
                              </article>
                            );
                          })}
                      </div>
                    </>
                  )}
                </div>
                {renderHoursTable(false)}
              </section>
              {creativeSubjects.some(
                (subject) => !excludedSet.has(subject.id),
              ) && (
                <section className="cv6-hours-area cv6-creative-area">
                  <div className="cv6-area-heading">
                    <strong>창의적 체험활동 시수 편성</strong>
                    <span>
                      {credits ? "학점" : paired ? "주당 · 총시수" : simpleStep === "hours" || viewMode !== "weekly" ? "총시수" : "주당 시수"} · {duration}{" "}
                      {creativeSubjects
                        .reduce(
                          (sum, subject) => sum + subjectAllHours(subject.id),
                          0,
                        )
                        .toLocaleString()}
                      {unit}
                    </span>
                  </div>
                  <p className="cv6-creative-help">
                    {credits ? "학점을 직접 입력합니다." : paired ? "주당 시수 또는 학기 총시수를 입력하면 상대값을 계산합니다." : simpleStep === "hours" ? "학기별 총시수를 입력합니다." : "교과와 구분하여 편성합니다."}
                  </p>
                  {renderHoursTable(true)}
                </section>
              )}
              {!simpleStep && view === "cohort" && excludedIds.length > 0 && (
                <section
                  className="cv6-excluded-list"
                  aria-label="해당 입학년도 운영 제외 과목"
                >
                  <div>
                    <strong>{cohort}학년도 입학생 운영 제외 과목</strong>
                    <p>
                      이 입학년도 편성표에서만 제외되었으며 다른 입학년도 및
                      과목 원본은 유지됩니다.
                    </p>
                  </div>
                  <div className="cv6-excluded-tags">
                    {c.subjects
                      .filter((subject) => excludedSet.has(subject.id))
                      .map((subject) => (
                        <span key={subject.id}>
                          {subject.name}
                          {simpleStep === "hours" && editable && firstPlan && (
                            <button
                              type="button"
                              disabled={
                                pendingEdit || !states[firstPlan.id]?.locked
                              }
                              onClick={() =>
                                mutate(firstPlan.id, (doc) =>
                                  withSubjectExcluded(doc, subject.id, false),
                                )
                              }
                            >
                              다시 포함
                            </button>
                          )}
                        </span>
                      ))}
                  </div>
                </section>
              )}
              <div className="cv6-combined-total" role="status">
                <span>
                  교과{" "}
                  {regularSubjects
                    .reduce(
                      (sum, subject) => sum + subjectAllHours(subject.id),
                      0,
                    )
                    .toLocaleString()}
                  {unit}
                </span>
                <span>+</span>
                <span>
                  창체{" "}
                  {creativeSubjects
                    .reduce(
                      (sum, subject) => sum + subjectAllHours(subject.id),
                      0,
                    )
                    .toLocaleString()}
                  {unit}
                </span>
                <span>=</span>
                <strong>
                  {duration} {firstDoc?.choiceSets?.length ? "개설 합계" : "총"}{" "}
                  {c.subjects
                    .reduce(
                      (sum, subject) => sum + subjectAllHours(subject.id),
                      0,
                    )
                    .toLocaleString()}
                  {unit}
                </strong>
              </div>
              <p className="cv2-footnote">
                입력 단위: {unit}. ‘운영 제외’는 현재 입학년도에서만 적용되며
                이미 편성 시수가 있는 과목은 제외할 수 없습니다. 학기 총시수를
                {paired ? "직접 입력하면 마지막 입력 단위를 기준으로 다시 계산합니다. 기존 수동 차액은 재계산하고 이름이 있는 조정 내역은 보존합니다. 총시수에서 환산된 주당 값은 실제 시간표 배당과 구분합니다." : "직접 변경하면 차액만 별도 조정값으로 기록돼 기존 주당 시수와 조정 내역을 보존합니다."} 숫자를 붙여넣거나 방향키로 셀을 이동할 수 있어요.
              </p>
              {middle && simpleStep === "review" && (
                <CurriculumInsights
                  context={c}
                  view={view}
                  cohort={cohort}
                  documents={Object.fromEntries(
                    plans.map((plan) => [plan.id, states[plan.id].doc]),
                  )}
                />
              )}
              {view === "cohort" && firstPlan && firstDoc && (
                <CohortChoiceManager
                  context={c}
                  doc={firstDoc}
                  unit={credits ? "학점" : "시간"}
                  editable={
                    editable &&
                    !!states[firstPlan.id]?.locked &&
                    !states[firstPlan.id]?.saving
                  }
                  onEdit={(doc) => mutate(firstPlan.id, () => doc)}
                />
              )}

              {middle && firstPlan && firstDoc && (
                <>
                  <div className="cv2-verify-head no-print">
                    <Button
                      variant="outline"
                      onClick={() => setShowNational((v) => !v)}
                    >
                      <CheckCircle2 size={15} />
                      {showNational
                        ? "추가 기준 검토 접기"
                        : "스포츠클럽·상세 검토"}
                    </Button>
                    <span>
                      {curriculumVersion(cohort).label} ·{" "}
                      {states[firstPlan.id].snapshots.length}개 확정본 조회
                    </span>
                  </div>
                  {showNational && (
                    <div className="cv2-check">
                      <p>
                        이 입학년도에 적용되는 교육과정의 기준 시수와 편성
                        시수를 비교합니다. 학교 특례·후속 개정 고시·개설 과목
                        분류는 별도 확인이 필요하므로 법적 위반 여부를 자동
                        확정하지 않습니다.
                      </p>
                      {curriculumVersion(cohort).verified ? (
                        <table>
                          <thead>
                            <tr>
                              <th>교과군</th>
                              <th>국가 기준</th>
                              <th>현재 편성</th>
                              <th>증감</th>
                              <th>검토</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailedReview?.groups.map((row) => (
                              <tr key={row.key}>
                                <th>{row.name}</th>
                                <td>{row.standard}</td>
                                <td>{format(row.planned)}</td>
                                <td>{format(row.diff)}</td>
                                <td>{detailedReview?.effectiveTotal === null ? "검토 필요" : row.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p>
                          이 입학년도에 적용할 이전 교육과정의 정확한 국가 기준
                          자료가 아직 등록되지 않았습니다.
                        </p>
                      )}
                      <p>
                        3개년 개설 시수 합계:{" "}
                        {format(detailedReview?.total ?? 0)}시간 · 학생 1인 이수 시수:{" "}
                        {detailedReview?.effectiveTotal == null
                          ? "검토 필요"
                          : format(detailedReview.effectiveTotal) + "시간"}{" "}
                        · 중학교 기준 최소 총시수 {detailedReview?.minimum}시간
                      </p>
                      <p>
                        학교스포츠클럽:{" "}
                        {sportsHoursByGrade(c, firstDoc)
                          .map(
                            (x) => x.grade + "학년 " + format(x.hours) + "시간",
                          )
                          .join(" / ")}{" "}
                        · 적용 고시·교육청 지침의 학년별 및 3개년 배당, 매 학기
                        편성 여부 확인
                      </p>
                    </div>
                  )}
                </>
              )}
              {adjustFor && states[adjustFor.planId] && (
                <AdjustmentEditor
                  detail={adjustFor}
                  doc={states[adjustFor.planId].doc}
                  subjects={c.subjects}
                  onClose={() => setAdjustFor(null)}
                  onChange={(fn) => mutate(adjustFor.planId, fn)}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function AdjustmentEditor({
  detail,
  doc,
  subjects,
  onClose,
  onChange,
}: {
  detail: {
    planId: string;
    subjectId: string;
    grade: number;
    semester: number;
  };
  doc: CurriculumDocument;
  subjects: Context["subjects"];
  onClose: () => void;
  onChange: (fn: (source: CurriculumDocument) => CurriculumDocument) => void;
}) {
  const allowFree=isFreeSemester(doc,detail.grade,detail.semester)||doc.freeSemesters===undefined;
  const [kind, setKind] = useState(allowFree?"자유학기제 시수 조정":"일반 편성 조정");
  const cell = getCell(doc, detail.subjectId, detail.grade, detail.semester);
  if (!cell) return null;
  const update = (
    fn: (current: NonNullable<typeof cell>) => NonNullable<typeof cell>,
  ) =>
    onChange((source) =>
      withCell(source, detail.subjectId, detail.grade, detail.semester, fn),
    );
  return (
    <div className="cv2-modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="cv2-adjust-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="학기 시수 조정"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cv2-dialog-head">
          <h3>학기 시수 조정</h3>
          <button type="button" onClick={onClose}>
            닫기
          </button>
        </div>
        <p>
          {subjects.find((s) => s.id === detail.subjectId)?.name} ·{" "}
          {detail.grade}학년 {detail.semester}학기
        </p>
        <p>
          기본 {format(evaluateCell(doc, cell).base)}시간 + 유형별 조정{" "}
          {format(evaluateCell(doc, cell).adjustments)}시간 + 직접 조정{" "}
          {format(cell.manual)}시간 ={" "}
          <strong>{format(evaluateCell(doc, cell).total)}시간</strong>
        </p>
        <div className="cv2-adjust-list">
          {cell.adjustments.map((adj) => (
            <div key={adj.id}>
              <span>{adj.kind}</span>
              <input
                type="number"
                step="1"
                value={adj.hours}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value))
                    update((old) => ({
                      ...old,
                      adjustments: old.adjustments.map((a) =>
                        a.id === adj.id ? { ...a, hours: value } : a,
                      ),
                    }));
                }}
              />
              <button
                type="button"
                onClick={() =>
                  update((old) => ({
                    ...old,
                    adjustments: old.adjustments.filter((a) => a.id !== adj.id),
                  }))
                }
              >
                삭제
              </button>
            </div>
          ))}
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label="조정 유형"
          >
            {[
              "자유학기제 시수 조정",
              "학교자율시간 관련 조정",
              "일반 편성 조정",
              "학교 자체 조정",
            ].filter(item=>allowFree||!/자유학기/.test(item)).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              update((old) => ({
                ...old,
                adjustments: [
                  ...old.adjustments,
                  { id: crypto.randomUUID(), kind, hours: 0 },
                ],
              }))
            }
          >
            조정 유형 추가
          </button>
        </div>
        <Button onClick={onClose}>완료</Button>
      </section>
    </div>
  );
}
