"use client";
import { canPlan } from "@/lib/planning-completion";
import "./curriculum-display.css";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Save,
  ShieldCheck,
  ChevronDown,
  Download,
  Plus,
  MinusCircle,
  Undo2,
  Redo2,
  Printer,
  RefreshCw,
  AlertTriangle,
  Info,
  CircleAlert,
  Lock,
  Settings2,
  Table2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/common";
import { addDays } from "@/lib/domain";
import { PublicationFields } from "./publication-fields";
import type { Context, Row } from "@/lib/models";
import { orderedCurriculumGroups } from "@/lib/curriculum-group-order";
import { CurriculumInsights, CurriculumScenario } from "./curriculum-workbench";
import { CohortChoiceManager } from "./curriculum-choice-manager-v4";
import {
  AdjustmentEditor,
  HourInput,
  WeekCountInput,
  formatDesignHours as format,
} from "./curriculum-enhanced-controls";
import { CurriculumWorksheet } from "./curriculum-worksheet";
import { reviewCohort } from "@/lib/curriculum-workbench";
import {
  type CurriculumDocument,
  type WeekRule,
  type ScenarioHourField,
  initializeDesign,
  initializeCohortSelection,
  evaluateCell,
  withFinalHours,
  withWeeklyHours,
  withPairedHours,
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
  isFreeSemester,
  withFreeSemesters,
  freeAdjustmentHours,
  withScenarioHours,
  withAutonomyGroup,
  withCreativeActivityGroup,
  creativeActivityGroupName,
  isCreativeActivityGroup,
  withSportsClubActivity,
  isSportsClubAuditSubject,
  type AutonomyGroupKey,
} from "@/lib/curriculum-design";
import {
  analyzeCurriculumValidation,
  curriculumDisplaySections,
  worksheetActivityLabel,
  buildCurriculumTableModel,
  type WorksheetColumn,
  type WorksheetRowModel,
} from "@/lib/curriculum-engine";
import { orderedCurriculumSubjectsV3 } from "@/lib/curriculum-standards";
import {
  loadCurriculumDesign,
  claimCurriculumDesign,
  releaseCurriculumDesign,
  saveCurriculumDesign,
  confirmCurriculumDesign,
} from "@/app/curriculum-design-actions";

