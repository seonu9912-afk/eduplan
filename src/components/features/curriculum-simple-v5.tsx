"use client";
import { canPlan } from "@/lib/planning-completion";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ClipboardCheck,
  TableProperties,
} from "lucide-react";
import { toast } from "@/lib/toast-store";
import type { Context } from "@/lib/models";
import {
  addGroup,
  addSubject,
  createPlan,
  importMiddleCurriculumDefaults,
} from "@/app/actions";
import { middleRevisionForCohort } from "@/lib/middle-curriculum";
import { curriculumStandardFor } from "@/lib/curriculum-standards";
import {
  CurriculumEnhanced,
  type CurriculumDesignActions,
} from "./curriculum-enhanced";
import "./curriculum-simple-v5.css";
import { StatusText } from "@/components/ui/workspace-content";
import { ReaderYearPicker, ReaderViewSegment } from "./reader-controls";
import "./reader-controls.css";
import { PageToolbar } from "@/components/ui/page-toolbar";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";

type Step = 1 | 2;
type ReviewScope = "cohort" | "operating";

export const curriculumCatalogActions = {
  addSubject,
  addGroup,
  createPlan,
  importDefaults: importMiddleCurriculumDefaults,
};
export type CurriculumCatalogActions = typeof curriculumCatalogActions;

const steps = [
  {
    id: 1 as const,
    title: "과목·시수 편성",
    caption: "과목 추가·제외 및 시수 입력",
    icon: TableProperties,
  },
  {
    id: 2 as const,
    title: "교육과정표",
    caption: "3개년·당해연도 확인·확정·출력",
    icon: ClipboardCheck,
  },
];

