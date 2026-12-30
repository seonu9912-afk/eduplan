"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { canPlan } from "@/lib/planning-completion";
import { toast } from "@/lib/toast-store";
import "./curriculum-display.css";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  ChevronDown,
  Copy,
  Download,
  Printer,
  Lock,
  Plus,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, Modal } from "@/components/common";
import { curriculumDraft } from "@/lib/curriculum-draft";
import { addDays } from "@/lib/domain";
import { PublicationFields } from "./publication-fields";
import type { Context, Row } from "@/lib/models";
import { CurriculumInsights, CurriculumScenario } from "./curriculum-workbench";
import { CohortChoiceManager } from "./curriculum-choice-manager-v4";
import {
  AdjustmentEditor,
  WeekCountInput,
} from "./curriculum-enhanced-controls";
import { CurriculumSheet } from "./curriculum-sheet";
import {
  extractCompletedDrafts,
  remapDocumentIds,
} from "@/lib/curriculum-sheet";
import { applyWorksheetEdits } from "@/lib/curriculum-worksheet-input";
import { CurriculumWorksheet } from "./curriculum-worksheet";
import {
  type CurriculumDocument,
  type WeekRule,
  MIDDLE_2022_GROUPS,
  initializeDesign,
  initializeCohortSelection,
  evaluateCell,
  withWeeklyHours,
  withTermWeeks,
  weekRule,
  validateDocument,
  withSportsPeSubstitution,
  sportsEntitlementByGrade,
  freeSemesterKey,
  freeSemesterKeys,
  withFreeSemesters,
  freeAdjustmentHours,
  withAutonomyGroup,
  resolveSubjectArea,
  type AutonomyGroupKey,
} from "@/lib/curriculum-design";
import {
  analyzeCurriculumValidation,
  buildCurriculumTableModel,
  buildWorksheetColumns,
  type CurriculumValidationSummary,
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

type RemoteConflict = {
  planId: string;
  serverDoc: CurriculumDocument;
  serverPlanVersion: number;
  serverDocVersion: number;
  showDiff: boolean;
};

export function CurriculumEnhanced({
  context: source,
  view,
  cohort,
  cohortYears,
  onSelectCohort,
  onDirtyChange,
  simpleStep,
  actions = curriculumDesignActions,
  onSelectionCount,
  flushRef,
}: {
  context: Context;
  view: View;
  cohort: number;
  cohortYears?: number[];
  onSelectCohort?: (year: number) => void;
  onDirtyChange: (dirty: boolean) => void;
  simpleStep?: "subjects" | "hours" | "review";
  actions?: CurriculumDesignActions;
  onSelectionCount?: (count: number) => void;
  flushRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const router = useRouter();
  const [created, setCreated] = useState<Pick<Context, "groups" | "subjects">>({
    groups: [],
    subjects: [],
  });
  const c = useMemo(() => {
    const missing = created.subjects.filter(
      (s) => s.workspace_id === source.workspace.id && !source.subjects.some((old) => old.id === s.id),
    );
    const groups = created.groups.filter(
      (g) => g.workspace_id === source.workspace.id && !source.groups.some((old) => old.id === g.id),
    );
    if (!missing.length && !groups.length) return source;
    return { ...source, groups: [...source.groups, ...groups], subjects: [...source.subjects, ...missing] };
  }, [created, source]);

  const currentYear = c.year?.year ?? cohort;
  const selectedPlan = c.plans.find((p) => p.cohort_year === cohort);
  const credits =
    view === "cohort"
      ? selectedPlan?.unit === "credits"
      : c.grades.some(
          (g) => c.plans.find((p) => p.cohort_year === currentYear - g + 1)?.unit === "credits",
        );
  const unit = credits ? "학점" : "시간";
  const middle = c.schoolType === "중학교" && !credits;
  const plans = useMemo(
    () =>
      view === "cohort"
        ? c.plans.filter((p) => p.cohort_year === cohort)
        : c.grades
            .map((grade) => c.plans.find((p) => p.cohort_year === currentYear - grade + 1))
            .filter((p): p is Plan => !!p),
    [c.grades, c.plans, cohort, currentYear, view],
  );
  const planKey = plans
    .map((p) => p.id)
    .sort()
    .join("|");

  const [states, setStates] = useState<Record<string, EditorState>>({});
  const [reload] = useState(0);
  const [publicationPlan, setPublicationPlan] = useState<Plan | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publicationError, setPublicationError] = useState("");
  const [excelFocusTarget, setExcelFocusTarget] = useState<{
    subjectId: string;
    colId?: string;
    seq: number;
  } | null>(null);
  const inputMode: "weekly" | "semester" | "yearly" | "national" = credits ? "semester" : "weekly";
  const readOnly = simpleStep === "review" || view === "operating";
  const paired = !credits && (simpleStep === "hours" || simpleStep === "review" || !simpleStep);
  const viewMode = credits ? "semester" : inputMode;

  const [editorView, setEditorView] = useState<"classic" | "excel">(() => {
    if (typeof window === "undefined") return "classic";
    try {
      const preferred = localStorage.getItem("eduplan:curriculum-editor");
      if (preferred === "classic" || preferred === "excel") return preferred;
    } catch {
      /* Use the viewport default when storage is unavailable. */
    }
    return matchMedia("(min-width:768px)").matches ? "excel" : "classic";
  });
  function setView(next: "classic" | "excel") {
    setEditorView(next);
    try {
      localStorage.setItem("eduplan:curriculum-editor", next);
    } catch {
      /* Memory only. */
    }
  }

  const [transitioning, setTransitioning] = useState(false);
  const transitionRef = useRef(false);
  const [gradeFilter, setGradeFilter] = useState(0);
  const [cohortPickerOpen, setCohortPickerOpen] = useState(false);
  const [newCohortYear, setNewCohortYear] = useState(String(cohort + 1));
  const [showNewCohortInput, setShowNewCohortInput] = useState(false);

  const [freeOpen, setFreeOpen] = useState(false);
  const [freeGrade, setFreeGrade] = useState("");
  const [freeTerm, setFreeTerm] = useState("");
  const [freeError, setFreeError] = useState("");
  const displayGrades = paired && gradeFilter ? c.grades.filter((g) => g === gradeFilter) : c.grades;
  const [weeksOpen, setWeeksOpen] = useState(false);
  const [exporting, setExporting] = useState<"classic" | "modern" | null>(null);
  const [closeReview, setCloseReview] = useState<CurriculumValidationSummary | null>(null);
  const [remoteConflict, setRemoteConflict] = useState<RemoteConflict | null>(null);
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
  const savePromises = useRef<Record<string, Promise<boolean> | undefined>>({});
  const flushEditRef = useRef<(() => void) | null>(null);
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
    onDirtyChange(transitioning || Object.values(states).some((item) => item.dirty || item.saving));
  }, [states, transitioning, onDirtyChange]);

  // Load plans and acquire edit locks; release locks cleanly on unmount
  useEffect(() => {
    let inScope = true;
    active.current = true;
    const claimedIds: string[] = [];
    void Promise.all(
      plans.map(async (plan) => {
        const loaded = await actions.load({ planId: plan.id }).catch(() => ({
          ok: false as const,
          error: "편성 자료를 불러오지 못했습니다.",
        }));
        if (!inScope) return;
        if (!loaded.ok) {
          toast.error(loaded.error, { key: "cv3-load-error" });
          return;
        }
        const doc = (simpleStep ? initializeCohortSelection : initializeDesign)(
          c,
          plan,
          loaded.data.document,
        );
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
            ? await actions.claim({ planId: plan.id }).catch(() => ({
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
        if (lock && !lock.ok) toast.warning(lock.error, { key: "cv3-lock-error" });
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
            status: !editable
              ? "조회 전용 · 편집 권한 필요"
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
                          status: "편집권이 만료되었습니다. 다시 편집권을 요청해 주세요.",
                        },
                      }
                    : old,
                );
            });
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [editable, planKey, view, actions]);

  // Remote version check on tab visibility/focus return (never discards unsaved local input!)
  const firstPlan = view === "cohort" ? plans[0] : undefined;
  useEffect(() => {
    if (view !== "cohort" || !firstPlan) return;
    let checking = false;
    const checkRemote = async () => {
      if (checking || document.visibilityState === "hidden") return;
      const current = statesRef.current[firstPlan.id];
      if (!current || current.saving || transitionRef.current) return;
      checking = true;
      try {
        const loaded = await actionsRef.current.load({ planId: firstPlan.id });
        if (!active.current || !loaded.ok || !loaded.data.document) return;
        const latest = statesRef.current[firstPlan.id];
        if (!latest || latest.saving || transitionRef.current) return;
        if (loaded.data.documentVersion > latest.docVersion) {
          const serverDoc = (simpleStep ? initializeCohortSelection : initializeDesign)(
            contextRef.current,
            firstPlan,
            loaded.data.document,
          );
          if (!latest.dirty) {
            // Safe background sync when user has no unsaved local changes; reset history baseline safely
            setStates((old) =>
              old[firstPlan.id]
                ? {
                    ...old,
                    [firstPlan.id]: {
                      ...old[firstPlan.id],
                      doc: serverDoc,
                      planVersion: loaded.data.planVersion,
                      docVersion: loaded.data.documentVersion,
                      history: [],
                      future: [],
                      dirty: false,
                      status: "",
                    },
                  }
                : old,
            );
          } else {
            // Preserve unsaved local edits and let user inspect diff / reload / cancel
            setRemoteConflict({
              planId: firstPlan.id,
              serverDoc,
              serverPlanVersion: loaded.data.planVersion,
              serverDocVersion: loaded.data.documentVersion,
              showDiff: false,
            });
          }
        }
      } catch {
        // Silent background check
      } finally {
        checking = false;
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") void checkRemote();
    };
    window.addEventListener("focus", onVis);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", onVis);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [firstPlan, simpleStep, view]);

  // Sync newly added catalog subjects without discarding edits
  useEffect(() => {
    setStates((old) =>
      Object.fromEntries(
        Object.entries(old).map(([id, state]) => {
          const plan = plansRef.current.find((p) => p.id === id);
          if (!plan || state.doc.closed) return [id, state];
          const nextDoc = (simpleStep ? initializeCohortSelection : initializeDesign)(c, plan, state.doc);
          return [id, { ...state, doc: nextDoc }];
        }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.subjects]);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (Object.values(statesRef.current).some((state) => state.dirty || state.saving)) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);

  const saveOne = useCallback(
    async (planId: string, explicit = false): Promise<boolean> => {
      if (savePromises.current[planId]) {
        return savePromises.current[planId];
      }
      const start = statesRef.current[planId];
      if (
        !start ||
        (!start.dirty && !explicit) ||
        start.saving ||
        !start.locked ||
        start.doc.closed ||
        savingIds.current.has(planId)
      ) {
        return !start?.dirty;
      }

      const runSave = async (): Promise<boolean> => {
        const ctx = contextRef.current;
        const plan = plansRef.current.find((p) => p.id === planId);
        if (!plan) return false;
        const planCredits = plan.unit === "credits";
        const planMiddle = ctx.schoolType === "중학교" && !planCredits;
        const saveMode = !paired ? "direct" : planMiddle ? "scenario" : "paired";

        // Build full-grade model for atomic draft promotion
        const fullModel = buildCurriculumTableModel({
          context: ctx,
          view: "cohort",
          cohort: plan.cohort_year,
          currentYear: ctx.year?.year ?? plan.cohort_year,
          displayGrades: ctx.grades,
          plans: [plan],
          documents: { [plan.id]: start.doc },
          credits: planCredits,
          paired: !planCredits,
          viewMode: "weekly",
        });

        const promoted = extractCompletedDrafts(start.doc, fullModel, ctx);
        let docToSave = start.doc;
        if (promoted.length > 0) {
          const fullCols = buildWorksheetColumns({
            grades: ctx.grades,
            view: "cohort",
            cohort: plan.cohort_year,
            currentYear: plan.cohort_year,
            plans: [plan],
            documents: { [plan.id]: start.doc },
            paired: !planCredits,
            middle: planMiddle,
            viewMode: "semester",
          });
          const extraCells = promoted.flatMap((item) =>
            ctx.grades.flatMap((grade) =>
              [1, 2].map((semester) => ({
                subjectId: item.tempId,
                grade,
                semester,
                weekly: 0,
                manual: 0,
                adjustments: [],
              })),
            ),
          );
          const nextMeta = { ...(docToSave.subjectMeta ?? {}) };
          for (const item of promoted) {
            nextMeta[item.tempId] = { area: item.area, group: item.group, name: item.name };
          }
          let staged: CurriculumDocument = {
            ...docToSave,
            cells: [...docToSave.cells, ...extraCells],
            subjectMeta: nextMeta,
          };
          const allDraftEdits = promoted.flatMap((item) =>
            item.edits.map((e) => {
              const matchedCol =
                fullCols.find(
                  (fc) =>
                    fc.grade === e.column.grade &&
                    fc.semester === e.column.semester &&
                    fc.field === e.column.field,
                ) ?? e.column;
              return { ...e, column: matchedCol };
            }),
          );
          if (allDraftEdits.length > 0) {
            const applied = applyWorksheetEdits(staged, plan.id, saveMode, allDraftEdits);
            if (!applied) {
              toast.error("새 과목의 시수 입력 범위를 확인하세요. 초안은 유지됩니다.", {
                key: "cv3-save-error",
              });
              return false;
            }
            staged = applied;
          }
          docToSave = staged;
        }

        // Validate document against staged context (including promoted tempIds so validateDocument accepts them)
        const validationCtx: Context =
          promoted.length > 0
            ? {
                ...ctx,
                subjects: [
                  ...ctx.subjects,
                  ...promoted.map((item) => ({
                    id: item.tempId,
                    workspace_id: ctx.workspace.id,
                    school_id: ctx.school?.id ?? null,
                    group_id: ctx.groups[0]?.id ?? item.tempId,
                    name: item.name,
                  })),
                ],
              }
            : ctx;
        const problems = validateDocument(validationCtx, docToSave);
        if (problems.length) {
          toast.error(problems[0], { key: "cv3-save-error" });
          setStates((old) =>
            old[planId]
              ? {
                  ...old,
                  [planId]: {
                    ...old[planId],
                    status: "입력값 확인 필요",
                  },
                }
              : old,
          );
          return false;
        }

        setStates((old) =>
          old[planId]
            ? {
                ...old,
                [planId]: {
                  ...old[planId],
                  dirty: true,
                  saving: true,
                  status: "저장 중…",
                },
              }
            : old,
        );
        savingIds.current.add(planId);

        const newEntries = promoted.map(({ tempId, area, group, name }) => ({
          tempId,
          area,
          group,
          name,
        }));

        const result = await actionsRef.current
          .save({
            planId,
            expectedPlanVersion: start.planVersion,
            expectedDocVersion: start.docVersion,
            document: docToSave,
            ...(newEntries.length > 0 ? { newEntries } : {}),
          })
          .catch(() => ({
            ok: false as const,
            error: "연결이 끊어져 저장하지 못했습니다. 입력 내용은 유지됩니다. 다시 저장해 주세요.",
          }))
          .finally(() => {
            savingIds.current.delete(planId);
            delete savePromises.current[planId];
          });

        if (!active.current) return result.ok;

        if (result.ok) {
          const idMap = result.data.idMap ?? {};
          const createdGroups = result.data.createdGroups ?? [];
          const createdSubjects = result.data.createdSubjects ?? [];
          if (createdGroups.length > 0 || createdSubjects.length > 0) {
            setCreated((old) => ({
              groups: [...old.groups, ...createdGroups],
              subjects: [...old.subjects, ...createdSubjects],
            }));
          }
          setStates((old) => {
            const latest = old[planId];
            if (!latest) return old;
            const same = latest.revision === start.revision;
            const hasRemap = Object.keys(idMap).length > 0;
            // Remap tempIds -> realIds across live doc AND history/future stacks cleanly!
            const updatedDoc = hasRemap
              ? remapDocumentIds(same ? docToSave : latest.doc, idMap)
              : latest.doc;
            const updatedHistory = hasRemap
              ? latest.history.map((h) => remapDocumentIds(h, idMap))
              : latest.history;
            const updatedFuture = hasRemap
              ? latest.future.map((f) => remapDocumentIds(f, idMap))
              : latest.future;
            // Ensure promoted real IDs are un-excluded and cells deduplicated
            let cleanDoc = updatedDoc;
            if (hasRemap) {
              const promotedReal = new Set(Object.values(idMap));
              if (cleanDoc.excludedSubjectIds) {
                cleanDoc = {
                  ...cleanDoc,
                  excludedSubjectIds: cleanDoc.excludedSubjectIds.filter((id) => !promotedReal.has(id)),
                };
              }
              const cellMap = new Map<string, CurriculumDocument["cells"][number]>();
              for (const cell of cleanDoc.cells) {
                cellMap.set(`${cell.subjectId}|${cell.grade}|${cell.semester}`, cell);
              }
              cleanDoc = { ...cleanDoc, cells: [...cellMap.values()] };
            }
            return {
              ...old,
              [planId]: {
                ...latest,
                doc: cleanDoc,
                history: updatedHistory,
                future: updatedFuture,
                saving: false,
                planVersion: result.data.planVersion,
                docVersion: result.data.documentVersion,
                needsResave: false,
                dirty: !same,
                status: same ? "자동 저장 완료" : "추가 변경사항 저장 대기",
              },
            };
          });
          if (explicit) {
            toast.success("저장했습니다.", { key: "cv3-save-ok" });
          }
          if (statesRef.current[planId]?.revision !== start.revision) {
            timers.current[planId] = setTimeout(() => void saveOne(planId), 900);
            return false;
          }
          return true;
        }

        // Save failed — NEVER discard newer edits made after start.revision!
        setStates((old) => {
          const latest = old[planId];
          if (!latest) return old;
          return {
            ...old,
            [planId]: {
              ...latest,
              saving: false,
              dirty: true,
              status: "저장 실패 · 재시도 필요",
            },
          };
        });
        toast.show({
          key: "cv3-save-error",
          tone: "error",
          message: result.error,
          action: { label: "다시 시도", onClick: () => void saveOne(planId, true) },
        });
        if (/변경되었습니다|최신|충돌|버전/.test(result.error)) {
          void actionsRef.current
            .load({ planId })
            .then((loaded) => {
              if (!active.current || !loaded.ok) return;
              if (
                loaded.data.documentVersion > start.docVersion ||
                loaded.data.planVersion > start.planVersion
              ) {
                const serverDoc = (simpleStep ? initializeCohortSelection : initializeDesign)(
                  contextRef.current,
                  plan,
                  loaded.data.document,
                );
                setRemoteConflict({
                  planId,
                  serverDoc,
                  serverPlanVersion: loaded.data.planVersion,
                  serverDocVersion: loaded.data.documentVersion,
                  showDiff: false,
                });
              }
            })
            .catch(() => {});
        }
        return false;
      };

      const promise = runSave();
      savePromises.current[planId] = promise;
      return promise;
    },
    [paired, simpleStep],
  );

  // Expose flush helper so step/year switches can commit pending autosaves seamlessly
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = async () => {
      if (transitionRef.current) return false;
      flushEditRef.current?.();
      for (const timer of Object.values(timers.current)) clearTimeout(timer);
      timers.current = {};
      const activeSaves = Object.values(savePromises.current);
      if (activeSaves.length) await Promise.all(activeSaves);
      const dirtyPlans = plansRef.current.filter((p) => statesRef.current[p.id]?.dirty);
      if (!dirtyPlans.length) return true;
      const results = await Promise.all(dirtyPlans.map((p) => saveOne(p.id, false)));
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
    (planId: string, fn: (doc: CurriculumDocument) => CurriculumDocument, continuing = false) => {
      const before = statesRef.current[planId];
      if (!editable || !before?.locked || before.doc.closed || transitionRef.current) return;
      setStates((old) => {
        const state = old[planId];
        if (!state || state.doc.closed) return old;
        const changed = fn(state.doc);
        if (changed === state.doc) return old;
        return {
          ...old,
          [planId]: {
            ...state,
            doc: { ...changed, closed: state.doc.closed },
            dirty: true,
            revision: state.revision + 1,
            status: "변경사항 자동 저장 예정",
            history: continuing ? state.history : [...state.history.slice(-29), state.doc],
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
        if (!item || item.doc.closed) return old;
        const restored = initializeCohortSelection(
          contextRef.current,
          plansRef.current.find((p) => p.id === planId)!,
          previous,
        );
        // Undo/redo MUST NEVER change the closed flag!
        return {
          ...old,
          [planId]: {
            ...item,
            doc: { ...restored, closed: item.doc.closed },
            revision: item.revision + 1,
            dirty: true,
            status: undo ? "실행 취소 · 자동 저장 대기" : "다시 실행 · 자동 저장 대기",
            history: undo ? item.history.slice(0, -1) : [...item.history, item.doc],
            future: undo ? [...item.future, item.doc] : item.future.slice(0, -1),
          },
        };
      });
      schedule(planId);
    },
    [schedule],
  );

  // Global Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo/redo inside worksheet
  useEffect(() => {
    if (readOnly || !editable || !firstPlan) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey
      )
        return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target &&
        (target.tagName === "TEXTAREA" ||
          (target.tagName === "INPUT" && !target.hasAttribute("data-design-cell")))
      ) {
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
    const result = await actions.claim({ planId: plan.id, force }).catch(() => ({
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
                status: "",
              },
            }
          : old,
      );
      toast.success("편집권을 획득했습니다.", { key: "cv3-lock-ok" });
    } else {
      toast.error(result.ok ? "다른 교사가 편집 중입니다." : result.error, {
        key: "cv3-lock-error",
      });
    }
  }

  async function confirm(plan: Plan, startsOn: string, note: string) {
    let state = statesRef.current[plan.id];
    if (!state || state.dirty || state.saving || state.needsResave || !state.locked) {
      setPublicationError("저장을 완료한 뒤 공개해 주세요.");
      return;
    }
    setPublishing(true);
    setPublicationError("");
    if (state.docVersion === 0) {
      const saved = await saveOne(plan.id, false);
      state = statesRef.current[plan.id];
      if (!saved || !state || state.docVersion === 0) {
        setPublishing(false);
        setPublicationError("초기 편성표를 저장한 뒤 공개해 주세요.");
        return;
      }
    }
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
      toast.success(`${startsOn} 적용 공개본을 저장했습니다.`);
      router.refresh();
    } else setPublicationError(result.error);
  }

  const allLoaded = plans.every((p) => !!states[p.id]);
  const firstDoc = firstPlan ? states[firstPlan.id]?.doc : null;
  const freeKeys = firstDoc ? freeSemesterKeys(firstDoc) : [];
  const canEditPlan =
    !readOnly &&
    editable &&
    !!firstPlan &&
    !!firstDoc &&
    !!states[firstPlan.id]?.locked &&
    !firstDoc.closed &&
    !transitioning &&
    !states[firstPlan.id]?.saving;

  async function applyFreeSemester(clear = false) {
    if (!canEditPlan || !firstDoc || !firstPlan) return;
    const grade = Number(freeGrade),
      semester = Number(freeTerm);
    if (!clear && (!c.grades.includes(grade) || ![1, 2].includes(semester))) {
      setFreeError("운영 학년과 학기를 올바르게 입력해 주세요.");
      return;
    }
    const next = clear ? [] : [freeSemesterKey(grade, semester)];
    if (
      firstDoc.cells.some(
        (cell) =>
          freeAdjustmentHours(cell) !== 0 &&
          !next.includes(freeSemesterKey(cell.grade, cell.semester)),
      )
    ) {
      setFreeError("기존 자유학기 조정시수를 0으로 정리한 뒤 변경해 주세요.");
      return;
    }
    const groupNames = new Map(c.groups.map((g) => [g.id, g.name]));
    const freeActivityIds = new Set(
      c.subjects
        .filter(
          (s) =>
            resolveSubjectArea(firstDoc, s.id, groupNames.get(s.group_id) ?? "", s.name) === "free",
        )
        .map((s) => s.id),
    );
    if (
      firstDoc.cells.some(
        (cell) =>
          freeActivityIds.has(cell.subjectId) &&
          evaluateCell(firstDoc, cell).total > 0 &&
          !next.includes(freeSemesterKey(cell.grade, cell.semester)),
      )
    ) {
      setFreeError("기존 자유학기 활동 시수를 0으로 정리한 뒤 변경해 주세요.");
      return;
    }
    if (freeKeys.length > 1 && !(await confirmDialog("기존 자유학기 지정 여러 건을 변경할까요?")))
      return;
    mutate(firstPlan.id, (doc) => withFreeSemesters(doc, next));
    setFreeOpen(false);
    setFreeError("");
  }

  const pendingEdit = Object.values(states).some((item) => item.dirty || item.saving);
  const documentsMap = useMemo(
    () =>
      Object.fromEntries(
        plans.flatMap((plan) => (states[plan.id] ? [[plan.id, states[plan.id].doc]] : [])),
      ),
    [plans, states],
  );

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

  const selectedCount = allLoaded && plans.length ? tableModel.allRows.length : 0;
  useEffect(() => {
    onSelectionCount?.(selectedCount);
  }, [onSelectionCount, selectedCount]);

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

  function jumpToCell(subjectId?: string, colId?: string, grade?: number, semester?: number) {
    if (!subjectId) return;
    if (gradeFilter && grade && gradeFilter !== grade) setGradeFilter(0);
    let resolvedColId = colId;
    if (!resolvedColId) {
      const colIdx = tableModel.columns.findIndex(
        (col) => (!grade || col.grade === grade) && (!semester || col.semester === semester),
      );
      const target = tableModel.columns[Math.max(0, colIdx)];
      resolvedColId = target ? `${target.grade}:${target.semester}:${target.field}` : undefined;
    }
    if (!readOnly && editorView === "excel") {
      setExcelFocusTarget((prev) => ({
        subjectId,
        colId: resolvedColId,
        seq: (prev?.seq ?? 0) + 1,
      }));
      return;
    }
    requestAnimationFrame(() => {
      const rowEl = document.getElementById("curriculum-" + subjectId);
      const cellEl = resolvedColId
        ? rowEl?.querySelector<HTMLElement>('[data-column-id="' + resolvedColId + '"]')
        : null;
      const el = cellEl ?? rowEl;
      if (el) {
        if (cellEl) cellEl.focus({ preventScroll: true });
        el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
      }
    });
  }

  async function exportSheet(layout: "classic" | "modern") {
    if (!allLoaded || !plans.length || exporting) return;
    setExporting(layout);
    try {
      const { downloadCurriculumWorkbook } = await import("@/lib/curriculum-export");
      await downloadCurriculumWorkbook({
        context: c,
        view,
        cohort,
        layout,
        documents: Object.fromEntries(plans.map((plan) => [plan.id, states[plan.id].doc])),
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "엑셀 파일을 생성하지 못했습니다.",
        { key: "cv3-export-error" },
      );
    } finally {
      setExporting(null);
    }
  }

  const primaryState = firstPlan ? states[firstPlan.id] : undefined;
  const closed = !!primaryState?.doc.closed;

  /** Open closing review modal (or confirm reopen when already closed). */
  async function requestClosingToggle() {
    if (!firstPlan || !primaryState?.locked || !editable || transitionRef.current) return;
    const planId = firstPlan.id;

    // 1. Flush any active cell edit & await in-flight autosave
    flushEditRef.current?.();
    clearTimeout(timers.current[planId]);
    if (savePromises.current[planId]) {
      await savePromises.current[planId];
    }

    const latest = statesRef.current[planId];
    if (!latest?.locked) return;

    if (latest.doc.closed) {
      const ok = await confirmDialog({
        title: "마감을 취소할까요?",
        description: "이 입학년도의 편집을 다시 허용합니다. 기존 공개본은 유지됩니다.",
        confirmLabel: "마감 취소",
      });
      if (!ok) return;
      await executeClosingChange(planId, false);
      return;
    }

    // 2. Run validation on the latest draft and open the compact closing review modal
    const latestValidation = analyzeCurriculumValidation(contextRef.current, latest.doc, credits);
    setCloseReview(latestValidation);
  }

  /** Perform server close/reopen without router.refresh() and while preserving undo/redo history! */
  async function executeClosingChange(planId: string, nextClosed: boolean) {
    if (transitionRef.current) return;
    transitionRef.current = true;
    setTransitioning(true);
    try {
      clearTimeout(timers.current[planId]);
      if (savePromises.current[planId]) {
        await savePromises.current[planId];
      }
      let state = statesRef.current[planId];
      if (!state?.locked) {
        toast.warning("편집권을 다시 확인해 주세요.", { key: "cv3-close-error" });
        return;
      }
      const needsSaveBeforeClose =
        nextClosed &&
        (state.dirty ||
          state.docVersion === 0 ||
          state.needsResave ||
          (state.doc.sheet?.drafts?.length ?? 0) > 0);
      if (needsSaveBeforeClose) {
        const savedOk = await saveOne(planId, false);
        if (!savedOk) return;
        state = statesRef.current[planId];
      }
      const result = await actions.close({
        planId,
        expectedDocVersion: state.docVersion,
        expectedPlanVersion: state.planVersion,
        closed: nextClosed,
      });
      if (!result.ok) {
        toast.error(result.error, { key: "cv3-close-error" });
        return;
      }
      // Preserve history & future stacks across close/reopen; do NOT call router.refresh()!
      setStates((old) =>
        old[planId]
          ? {
              ...old,
              [planId]: {
                ...old[planId],
                doc: { ...old[planId].doc, closed: nextClosed },
                docVersion: result.data,
                dirty: false,
                status: "",
                needsResave: false,
              },
            }
          : old,
      );
      setCloseReview(null);
      setFreeOpen(false);
      setWeeksOpen(false);
      setAdjustFor(null);
      toast.success(nextClosed ? "교육과정 편성을 마감했습니다." : "마감을 취소했습니다.", {
        key: "cv3-close-status",
      });
    } catch {
      toast.error("마감 상태를 변경하지 못했습니다. 최신 저장본을 확인하세요.", {
        key: "cv3-close-error",
      });
    } finally {
      transitionRef.current = false;
      setTransitioning(false);
    }
  }

  function openFree() {
    const [grade = "1", term = "1"] = (freeKeys[0] ?? "").split(":");
    setFreeGrade(grade);
    setFreeTerm(term);
    setFreeError("");
    setFreeOpen(true);
  }

  const onResave = useEffectEvent((planId: string) => {
    void saveOne(planId, true);
  });
  const needsResave = Boolean(!primaryState?.doc.closed && primaryState?.needsResave);
  const canResave = Boolean(editable && primaryState?.locked && firstPlan);
  const firstPlanId = firstPlan?.id ?? "";

  useEffect(() => {
    if (!needsResave) {
      toast.dismissByKey("cv3-resave");
      return;
    }
    toast.show({
      key: "cv3-resave",
      message: "저장된 연계 시수와 화면 계산이 다릅니다. 확인 후 다시 저장해 주세요.",
      tone: "warning",
      persist: true,
      confirmLabel: "확인",
      action:
        canResave && firstPlanId
          ? { label: "현재 편성 다시 저장", onClick: () => onResave(firstPlanId) }
          : undefined,
    });
    return () => toast.dismissByKey("cv3-resave");
  }, [needsResave, canResave, firstPlanId]);

  const gradeTabs = paired && (
    <div className="cv2-modebar" role="group" aria-label="학년별 편성 보기">
      {[0, ...c.grades].map((grade) => (
        <button
          type="button"
          key={grade}
          aria-pressed={gradeFilter === grade}
          className={gradeFilter === grade ? "active" : ""}
          onClick={() => setGradeFilter(grade)}
        >
          {grade === 0 ? "전체" : `${grade}학년`}
        </button>
      ))}
    </div>
  );

  // Dedicated fixed sheet titlebar (left: clickable target cohort, right: compact status & free-semester chip)
  const yearsList = cohortYears ?? [...new Set([cohort, ...c.plans.map((p) => p.cohort_year)])].sort((a, b) => b - a);
  const otherCohortPlans = useMemo(
    () =>
      c.plans
        .filter((p) => p.cohort_year !== cohort)
        .sort((a, b) => b.cohort_year - a.cohort_year),
    [c.plans, cohort],
  );
  const [copyingCohort, setCopyingCohort] = useState(false);

  const applyStandardStarter = useCallback(() => {
    if (!firstPlan || !firstDoc || !canEditPlan) return;
    const starter = curriculumDraft(c.schoolType);
    const gradesCount = c.grades.length;
    const drafts = starter.rows.map((row) => {
      const isCreative = /창의적\s*체험/.test(row.name);
      const areaLabel = isCreative ? "창의적 체험활동" : "교과";
      const groupName = isCreative ? "자율·자치활동" : row.name;
      const subjectName = isCreative ? "자율·자치활동" : row.name;
      const cells: Record<string, string | number | string[] | null> = {
        area: [areaLabel],
        group: groupName,
        subject: subjectName,
      };
      for (let g = 1; g <= gradesCount; g++) {
        for (const sem of [1, 2] as const) {
          const val = row.values[(g - 1) * 2 + (sem - 1)] ?? 0;
          if (val > 0) {
            if (credits) {
              cells[`${g}:${sem}:weekly`] = val;
            } else {
              const weeks = Math.max(1, weekRule(firstDoc, g, sem).count);
              cells[`${g}:${sem}:weekly`] = Math.max(1, Math.round(val / weeks));
            }
          }
        }
      }
      return { id: crypto.randomUUID(), cells };
    });
    mutate(firstPlan.id, (doc) => ({
      ...doc,
      sheet: {
        ...doc.sheet,
        order: [...(doc.sheet?.order ?? []), ...drafts.map((d) => d.id)],
        drafts: [...(doc.sheet?.drafts ?? []), ...drafts],
      },
    }));
    toast.success(`${c.schoolType} 표준 기본 교과안(${drafts.length}행)을 불러왔습니다. 필요에 맞게 수정하세요.`);
  }, [firstPlan, firstDoc, canEditPlan, credits, c.schoolType, c.grades.length, mutate]);

  const copyFromCohort = useCallback(
    async (sourcePlan: Plan) => {
      if (!firstPlan || !canEditPlan || copyingCohort) return;
      setCopyingCohort(true);
      try {
        const loaded = await actionsRef.current.load({ planId: sourcePlan.id });
        if (!loaded.ok || !loaded.data.document) {
          toast.error("복사할 입학년도 편성 자료를 불러오지 못했습니다.");
          return;
        }
        const src = loaded.data.document;
        mutate(firstPlan.id, (doc) => ({
          ...doc,
          closed: false,
          cells: structuredClone(src.cells),
          excludedSubjectIds: src.excludedSubjectIds ? [...src.excludedSubjectIds] : [],
          subjectMeta: src.subjectMeta ? structuredClone(src.subjectMeta) : undefined,
          inputBasis: src.inputBasis ? { ...src.inputBasis } : undefined,
          freeSemesters: src.freeSemesters ? [...src.freeSemesters] : undefined,
          autonomyGroupKeys: src.autonomyGroupKeys ? { ...src.autonomyGroupKeys } : undefined,
          sportsPeSubstitution: src.sportsPeSubstitution ? { ...src.sportsPeSubstitution } : undefined,
          choiceSets: src.choiceSets ? structuredClone(src.choiceSets) : undefined,
          sheet: src.sheet
            ? {
                ...structuredClone(src.sheet),
                pendingCells: undefined,
                draftIssues: undefined,
              }
            : doc.sheet,
        }));
        toast.success(`${sourcePlan.cohort_year}학년도 입학생 편성표를 복사했습니다. 변경 과목만 수정하세요.`);
      } catch {
        toast.error("입학년도 편성표를 복사하지 못했습니다.");
      } finally {
        setCopyingCohort(false);
      }
    },
    [firstPlan, canEditPlan, copyingCohort, mutate],
  );

  const latestSnapshot = primaryState?.snapshots[0];
  const pubStateLabel = !primaryState
    ? ""
    : !latestSnapshot
      ? "미공개"
      : primaryState.planVersion > latestSnapshot.version
        ? "수정 후 미공개"
        : "최신 공개";

  const sheetTitleBar = !readOnly && firstPlan && primaryState && (
    <div className="ep-sheet-titlebar no-print" role="region" aria-label="편성표 대상 및 상태">
      <div className="ep-sheet-titlebar-left">
        {onSelectCohort ? (
          <button
            type="button"
            className="ep-sheet-target-btn"
            aria-expanded={cohortPickerOpen}
            aria-label="입학년도 대상 변경"
            onClick={() => {
              setShowNewCohortInput(false);
              setCohortPickerOpen(true);
            }}
          >
            <span>{cohort}학년도 입학생</span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        ) : (
          <strong className="ep-sheet-target-btn">{cohort}학년도 입학생</strong>
        )}
        {middle && freeKeys.length > 0 && (
          <button
            type="button"
            className="ep-sheet-state-chip"
            data-clickable={canEditPlan ? "true" : undefined}
            disabled={!canEditPlan}
            title="자유학기 변경"
            onClick={openFree}
          >
            자유학기:{" "}
            {freeKeys
              .map((k) => {
                const [g, t] = k.split(":");
                return `${g}학년 ${t}학기`;
              })
              .join(", ")}
          </button>
        )}
      </div>
      <div className="ep-sheet-titlebar-right">
        {(closed || !editable || !primaryState.locked || transitioning) && (
          <span
            className="ep-sheet-state-chip"
            role="status"
            data-tone={closed || !primaryState.locked ? "warning" : undefined}
          >
            <Lock size={12} aria-hidden="true" />
            {transitioning
              ? "처리 중"
              : closed
                ? "마감 · 읽기 전용"
                : !editable
                  ? "조회 전용"
                  : primaryState.status || "편집 잠김"}
          </span>
        )}
        {closed && pubStateLabel !== "최신 공개" && (
          <span
            className="ep-sheet-state-chip"
            title="마감은 편집 잠금 상태입니다. 전 교사 공개와 시간표·수급 연동은 '2. 교육과정표'에서 확정·공개를 진행하세요."
          >
            {pubStateLabel}
          </span>
        )}
        {!primaryState.locked && editable && (
          <>
            <Button size="sm" variant="outline" onClick={() => void reacquire(firstPlan)}>
              편집권 요청
            </Button>
            {c.role === "admin" && (
              <Button size="sm" variant="ghost" onClick={() => void reacquire(firstPlan, true)}>
                편집권 회수
              </Button>
            )}
          </>
        )}
        {editable &&
          primaryState.locked &&
          !closed &&
          (primaryState.saving ||
            primaryState.dirty ||
            primaryState.status === "자동 저장 완료") && (
            <span
              className="ep-sheet-state-chip"
              role="status"
              data-tone={primaryState.saving || primaryState.dirty ? "warning" : undefined}
            >
              {primaryState.saving
                ? "저장 중…"
                : primaryState.dirty
                  ? "저장 대기"
                  : primaryState.status}
            </span>
          )}
      </div>
    </div>
  );

  // Autonomy subjects for 편성 설정 drawer (replaces deleted renderSubjects catalog drawer)
  const autonomyRows = useMemo(
    () => tableModel.allRows.filter((r) => r.area === "autonomy" && !r.isDraft),
    [tableModel.allRows],
  );

  return (
    <div
      className={
        "cv2 cv3-shell" +
        (simpleStep ? " cv2-step-" + simpleStep : "") +
        (paired ? " cv2-paired-editor" : "")
      }
    >
      {/* Top PageToolbar ONLY in read-only Step 2 review mode (zero duplicate buttons in edit mode!) */}
      {readOnly && (
        <PageToolbar className="cv2-paired-workbar cv3-workbar no-print">
          <ToolbarGroup className="cv3-workbar-left">
            {gradeTabs}
            {!editable && (
              <span className="cv3-readonly-badge" role="status">
                <Lock size={13} aria-hidden="true" />
                조회 전용
              </span>
            )}
          </ToolbarGroup>
          <ToolbarGroup className="cv2-paired-tools cv3-workbar-right">
            {allLoaded && plans.length > 0 && (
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
                  <>
                    {(primaryState.saving ||
                      primaryState.dirty ||
                      primaryState.status === "자동 저장 완료") && (
                      <span
                        className="ep-sheet-state-chip"
                        role="status"
                        data-tone={primaryState.saving || primaryState.dirty ? "warning" : undefined}
                      >
                        {primaryState.saving
                          ? "저장 중…"
                          : primaryState.dirty
                            ? "저장 대기"
                            : primaryState.status}
                      </span>
                    )}
                    <button
                      type="button"
                      className="cv3-primary-tool"
                      disabled={
                        primaryState.dirty ||
                        primaryState.saving ||
                        primaryState.needsResave ||
                        transitioning
                      }
                      onClick={() => {
                        setPublicationError("");
                        setPublicationPlan(firstPlan);
                      }}
                    >
                      <ShieldCheck size={13} />
                      확정·공개
                    </button>
                  </>
                )}
              </>
            )}
          </ToolbarGroup>
        </PageToolbar>
      )}

      {/* Compact cohort target picker modal (triggered from sheet title row) */}
      <Modal
        open={cohortPickerOpen}
        onOpenChange={setCohortPickerOpen}
        title="입학년도 대상 선택"
        description="편성할 입학년도를 선택하거나 새 입학년도를 추가합니다."
      >
        <div className="ep-closing-review">
          <div className="ep-merge-options">
            {yearsList.map((yr) => {
              const planForYear = c.plans.find((p) => p.cohort_year === yr);
              return (
                <button
                  key={yr}
                  type="button"
                  className="ep-merge-option"
                  aria-current={yr === cohort ? "true" : undefined}
                  onClick={() => {
                    setCohortPickerOpen(false);
                    onSelectCohort?.(yr);
                  }}
                >
                  <span className="ep-merge-option-head">
                    <strong>{yr}학년도 입학생</strong>
                    <span>
                      {planForYear ? (
                        <span className="ep-sheet-state-chip">
                          {yr === cohort && pubStateLabel ? pubStateLabel : `v${planForYear.version}`}
                        </span>
                      ) : (
                        <span className="ep-sheet-state-chip">신규</span>
                      )}
                      {yr === cohort && <span className="ep-sheet-state-chip">현재 대상</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {editable && (
            showNewCohortInput ? (
              <form
                className="ep-closing-item"
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(newCohortYear);
                  if (Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100) {
                    setCohortPickerOpen(false);
                    setShowNewCohortInput(false);
                    onSelectCohort?.(parsed);
                  }
                }}
              >
                <input
                  type="number"
                  aria-label="새 입학년도"
                  min={2000}
                  max={2100}
                  value={newCohortYear}
                  onChange={(e) => setNewCohortYear(e.target.value)}
                  autoFocus
                />
                <Button size="sm" type="submit">
                  선택
                </Button>
              </form>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setNewCohortYear(String((yearsList[0] ?? cohort) + 1));
                  setShowNewCohortInput(true);
                }}
              >
                <Plus size={14} />
                새 입학년도 추가
              </Button>
            )
          )}
        </div>
      </Modal>

      {/* Compact free-semester quick prompt (only on first free-activity entry or semester chip click) */}
      <Modal
        open={freeOpen}
        onOpenChange={(open) => {
          setFreeOpen(open);
          if (!open) setFreeError("");
        }}
        title="자유학기 운영 학기"
        description="자유학기 활동을 운영하는 학년과 학기를 지정합니다."
      >
        <form
          className="cv3-free-popover cv-free-dialog"
          onSubmit={(event) => {
            event.preventDefault();
            void applyFreeSemester(false);
          }}
        >
          <div className="cv3-free-inputs">
            <label>
              <input
                aria-label="자유학기 학년"
                inputMode="numeric"
                value={freeGrade}
                onChange={(event) => setFreeGrade(event.target.value)}
                autoFocus
              />
              학년
            </label>
            <label>
              <input
                aria-label="자유학기 학기"
                inputMode="numeric"
                value={freeTerm}
                onChange={(event) => setFreeTerm(event.target.value)}
              />
              학기
            </label>
          </div>
          {freeError && <small className="ep-field-error">{freeError}</small>}
          <div className="ep-closing-footer">
            {freeKeys.length > 0 && (
              <Button size="sm" variant="ghost" type="button" onClick={() => void applyFreeSemester(true)}>
                지정 해제
              </Button>
            )}
            <Button size="sm" variant="ghost" type="button" onClick={() => setFreeOpen(false)}>
              취소
            </Button>
            <Button size="sm" type="submit" disabled={!canEditPlan}>
              적용
            </Button>
          </div>
        </form>
      </Modal>

      {/* Compact Closing Review Modal (blocking errors vs non-blocking reviews + jump to cell) */}
      <Modal
        open={!!closeReview}
        onOpenChange={(open) => {
          if (!open && !transitioning) setCloseReview(null);
        }}
        title="교육과정 편성 마감 검토"
        description={
          closeReview?.errors.length
            ? "확정할 수 없는 입력 오류가 있습니다. 항목을 눌러 셀로 이동해 수정한 뒤 마감하세요."
            : closeReview?.reviews.length
              ? "기준 검토 항목을 확인한 뒤 마감을 진행할 수 있습니다."
              : "검토할 항목이 없습니다. 교육과정 편성을 마감할까요?"
        }
      >
        {closeReview && firstPlan && (
          <div className="ep-closing-review" data-testid="closing-review-modal">
            {closeReview.errors.length > 0 && (
              <div className="ep-closing-group" data-level="error">
                <strong className="ep-closing-group-title">
                  마감을 막는 입력 오류 ({closeReview.errors.length})
                </strong>
                <ul className="ep-closing-list">
                  {closeReview.errors.map((item) => (
                    <li key={item.id} className="ep-closing-item">
                      <span>{item.message}</span>
                      {item.subjectId && (
                        <button
                          type="button"
                          onClick={() => {
                            setCloseReview(null);
                            jumpToCell(item.subjectId, item.colId, item.grade, item.semester);
                          }}
                        >
                          이동
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {closeReview.reviews.length > 0 && (
              <div className="ep-closing-group" data-level="review">
                <strong className="ep-closing-group-title">
                  기준 검토 ({closeReview.reviews.length})
                </strong>
                <ul className="ep-closing-list">
                  {closeReview.reviews.map((item) => (
                    <li key={item.id} className="ep-closing-item">
                      <span>{item.message}</span>
                      {item.subjectId && (
                        <button
                          type="button"
                          onClick={() => {
                            setCloseReview(null);
                            jumpToCell(item.subjectId, item.colId, item.grade, item.semester);
                          }}
                        >
                          이동
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {closeReview.advisories.length > 0 && (
              <div className="ep-closing-group" data-level="advisory">
                <strong className="ep-closing-group-title">
                  운영상 참고 ({closeReview.advisories.length})
                </strong>
                <ul className="ep-closing-list">
                  {closeReview.advisories.map((item) => (
                    <li key={item.id} className="ep-closing-item">
                      <span>{item.message}</span>
                      {item.subjectId && (
                        <button
                          type="button"
                          onClick={() => {
                            setCloseReview(null);
                            jumpToCell(item.subjectId, item.colId, item.grade, item.semester);
                          }}
                        >
                          이동
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="ep-closing-footer">
              <Button
                size="sm"
                variant="ghost"
                disabled={transitioning}
                onClick={() => setCloseReview(null)}
              >
                취소
              </Button>
              <Button
                size="sm"
                disabled={transitioning || closeReview.errors.length > 0}
                onClick={() => void executeClosingChange(firstPlan.id, true)}
              >
                {transitioning
                  ? "마감 중…"
                  : closeReview.reviews.length > 0
                    ? "검토 후 마감"
                    : "마감"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Remote version conflict modal (preserves local edits until user chooses) */}
      <Modal
        open={!!remoteConflict}
        onOpenChange={(open) => {
          if (!open) setRemoteConflict(null);
        }}
        title="다른 곳에서 저장된 최신본이 있습니다"
        description="현재 작성 중인 입력은 그대로 유지됩니다. 차이를 확인하거나 최신본을 불러올 수 있습니다."
      >
        {remoteConflict && primaryState && (
          <div className="ep-closing-review">
            {remoteConflict.showDiff && (
              <div className="ep-closing-group">
                <ul className="ep-closing-list">
                  <li className="ep-closing-item">
                    <span>
                      서버 버전 v{remoteConflict.serverDocVersion} ({remoteConflict.serverDoc.closed ? "마감" : "작성 중"}) ·
                      내 화면 버전 v{primaryState.docVersion} ({primaryState.doc.closed ? "마감" : "작성 중"})
                    </span>
                  </li>
                  <li className="ep-closing-item">
                    <span>
                      서버 시수 항목 {remoteConflict.serverDoc.cells.length}건 · 내 화면 {primaryState.doc.cells.length}건
                    </span>
                  </li>
                </ul>
              </div>
            )}
            <div className="ep-closing-footer">
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setRemoteConflict((prev) => (prev ? { ...prev, showDiff: !prev.showDiff } : null))
                }
              >
                {remoteConflict.showDiff ? "차이 접기" : "차이 확인"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const target = remoteConflict;
                  setRemoteConflict(null);
                  setStates((old) =>
                    old[target.planId]
                      ? {
                          ...old,
                          [target.planId]: {
                            ...old[target.planId],
                            doc: target.serverDoc,
                            planVersion: target.serverPlanVersion,
                            docVersion: target.serverDocVersion,
                            history: [],
                            future: [],
                            dirty: false,
                            status: "",
                          },
                        }
                      : old,
                  );
                  toast.info("최신 저장본을 불러왔습니다.");
                }}
              >
                다시 불러오기
              </Button>
              <Button size="sm" onClick={() => setRemoteConflict(null)}>
                취소 (입력 유지)
              </Button>
            </div>
          </div>
        )}
      </Modal>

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
            {publicationError && <p className="ep-field-error">{publicationError}</p>}
            <Button type="submit" disabled={publishing}>
              {publishing ? "공개본 저장 중…" : "공개본 저장"}
            </Button>
          </form>
        )}
      </Modal>

      {plans.length === 0 && (
        <p className="cv2-empty">
          {view === "operating"
            ? `${currentYear}학년도 운영 학년에 연결된 입학년도 편성표가 없습니다. 각 입학년도 편성표를 먼저 생성해 주세요.`
            : "연결할 입학년도 편성표가 없습니다. 먼저 ‘편성표 만들기’에서 해당 입학년도를 생성해 주세요."}
        </p>
      )}
      {plans.length > 0 && !allLoaded && (
        <p className="cv2-empty">교육과정 편성 자료와 편집 상태를 불러오는 중입니다.</p>
      )}

      {plans.length > 0 && allLoaded && (
        <>
          {/* Operation settings drawer (Semester weeks + Free semester + Autonomy group + Sports PE substitution + Choice sets) */}
          {!readOnly && !closed && !credits && (
            <Drawer
              open={weeksOpen}
              onOpenChange={setWeeksOpen}
              title="편성 설정"
              description="학기별 기준 주수, 자유학기, 학교자율시간 소속 교과군, 체육 대체 시수, 선택과목군을 설정합니다."
              size="md"
              trackFormChanges={false}
            >
              <div className="cv5-weeks-settings form-stack">
                <div className="cv2-weeks">
                  <strong>학기별 주수 확정 상태</strong>
                  {plans.map((plan) => {
                    const state = states[plan.id];
                    return c.grades.flatMap((grade) =>
                      [1, 2].map((semester) => {
                        const year = plan.cohort_year + grade - 1;
                        const rule = weekRule(state.doc, grade, semester);
                        return (
                          <label key={plan.id + "-" + year + ":" + semester}>
                            <span>
                              {grade}학년 {semester}학기
                            </span>
                            <WeekCountInput
                              value={rule.count}
                              disabled={!canEditPlan}
                              ariaLabel={grade + "학년 " + semester + "학기 편성 주수"}
                              onChange={(count) =>
                                mutate(plan.id, (doc) =>
                                  withTermWeeks(doc, year, semester as 1 | 2, { ...rule, count }, c),
                                )
                              }
                            />
                            <select
                              value={rule.status}
                              disabled={
                                !editable || !state.locked || state.saving || transitioning || !!state.doc.closed
                              }
                              onChange={(event) =>
                                mutate(plan.id, (doc) =>
                                  withTermWeeks(
                                    doc,
                                    year,
                                    semester as 1 | 2,
                                    { ...rule, status: event.target.value as WeekRule["status"] },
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
                  })}
                </div>
                {view === "cohort" && middle && firstPlan && firstDoc && (
                  <div className="cv2-weeks">
                    <strong>자유학기 운영 학기</strong>
                    <div className="cv5-free-row">
                      <span>
                        {freeKeys.length
                          ? freeKeys
                              .map((k) => {
                                const [g, t] = k.split(":");
                                return `${g}학년 ${t}학기`;
                              })
                              .join(", ")
                          : "미지정"}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!canEditPlan}
                        onClick={() => {
                          setWeeksOpen(false);
                          openFree();
                        }}
                      >
                        학기 지정·변경
                      </Button>
                    </div>
                  </div>
                )}
                {view === "cohort" && middle && firstPlan && firstDoc && autonomyRows.length > 0 && (
                  <div className="cv2-weeks">
                    <strong>학교자율시간 소속 교과군</strong>
                    {autonomyRows.map((row) => (
                      <label key={row.subject.id}>
                        <span>{row.subject.name}</span>
                        <select
                          aria-label={row.subject.name + " 소속 교과군"}
                          disabled={!canEditPlan}
                          value={firstDoc.autonomyGroupKeys?.[row.subject.id] ?? ""}
                          onChange={(event) =>
                            mutate(firstPlan.id, (doc) =>
                              withAutonomyGroup(
                                doc,
                                row.subject.id,
                                event.target.value as AutonomyGroupKey | "",
                              ),
                            )
                          }
                        >
                          <option value="">소속 교과군 지정</option>
                          {MIDDLE_2022_GROUPS.filter((rule) => rule.key !== "창체").map((rule) => (
                            <option key={rule.key} value={rule.key}>
                              {rule.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
                {view === "cohort" && middle && firstPlan && firstDoc && (
                  <div className="cv2-weeks">
                    <strong>학교스포츠클럽 체육 대체 시수</strong>
                    <small>
                      이미 편성한 체육 시수 중 대체분만 입력합니다. 전체 이수 합계에 추가하지 않습니다.
                    </small>
                    {sportsEntitlementByGrade(c, firstDoc).map((g) => (
                      <div key={g.grade} className="cv5-sports-grade">
                        <strong>
                          {g.grade}학년 · 인정 {g.hours}시간
                        </strong>
                        {[1, 2].map((sem) => (
                          <label key={sem}>
                            {sem}학기
                            <input
                              type="number"
                              min={0}
                              max={34}
                              step={1}
                              aria-label={g.grade + "학년 " + sem + "학기 체육 대체 시수"}
                              value={g.substitution[sem - 1]}
                              disabled={!canEditPlan}
                              onChange={(event) =>
                                mutate(firstPlan.id, (doc) =>
                                  withSportsPeSubstitution(doc, g.grade, sem, Number(event.target.value)),
                                )
                              }
                            />
                          </label>
                        ))}
                        {!g.validSubstitution && (
                          <small className="ep-field-error">
                            연간 68시간 운영·최대 34시간 대체 기준을 확인하세요.
                          </small>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {view === "cohort" && firstPlan && firstDoc && (
                  <CohortChoiceManager
                    context={c}
                    doc={firstDoc}
                    unit={unit}
                    editable={canEditPlan}
                    onEdit={(doc) => mutate(firstPlan.id, () => doc)}
                  />
                )}
              </div>
            </Drawer>
          )}

          {!readOnly &&
            firstPlan &&
            primaryState &&
            !primaryState.loading &&
            tableModel.allRows.length === 0 &&
            editable &&
            primaryState.locked &&
            !closed && (
              <div className="ep-curriculum-quickstart no-print" role="region" aria-label="교육과정 빠른 시작">
                <span>
                  빈 편성표입니다. 엑셀에서 바로 붙여넣거나 아래 버튼으로 빠르게 시작할 수 있습니다.
                </span>
                <div className="ep-curriculum-quickstart-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={copyingCohort}
                    onClick={applyStandardStarter}
                  >
                    <Sparkles size={14} /> {c.schoolType} 표준 기본 교과안으로 시작
                  </Button>
                  {otherCohortPlans[0] && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={copyingCohort}
                      onClick={() => void copyFromCohort(otherCohortPlans[0])}
                    >
                      <Copy size={14} /> {otherCohortPlans[0].cohort_year}학년도 입학생 편성 복사
                    </Button>
                  )}
                </div>
              </div>
            )}

          {!readOnly && firstPlan && primaryState ? (
            <CurriculumSheet
              key={firstPlan.id + "-" + reload}
              context={c}
              model={tableModel}
              plan={firstPlan}
              doc={primaryState.doc}
              credits={credits}
              mode={!paired ? "direct" : middle ? "scenario" : "paired"}
              editable={editable && primaryState.locked && !closed && !transitioning}
              titleBar={sheetTitleBar}
              flushEditRef={flushEditRef}
              focusTarget={excelFocusTarget}
              editor={{
                view: editorView,
                setView,
                canClose: editable && primaryState.locked,
                ribbon: (action) => {
                  if (action === "save") {
                    flushEditRef.current?.();
                    void saveOne(firstPlan.id, true);
                  } else if (action === "settings") setWeeksOpen((open) => !open);
                  else if (action === "close") void requestClosingToggle();
                },
              }}
              history={{
                undo: !!primaryState.history.length,
                redo: !!primaryState.future.length,
                move: (undo) => historyMove(firstPlan.id, undo),
              }}
              onChange={(fn, continuing) => mutate(firstPlan.id, fn, continuing)}
              onAdjust={setAdjustFor}
              onPromptFreeSemester={middle ? openFree : undefined}
              onError={(message) => toast.error(message, { key: "curriculum-sheet-error" })}
            />
          ) : (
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
            />
          )}

          {!readOnly && paired && <div className="cv-grade-tabs no-print">{gradeTabs}</div>}

          {readOnly && middle && view === "cohort" && (
            <CurriculumInsights
              context={c}
              view={view}
              cohort={cohort}
              documents={documentsMap}
              snapshotCount={firstPlan ? states[firstPlan.id]?.snapshots.length : undefined}
            />
          )}
          {readOnly && view === "cohort" && firstPlan && firstDoc && (
            <CohortChoiceManager
              context={c}
              doc={firstDoc}
              unit={unit}
              editable={
                !closed &&
                !transitioning &&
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
              canApply={canEditPlan}
              onApply={(subjectId, grade, semester, weekly) =>
                mutate(firstPlan.id, (doc) => withWeeklyHours(doc, subjectId, grade, semester, weekly))
              }
            />
          )}

          {adjustFor &&
            editable &&
            !readOnly &&
            !closed &&
            !transitioning &&
            states[adjustFor.planId]?.locked && (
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
