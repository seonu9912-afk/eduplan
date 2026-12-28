"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { canPlan } from "@/lib/planning-completion";
import { toast } from "@/lib/toast-store";
import "./curriculum-display.css";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Save,
  ShieldCheck,
  ChevronDown,
  Download,
  Printer,
  RefreshCw,
  AlertTriangle,
  Info,
  CircleAlert,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import { addDays } from "@/lib/domain";
import { PublicationFields } from "./publication-fields";
import type { Context, Row } from "@/lib/models";
import { CurriculumInsights, CurriculumScenario } from "./curriculum-workbench";
import { CohortChoiceManager } from "./curriculum-choice-manager-v4";
import {
  AdjustmentEditor,
  WeekCountInput,
  formatDesignHours as format,
} from "./curriculum-enhanced-controls";
import { CurriculumSheet } from "./curriculum-sheet";
import { isFilled } from "@/lib/curriculum-sheet";
import type { CurriculumCatalogActions } from "./curriculum-simple-v5";
import { CurriculumWorksheet } from "./curriculum-worksheet";
import { reviewCohort } from "@/lib/curriculum-workbench";
import {
  type CurriculumDocument,
  type WeekRule,
  initializeDesign,
  initializeCohortSelection,
  evaluateCell,
  withWeeklyHours,
  withTermWeeks,
  weekRule,
  validateDocument,
  curriculumVersion,
  withSportsPeSubstitution,
  sportsEntitlementByGrade,
  canExcludeSubject,
  withSubjectExcluded,
  freeSemesterKey,
  freeSemesterKeys,
  withFreeSemesters,
  freeAdjustmentHours,
  withAutonomyGroup,
  type AutonomyGroupKey,
} from "@/lib/curriculum-design";
import {
  analyzeCurriculumValidation,
  buildCurriculumTableModel,
} from "@/lib/curriculum-engine";
import {
  loadCurriculumDesign,
  claimCurriculumDesign,
  releaseCurriculumDesign,
  saveCurriculumDesign,
  setCurriculumClosed,
  confirmCurriculumDesign,
} from "@/app/curriculum-design-actions";