export function CurriculumSimpleV5({
  context: c,
  initialCohort,
  onDirtyChange,
  actions,
  catalogActions = curriculumCatalogActions,
  onRefresh,
}: {
  context: Context;
  initialCohort?: string;
  onDirtyChange: (dirty: boolean) => void;
  actions?: CurriculumDesignActions;
  catalogActions?: CurriculumCatalogActions;
  catalogEditable?: boolean;
  onRefresh?: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [reviewScope, setReviewScope] = useState<ReviewScope>("cohort");
  const seeded = useRef(false);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);

  const [cohort, setCohort] = useState(
    Number(initialCohort) || c.year?.year || c.plans[0]?.cohort_year || 2026,
  );
  const [createYear, setCreateYear] = useState(false);
  const [draftYear, setDraftYear] = useState(String(cohort + 1));
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [selectedCount, setSelectedCount] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const plan = c.plans.find((p) => p.cohort_year === cohort);
  const credits = plan?.unit === "credits";
  const duration = c.grades.length + "개년";
  const currentYear = c.year?.year ?? cohort;
  const editable = canPlan(c, "curriculum");
  const pending = dirty || busy;
  const cohortYears = Array.from(
    new Set([cohort, ...c.plans.map((p) => p.cohort_year)]),
  ).sort((a, b) => b - a);

  useEffect(() => {
    onDirtyChange(pending);
  }, [pending, onDirtyChange]);

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (pending) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [pending]);

  const refresh = useCallback(() => {
    if (onRefresh) onRefresh();
    else router.refresh();
  }, [onRefresh, router]);

  useEffect(() => {
    if (
      seeded.current ||
      c.schoolType !== "중학교" ||
      !editable ||
      c.subjects.length ||
      c.groups.length
    )
      return;
    seeded.current = true;
    void catalogActions
      .importDefaults({
        workspaceId: c.workspace.id,
        revision: middleRevisionForCohort(cohort),
      })
      .then((result) => {
        if (result.ok) refresh();
        else setError(result.error);
      })
      .catch(() =>
        setError("기본 과목을 불러오지 못했습니다. 다시 불러오기를 이용해 주세요."),
      );
    // Initialize only an empty editable school catalog, without touching hours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.workspace.id, c.schoolType, c.subjects.length, editable]);

  async function ensureFlushed(): Promise<boolean> {
    if (busy) {
      setError("처리 중인 작업이 있습니다. 잠시 뒤 다시 시도해 주세요.");
      return false;
    }
    if (dirty && flushRef.current) {
      const ok = await flushRef.current();
      if (!ok) {
        setError("변경사항을 저장하지 못했습니다. 오류를 확인한 뒤 다시 시도해 주세요.");
        return false;
      }
    }
    return true;
  }

  async function chooseYear(year: number) {
    if (!(await ensureFlushed())) return;
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      setError("입학년도는 2000~2100년 사이로 지정해 주세요.");
      return;
    }
    setCohort(year);
    setSelectedCount(0);
    setStep(1);
    setReviewScope("cohort");
    setError("");
    setNotice("");
    setCreateYear(false);
  }

  async function startPlan() {
    if (!editable || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await catalogActions.createPlan(c.workspace.id, cohort);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      refresh();
      setNotice("편성표에 행을 추가해 과목과 시수를 입력하세요.");
    } catch {
      setError("편성표를 만들지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  async function advance(target: Step) {
    if (target === step) return;
    if (!(await ensureFlushed())) return;
    if (target > 1 && reviewScope === "cohort" && (!plan || !selectedCount)) {
      setError("먼저 편성할 과목을 한 개 이상 입력해 주세요.");
      return;
    }
    setStep(target);
    setError("");
    setNotice("");
  }

  const standardProfile = curriculumStandardFor(c.schoolType, cohort, credits);
  const revisionCaption = standardProfile?.label ?? `${c.schoolType} 교육과정`;
  const effectiveView: ReviewScope = step === 2 ? reviewScope : "cohort";
  const showEditor = !!plan || effectiveView === "operating";
  const showOuterToolbar = step === 2 || !showEditor;

  useEffect(() => {
    if (!error) return;
    toast.show({
      key: "c5-error",
      message: error,
      tone: "error",
      persist: true,
      confirmLabel: "확인",
      onConfirm: () => setError(""),
    });
    return () => toast.dismissByKey("c5-error");
  }, [error]);

  useEffect(() => {
    if (!notice) return;
    toast.success(notice);
  }, [notice]);

  return (
    <div className="c5-page" data-step={step}>
      <WorkSidebarLayout
        title="교육과정 편성"
        navLabel="교육과정 편성 단계"
        numbered
        mainClassName="c5-stage-main"
        items={steps.map((item) => ({
          id: item.id,
          label: item.title,
          icon: item.icon,
          description:
            credits && item.id === 1 ? "과목 및 학기별 학점 입력" : item.caption,
        }))}
        value={step}
        onChange={(next) => void advance(next)}
        disabled={busy}
      >
        <h1 className="ep-screen-reader-title">교육과정 편성</h1>
        {showOuterToolbar && (
          <PageToolbar
            className="c5-hero ep-workbar ep-management-workbar"
            slots={{
              period: (
                <div className="c5-year-control no-print">
                  <label className="sr-only" htmlFor="c5-year-select">
                    입학년도
                  </label>
                  <div className="c5-year-row">
                    <ReaderYearPicker
                      id="c5-year-select"
                      label="입학년도"
                      value={cohort}
                      years={cohortYears}
                      cohort
                      onAddYear={step === 1 && editable ? () => setCreateYear(true) : undefined}
                      disabled={effectiveView === "operating"}
                      onChange={(year) => void chooseYear(year)}
                    />
                  </div>
                  {step === 1 && createYear && (
                    <div className="c5-year-new">
                      <input
                        aria-label="새 입학년도"
                        type="number"
                        min="2000"
                        max="2100"
                        value={draftYear}
                        onChange={(event) => setDraftYear(event.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => void chooseYear(Number(draftYear))}
                      >
                        선택
                      </button>
                    </div>
                  )}
                </div>
              ),
              menu: step === 2 && (
                <ReaderViewSegment
                  variant="page"
                  className="c5-scope-toggle no-print"
                  options={[
                    { value: "cohort", label: "입학년도별 " + duration },
                    { value: "operating", label: "당해연도 (" + currentYear + "학년도)" },
                  ] as const}
                  value={reviewScope}
                  label="교육과정표 보기 범위"
                  onChange={setReviewScope}
                />
              ),
              actions: step === 2 && (
                <div className="c5-hero-meta">
                  <span className="c5-count">
                    {effectiveView === "operating"
                      ? `${currentYear}학년도 전체 학년 통합`
                      : `${revisionCaption} · ${duration} · ${selectedCount}개 과목`}
                  </span>
                  {(busy || pending) && (
                    <StatusText tone={busy ? "progress" : "warning"}>
                      {busy ? "처리 중" : "저장 필요"}
                    </StatusText>
                  )}
                </div>
              ),
            }}
          />
        )}

        <section className={"c5-stage" + (step === 1 ? " c5-stage-edit" : "")}>
          <h2 className="sr-only">
            {step === 1
              ? credits
                ? "과목 및 학점 편성"
                : "과목 및 시수 편성"
              : effectiveView === "operating"
                ? `${currentYear}학년도 당해연도 교육과정표`
                : `${cohort}학년도 입학생 교육과정표`}
          </h2>

          {showEditor ? (
            <div className="c5-editor-holder">
              <CurriculumEnhanced
                key={effectiveView === "operating" ? `operating-${currentYear}` : plan!.id}
                context={c}
                view={effectiveView}
                cohort={cohort}
                cohortYears={cohortYears}
                onSelectCohort={(year) => void chooseYear(year)}
                simpleStep={step === 1 ? "hours" : "review"}
                actions={actions}
                onSelectionCount={setSelectedCount}
                onDirtyChange={setDirty}
                flushRef={flushRef}
              />
            </div>
          ) : (
            <div className="c5-wait">
              <BookOpen size={24} />
              <strong>{cohort}학년도 입학생 편성 시작</strong>
              <p>편성표에서 과목과 시수를 직접 입력합니다.</p>
              {editable && (
                <button
                  type="button"
                  className="c5-primary"
                  disabled={busy}
                  onClick={() => void startPlan()}
                >
                  편성 시작
                </button>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="c5-stage-footer no-print">
              <button type="button" className="c5-secondary" onClick={() => void advance(1)}>
                <ArrowLeft size={15} /> 편성 화면으로
              </button>
            </div>
          )}
        </section>
      </WorkSidebarLayout>
    </div>
  );
}