type Plan = Row<"curriculum_plans">;
export const curriculumDesignActions = {
  load: loadCurriculumDesign,
  claim: claimCurriculumDesign,
  release: releaseCurriculumDesign,
  save: saveCurriculumDesign,
  confirm: confirmCurriculumDesign,
};
export type CurriculumDesignActions = {
  load: typeof loadCurriculumDesign;
  claim: typeof claimCurriculumDesign;
  release?: typeof releaseCurriculumDesign;
  save: typeof saveCurriculumDesign;
  confirm: typeof confirmCurriculumDesign;
};
export type CurriculumSelectionControls = {
  document: CurriculumDocument;
  editable: boolean;
  select: (subjectId: string, selected: boolean) => void;
  includeNewSubjectNames?: (names: string[], groupId?: string, activityGroup?:string) => void;
  setAutonomyGroup?: (subjectId:string,key:AutonomyGroupKey|"")=>void;
  setCreativeActivityGroup?: (subjectId:string,group:string)=>void;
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
  context: c,
  view,
  cohort,
  onDirtyChange,
  simpleStep,
  actions = curriculumDesignActions,
  catalogEditable = true,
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
  catalogEditable?: boolean;
  renderSubjects?: (controls: CurriculumSelectionControls, groupId?: string, activityGroup?:string) => ReactNode;
  onEnableFreeActivities?: (controls:CurriculumSelectionControls)=>void;
  onSelectionCount?: (count: number) => void;
  flushRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const router = useRouter();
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
  const duration = c.grades.length + "개년";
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
  const [hasDraft, setHasDraft] = useState(false);
  const draftCells = useRef(new Set<string>());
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
  // Curriculum 3.0: Use the unified paired colored worksheet in BOTH Step 1 (hours) AND Step 2 (review / operating)!
  const paired = !credits && (simpleStep === "hours" || simpleStep === "review" || !simpleStep);
  const viewMode = credits ? "semester" : inputMode;
  const [gradeFilter, setGradeFilter] = useState(0);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogGroup, setCatalogGroup] = useState<string | null>(null);
  const [catalogActivity,setCatalogActivity]=useState<string|undefined>();
  const openCatalog=(groupId:string,activityGroup?:string)=>{setCatalogActivity(activityGroup&&isCreativeActivityGroup(activityGroup)?activityGroup:undefined);setCatalogGroup(groupId);};
  const [freeOpen, setFreeOpen] = useState(false);
  const [freeGrade, setFreeGrade] = useState("");
  const [freeTerm, setFreeTerm] = useState("");
  const [freeError, setFreeError] = useState("");
  const displayGrades =
    paired && gradeFilter ? c.grades.filter((g) => g === gradeFilter) : c.grades;
  const [mobileGrade, setMobileGrade] = useState(c.grades[0] ?? 1);
  const [mobileSemester, setMobileSemester] = useState(1);
  const [mobileGroup, setMobileGroup] = useState("");
  const [wideMobile, setWideMobile] = useState(false);
  const [mobileReviewWeekly, setMobileReviewWeekly] = useState(false);
  const [mobileExportOpen, setMobileExportOpen] = useState(false);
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
  const pendingIncludeNames = useRef<Set<string>>(new Set());
  const pendingActivityGroups=useRef(new Map<string,string>());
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
      hasDraft ||
        Object.values(states).some((item) => item.dirty || item.saving),
    );
  }, [states, hasDraft, onDirtyChange]);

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
    const activityAssignments=new Map<string,string>();
    if (newlyAddedNames.size > 0) {
      for (const subject of c.subjects) {
        if (newlyAddedNames.has(subject.name.trim()) || newlyAddedNames.has(subject.group_id+"|"+subject.name.trim())) {
          autoIncludeIds.add(subject.id);
          const key=subject.group_id+"|"+subject.name.trim();
          const activity=pendingActivityGroups.current.get(key);
          if(activity){activityAssignments.set(subject.id,activity);pendingActivityGroups.current.delete(key);}
        }
      }
      newlyAddedNames.clear();
    }
    let needsAutoSavePlanId: string | null = null;
    setStates((old) =>
      Object.fromEntries(
        Object.entries(old).map(([id, state]) => {
          const plan = plansRef.current.find((p) => p.id === id);
          if (!plan) return [id, state];
          let nextDoc = (simpleStep ? initializeCohortSelection : initializeDesign)(
            c,
            plan,
            state.doc,
          );
          if (autoIncludeIds.size > 0 && view === "cohort") {
            let changed = false;
            for (const sid of autoIncludeIds) {
              const activity=activityAssignments.get(sid);
              if(activity){const updated=withCreativeActivityGroup(nextDoc,sid,activity);changed=changed||updated!==nextDoc;nextDoc=updated;}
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

  const saveOne = useCallback(
    async (planId: string, explicit = false): Promise<boolean> => {
      const start = statesRef.current[planId];
      if (
        !start ||
        (!start.dirty && !explicit) ||
        start.saving ||
        !start.locked ||
        savingIds.current.has(planId)
      )
        return !start?.dirty;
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
      setErrors((before) => [...before.slice(-9), result.error]);
      return false;
    },
    [router],
  );

  // Expose flush helper so step/year switches can commit pending autosaves seamlessly
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = async () => {
      if (draftCells.current.size > 0) return false;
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
    (planId: string, fn: (doc: CurriculumDocument) => CurriculumDocument) => {
      const before = statesRef.current[planId];
      if (!editable || !before?.locked) return;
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
            history: [...state.history.slice(-29), state.doc],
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
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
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
    !!states[firstPlan.id]?.locked && !states[firstPlan.id]?.saving;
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
    setCreativeActivityGroup: (subjectId,group) => {
      if(canEditPlan)mutate(firstPlan.id,doc=>withCreativeActivityGroup(doc,subjectId,group));
    },
    includeNewSubjectNames: (names, groupId, activityGroup) => {
      for (const name of names) {const key=groupId?groupId+"|"+name.trim():name.trim();pendingIncludeNames.current.add(key);if(activityGroup)pendingActivityGroups.current.set(key,activityGroup);}
    },
  } : null;
  const canExcludeRow = (subjectId: string) => canEditPlan && !!firstDoc && canExcludeSubject(firstDoc, subjectId);
  const excludeRow = (subjectId: string) => {
    if (canExcludeRow(subjectId)) selectionControls?.select(subjectId, false);
  };
  function applyFreeSemester(clear = false) {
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
    if (freeKeys.length > 1 && !window.confirm("기존 자유학기 지정 여러 건을 변경할까요?")) return;
    mutate(firstPlan.id, doc => withFreeSemesters(doc, next));
    setFreeOpen(false); setFreeError("");
    if (!clear && selectionControls) onEnableFreeActivities?.(selectionControls);
  }
  const pendingEdit =
    hasDraft || Object.values(states).some((item) => item.dirty || item.saving);
  const selectedCount =
    allLoaded && plans.length
      ? c.subjects.filter((subject) => !excludedSet.has(subject.id)).length
      : 0;
  useEffect(() => {
    onSelectionCount?.(selectedCount);
  }, [onSelectionCount, selectedCount]);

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
    const key = `${row.rowIndex}-${colIdx >= 0 ? colIdx : 0}`;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(
        `input[data-design-cell="${key}"]`,
      );
      if (el) {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
        el.select();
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

  function updateValue(subjectId: string, column: WorksheetColumn, next: number) {
    if (!column.plan || column.field === "year") return false;
    if (paired && middle) {
      const current = statesRef.current[column.plan.id]?.doc;
      if (
        !current ||
        withScenarioHours(
          current,
          subjectId,
          column.grade,
          column.semester,
          column.field,
          next,
        ) === current
      ) {
        setErrors([
          "시수 입력 범위와 자유학기 지정 여부를 확인해 주세요. 기존 값은 변경하지 않았습니다.",
        ]);
        return false;
      }
    }
    mutate(column.plan.id, (doc) =>
      paired
        ? middle
          ? withScenarioHours(
              doc,
              subjectId,
              column.grade,
              column.semester,
              column.field as ScenarioHourField,
              next,
            )
          : withPairedHours(
              doc,
              subjectId,
              column.grade,
              column.semester,
              column.field as "weekly" | "total",
              next,
            )
        : column.field === "weekly"
          ? withWeeklyHours(doc, subjectId, column.grade, column.semester, next)
          : withFinalHours(doc, subjectId, column.grade, column.semester, next),
    );
  }

  function pasteCells(
    text: string,
    rowIndex: number,
    colIndex: number,
    rows: readonly WorksheetRowModel[],
    columns: readonly WorksheetColumn[],
  ) {
    const reject = () => {
      setErrors([
        "붙여넣기 범위와 숫자를 확인해 주세요. 표 밖이거나 편집할 수 없는 셀·유효하지 않은 숫자가 포함되어 변경하지 않았습니다.",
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
      data.length > rows.length - rowIndex ||
      data.some(
        (cells) =>
          cells.length !== data[0].length ||
          cells.length > columns.length - colIndex,
      )
    )
      return reject();
    const updates = new Map<
      string,
      { subjectId: string; col: WorksheetColumn; number: number }[]
    >();
    for (let i = 0; i < data.length; i++) {
      for (let j = 0; j < data[i].length; j++) {
        const raw = data[i][j].replace(/,/g, "").trim();
        const n = raw === "" ? 0 : Number(raw);
        const column = columns[colIndex + j];
        if (
          rows[rowIndex + i]?.values[colIndex + j] === null ||
          !Number.isFinite(n) ||
          (n < 0 && column.field !== "freeAdjustment") ||
          n < -2000 ||
          n > 2000 ||
          !column.plan ||
          column.field === "year" ||
          !statesRef.current[column.plan.id]?.locked ||
          ((column.field === "weekly" || column.field === "freeWeekly") && n > 100) ||
          (column.field === "freeAdjustment" && !Number.isInteger(n))
        )
          return reject();
        const list = updates.get(column.plan.id) ?? [];
        list.push({
          subjectId: rows[rowIndex + i].subject.id,
          col: column,
          number: n,
        });
        updates.set(column.plan.id, list);
      }
    }
    for (const [planId, items] of updates) {
      mutate(planId, (doc) => {
        let next = doc;
        for (const item of items) {
          next = paired
            ? middle
              ? withScenarioHours(
                  next,
                  item.subjectId,
                  item.col.grade,
                  item.col.semester,
                  item.col.field as ScenarioHourField,
                  item.number,
                )
              : withPairedHours(
                  next,
                  item.subjectId,
                  item.col.grade,
                  item.col.semester,
                  item.col.field as "weekly" | "total",
                  item.number,
                )
            : item.col.field === "weekly"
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
        }
        return next;
      });
    }
    return true;
  }

  const detailedReview = firstDoc && showNational ? reviewCohort(c, firstDoc) : null;

  const orderedMobileGroups = useMemo(
    () => orderedCurriculumGroups(c.groups),
    [c.groups],
  );
  const orderedMobileSubjects = useMemo(
    () => orderedCurriculumSubjectsV3(c.subjects, c.groups),
    [c.groups, c.subjects],
  );
  const mobileRowById = useMemo(
    () => new Map(tableModel.allRows.map((r) => [r.subject.id, r])),
    [tableModel.allRows],
  );

  const mobileColumns = tableModel.columns
    .map((col, index) => ({ col, index }))
    .filter(({ col }) => col.grade === mobileGrade && col.semester === mobileSemester)
    .sort((a, b) => {
      const order = ["weekly", "total", "freeWeekly", "freeTotal", "freeAdjustment"];
      return order.indexOf(a.col.field) - order.indexOf(b.col.field);
    });
  // Review uses actual adjusted hours in free semesters.
  const reviewTermIndexes = [1, 2].map(semester => {
    const matches = (field: WorksheetColumn["field"]) => tableModel.columns.findIndex(
      col => col.grade === mobileGrade && col.semester === semester && col.field === field);
    const regular = mobileReviewWeekly ? "weekly" : "total";
    const adjusted = mobileReviewWeekly ? "freeWeekly" : "freeTotal";
    const adjustedIndex = matches(adjusted);
    return adjustedIndex >= 0 ? adjustedIndex : matches(regular);
  });
  const reviewTermAvailable = reviewTermIndexes.map(index => {
    const plan = tableModel.columns[index]?.plan;
    return !!plan && !!states[plan.id]?.doc;
  });
  const reviewValues = (values: readonly (number | null)[]) =>
    reviewTermIndexes.map((index, i) => reviewTermAvailable[i] ? values[index] ?? null : null);
  const reviewAggregate = (values: readonly (number | null)[]) =>
    values.some(value => value === null) ? null :
      values.reduce<number>((sum, value) => sum + (value ?? 0), 0) / (mobileReviewWeekly ? 2 : 1);
  const reviewDisplay = (value: number | null) => value === null ? "—" : format(value);
  const mobilePlan = mobileColumns[0]?.col.plan;
  const mobilePlanState = mobilePlan ? states[mobilePlan.id] : undefined;
  const mobileWeekRule = mobilePlanState ? weekRule(mobilePlanState.doc, mobileGrade, mobileSemester) : null;
  const mobileFieldLabels: Record<string, string> = {
    total: "최종 시수", weekly: "주당 시수", freeTotal: "자유학기 총시수",
    freeWeekly: "자유학기 주당 시수", freeAdjustment: "자유학기 조정 시수",
  };
  const primaryState = firstPlan ? states[firstPlan.id] : undefined;
  const totalIssuesCount =
    (validation?.errors.length ?? 0) + (validation?.reviews.length ?? 0);

  return (
    <div
      className={
        "cv2 cv3-shell" +
        (simpleStep ? " cv2-step-" + simpleStep : "") +
        (paired ? " cv2-paired-editor" : "")
      }
    >
      {/* Compact single-row workbar (Spec VIII-8) */}
      <div className="cv2-paired-workbar cv3-workbar no-print">
        <div className="cv3-workbar-left">
          {paired && (
            <div className="cv2-modebar cv3-desktop-grade" role="group" aria-label="학년별 편성 보기">
              {[0, ...c.grades].map((grade) => (
                <button
                  type="button"
                  key={grade}
                  aria-pressed={gradeFilter === grade}
                  className={gradeFilter === grade ? "active" : ""}
                  onClick={() => {
                    setGradeFilter(grade);
                    if (grade) setMobileGrade(grade);
                  }}
                >
                  {grade === 0 ? "전체" : `${grade}학년`}
                </button>
              ))}
            </div>
          )}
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
              className="cv3-save-pill"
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
        </div>

        <div className="cv2-paired-tools cv3-workbar-right">
          {!readOnly && paired && middle && firstDoc && (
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
              {freeOpen && (
                <form id="cv3-free-popover" className="cv3-free-popover" onSubmit={event => {
                  event.preventDefault(); applyFreeSemester();
                }}>
                  <strong>자유학기 설정</strong>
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
              )}
            </div>
          )}
          {!readOnly && !credits && (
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
              <Settings2 className="cv3-mobile-action-icon" size={16} aria-hidden="true" />
            </button>
          )}
          {!readOnly && editable && primaryState?.locked && firstPlan && (
            <>
              <button
                type="button"
                title="실행 취소 (Ctrl+Z)"
                aria-label="실행 취소"
                disabled={!primaryState.history.length}
                onClick={() => historyMove(firstPlan.id, true)}
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                title="다시 실행 (Ctrl+Shift+Z)"
                aria-label="다시 실행"
                disabled={!primaryState.future.length}
                onClick={() => historyMove(firstPlan.id, false)}
              >
                <Redo2 size={14} />
              </button>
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
            <RefreshCw size={13} />
            <span className="cv3-tool-label">새로고침</span>
          </button>
          {allLoaded && plans.length > 0 && readOnly && (
            <>
              <button
                type="button"
                className="cv3-desktop-export"
                disabled={!!exporting}
                onClick={() => void exportSheet("classic")}
              >
                <Download size={13} />
                {exporting === "classic" ? "생성 중…" : "원본형 엑셀"}
              </button>
              <button
                type="button"
                className="cv3-desktop-export"
                disabled={!!exporting}
                onClick={() => void exportSheet("modern")}
              >
                <Download size={13} />
                {exporting === "modern" ? "생성 중…" : "현대화 엑셀"}
              </button>
              {paired && <div className="cv3-mobile-export">
                <button type="button" aria-expanded={mobileExportOpen} aria-controls="cv3-mobile-export-menu"
                  disabled={!!exporting} onClick={() => setMobileExportOpen(open => !open)}>
                  <Download size={15}/>{exporting ? "생성 중…" : "엑셀"}<ChevronDown size={12}/>
                </button>
                {mobileExportOpen && <div id="cv3-mobile-export-menu" className="cv3-mobile-export-menu" role="group" aria-label="엑셀 출력 형식">
                  <button type="button" disabled={!!exporting} onClick={() => {setMobileExportOpen(false);void exportSheet("classic");}}>원본형 엑셀</button>
                  <button type="button" disabled={!!exporting} onClick={() => {setMobileExportOpen(false);void exportSheet("modern");}}>현대화 엑셀</button>
                </div>}
              </div>}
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
        </div>
      </div>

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

      {primaryState?.needsResave && (
        <div className="cv3-resave-banner no-print" role="status">
          <span>저장된 연계 시수와 화면 계산이 다릅니다. 확인 후 다시 저장해 주세요.</span>
          {editable && primaryState.locked && firstPlan && (
            <button type="button" onClick={() => void saveOne(firstPlan.id, true)}>
              현재 편성 다시 저장
            </button>
          )}
        </div>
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
          <Modal open={!!catalogGroup} onOpenChange={open => { if (!open) setCatalogGroup(null); }}
            title={(catalogActivity??c.groups.find(group => group.id === catalogGroup)?.name??"교과군")+(catalogActivity?" 활동 추가":" 과목 추가")}
            description={catalogActivity?"이 영역에 속하는 활동을 추가하거나 기존 활동의 소속을 지정합니다.":"해당 교과군의 과목을 추가하거나 이번 입학년도 편성에 포함합니다."}>
            {catalogGroup && selectionControls && renderSubjects?.(selectionControls, catalogGroup,catalogActivity)}
          </Modal>
          {/* Full catalog fallback for empty groups and catalog administration. */}
          {!readOnly && firstPlan && firstDoc && renderSubjects && (catalogOpen || selectedCount === 0) && (
            <details
              id="cv2-catalog-panel"
              className="cv5-weeks-settings cv2-compact-catalog no-print"
              open={catalogOpen || selectedCount === 0}
            >
              <summary
                className="cv5-weeks-toggle"
                onClick={(event) => {
                  event.preventDefault();
                  if (selectedCount > 0) setCatalogOpen((open) => !open);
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
                setCreativeActivityGroup: selectionControls?.setCreativeActivityGroup,
                includeNewSubjectNames: (names, groupId, activityGroup) => {
                  for (const name of names) {const key=groupId?groupId+"|"+name.trim():name.trim();pendingIncludeNames.current.add(key);if(activityGroup)pendingActivityGroups.current.set(key,activityGroup);}
                },
              })}
            </details>
          )}

          {/* Operation settings drawer (Free semesters + Semester weeks + Choice sets) */}
          {!readOnly && !credits && weeksOpen && (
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
                  <strong>학교스포츠클럽 기준 검토</strong>
                  <small>동아리활동 중 기준 검토에 해당하는 활동만 지정합니다. 일반 창체 시수 집계에는 영향을 주지 않습니다. 이전 자료의 명칭 기반 검토는 소속 지정 전까지만 유지됩니다.</small>
                  {c.subjects.filter(s=>!firstDoc.excludedSubjectIds?.includes(s.id)&&creativeActivityGroupName(s.name,c.groups.find(g=>g.id===s.group_id)?.name??"",firstDoc.creativeActivityGroups?.[s.id])==="동아리활동").map(s=><label key={s.id}><input type="checkbox" disabled={!canEditPlan} checked={isSportsClubAuditSubject(firstDoc,s.id,s.name,c.groups.find(g=>g.id===s.group_id)?.name??"")} onChange={event=>mutate(firstPlan.id,doc=>withSportsClubActivity(doc,s.id,event.target.checked))}/>{s.name}</label>)}
                  <strong>체육 대체 시수</strong>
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
                  unit={credits ? "학점" : "시간"}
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

          {/* Mobile worksheet: same model, one grade and semester. */}
          {paired && (
            <div className="mobile-only no-print cv3-mobile-sheet" data-grade={mobileGrade}>
              <div className="cv3-mobile-selector">
                {!wideMobile && (
                  <>
                    <div className="cv3-mobile-segment" role="group" aria-label="모바일 학년 선택">
                      {c.grades.map((grade) => (
                        <button key={grade} type="button" data-grade={grade}
                          aria-pressed={mobileGrade === grade}
                          onClick={() => { setMobileGrade(grade); if (gradeFilter) setGradeFilter(grade); }}>
                          {grade}학년
                        </button>
                      ))}
                    </div>
                    {!readOnly && <div className="cv3-mobile-segment" role="group" aria-label="모바일 학기 선택">
                      {[1, 2].map((semester) => (
                        <button key={semester} type="button" aria-pressed={mobileSemester === semester}
                          onClick={() => setMobileSemester(semester)}>{semester}학기</button>
                      ))}
                    </div>}
                  </>
                )}
                <button type="button" className="cv3-mobile-view-toggle"
                  aria-label={wideMobile ? "학년별로 보기" : "전체 편성표 보기"}
                  title={wideMobile ? "학년별로 보기" : "전체 편성표 보기"}
                  aria-pressed={wideMobile}
                  onClick={() => { if (!wideMobile) setGradeFilter(0); setWideMobile(!wideMobile); }}>
                  <Table2 size={17} aria-hidden="true" />
                  {wideMobile && <span>학년별로 보기</span>}
                </button>
              </div>
              {!wideMobile && readOnly && (
                <>
                  <div className="cv3-mobile-week">
                    <span>{mobileGrade}학년 교육과정</span>
                    <div className="cv3-mobile-segment cv3-review-unit" role="group" aria-label="시수 표시 단위">
                      <button type="button" aria-pressed={!mobileReviewWeekly} onClick={() => setMobileReviewWeekly(false)}>총시수</button>
                      <button type="button" aria-pressed={mobileReviewWeekly} onClick={() => setMobileReviewWeekly(true)}>주당시수</button>
                    </div>
                  </div>
                  <div className="cv3-mobile-grid-wrap" role="region" aria-label="모바일 교육과정 검토표" tabIndex={0}>
                    <table className="cv3-mobile-grid cv3-mobile-review-grid" aria-label={mobileGrade+"학년 교육과정 검토표"}>
                      <colgroup><col className="cv3-m-group-col"/><col className="cv3-m-subject-col"/><col/><col/><col/></colgroup>
                      <thead><tr><th scope="col">교과군</th><th scope="col">교과목</th><th scope="col">1학기</th><th scope="col">2학기</th><th scope="col">{mobileReviewWeekly ? "평균" : "합계"}</th></tr></thead>
                      {curriculumDisplaySections(tableModel.sections).map(section => (
                        <tbody key={section.area}>
                          {section.groups.flatMap(group => group.rows.map((row) => {
                            const labelLayout=worksheetActivityLabel(group.rows,row,group.groupName,section.area);
                            const merged = labelLayout.merged || (group.rows.length===1&&group.groupName===row.subject.name);
                            const values = reviewValues(row.values);
                            return <tr key={row.subject.id}>
                              {merged ? <th scope="row" colSpan={2}>{row.subject.name}</th> : <>
                                {labelLayout.groupStart && <th className="cv3-mobile-group" rowSpan={labelLayout.groupSpan}>{labelLayout.groupLabel}</th>}
                                <th scope="row">{labelLayout.hideName?"":row.subject.name}</th>
                              </>}
                              {values.map((value,i) => <td key={i}>{reviewDisplay(value)}</td>)}
                              <td className="cv3-review-sum">{reviewDisplay(reviewAggregate(values))}</td>
                            </tr>;
                          }))}
                          <tr className="cv3-mobile-subtotal"><th colSpan={2} scope="row">{section.subtotal.label}</th>
                            {reviewValues(section.subtotal.columnTotals).map((value,i) => <td key={i}>{reviewDisplay(value)}</td>)}
                            <td>{reviewDisplay(reviewAggregate(reviewValues(section.subtotal.columnTotals)))}</td>
                          </tr>
                        </tbody>
                      ))}
                      <tfoot><tr><th colSpan={2} scope="row">{tableModel.grandTotal.label}</th>
                        {reviewValues(tableModel.grandTotal.columnTotals).map((value,i) => <td key={i}>{reviewDisplay(value)}</td>)}
                        <td>{reviewDisplay(reviewAggregate(reviewValues(tableModel.grandTotal.columnTotals)))}</td>
                      </tr>
                      {!mobileReviewWeekly && tableModel.studentTotal && <tr><th colSpan={2} scope="row">학생 이수 합계</th>
                        {reviewValues(tableModel.studentTotal.columnTotals).map((value,i) => <td key={i}>{reviewDisplay(value)}</td>)}
                        <td>{reviewDisplay(reviewAggregate(reviewValues(tableModel.studentTotal.columnTotals)))}</td>
                      </tr>}</tfoot>
                    </table>
                  </div>
                  {reviewTermAvailable.some(available => !available) && <p className="cv3-mobile-review-note">편성 자료가 없는 학기는 —로 표시하며 연간 합계는 계산하지 않습니다.</p>}
                  <p className="cv3-mobile-review-note">자유학기는 조정 후 시수 기준입니다. 기준 시수·증감·자유학기 조정 내역은 전체 편성표에서 확인할 수 있습니다.</p>
                </>
              )}
              {!wideMobile && !readOnly && (
                <>
                  {mobileWeekRule && mobilePlan && mobilePlanState && (
                    <div className="cv3-mobile-week">
                      <span>{mobileGrade}학년 {mobileSemester}학기</span>
                      <label>수업 주수
                        {readOnly ? <strong>{mobileWeekRule.count}주</strong> :
                          <WeekCountInput key={mobileGrade + "-" + mobileSemester}
                            ariaLabel={`${mobileGrade}학년 ${mobileSemester}학기 편성 주수`}
                            value={mobileWeekRule.count}
                            disabled={!editable || !mobilePlanState.locked || mobilePlanState.saving}
                            onChange={(count) => mutate(mobilePlan.id, (doc) =>
                              withTermWeeks(doc, mobilePlan.cohort_year + mobileGrade - 1,
                                mobileSemester as 1 | 2, { ...weekRule(doc, mobileGrade, mobileSemester), count }, c))}
                          />}
                      </label>
                    </div>
                  )}
                  <div className="cv3-mobile-grid-wrap" role="region" aria-label="모바일 교육과정 편성표" tabIndex={0}>
                    <table className={`cv3-mobile-grid${mobileColumns.length > 2 ? " has-free" : ""}`}>
                      <colgroup><col className="cv3-m-group-col"/><col className="cv3-m-subject-col"/>
                        {mobileColumns.map(({col}) => <col key={col.field} />)}
                      </colgroup>
                      <thead><tr>
                        <th scope="col">교과군</th><th scope="col">과목</th>
                        {mobileColumns.map(({col}) => (
                          <th key={col.field} scope="col">{col.field === "total" ? "총시수" :
                            col.field === "freeTotal" ? "자유 총시수" :
                            col.field === "freeWeekly" ? "자유 주당" :
                            col.field === "freeAdjustment" ? "자유 조정" : "주당 시수"}</th>
                        ))}
                      </tr></thead>
                      {curriculumDisplaySections(tableModel.sections).map((section) => (
                        <tbody key={section.area}>
                          {section.groups.flatMap((group) => group.rows.map((row) => {
                            const creative = section.area === "creative";
                            const labelLayout=worksheetActivityLabel(group.rows,row,group.groupName,section.area);
                            const fixedCreative = creative && /^(자율(?:[·⋅ㆍ]자치)?|동아리|봉사|진로)활동$/.test(row.subject.name.replace(/\s/g,""));
                            return <tr key={row.subject.id}>
                              {labelLayout.groupStart && <th className="cv3-mobile-group" scope="rowgroup" rowSpan={labelLayout.groupSpan}>
                                {labelLayout.groupLabel}
                                {canEditPlan && renderSubjects && <button type="button" className="cv3-row-action"
                                  aria-label={labelLayout.groupLabel+(creative?" 활동 추가":" 과목 추가")} onClick={()=>openCatalog(group.groupId,creative?labelLayout.groupLabel:undefined)}><Plus size={13}/></button>}
                              </th>}
                              <th scope="row" className="cv3-mobile-subject" colSpan={labelLayout.merged ? 2 : 1}>
                                {labelLayout.hideName?"":row.subject.name}
                                {canEditPlan && !fixedCreative && <button type="button" className="cv3-row-action cv3-row-exclude"
                                  aria-label={row.subject.name+" 편성 제외"} disabled={!canExcludeRow(row.subject.id)}
                                  onClick={()=>excludeRow(row.subject.id)}><MinusCircle size={13}/></button>}
                                {!readOnly && editable && mobilePlan && mobilePlanState?.locked &&
                                  row.values[mobileColumns[0]?.index ?? -1] != null && (
                                    <button type="button" className="cv3-mobile-adjust"
                                      title={row.subject.name + " 학기 조정 시수"}
                                      aria-label={row.subject.name + " 학기 조정 시수"}
                                      onClick={() => setAdjustFor({planId:mobilePlan.id,subjectId:row.subject.id,
                                        grade:mobileGrade,semester:mobileSemester})}>
                                      <Settings2 size={12} aria-hidden="true"/>
                                    </button>
                                  )}
                              </th>
                              {mobileColumns.map(({col,index}) => {
                                const value = row.values[index];
                                const key = `mobile-sheet-${row.subject.id}-${col.grade}-${col.semester}-${col.field}`;
                                return <td key={col.field}>
                                  {value == null ? <span title="원본 확인 필요">—</span> : readOnly ? format(value) :
                                    <HourInput key={key} cellKey={key} value={value}
                                      signed={col.field === "freeAdjustment"}
                                      disabled={!editable || !mobilePlanState?.locked}
                                      ariaLabel={`${row.subject.name} ${col.grade}학년 ${col.semester}학기 ${mobileFieldLabels[col.field]}`}
                                      onDraftChange={(dirty) => {
                                        if (dirty) draftCells.current.add(key);
                                        else draftCells.current.delete(key);
                                        setHasDraft(draftCells.current.size > 0);
                                      }}
                                      onChange={(val) => updateValue(row.subject.id,col,val)} />}
                                </td>;
                              })}
                            </tr>;
                          }))}
                          <tr className="cv3-mobile-subtotal"><th colSpan={2}>{section.subtotal.label}</th>
                            {mobileColumns.map(({col,index}) => <td key={col.field}>{format(section.subtotal.columnTotals[index] ?? 0)}</td>)}
                          </tr>
                        </tbody>
                      ))}
                      <tfoot><tr><th colSpan={2}>전체 합계</th>
                        {mobileColumns.map(({col,index}) => <td key={col.field}>{format(tableModel.grandTotal.columnTotals[index] ?? 0)}</td>)}
                      </tr></tfoot>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
          {/* Legacy card editor for non-paired / credit modes only. */}
          {!paired && <div className="mobile-only no-print">
            <button type="button" onClick={() => setWideMobile(!wideMobile)}>
              {wideMobile
                ? readOnly
                  ? "학년별로 보기"
                  : "과목별 편집으로 보기"
                : "전체 편성표 보기"}
            </button>
            {!wideMobile && (
              <>
                <div className="mobile-view-toolbar">
                  <label>
                    학년
                    <select
                      value={mobileGrade}
                      onChange={(e) => {
                        const grade = Number(e.target.value);
                        setMobileGrade(grade);
                        if (paired && gradeFilter) setGradeFilter(grade);
                      }}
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
                      onChange={(e) => setMobileSemester(Number(e.target.value))}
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
                      <option value="">전체 (창체·자유학기 포함)</option>
                      {orderedMobileGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div
                  className={`mobile-card-list${
                    readOnly
                      ? " curriculum-mobile-review"
                      : paired
                        ? " cv2-paired-mobile-list"
                        : ""
                  }`}
                >
                  {orderedMobileSubjects
                    .filter(
                      (subject) =>
                        !excludedSet.has(subject.id) &&
                        (!mobileGroup || subject.group_id === mobileGroup),
                    )
                    .map((subject) => {
                      const rowModel = mobileRowById.get(subject.id);
                      const colIdx = tableModel.columns.findIndex(
                        (col) =>
                          col.grade === mobileGrade &&
                          (col.semester === mobileSemester || col.field === "year") &&
                          !col.isFreeColumn,
                      );
                      const col = colIdx >= 0 ? tableModel.columns[colIdx] : undefined;
                      if (!col || !rowModel) return null;
                      const value = rowModel.values[colIdx];
                      const state = col.plan ? states[col.plan.id] : undefined;
                      const eligible =
                        !readOnly &&
                        editable &&
                        !!state?.locked &&
                        value !== null &&
                        col.field !== "year";
                      const weeklyColIdx = tableModel.columns.findIndex(
                        (x) =>
                          x.grade === mobileGrade &&
                          x.semester === mobileSemester &&
                          x.field === "weekly",
                      );
                      const weeklyCol =
                        weeklyColIdx >= 0 ? tableModel.columns[weeklyColIdx] : undefined;
                      return (
                        <article className="mobile-edit-card" key={subject.id}>
                          <h3 className="cv3-mobile-subject-title">
                             <span>{subject.name}</span>
                             {canEditPlan && <button type="button" className="cv3-row-action cv3-row-exclude"
                               aria-label={subject.name + " 편성 제외"} title={canExcludeRow(subject.id) ? "편성 제외" : "기존 시수 또는 선택과목군을 먼저 정리해 주세요"}
                               disabled={!canExcludeRow(subject.id)} onClick={() => excludeRow(subject.id)}><MinusCircle size={16}/></button>}
                           </h3>
                          <p>
                            {rowModel.groupName} · {col.grade}학년 {col.semester}학기
                             {canEditPlan && renderSubjects && <button type="button" className="cv3-row-action" aria-label={rowModel.groupName + " 과목 추가"} onClick={() => openCatalog(subject.group_id)}><Plus size={14}/></button>}
                          </p>
                          <label
                            className={
                              readOnly ? "curriculum-review-value" : undefined
                            }
                          >
                            {credits
                              ? col.field === "year"
                                ? "연간 학점"
                                : "학기 학점"
                              : col.field === "weekly"
                                ? "주당 시수"
                                : col.field === "year"
                                  ? "연간 시수"
                                  : "학기 총시수"}
                            {value === null ? (
                              <span>원본 확인 필요</span>
                            ) : readOnly ? (
                              <strong>
                                {format(value)}
                                {unit}
                              </strong>
                            ) : (
                              <HourInput
                                cellKey={`mobile-${subject.id}-${col.grade}-${col.semester}`}
                                value={value}
                                disabled={!eligible}
                                ariaLabel={`${subject.name} ${col.grade}학년 ${col.semester}학기 ${credits ? "학점" : "최종 시수"}`}
                                onDraftChange={(dirty) => {
                                  const key = `mobile-${subject.id}`;
                                  if (dirty) draftCells.current.add(key);
                                  else draftCells.current.delete(key);
                                  setHasDraft(draftCells.current.size > 0);
                                }}
                                onChange={(val) => updateValue(subject.id, col, val)}
                              />
                            )}
                          </label>
                          {paired && weeklyCol && value !== null && !readOnly && (
                            <label>
                              주당 시수
                              <HourInput
                                cellKey={`mobile-weekly-${subject.id}-${col.grade}-${col.semester}`}
                                value={rowModel.values[weeklyColIdx] ?? 0}
                                disabled={!eligible}
                                ariaLabel={`${subject.name} ${col.grade}학년 ${col.semester}학기 주당 시수`}
                                onDraftChange={(dirty) => {
                                  const key = `mobile-weekly-${subject.id}`;
                                  if (dirty) draftCells.current.add(key);
                                  else draftCells.current.delete(key);
                                  setHasDraft(draftCells.current.size > 0);
                                }}
                                onChange={(val) => updateValue(subject.id, weeklyCol, val)}
                              />
                            </label>
                          )}
                          {paired &&
                            middle &&
                            state &&
                            !readOnly &&
                            isFreeSemester(state.doc, col.grade, col.semester) &&
                            (["freeTotal", "freeAdjustment", "freeWeekly"] as const).map(
                              (field) => {
                                const fIdx = tableModel.columns.findIndex(
                                  (x) =>
                                    x.grade === mobileGrade &&
                                    x.semester === mobileSemester &&
                                    x.field === field,
                                );
                                if (fIdx < 0) return null;
                                const fCol = tableModel.columns[fIdx];
                                return (
                                  <label key={field}>
                                    {field === "freeTotal"
                                      ? "자유학기 총시수"
                                      : field === "freeAdjustment"
                                        ? "자유학기 조정 시수"
                                        : "자유학기 주당 시수"}
                                    <HourInput
                                      cellKey={`mobile-${field}-${subject.id}-${col.grade}-${col.semester}`}
                                      value={rowModel.values[fIdx] ?? 0}
                                      signed={field === "freeAdjustment"}
                                      disabled={!eligible}
                                      ariaLabel={`${subject.name} ${col.grade}학년 ${col.semester}학기 ${field}`}
                                      onDraftChange={(dirty) => {
                                        const key = `mobile-${field}-${subject.id}`;
                                        if (dirty) draftCells.current.add(key);
                                        else draftCells.current.delete(key);
                                        setHasDraft(draftCells.current.size > 0);
                                      }}
                                      onChange={(val) => updateValue(subject.id, fCol, val)}
                                    />
                                  </label>
                                );
                              },
                            )}
                          <p className={paired ? "cv2-mobile-total-summary" : undefined}>
                            {duration} 합계 {format(rowModel.freeTotal)}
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
          </div>}

          {/* Single Unified Curriculum 3.0 Worksheet (교과 + 학교자율시간 + 창체 + 자유학기 활동 + 전체 합계 + 학기당 과목 수) */}
          <CurriculumWorksheet
            context={c}
            model={tableModel}
            view={view}
            cohort={cohort}
            currentYear={currentYear}
            displayGrades={displayGrades}
            credits={credits}
            paired={paired}
            readOnly={readOnly}
            editable={editable}
            catalogEditable={catalogEditable}
            pendingEdit={pendingEdit}
            wideMobile={wideMobile}
            states={states}
            issueCellKeys={issueCellKeys}
            onChangeValue={updateValue}
            onPaste={pasteCells}
            onDraftChange={(cellId, dirty) => {
              if (dirty) draftCells.current.add(cellId);
              else draftCells.current.delete(cellId);
              setHasDraft(draftCells.current.size > 0);
            }}
            onTermWeeksChange={(planId, year, semester, rule) =>
              mutate(planId, (doc) => withTermWeeks(doc, year, semester, rule, c))
            }
            onOpenAdjust={setAdjustFor}
            onSubjectSaved={() => router.refresh()}
            onAddGroup={canEditPlan && renderSubjects ? openCatalog : undefined}
            onExcludeSubject={canEditPlan ? excludeRow : undefined}
            canExcludeSubject={canExcludeRow}
          />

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
              unit={credits ? "학점" : "시간"}
              editable={
                editable &&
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
    </div>
  );
}