type Plan = Row<"curriculum_plans">;
export const curriculumDesignActions = {
  load: loadCurriculumDesign,
  claim: claimCurriculumDesign,
  release: releaseCurriculumDesign,
  save: saveCurriculumDesign,
  close: setCurriculumClosed,
  confirm: confirmCurriculumDesign,
};
export type CurriculumDesignActions = {
  load: typeof loadCurriculumDesign;
  claim: typeof claimCurriculumDesign;
  release?: typeof releaseCurriculumDesign;
  save: typeof saveCurriculumDesign;
  close: typeof setCurriculumClosed;
  confirm: typeof confirmCurriculumDesign;
};
export type CurriculumSelectionControls = {
  document: CurriculumDocument;
  editable: boolean;
  select: (subjectId: string, selected: boolean) => void;
  includeNewSubjectNames?: (names: string[], groupId?: string) => void;
  setAutonomyGroup?: (subjectId:string,key:AutonomyGroupKey|"")=>void;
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

export function CurriculumEnhanced({
  context: source,
  view,
  cohort,
  onDirtyChange,
  simpleStep,
  actions = curriculumDesignActions,
  sheetCatalog,onCatalogRefresh,
  renderSubjects,
  onEnableFreeActivities,
  onSelectionCount,
  flushRef,
}: {
  context: Context;
  view: View;
  cohort: number;
  onDirtyChange: (dirty: boolean) => void;
  simpleStep?: "subjects" | "hours" | "review";
  actions?: CurriculumDesignActions;
  sheetCatalog:CurriculumCatalogActions;onCatalogRefresh:()=>void;
  renderSubjects?: (controls: CurriculumSelectionControls) => ReactNode;
  onEnableFreeActivities?: (controls:CurriculumSelectionControls)=>void;
  onSelectionCount?: (count: number) => void;
  flushRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const router = useRouter();
  // Catalog writes and the route refresh complete independently. Until the
  // server component catches up, use only confirmed IDs from this workspace.
  const [created,setCreated]=useState<Pick<Context,"groups"|"subjects">>({groups:[],subjects:[]});
  const c=useMemo(()=>{
    const missing=created.subjects.filter(s=>s.workspace_id===source.workspace.id&&!source.subjects.some(old=>old.id===s.id));
    const groups=created.groups.filter(g=>g.workspace_id===source.workspace.id&&!source.groups.some(old=>old.id===g.id));
    if(!missing.length&&!groups.length)return source;
    return {...source,groups:[...source.groups,...groups],subjects:[...source.subjects,...missing]};
  },[created,source]);
  useEffect(()=>{
    if(created.subjects.length&&created.subjects.every(s=>source.subjects.some(old=>old.id===s.id))){
      setCreated({groups:[],subjects:[]});
    }
  },[created,source.subjects]);
  const currentYear = c.year?.year ?? cohort;
  const selectedPlan = c.plans.find((p) => p.cohort_year === cohort);
  const credits =
    view === "cohort"
      ? selectedPlan?.unit === "credits"
      : c.grades.some(
          (g) =>
            c.plans.find((p) => p.cohort_year === currentYear - g + 1)?.unit ===
            "credits",
        );
  const unit = credits ? "학점" : "시간";
  const middle = c.schoolType === "중학교" && !credits;
  const plans = useMemo(
    () =>
      view === "cohort"
        ? c.plans.filter((p) => p.cohort_year === cohort)
        : c.grades
            .map((grade) =>
              c.plans.find((p) => p.cohort_year === currentYear - grade + 1),
            )
            .filter((p): p is Plan => !!p),
    [c.grades, c.plans, cohort, currentYear, view],
  );
  const planKey = plans
    .map((p) => p.id)
    .sort()
    .join("|");
  const [states, setStates] = useState<Record<string, EditorState>>({});
  const [reload, setReload] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [publicationPlan, setPublicationPlan] = useState<Plan | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publicationError, setPublicationError] = useState("");
  const [showNational, setShowNational] = useState(false);
  const [validationOpen, setValidationOpen] = useState(false);
  const [inputMode, setViewMode] = useState<
    "weekly" | "semester" | "yearly" | "national"
  >(credits ? "semester" : "weekly");
  const readOnly = simpleStep === "review" || view === "operating";
  // Editing and publication use the same paired calculation model.
  const paired = !credits && (simpleStep === "hours" || simpleStep === "review" || !simpleStep);
  const viewMode = credits ? "semester" : inputMode;
  const [editorView,setEditorView]=useState<"classic"|"excel">(()=>{
    if(typeof window==="undefined")return "classic";
    try {
      const preferred=localStorage.getItem("eduplan:curriculum-editor");
      if(preferred==="classic"||preferred==="excel")return preferred;
    }catch{/* Use the viewport default when storage is unavailable. */}
    return matchMedia("(min-width:768px)").matches?"excel":"classic";
  });
  function setView(next:"classic"|"excel"){
    setEditorView(next);
    try{localStorage.setItem("eduplan:curriculum-editor",next);}catch{/* Memory only. */}
  }
  const [transitioning,setTransitioning]=useState(false);
  const transitionRef=useRef(false);
  const [gradeFilter, setGradeFilter] = useState(0);
  const [catalogOpen, setCatalogOpen] = useState(false);

  const [freeOpen, setFreeOpen] = useState(false);
  const [freeGrade, setFreeGrade] = useState("");
  const [freeTerm, setFreeTerm] = useState("");
  const [freeError, setFreeError] = useState("");
  const displayGrades =
    paired && gradeFilter ? c.grades.filter((g) => g === gradeFilter) : c.grades;
  const [weeksOpen, setWeeksOpen] = useState(false);
  const [exporting, setExporting] = useState<"classic" | "modern" | null>(null);
  const [adjustFor, setAdjustFor] = useState<{
    trigger: HTMLButtonElement;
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
  const pendingIncludeNames = useRef<Set<string>>(new Set());
  const editable = canPlan(c, "curriculum");
  const plansRef = useRef(plans);
  const actionsRef = useRef(actions);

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
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    onDirtyChange(
        transitioning || Object.values(states).some((item) => item.dirty || item.saving),
    );
  }, [states, transitioning, onDirtyChange]);

  // Load plans and acquire edit locks; release locks cleanly on unmount
  useEffect(() => {
    let inScope = true;
    active.current = true;
    const claimedIds: string[] = [];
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
        const lock =
          editable && view === "cohort"
            ? await actions
                .claim({ planId: plan.id })
                .catch(() => ({
                  ok: false as const,
                  error: "편집권을 확인하지 못했습니다.",
                }))
            : null;
        if (!inScope) {
          if (lock?.ok && lock.data.acquired) {
            void actionsRef.current.release?.({ planId: plan.id }).catch(() => {});
          }
          return;
        }
        if (lock?.ok && lock.data.acquired) claimedIds.push(plan.id);
        if (lock && !lock.ok) setErrors((prev) => [...prev, lock.error]);
        setStates((prev) => ({
          ...prev,
          [plan.id]: {
            doc,
            planVersion: loaded.data.planVersion,
            docVersion: loaded.data.documentVersion,
            locked: !editable || view !== "cohort" || (!!lock?.ok && lock.data.acquired),
            loading: false,
            dirty: false,
            saving: false,
            revision: 0,
            status:
              !editable
                ? "조회 전용 · 업무별 편집 권한 필요"
                : lock?.ok && !lock.data.acquired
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
      // Release acquired edit locks promptly when leaving the editor
      if (editable && view === "cohort" && actionsRef.current.release) {
        const idsToRelease = new Set(claimedIds);
        for (const p of plansRef.current) {
          if (statesRef.current[p.id]?.locked) idsToRelease.add(p.id);
        }
        for (const planId of idsToRelease) {
          void actionsRef.current.release({ planId }).catch(() => {});
        }
      }
    };
    // Documents are identified by plan ID. Refreshes do not discard in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, reload, view]);

  // Keep lock lease alive every 60s while editing
  useEffect(() => {
    if (!editable || view !== "cohort") return;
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
  }, [editable, planKey, view, actions]);

  // Sync newly added catalog subjects; auto-include subjects explicitly added in this cohort!
  useEffect(() => {
    const newlyAddedNames = pendingIncludeNames.current;
    const autoIncludeIds = new Set<string>();
    if (newlyAddedNames.size > 0) {
      for (const subject of c.subjects) {
        if (newlyAddedNames.has(subject.name.trim()) || newlyAddedNames.has(subject.group_id+"|"+subject.name.trim())) {
          autoIncludeIds.add(subject.id);
        }
      }
      newlyAddedNames.clear();
    }
    let needsAutoSavePlanId: string | null = null;
    setStates((old) =>
      Object.fromEntries(
        Object.entries(old).map(([id, state]) => {
          const plan = plansRef.current.find((p) => p.id === id);
          if (!plan || state.doc.closed) return [id, state];
          let nextDoc = (simpleStep ? initializeCohortSelection : initializeDesign)(
            c,
            plan,
            state.doc,
          );
          if (autoIncludeIds.size > 0 && view === "cohort") {
            let changed = false;
            for (const sid of autoIncludeIds) {
              if (nextDoc.excludedSubjectIds?.includes(sid)) {
                nextDoc = withSubjectExcluded(nextDoc, sid, false);
                changed = true;
              }
            }
            if (changed) {
              needsAutoSavePlanId = id;
              return [
                id,
                {
                  ...state,
                  doc: nextDoc,
                  dirty: true,
                  revision: state.revision + 1,
                  status: "추가 과목 반영 저장 예정",
                },
              ];
            }
          }
          return [id, { ...state, doc: nextDoc }];
        }),
      ),
    );
    if (needsAutoSavePlanId) {
      const targetId = needsAutoSavePlanId;
      if (timers.current[targetId]) clearTimeout(timers.current[targetId]);
      timers.current[targetId] = setTimeout(() => void saveOne(targetId), 600);
    }
    // Catalog refreshes may add rows but must not reload the saved document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.subjects]);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (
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

  const saveOne = useCallback(
    async (planId: string, explicit = false): Promise<boolean> => {
      const start = statesRef.current[planId];
      if (
        !start ||
        (!start.dirty && !explicit) ||
        start.saving ||
        !start.locked || start.doc.closed ||
        savingIds.current.has(planId)
      )
        return !start?.dirty;
      if(!start.doc.cells.length&&start.doc.sheet?.drafts.length)return false;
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
        return false;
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
      const result = await actionsRef.current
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
      if (!active.current) return result.ok;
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
        if (statesRef.current[planId]?.revision !== start.revision) {
          timers.current[planId] = setTimeout(() => void saveOne(planId), 900);
          return false;
        }
        router.refresh();
        return true;
      }
      toast.error(result.error);
      setErrors((before) => [...before.slice(-9), result.error]);
      return false;
    },
    [router],
  );

  // Expose flush helper so step/year switches can commit pending autosaves seamlessly
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = async () => {
      if(transitionRef.current)return false;
      for (const timer of Object.values(timers.current)) clearTimeout(timer);
      timers.current = {};
      const dirtyPlans = plansRef.current.filter((p) => statesRef.current[p.id]?.dirty);
      if (!dirtyPlans.length) return true;
      const results = await Promise.all(dirtyPlans.map((p) => saveOne(p.id, true)));
      return results.every(Boolean);
    };
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, saveOne]);

  const schedule = useCallback(
    (planId: string) => {
      if (timers.current[planId]) clearTimeout(timers.current[planId]);
      timers.current[planId] = setTimeout(() => void saveOne(planId), 1000);
    },
    [saveOne],
  );

  const mutate = useCallback(
    (planId: string, fn: (doc: CurriculumDocument) => CurriculumDocument, continuing=false) => {
      const before = statesRef.current[planId];
      if (!editable || !before?.locked || before.doc.closed || transitionRef.current) return;
      setStates((old) => {
        const state = old[planId];
        if (!state) return old;
        const changed = fn(state.doc);
        if (changed === state.doc) return old;
        return {
          ...old,
          [planId]: {
            ...state,
            doc: changed,
            dirty: true,
            revision: state.revision + 1,
            status: "변경사항 자동 저장 예정",
            history: continuing?state.history:[...state.history.slice(-29), state.doc],
            future: [],
          },
        };
      });
      schedule(planId);
    },
    [editable, schedule],
  );

  const historyMove = useCallback(
    (planId: string, undo: boolean) => {
      const state = statesRef.current[planId];
      if (!state || !state.locked || state.doc.closed || transitionRef.current) return;
      const stack = undo ? state.history : state.future;
      const previous = stack.at(-1);
      if (!previous) return;
      setStates((old) => {
        const item = old[planId];
        return {
          ...old,
          [planId]: {
            ...item,
            doc: initializeCohortSelection(contextRef.current,plansRef.current.find(p=>p.id===planId)!,previous),
            revision: item.revision + 1,
            dirty: true,
            status: undo ? "실행 취소 · 자동 저장 대기" : "다시 실행 · 자동 저장 대기",
            history: undo
              ? item.history.slice(0, -1)
              : [...item.history, item.doc],
            future: undo ? [...item.future, item.doc] : item.future.slice(0, -1),
          },
        };
      });
      schedule(planId);
    },
    [schedule],
  );

  // Global Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo/redo inside the worksheet (Spec IX-2)
  const firstPlan = view === "cohort" ? plans[0] : undefined;
  useEffect(() => {
    if (readOnly || !editable || !firstPlan) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
          !(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.tagName === "TEXTAREA" || (target.tagName === "INPUT" && !target.hasAttribute("data-design-cell")))) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        if (statesRef.current[firstPlan.id]?.history.length) {
          event.preventDefault();
          historyMove(firstPlan.id, true);
        }
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        if (statesRef.current[firstPlan.id]?.future.length) {
          event.preventDefault();
          historyMove(firstPlan.id, false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editable, firstPlan, historyMove, readOnly]);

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
      router.refresh();
    } else setPublicationError(result.error);
  }

  const allLoaded = plans.every((p) => !!states[p.id]);
  const firstDoc = firstPlan ? states[firstPlan.id]?.doc : null;
  const excludedIds = useMemo(
    () => (view === "cohort" && firstDoc ? (firstDoc.excludedSubjectIds ?? []) : []),
    [firstDoc, view],
  );
  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);
  const freeKeys = firstDoc ? freeSemesterKeys(firstDoc) : [];
  const canEditPlan = !readOnly && editable && !!firstPlan && !!firstDoc &&
    !!states[firstPlan.id]?.locked && !firstDoc.closed && !transitioning && !states[firstPlan.id]?.saving;
  const selectionControls: CurriculumSelectionControls | null = firstPlan && firstDoc ? {
    document: firstDoc,
    editable: canEditPlan,
    select: (subjectId, selected) => {
      if (!canEditPlan || (!selected && !canExcludeSubject(firstDoc, subjectId))) return;
      mutate(firstPlan.id, (doc) => withSubjectExcluded(doc, subjectId, !selected));
    },
    setAutonomyGroup: (subjectId,key) => {
      if (canEditPlan) mutate(firstPlan.id,doc=>withAutonomyGroup(doc,subjectId,key));
    },
    includeNewSubjectNames: (names, groupId) => {
      for (const name of names) pendingIncludeNames.current.add(groupId ? groupId+"|"+name.trim():name.trim());
    },
  } : null;
  async function applyFreeSemester(clear = false) {
    if (!canEditPlan || !firstDoc || !firstPlan) return;
    const grade = Number(freeGrade), semester = Number(freeTerm);
    if (!clear && (!c.grades.includes(grade) || ![1, 2].includes(semester))) {
      setFreeError("운영 학년과 학기를 올바르게 입력해 주세요."); return;
    }
    const next = clear ? [] : [freeSemesterKey(grade, semester)];
    if (firstDoc.cells.some(cell => freeAdjustmentHours(cell) !== 0 &&
      !next.includes(freeSemesterKey(cell.grade, cell.semester)))) {
      setFreeError("기존 자유학기 조정시수를 0으로 정리한 뒤 변경해 주세요."); return;
    }
    const groupNames = new Map(c.groups.map(g=>[g.id,g.name]));
    const freeActivityIds = new Set(c.subjects.filter(s=>/자유\s*학기/.test(groupNames.get(s.group_id)??"")).map(s=>s.id));
    if (firstDoc.cells.some(cell => freeActivityIds.has(cell.subjectId) &&
      evaluateCell(firstDoc,cell).total > 0 && !next.includes(freeSemesterKey(cell.grade,cell.semester)))) {
      setFreeError("기존 자유학기 활동 시수를 0으로 정리한 뒤 변경해 주세요."); return;
    }
    if (freeKeys.length > 1 && !(await confirmDialog("기존 자유학기 지정 여러 건을 변경할까요?"))) return;
    mutate(firstPlan.id, doc => withFreeSemesters(doc, next));
    setFreeOpen(false); setFreeError("");
    if (!clear && selectionControls) onEnableFreeActivities?.(selectionControls);
  }
  const pendingEdit =
    Object.values(states).some((item) => item.dirty || item.saving);
  const selectedCount =
    allLoaded && plans.length
      ? c.subjects.filter((subject) => !excludedSet.has(subject.id)).length
      : 0;
  useEffect(() => {
    onSelectionCount?.(firstDoc?.sheet?.drafts.some(isFilled)?0:selectedCount);
  }, [onSelectionCount, selectedCount,firstDoc]);

  const documentsMap = useMemo(
    () =>
      Object.fromEntries(
        plans.flatMap((plan) => (states[plan.id] ? [[plan.id, states[plan.id].doc]] : [])),
      ),
    [plans, states],
  );

  // Unified Curriculum 3.0 table model (O(1) cell index, single source of truth!)
  const tableModel = useMemo(
    () =>
      buildCurriculumTableModel({
        context: c,
        view,
        cohort,
        currentYear,
        displayGrades,
        plans,
        documents: documentsMap,
        credits,
        paired,
        viewMode,
      }),
    [c, cohort, credits, currentYear, displayGrades, documentsMap, paired, plans, view, viewMode],
  );

  // 3-tier validation engine (Input errors / Standard reviews / Operational advisories)
  const validation = useMemo(
    () => (firstDoc && view === "cohort" ? analyzeCurriculumValidation(c, firstDoc, credits) : null),
    [c, credits, firstDoc, view],
  );

  const issueCellKeys = useMemo(() => {
    const map = new Map<string, "error" | "review">();
    if (!validation) return map;
    for (const item of validation.reviews) {
      if (item.subjectId && item.grade && item.semester) {
        map.set(`${item.subjectId}|${item.grade}|${item.semester}`, "review");
      }
    }
    for (const item of validation.errors) {
      if (item.subjectId && item.grade && item.semester) {
        map.set(`${item.subjectId}|${item.grade}|${item.semester}`, "error");
      }
    }
    return map;
  }, [validation]);

  function jumpToCell(subjectId?: string, grade?: number, semester?: number) {
    if (!subjectId) return;
    if (gradeFilter && grade && gradeFilter !== grade) setGradeFilter(0);
    const row = tableModel.allRows.find((r) => r.subject.id === subjectId);
    if (!row) return;
    const colIdx = tableModel.columns.findIndex(
      (col) =>
        (!grade || col.grade === grade) &&
        (!semester || col.semester === semester),
    );
    const target=tableModel.columns[Math.max(0,colIdx)];
    requestAnimationFrame(() => {
      const el=document.getElementById("curriculum-"+subjectId)?.querySelector<HTMLElement>(
        '[data-column-id="'+target?.grade+':'+target?.semester+':'+target?.field+'"]');
      if (el) {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });

      }
    });
  }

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

  const detailedReview = firstDoc && showNational ? reviewCohort(c, firstDoc) : null;

  const primaryState = firstPlan ? states[firstPlan.id] : undefined;
  const totalIssuesCount =
    (validation?.errors.length ?? 0) + (validation?.reviews.length ?? 0);

  const closed=!!primaryState?.doc.closed;
  const excel=!readOnly&&editorView==="excel"&&!!firstPlan&&!!primaryState;
  async function toggleClosing(){
    if(!firstPlan||!primaryState?.locked||!editable||transitionRef.current)return;
    const planId=firstPlan.id;
    if(!closed&&primaryState.doc.sheet?.drafts.some(isFilled)){
      toast.warning("새 과목을 먼저 반영하거나 입력 행을 정리해 주세요.");return;
    }
    if(!await confirmDialog({
      title:closed?"마감을 취소할까요?":"교육과정 편성을 마감할까요?",
      description:closed?"이 입학년도의 편집을 다시 허용합니다. 기존 공개본은 유지됩니다.":"입력과 서식 변경을 잠급니다. 교육과정표 공개는 별도입니다.",
      confirmLabel:closed?"마감 취소":"마감",
    }))return;
    if(transitionRef.current)return;
    transitionRef.current=true;
    setTransitioning(true);
    try {
      clearTimeout(timers.current[planId]);
      const state=statesRef.current[planId];
      if(!state?.locked||state.saving||savingIds.current.has(planId)){
        toast.info("저장 후 다시 시도해 주세요.");return;
      }
      const saveFirst=!closed&&(state.dirty||state.docVersion===0||state.needsResave);
      if(saveFirst&&!await saveOne(planId,true))return;
      const version=state.docVersion+Number(saveFirst);
      const result=await actions.close({planId,expectedDocVersion:version,
        expectedPlanVersion:state.planVersion+Number(saveFirst),closed:!closed});
      if(!result.ok){setErrors([result.error]);toast.error(result.error);return;}
      setStates(old=>({...old,[planId]:{...old[planId],doc:{...old[planId].doc,closed:!closed},
        docVersion:result.data,history:[],future:[],dirty:false,status:"",needsResave:false}}));
      setFreeOpen(false);setWeeksOpen(false);setCatalogOpen(false);setAdjustFor(null);setErrors([]);
      toast.success(closed?"마감을 취소했습니다.":"교육과정 편성을 마감했습니다.");
      router.refresh();
    }catch{toast.error("마감 상태를 변경하지 못했습니다. 최신 저장본을 확인하세요.");}
    finally{transitionRef.current=false;setTransitioning(false);}
  }
  function openFree(){
    const [grade="",term=""]=(freeKeys[0]??"").split(":");
    setFreeGrade(grade);setFreeTerm(term);setFreeError("");setFreeOpen(true);
  }

  const onResave = useEffectEvent((planId: string) => {
    void saveOne(planId, true);
  });
  const needsResave = Boolean(!primaryState?.doc.closed&&primaryState?.needsResave);
  const canResave = Boolean(editable && primaryState?.locked && firstPlan);
  const firstPlanId = firstPlan?.id ?? "";

  useEffect(() => {
    if (!needsResave) {
      toast.dismissByKey("cv3-resave");
      return;
    }
    toast.show({
      key: "cv3-resave",
      message:
        "저장된 연계 시수와 화면 계산이 다릅니다. 확인 후 다시 저장해 주세요.",
      tone: "warning",
      persist: true,
      confirmLabel: "확인",
      action:
        canResave && firstPlanId
          ? {
              label: "현재 편성 다시 저장",
              onClick: () => onResave(firstPlanId),
            }
          : undefined,
    });
    return () => toast.dismissByKey("cv3-resave");
  }, [needsResave, canResave, firstPlanId]);

  const gradeTabs=paired && (
            <div className="cv2-modebar" role="group" aria-label="학년별 편성 보기">
              {[0, ...c.grades].map((grade) => (
                <button
                  type="button"
                  key={grade}
                  aria-pressed={gradeFilter === grade}
                  className={gradeFilter === grade ? "active" : ""}
                  onClick={() => {
                    setGradeFilter(grade);
                  }}
                >
                  {grade === 0 ? "전체" : `${grade}학년`}
                </button>
              ))}
            </div>
          );
  const freeForm=(
    <form id="cv3-free-popover" className={excel?"cv3-free-popover cv-free-dialog":"cv3-free-popover"} onSubmit={event => {
                  event.preventDefault(); applyFreeSemester();
                }}>
                  {!excel&&<strong>자유학기 설정</strong>}
                  <div className="cv3-free-inputs">
                    <label><input aria-label="자유학기 학년" inputMode="numeric" value={freeGrade}
                      onChange={event => setFreeGrade(event.target.value)} autoFocus />학년</label>
                    <label><input aria-label="자유학기 학기" inputMode="numeric" value={freeTerm}
                      onChange={event => setFreeTerm(event.target.value)} />학기</label>
                  </div>
                  {freeError && <small role="alert">{freeError}</small>}
                  <div className="cv3-free-actions">
                    <button type="button" onClick={() => applyFreeSemester(true)}>지정 해제</button>
                    <button type="submit" className="cv3-primary-tool" disabled={!canEditPlan}>적용</button>
                  </div>
                </form>
  );
  return (
    <div
      className={
        "cv2 cv3-shell" +
        (simpleStep ? " cv2-step-" + simpleStep : "") +
        (paired ? " cv2-paired-editor" : "")
      }
    >
      {excel&&freeOpen&&<Modal open onOpenChange={setFreeOpen} title="자유학기 설정">{freeForm}</Modal>}
      {excel&&(closed||!editable||!primaryState.locked||transitioning)&&<div className="cv-sheet-state" role="status">
        <Lock size={14}/>{transitioning?"처리 중":closed?"마감 · 읽기 전용":!editable?"조회 전용":primaryState.status||"편집 잠김"}
        {!primaryState.locked&&editable&&<><Button size="sm" onClick={()=>void reacquire(firstPlan)}>편집권 요청</Button>
          {c.role==="admin"&&<Button size="sm" onClick={()=>void reacquire(firstPlan,true)}>편집권 회수</Button>}</>}
      </div>}
      {excel&&!!errors.length&&<div className="cv-sheet-state">
        {primaryState.dirty&&<Button size="sm" disabled={primaryState.saving} onClick={()=>void saveOne(firstPlan.id,true)}>저장</Button>}
        <Button size="sm" variant="outline" onClick={async()=>{
          if(!pendingEdit||await confirmDialog("저장하지 않은 변경사항을 버리고 최신 저장본을 불러올까요?")){setErrors([]);setReload(n=>n+1);}
        }}>최신 저장본 다시 불러오기</Button>
      </div>}
      {!excel&&(
      <PageToolbar className="cv2-paired-workbar cv3-workbar no-print">
        <ToolbarGroup className="cv3-workbar-left">
          {readOnly&&gradeTabs}
          {!paired && !readOnly && (
            <div className="cv2-modebar" role="group" aria-label="교육과정 편성 보기 방식">
              {(
                [
                  ["semester", credits ? "학기별 학점 편집" : "학기시수 편집"],
                  ["yearly", "학년별 합계"],
                ] as const
              ).map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  className={viewMode === key ? "active" : ""}
                  onClick={() => setViewMode(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Compact plan status & quick actions inline */}
          {!editable && (
            <span className="cv3-readonly-badge" role="status">
              <Lock size={13} aria-hidden="true" />
              조회 전용 (업무별 편집 권한 필요)
            </span>
          )}
          {editable && view === "cohort" && primaryState && (
            <span
              className={primaryState.locked&&!primaryState.dirty&&!primaryState.saving&&(!primaryState.status||primaryState.status==="자동 저장 완료")?"sr-only":"cv3-save-pill"}
              role="status"
              data-tone={
                primaryState.saving
                  ? "neutral"
                  : primaryState.dirty
                    ? "warning"
                    : primaryState.locked
                      ? "ok"
                      : "error"
              }
            >
              {primaryState.saving
                ? "저장 중…"
                : primaryState.status || (primaryState.locked ? "저장됨" : "편집 잠김")}
            </span>
          )}
          {validation && (totalIssuesCount > 0 || validation.advisories.length > 0) && (
            <button
              type="button"
              className="cv3-validation-pill"
              data-level={
                validation.errors.length
                  ? "error"
                  : validation.reviews.length
                    ? "review"
                    : "advisory"
              }
              aria-expanded={validationOpen}
              onClick={() => setValidationOpen((open) => !open)}
            >
              {validation.errors.length > 0 ? (
                <CircleAlert size={13} aria-hidden="true" />
              ) : validation.reviews.length > 0 ? (
                <AlertTriangle size={13} aria-hidden="true" />
              ) : (
                <Info size={13} aria-hidden="true" />
              )}
              {validation.errors.length > 0
                ? `오류 ${validation.errors.length}`
                : validation.reviews.length > 0
                  ? `검토 ${validation.reviews.length}`
                  : `참고 ${validation.advisories.length}`}
            </button>
          )}
        </ToolbarGroup>

        <ToolbarGroup className="cv2-paired-tools cv3-workbar-right">
          {!readOnly&&editable&&primaryState?.locked&&<Button size="sm" disabled={transitioning||primaryState.saving} onClick={()=>void toggleClosing()}>{closed?"마감 취소":"마감"}</Button>}
          {!readOnly && !closed && paired && middle && firstDoc && (
            <div className="cv3-free-tool" onKeyDown={event => {
              if (event.key === "Escape") setFreeOpen(false);
            }}>
              <button type="button" aria-label="자유학기 설정" aria-expanded={freeOpen} aria-controls="cv3-free-popover"
                disabled={!canEditPlan} onClick={() => {
                  const [grade = "", term = ""] = (freeKeys[0] ?? "").split(":");
                  setFreeGrade(grade); setFreeTerm(term); setFreeError(""); setFreeOpen(open => !open);
                }}>
                자유학기
                {freeKeys.length ? freeKeys.map(key => {
                  const [grade, term] = key.split(":");
                  return <span className="cv3-free-value" data-grade={grade} key={key}>{grade}학년 {term}학기</span>;
                }) : <span className="cv3-free-value">미지정</span>}
                <ChevronDown size={14} />
              </button>
              {freeOpen&&freeForm}
            </div>
          )}
          {!readOnly && !closed && !credits && (
            <button
              type="button"
              aria-expanded={weeksOpen}
              aria-label="편성 설정"
              title="편성 설정"
              className="cv3-compact-action"
              onClick={() => setWeeksOpen((open) => !open)}
            >
              <span className="cv3-compact-label">편성 설정</span>
              <ChevronDown className="cv3-compact-label" size={14} />
            </button>
          )}
          {!readOnly && editable && primaryState?.locked && firstPlan && (
            <>
              {(primaryState.dirty || primaryState.needsResave) && (
                <button
                  type="button"
                  className="cv3-primary-tool"
                  disabled={primaryState.saving}
                  onClick={() => void saveOne(firstPlan.id, true)}
                >
                  <Save size={13} />
                  저장
                </button>
              )}
            </>
          )}
          {editable && firstPlan && primaryState && !primaryState.locked && view === "cohort" && (
            <>
              <button type="button" onClick={() => void reacquire(firstPlan)}>
                편집권 요청
              </button>
              {c.role === "admin" && (
                <button type="button" onClick={() => void reacquire(firstPlan, true)}>
                  관리자 회수
                </button>
              )}
            </>
          )}
          <button
            type="button"
            title="최신 저장본 다시 불러오기"
            aria-label="최신 저장본 다시 불러오기"
            disabled={Object.values(states).some((s) => s.saving)}
            onClick={async () => {
              if (
                !pendingEdit ||
                (await confirmDialog("저장하지 않은 변경사항을 버리고 최신 저장본을 불러올까요?",))
              ) {
                setErrors([]);
                setReload((n) => n + 1);
              }
            }}
          >
            <RefreshCw size={13} />
            <span className="cv3-tool-label">새로고침</span>
          </button>
          {allLoaded && plans.length > 0 && readOnly && (
            <>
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
              <button
                type="button"
                className="cv3-print-action"
                aria-label="교육과정표 인쇄"
                onClick={() => window.print()}
              >
                <Printer size={13} />
                <span className="cv3-compact-label">인쇄</span>
              </button>
              {view === "cohort" && firstPlan && editable && primaryState?.locked && (
                <button
                  type="button"
                  className="cv3-primary-tool"
                  disabled={
                    primaryState.dirty ||
                    primaryState.saving ||
                    primaryState.needsResave
                  }
                  onClick={() => {
                    setPublicationError("");
                    setPublicationPlan(firstPlan);
                  }}
                >
                  <ShieldCheck size={13} />
                  확정·공개
                </button>
              )}
            </>
          )}
        </ToolbarGroup>
      </PageToolbar>)}

      {/* 3-Tier Validation Panel (Spec XI) */}
      {validationOpen && validation && (
        <section className="cv3-validation-panel no-print" aria-label="교육과정 검증 결과">
          {validation.errors.length > 0 && (
            <div className="cv3-val-group" data-level="error">
              <strong>입력 오류 ({validation.errors.length})</strong>
              <ul>
                {validation.errors.map((item) => (
                  <li key={item.id}>
                    <span>{item.message}</span>
                    {item.subjectId && (
                      <button
                        type="button"
                        onClick={() => jumpToCell(item.subjectId, item.grade, item.semester)}
                      >
                        셀로 이동
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {validation.reviews.length > 0 && (
            <div className="cv3-val-group" data-level="review">
              <strong>교육과정 기준 검토 ({validation.reviews.length})</strong>
              <ul>
                {validation.reviews.map((item) => (
                  <li key={item.id}>
                    <span>{item.message}</span>
                    {item.subjectId && (
                      <button
                        type="button"
                        onClick={() => jumpToCell(item.subjectId, item.grade, item.semester)}
                      >
                        위치 보기
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {validation.advisories.length > 0 && (
            <div className="cv3-val-group" data-level="advisory">
              <strong>운영상 참고사항 ({validation.advisories.length})</strong>
              <ul>
                {validation.advisories.map((item) => (
                  <li key={item.id}>
                    <span>{item.message}</span>
                    {item.subjectId && (
                      <button
                        type="button"
                        onClick={() => jumpToCell(item.subjectId, item.grade, item.semester)}
                      >
                        위치 보기
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <Modal
        open={!!publicationPlan}
        onOpenChange={(open) => {
          if (!open && !publishing) setPublicationPlan(null);
        }}
        title="교육과정 공개"
        description="저장한 교육과정표가 적용 시작일부터 학교 구성원에게 표시됩니다."
      >
        {publicationPlan && (
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              if (!publishing)
                void confirm(
                  publicationPlan,
                  String(fields.get("startsOn")),
                  String(fields.get("note")),
                );
            }}
          >
            <PublicationFields
              start={`${publicationPlan.cohort_year}-03-01`}
              end={addDays(`${publicationPlan.cohort_year + c.grades.length}-03-01`, -1)}
            />
            {publicationError && (
              <p role="alert" className="notice notice-error">
                {publicationError}
              </p>
            )}
            <Button type="submit" disabled={publishing}>
              {publishing ? "공개본 저장 중…" : "공개본 저장"}
            </Button>
          </form>
        )}
      </Modal>

      {errors.length > 0 && (
        <div className="cv2-errors no-print" role="alert">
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
          {view === "operating"
            ? `${currentYear}학년도 운영 학년에 연결된 입학년도 편성표가 없습니다. 각 입학년도 편성표를 먼저 생성해 주세요.`
            : "연결할 입학년도 편성표가 없습니다. 먼저 ‘편성표 만들기’에서 해당 입학년도를 생성해 주세요."}
        </p>
      )}
      {plans.length > 0 && !allLoaded && (
        <p className="cv2-empty">
          교육과정 편성 자료와 편집 상태를 불러오는 중입니다.
        </p>
      )}

      {plans.length > 0 && allLoaded && (
        <>
          {!readOnly && !closed && firstPlan && firstDoc && renderSubjects && catalogOpen && (
            <details
              id="cv2-catalog-panel"
              className="cv5-weeks-settings cv2-compact-catalog no-print"
              open={catalogOpen}
            >
              <summary
                className="cv5-weeks-toggle"
                onClick={(event) => {
                  event.preventDefault();
                  setCatalogOpen((open) => !open);
                }}
              >
                편성 과목 관리 <small>{selectedCount}개 선택</small>
              </summary>
              {renderSubjects({
                document: firstDoc,
                editable:
                  editable &&
                  states[firstPlan.id].locked &&
                  !states[firstPlan.id].saving,
                select: (subjectId, selected) => {
                  if (!selected && !canExcludeSubject(firstDoc, subjectId))
                    return;
                  // Keep the catalog open during initial subject selection, rather
                  // than unmounting the checked control after the first selection.
                  if (selected && selectedCount === 0) setCatalogOpen(true);
                  mutate(firstPlan.id, (doc) =>
                    withSubjectExcluded(doc, subjectId, !selected),
                  );
                },
                setAutonomyGroup: selectionControls?.setAutonomyGroup,
                includeNewSubjectNames: (names, groupId) => {
                  for (const name of names) pendingIncludeNames.current.add(groupId ? groupId+"|"+name.trim():name.trim());
                },
              })}
            </details>
          )}

          {/* Operation settings drawer (Free semesters + Semester weeks + Choice sets) */}
          {!readOnly && !closed && !credits && weeksOpen && (
            <div className="cv5-weeks-settings no-print">
              <div className="cv2-weeks">
                <strong>학기별 주수 확정 상태</strong>
                {plans.map(plan => {
                  const state = states[plan.id];
                  return c.grades.flatMap(grade => [1, 2].map(semester => {
                    const year = plan.cohort_year + grade - 1;
                    const rule = weekRule(state.doc, grade, semester);
                    return <label key={plan.id + "-" + year + ":" + semester}>
                      <span>{grade}학년 {semester}학기</span>
                      <WeekCountInput value={rule.count} disabled={!canEditPlan} ariaLabel={grade+"학년 "+semester+"학기 편성 주수"}
                        onChange={count=>mutate(plan.id,doc=>withTermWeeks(doc,year,semester as 1|2,{...rule,count},c))}/>
                      <select value={rule.status} disabled={!editable || !state.locked || state.saving}
                        onChange={event => mutate(plan.id, doc => withTermWeeks(doc, year, semester as 1 | 2,
                          {...rule, status: event.target.value as WeekRule["status"]}, c))}>
                        <option value="confirmed">확정</option><option value="provisional">잠정</option>
                      </select>
                    </label>;
                  }));
                })}
                {renderSubjects && <button type="button" onClick={() => setCatalogOpen(open => !open)}>
                  전체 과목 및 교과군 관리
                </button>}
              </div>
              {view==="cohort" && middle && firstPlan && firstDoc && (
                <div className="cv2-weeks">
                  <strong>학교스포츠클럽 체육 대체 시수</strong>
                  <small>이미 편성한 체육 시수 중 대체분만 입력합니다. 전체 이수 합계에 추가하지 않습니다.</small>
                  {sportsEntitlementByGrade(c,firstDoc).map(g=><div key={g.grade}>
                    <strong>{g.grade}학년 · 인정 {g.hours}시간</strong>
                    {[1,2].map(sem=><label key={sem}>{sem}학기
                      <input type="number" min={0} max={34} step={1} aria-label={g.grade+"학년 "+sem+"학기 체육 대체 시수"}
                        value={g.substitution[sem-1]} disabled={!canEditPlan}
                        onChange={event=>mutate(firstPlan.id,doc=>withSportsPeSubstitution(doc,g.grade,sem,Number(event.target.value)))}/>
                    </label>)}
                    {!g.validSubstitution&&<small role="alert">연간 68시간 운영·최대 34시간 대체 기준을 확인하세요.</small>}
                  </div>)}
                </div>
              )}
              {view === "cohort" && firstPlan && firstDoc && (
                <CohortChoiceManager
                  context={c}
                  doc={firstDoc}
                  unit={unit}
                  editable={
                    editable &&
                    !!states[firstPlan.id]?.locked &&
                    !states[firstPlan.id]?.saving
                  }
                  onEdit={(doc) => mutate(firstPlan.id, () => doc)}
                />
              )}
            </div>
          )}

          {!readOnly&&firstPlan&&primaryState?<CurriculumSheet
            key={firstPlan.id+"-"+reload} context={c} model={tableModel} plan={firstPlan}
            doc={primaryState.doc} credits={credits} mode={!paired?"direct":middle?"scenario":"paired"}
            editable={editable&&primaryState.locked&&!closed}
            editor={{view:editorView,setView,canClose:editable&&primaryState.locked,ribbon:action=>{
              if(action==="review")setValidationOpen(open=>!open);
              if(action==="free")openFree();
              if(action==="settings"||action==="weeks")setWeeksOpen(open=>!open);
              if(action==="subjects")setCatalogOpen(open=>!open);
              if(action==="close")void toggleClosing();
            }}}
            history={{undo:!!primaryState.history.length,redo:!!primaryState.future.length,move:undo=>historyMove(firstPlan.id,undo)}}
            onChange={(fn,continuing)=>mutate(firstPlan.id,fn,continuing)}
            catalog={sheetCatalog} refresh={onCatalogRefresh}
            onCreated={items=>setCreated(old=>({groups:[...old.groups,...items.groups],subjects:[...old.subjects,...items.subjects]}))}
            onAdjust={setAdjustFor} onError={message=>setErrors([message])}
          />:
          <CurriculumWorksheet
            context={c}
            model={tableModel}
            view={view}
            cohort={cohort}
            currentYear={currentYear}
            displayGrades={displayGrades}
            credits={credits}
            paired={paired}
            pendingEdit={pendingEdit}
            wideMobile={true}
            states={states}
            issueCellKeys={issueCellKeys}
          />}

          {!readOnly&&paired&&<div className="cv-grade-tabs no-print">{gradeTabs}</div>}

          {/* Step 2 review insights, choice sets, and detailed verification */}
          {readOnly && middle && view === "cohort" && (
            <CurriculumInsights
              context={c}
              view={view}
              cohort={cohort}
              documents={documentsMap}
            />
          )}
          {readOnly && view === "cohort" && firstPlan && firstDoc && (
            <CohortChoiceManager
              context={c}
              doc={firstDoc}
              unit={unit}
              editable={
                !closed && editable &&
                !!states[firstPlan.id]?.locked &&
                !states[firstPlan.id]?.saving
              }
              onEdit={(doc) => mutate(firstPlan.id, () => doc)}
            />
          )}
          {middle && !simpleStep && view === "cohort" && firstPlan && firstDoc && (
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
          {readOnly && middle && view === "cohort" && firstPlan && firstDoc && (
            <>
              <div className="cv2-verify-head no-print">
                <Button
                  variant="outline"
                  onClick={() => setShowNational((v) => !v)}
                >
                  <CheckCircle2 size={15} />
                  {showNational ? "추가 기준 검토 접기" : "스포츠클럽·상세 검토"}
                </Button>
                <span>
                  {curriculumVersion(cohort).label} ·{" "}
                  {states[firstPlan.id].snapshots.length}개 확정본 조회
                </span>
              </div>
              {showNational && (
                <div className="cv2-check">
                  <p>
                    이 입학년도에 적용되는 교육과정의 기준 시수와 편성 시수를
                    비교합니다. 학교 특례·후속 개정 고시·개설 과목 분류는 별도
                    확인이 필요하므로 법적 위반 여부를 자동 확정하지 않습니다.
                  </p>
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
                          <td>
                            {detailedReview?.effectiveTotal === null
                              ? "검토 필요"
                              : row.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p>
                    3개년 개설 시수 합계: {format(detailedReview?.total ?? 0)}
                    시간 · 학생 1인 이수 시수:{" "}
                    {detailedReview?.effectiveTotal == null
                      ? "검토 필요"
                      : format(detailedReview.effectiveTotal) + "시간"}{" "}
                    · 중학교 기준 최소 총시수 {detailedReview?.minimum}시간
                  </p>
                  <p>
                    학교스포츠클럽:{" "}
                    {sportsEntitlementByGrade(c, firstDoc)
                      .map((x) => `${x.grade}학년 ${format(x.hours)}시간`)
                      .join(" / ")}{" "}
                    · 적용 고시·교육청 지침의 학년별 및 3개년 배당, 매 학기 편성
                    여부 확인
                  </p>
                </div>
              )}
            </>
          )}

          {adjustFor && editable && !readOnly && states[adjustFor.planId]?.locked && (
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
    </div>
  );
}
