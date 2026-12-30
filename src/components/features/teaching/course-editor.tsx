"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, Download, Eye, Printer, Save } from "lucide-react";
import { ReaderMoreMenu, ReaderViewSegment } from "../reader-controls";
import { Disclosure } from "@/components/ui/disclosure";
import { Button } from "@/components/ui/button";
import { alertDialog, confirmDialog } from "@/components/ui/feedback-dialog";
import { InlineNotice, Modal, useMutation } from "@/components/common";
import { Drawer } from "@/components/ui/drawer";
import { canPlan } from "@/lib/planning-completion";
import {
  missingGradeCommonClasses,
  sharedPlanEditorSuggestions,
} from "@/lib/teaching-targets";
import {
  reconcileAssessmentLinks,
  reviewAuthoring,
} from "@/lib/teaching-authoring";
import {
  saveTeachingPlan,
  saveTeachingDocumentHeader,
  readTeachingDocumentHeader,
  archiveTeachingCourse,
  setTeachingPlanEditors,
} from "@/app/teaching-actions";
import {
  teachingDocumentSchema,
  planStatuses,
  reviewTeaching,
  type TeachingDocument,
} from "@/lib/teaching";
import type { Context, Row } from "@/lib/models";
import {
  visibleTeachingHeader,
  type TeachingHeaderLayout,
  type TeachingHeaderValues,
  type TeachingPrintHeaderInput,
} from "@/lib/teaching-document-metadata";
import {
  lessonTablesSchema,
  unitTerm,
  type LessonTables,
} from "@/lib/dynamic-lesson-bridge";
import { linkedTeachingCalendar } from "@/lib/teaching-calendar-context";
import { assessmentPlanTimingIssues } from "@/lib/assessment-plan-timing";
import { projectOperatingPlan, type PlanTable } from "@/lib/operating-plan";
import { formatProjectedUnits } from "@/lib/teaching-calendar-grid";
import {
  buildTeachingReport,
  effectiveReportFormat,
  type ReportFormatInput,
  type ReportMode,
} from "@/lib/teaching-report";
import { validFormat } from "@/lib/teaching-format";
import { RecoveryDraft, type RecoveryLesson } from "./recovery-draft";
import { TeachingConnections } from "./teaching-connections";
import { CourseStandardTrace } from "./course-standard-trace";
import { ReportFormatEditor, saveDownload } from "./report-format-editor";
import { CourseForm } from "./course-form";
import { TeachingDocumentHeader } from "./document-header";
import {
  DynamicLessonAuthor,
  type LessonMenuHost,
  type LessonActions,
} from "./dynamic-lesson-author";
import { AnnualAssessmentPlan } from "./annual-assessment-plan";
import { AssessmentReader } from "./assessment-reader";
import { AssessmentPlan } from "./assessment-plan";
import { jumpToPlan } from "./operating-plan";
import { ReferencePanel } from "./reference-panel";
import { TeachingReview } from "./review";
import { TeachingSubmissionPanel } from "./submission-panel";
import { TeachingPrint } from "./teaching-print";
import { useReportSchoolPolicy } from "./use-report-school-policy";
import { useSchoolTeachingFormat } from "./use-school-teaching-format";

export type TeachingTab =
  | "overview"
  | "annual"
  | "lesson"
  | "assessment"
  | "document"
  | "submissions"
  | "rules"
  | "policy"
  | "format"
  | "cross";

const period = (s: number) => (s ? `${s}학기` : "연간");

function resolveReportMode(
  annual: boolean,
  lesson: boolean,
  assessment: boolean,
): ReportMode | null {
  if (annual && lesson && assessment) return "all";
  if (annual && lesson) return "annual_lesson";
  if (annual && assessment) return "annual_assessment";
  if (lesson && assessment) return "both";
  if (annual) return "annual";
  if (lesson) return "lesson";
  if (assessment) return "assessment";
  return null;
}

export function CourseEditor({
  context: c,
  course: serverCourse,
  tab,
  managementView = false,
  readOnly = false,
  backLabel,
  onClose,
  onDirtyChange,
  onNavigate,
}: {
  context: Context;
  course: Row<"teaching_courses">;
  tab: TeachingTab;
  managementView?: boolean;
  readOnly?: boolean;
  backLabel?: string;
  onClose?: () => void;
  onNavigate: (tab: TeachingTab) => void;
  onDirtyChange: (v: boolean) => void;
}) {
  const [course, setCourse] = useState(serverCourse);
  const [doc, setDoc] = useState<TeachingDocument>(() =>
    teachingDocumentSchema.parse(
      c.teaching!.plans.find((p) => p.course_id === course.id)!.document,
    ),
  );
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [collaborating, setCollaborating] = useState(false);
  const [referencePending, setReferencePending] = useState(false);
  const [restorePending, setRestorePending] = useState(false);
  const [submissionPending, setSubmissionPending] = useState(false);
  const [lessonSemester, setLessonSemester] = useState<1 | 2>(
    course.semester === 2 ? 2 : 1,
  );
  const [selectedAssessment, setSelectedAssessment] = useState<string | null>(
    null,
  );
  const [printMode, setPrintMode] = useState<ReportMode>("both");
  const [previewMode, setPreviewMode] = useState<ReportMode>("both");
  const [previewOrigin, setPreviewOrigin] = useState<TeachingTab>("annual");

  // On-demand modals from the unified top action bar
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportChoices, setExportChoices] = useState({
    annual: false,
    lesson: true,
    assessment: true,
  });
  const [exportingHwpx, setExportingHwpx] = useState(false);
  const [exportNotice, setExportNotice] = useState("");
  const [submissionOpen, setSubmissionOpen] = useState(false);
  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [pendingImportOpen, setPendingImportOpen] = useState(false);

  const { policyInput, refreshPolicy } = useReportSchoolPolicy(
    c.workspace.id,
    c.year?.id,
  );
  const { state: schoolFormatState, refresh: refreshSchoolFormat } =
    useSchoolTeachingFormat(c.workspace.id, c.year?.id);
  const schoolFormat =
    schoolFormatState.kind === "ready"
      ? (schoolFormatState.settings?.format ?? null)
      : null;
  const formatInput: ReportFormatInput =
    schoolFormatState.kind === "ready"
      ? { kind: "ready", version: schoolFormatState.version, format: schoolFormat }
      : { kind: schoolFormatState.kind };

  const [showAllFields, setShowAllFields] = useState(false);
  const [lessonRelease, setLessonRelease] = useState<{
    version: number;
    tables: LessonTables;
    error?: string;
  } | null>(null);
  const lessonTables =
    lessonRelease?.version === course.version ? lessonRelease.tables : null;
  const lessonReleaseError =
    lessonRelease?.version === course.version ? lessonRelease.error : undefined;
  const [lessonRetry, setLessonRetry] = useState(0);
  const releaseIsCurrent =
    lessonRelease?.version === course.version && !lessonRelease.error;

  useEffect(() => {
    if (releaseIsCurrent) return;
    const request = new AbortController();
    const params = new URLSearchParams({
      courseId: course.id,
      version: String(course.version),
    });
    let expired = false;
    let cancelled = false;
    const timeout = setTimeout(() => {
      expired = true;
      request.abort();
    }, 45_000);
    queueMicrotask(() => {
      if (cancelled) return;
      fetch("/api/teaching-lesson-release?" + params, {
        signal: request.signal,
        cache: "no-store",
      })
        .then(async (response) => {
          const body = await response.json();
          if (!request.signal.aborted)
            setLessonRelease(
              response.ok
                ? {
                    version: course.version,
                    tables: lessonTablesSchema.parse(body.tables),
                  }
                : {
                    version: course.version,
                    tables: [],
                    error:
                      typeof body.error === "string"
                        ? body.error
                        : "저장한 교수학습 표를 불러오지 못했습니다.",
                  },
            );
        })
        .catch(() => {
          if (!cancelled)
            setLessonRelease({
              version: course.version,
              tables: [],
              error: expired
                ? "저장한 교수학습 표의 응답이 지연되고 있습니다."
                : "저장한 교수학습 표를 불러오지 못했습니다.",
            });
        })
        .finally(() => clearTimeout(timeout));
    });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      request.abort();
    };
  }, [course.id, course.version, lessonRetry, releaseIsCurrent]);

  const retryLessonRelease = () => {
    setLessonRelease(null);
    setLessonRetry((n) => n + 1);
  };

  const [compareConflict, setCompareConflict] = useState(false);
  const [recoveryLesson, setRecoveryLesson] = useState<RecoveryLesson>();
  const [liveTable, setLiveTable] = useState<PlanTable | null>(null);
  const [dynamicDirty, setDynamicDirty] = useState(false);
  const [assessmentFeedback, setAssessmentFeedback] =
    useState<HTMLDivElement | null>(null);
  const lessonActions = useRef<LessonActions>(null);
  const [lessonTarget, setLessonTarget] = useState("");
  const [headerEditing, setHeaderEditing] = useState(false);
  const [lessonMenuHost, setLessonMenuHost] = useState<LessonMenuHost | null>(
    null,
  );
  const [editorPreset, setEditorPreset] = useState<string[]>([]);
  const [printHeader, setPrintHeader] = useState<{
    key: string;
    layout?: TeachingHeaderLayout;
    values?: TeachingHeaderValues;
  } | null>(null);
  const headerKey = course.id + ":" + course.version;

  useEffect(() => {
    let active = true;
    readTeachingDocumentHeader(course.id)
      .then((r) => {
        if (active)
          setPrintHeader(r.ok ? { key: headerKey, ...r.data } : { key: headerKey });
      })
      .catch(() => {
        if (active) setPrintHeader({ key: headerKey });
      });
    return () => {
      active = false;
    };
  }, [course.id, headerKey]);

  const selectedHeader = printHeader?.key === headerKey ? printHeader : null;
  const headerHours = course.expected_hours ?? course.manual_hours;
  const headerInput: TeachingPrintHeaderInput =
    selectedHeader?.layout && selectedHeader.values
      ? {
          kind: "ready",
          fields: visibleTeachingHeader(
            selectedHeader.layout,
            selectedHeader.values,
            {
              school: c.workspace.name,
              grade: course.grade + "학년",
              subject: course.subject_name,
              teachers: course.teacher_name,
              hours: headerHours === null ? "" : String(headerHours),
            },
          ),
        }
      : { kind: selectedHeader ? "error" : "loading" };

  const [dynamicSaving, setDynamicSaving] = useState(false);
  useEffect(() => {
    onDirtyChange(dirty || dynamicDirty || headerEditing);
  }, [dirty, dynamicDirty, headerEditing, onDirtyChange]);

  useEffect(() => {
    if (!pendingImportOpen || tab !== "lesson" || !lessonActions.current) return;
    setPendingImportOpen(false);
    lessonActions.current.openImport();
  }, [pendingImportOpen, tab, liveTable]);

  const revision = useRef(0);
  const m = useMutation();
  const managesCourse =
    !readOnly &&
    (course.owner_id === c.userId ||
      (managementView &&
        course.visibility === "workspace" &&
        canPlan(c, "assessment")));
  const assigned =
    course.visibility === "workspace" &&
    (c.teaching!.editors.some(
      (editor) => editor.course_id === course.id && editor.user_id === c.userId,
    ) ||
      !!c.operations?.directory.some(
        (teacher) =>
          teacher.id === course.teacher_id && teacher.user_id === c.userId,
      ));
  const canAuthor = !readOnly && (managesCourse || assigned) && !course.archived;
  const editable = canAuthor && !headerEditing;

  // Revalidation must never replace unsaved teacher input. Keep the loaded
  // version for CAS until a successful save or an explicit navigation.
  if (
    serverCourse.version > course.version &&
    !dirty &&
    !dynamicDirty &&
    !headerEditing &&
    !m.pending &&
    !dynamicSaving
  ) {
    setCourse(serverCourse);
    setDoc(
      teachingDocumentSchema.parse(
        c.teaching!.plans.find((p) => p.course_id === serverCourse.id)!
          .document,
      ),
    );
  }

  useEffect(() => {
    const reset = () => setPrintMode("both");
    window.addEventListener("afterprint", reset);
    return () => window.removeEventListener("afterprint", reset);
  }, []);

  const change = (next: TeachingDocument) => {
    if (readOnly) return;
    const normalized = reconcileAssessmentLinks(next);
    if (JSON.stringify(normalized.units) !== JSON.stringify(doc.units)) {
      if (doc.lesson_status === "확정") normalized.lesson_status = "작성 중";
      normalized.evaluations = normalized.evaluations.map((e) =>
        e.status === "확정" ? { ...e, status: "작성 중" } : e,
      );
    }
    revision.current++;
    setDoc(normalized);
    setDirty(true);
    onDirtyChange(true);
  };

  const saved = () => {
    setDirty(false);
    onDirtyChange(dynamicDirty);
  };

  const baseBusy =
    m.pending ||
    referencePending ||
    restorePending ||
    submissionPending ||
    dynamicSaving;
  const busy = baseBusy || headerEditing;

  const manageEditors = (ids: string[] = []) => {
    setEditorPreset(ids);
    setCollaborating(true);
  };

  const archiveCourse = async () => {
    if (dirty || dynamicDirty || busy || !managesCourse) return;
    if (
      await confirmDialog(
        course.archived
          ? "보관을 해제할까요?"
          : "수업을 보관할까요? 내용과 이력은 유지됩니다.",
      )
    )
      m.execute(
        () => archiveTeachingCourse(course.id, course.version, !course.archived),
        saved,
        "수업 보관 상태를 변경했습니다.",
      );
  };

  const term: 1 | 2 = (course.semester || lessonSemester) === 2 ? 2 : 1;
  const ev =
    doc.evaluations.find((v) => v.semester === term) ?? doc.evaluations[0];
  const calendar = linkedTeachingCalendar(c, course.semester, course.grade);

  const localLesson = useMemo<RecoveryLesson | undefined>(
    () =>
      recoveryLesson ??
      (dynamicDirty && liveTable ? { semester: term, table: liveTable } : undefined),
    [recoveryLesson, dynamicDirty, term, liveTable],
  );
  const live =
    dynamicDirty && liveTable && lessonTables
      ? projectOperatingPlan(
          doc,
          liveTable,
          lessonTables,
          term,
          course.semester,
          c.semesters,
        )
      : null;
  const reportTables: LessonTables | undefined =
    live && lessonTables && liveTable
      ? ([
          ...lessonTables.filter((t) => t.semester !== term),
          { semester: term, table: liveTable },
        ].sort((a, b) => a.semester - b.semester) as LessonTables)
      : (lessonTables ?? undefined);
  const projected = live ?? {
    ...doc,
    units: lessonTables?.length
      ? doc.units
      : formatProjectedUnits(calendar.weeks, doc.units),
  };
  const reportDocument =
    live ??
    (doc.lesson_status === "확정" || lessonTables?.length
      ? doc
      : {
          ...doc,
          units: formatProjectedUnits(calendar.weeks, doc.units, true),
        });

  const issues = reviewTeaching(
    projected,
    course,
    c.year!.year,
    c.semesters,
    c.teaching!.standards,
    c.schoolType,
  );
  issues.push(...reviewAuthoring(projected, c.teaching!.standards));
  const assessmentScheduleIssues = assessmentPlanTimingIssues(projected);
  if (!c.teaching!.classes.some((l) => l.course_id === course.id))
    issues.push({
      section: "수업 설정",
      level: "확인 필요",
      message: "담당 학급이 연결되지 않았습니다.",
    });
  const missingClasses = missingGradeCommonClasses(
    c.classes,
    c.teaching!.classes,
    course,
  );
  const missingClassMessage = missingClasses.length
    ? "학년 공통 계획에 연결되지 않은 학급: " +
      missingClasses
        .map((cl) => cl.grade + "학년 " + cl.class_number + "반")
        .join(", ") +
      ". 수업 설정에서 적용 학급을 확인하고 저장하세요."
    : "";
  if (missingClassMessage)
    issues.push({
      section: "수업 설정",
      level: "확인 필요",
      message: missingClassMessage,
    });

  const save = async () => {
    if (readOnly || dynamicSaving || dynamicDirty || recoveryLesson) return;
    const confirm =
      doc.lesson_status === "확정" ||
      doc.evaluations.some((v) => v.status === "확정");
    if (
      confirm &&
      !(await confirmDialog(
        `확정은 EduPlan 내부 관리 상태이며 학교의 공식 심의·결재를 대체하지 않습니다. 현재 점검 ${issues.length}건을 확인하고 저장할까요?`,
      ))
    )
      return;
    const submittedRevision = revision.current;
    m.execute(
      () => saveTeachingPlan(course.id, course.version, doc, confirm),
      (version) => {
        setCourse((value) => ({ ...value, version }));
        if (revision.current === submittedRevision) saved();
      },
      "계획을 저장했습니다.",
    );
  };

  const needsInitialLessonSave =
    tab === "lesson" &&
    !!liveTable &&
    !!lessonTables &&
    !lessonTables.some((t) => t.semester === term);

  const handleUnifiedSave = async () => {
    if (!editable || busy || versionConflict) return;
    if (dynamicDirty || (tab === "lesson" && !!liveTable && (needsInitialLessonSave || dirty))) {
      const confirmedStatus =
        doc.lesson_status === "확정" ||
        doc.evaluations.some((v) => v.status === "확정");
      if (
        confirmedStatus &&
        !(await confirmDialog(
          `확정은 EduPlan 내부 관리 상태이며 학교의 공식 심의·결재를 대체하지 않습니다. 현재 점검 ${issues.length}건을 확인하고 저장할까요?`,
        ))
      )
        return;
      void lessonActions.current?.save();
      return;
    }
    void save();
  };

  const saveHeader = (values: TeachingHeaderValues, done: () => void) => {
    if (
      !managesCourse ||
      course.archived ||
      dirty ||
      dynamicDirty ||
      baseBusy ||
      serverCourse.version > course.version
    )
      return;
    m.execute(
      () => saveTeachingDocumentHeader(course.id, course.version, values),
      (version) => {
        done();
        setCourse((current) => ({ ...current, version }));
      },
      "문서 기본 정보를 저장했습니다.",
    );
  };

  const versionConflict =
    (dirty || dynamicDirty) &&
    serverCourse.version > course.version &&
    !m.pending &&
    !dynamicSaving;

  const canPrintMode = (mode: ReportMode) => {
    const needsLesson =
      mode === "lesson" ||
      mode === "both" ||
      mode === "annual_lesson" ||
      mode === "all";
    const needsAssessment =
      mode === "assessment" ||
      mode === "both" ||
      mode === "annual_assessment" ||
      mode === "all";
    if (headerInput.kind !== "ready" || formatInput.kind !== "ready") return false;
    if (needsLesson && (!lessonTables || !!lessonReleaseError)) return false;
    if (needsAssessment && policyInput.kind !== "ready") return false;
    return true;
  };

  const print = (mode: ReportMode) => {
    if (!canPrintMode(mode)) return;
    flushSync(() => setPrintMode(mode));
    window.print();
  };

  const openExportModal = () => {
    setExportNotice("");
    setExportChoices({
      annual: tab === "annual",
      lesson: tab === "lesson" || tab === "assessment",
      assessment: tab === "assessment" || tab === "lesson",
    });
    setExportModalOpen(true);
  };

  const selectedExportMode = resolveReportMode(
    exportChoices.annual,
    exportChoices.lesson,
    exportChoices.assessment,
  );

  const downloadSelectedHwpx = async () => {
    if (!selectedExportMode) return;
    setExportingHwpx(true);
    setExportNotice("");
    try {
      if (headerInput.kind !== "ready")
        throw new Error("문서 기본 정보를 다시 불러온 뒤 출력하세요.");
      if (formatInput.kind !== "ready")
        throw new Error("학교 공통 양식을 다시 불러온 뒤 출력하세요.");
      const needsAssessment =
        selectedExportMode === "assessment" ||
        selectedExportMode === "both" ||
        selectedExportMode === "annual_assessment" ||
        selectedExportMode === "all";
      if (needsAssessment && policyInput.kind !== "ready")
        throw new Error("공통 평가 방침을 다시 불러온 뒤 평가계획을 출력하세요.");
      const f = effectiveReportFormat(reportDocument, formatInput);
      if (!validFormat(f))
        throw new Error("출력할 열과 항목을 하나 이상 선택하세요.");
      const { exportTeachingHwpx } = await import("@/lib/teaching-hwpx");
      const report = buildTeachingReport(
        c,
        course,
        reportDocument,
        selectedExportMode,
        dirty || dynamicDirty,
        policyInput,
        formatInput,
        reportTables,
        headerInput,
      );
      const bytes = await exportTeachingHwpx(report);
      const suffix =
        selectedExportMode === "both" || selectedExportMode === "annual"
          ? ""
          : selectedExportMode === "lesson"
            ? "_교수학습계획"
            : selectedExportMode === "assessment"
              ? "_평가계획"
              : "_통합";
      saveDownload(
        new Blob([new Uint8Array(bytes)], { type: "application/hwp+zip" }),
        `${report.title}${suffix}.hwpx`,
      );
      setExportNotice(
        "HWPX 문서를 내려받았습니다. 한글에서 표와 내용을 그대로 편집할 수 있습니다.",
      );
    } catch (e) {
      setExportNotice(
        e instanceof Error
          ? e.message
          : "HWPX 생성에 실패했습니다. 다시 시도해 주세요.",
      );
    } finally {
      setExportingHwpx(false);
    }
  };

  const switchTerm = (next: number) => {
    if (course.semester !== 0 || next === term) return true;
    if (dynamicDirty || dynamicSaving) {
      void alertDialog({
        title: "교수학습계획 표를 먼저 저장해 주세요",
        description: "현재 학기의 교수학습계획 표를 저장한 후 학기를 변경할 수 있습니다.",
      });
      return false;
    }
    setLessonSemester(next === 2 ? 2 : 1);
    setSelectedAssessment(null);
    setLiveTable(null);
    setLessonTarget("");
    return true;
  };

  const openLesson = (id: string) => {
    const unit = projected.units.find((u) => u.id === id);
    const targetTerm =
      reportTables?.find((v) => v.table.rows.some((row) => row.id === id))
        ?.semester ??
      (unit ? unitTerm(unit, course.semester, c.semesters) : undefined);
    if (targetTerm && !switchTerm(targetTerm)) return;
    setLessonTarget(id);
    onNavigate("lesson");
  };

  useEffect(() => {
    if (tab !== "lesson" || !liveTable || !lessonTarget) return;
    const frame = requestAnimationFrame(() => {
      jumpToPlan("lesson-" + lessonTarget);
      setLessonTarget("");
    });
    return () => cancelAnimationFrame(frame);
  }, [tab, liveTable, lessonTarget]);

  const focusAssessmentTarget = (id: string) => {
    const targetId = (canAuthor ? "op-" : "assessment-") + id;
    jumpToPlan(targetId);
    requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (
        target &&
        document.activeElement !== target &&
        (!document.activeElement ||
          document.activeElement === document.body ||
          !document.activeElement.closest(".assessment-doc-layout"))
      ) {
        target.focus({ preventScroll: true });
      }
    });
  };

  const openAssessment = (id: string, semester: number) => {
    if (!switchTerm(semester)) return;
    flushSync(() => {
      setSelectedAssessment(id);
      onNavigate("assessment");
    });
    focusAssessmentTarget(id);
  };

  const openSemesterAssessment = (semester: 1 | 2, itemId?: string) => {
    if (!switchTerm(semester)) return;
    flushSync(() => {
      if (itemId) setSelectedAssessment(itemId);
      onNavigate("assessment");
    });
    if (itemId) {
      focusAssessmentTarget(itemId);
    }
  };

  const lessonSource = lessonReleaseError
    ? { error: lessonReleaseError, retry: retryLessonRelease }
    : !lessonTables
      ? "loading"
      : reportTables?.some((plan) => plan.semester === term)
        ? "table"
        : "legacy";

  const termIssues = assessmentScheduleIssues.filter(
    (issue) => issue.semester === term,
  );
  const annualTab = tab === "annual";
  const lessonTab = tab === "lesson";
  const assessmentTab = tab === "assessment";
  const isAuthorTab = lessonTab || assessmentTab;
  const hasUnsaved = dirty || dynamicDirty || needsInitialLessonSave;

  const showPreview = (origin: TeachingTab, mode: ReportMode = "both") => {
    setPreviewOrigin(origin);
    setPreviewMode(mode);
    onNavigate("document");
  };

  const visibilityLabel =
    course.visibility === "private" ? "나만 보기" : "학교 공유";
  const detailMeta = [
    c.year ? `${c.year.year}학년도` : null,
    course.semester ? `${course.semester}학기` : "연간",
    visibilityLabel,
    course.archived ? "보관됨" : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <div
        className={`teaching-screen ${tab === "overview" || tab === "submissions" ? "teaching-editor-hidden" : ""}`}
        data-authoring={annualTab || isAuthorTab ? "" : undefined}
        data-lesson-layout="compact"
        data-work-stage={tab}
        data-mobile-reader={readOnly || undefined}
      >
        {/* Unified Course Detail Top Bar */}
        <header className="course-detail-bar no-print">
          <div className="course-detail-left">
            {onClose && (
              <button
                type="button"
                className="course-detail-back"
                onClick={onClose}
                aria-label={backLabel ?? "교과목 선택으로 돌아가기"}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{backLabel ?? "교과목 선택"}</span>
              </button>
            )}
            <div className="course-detail-identity">
              <h1 className="course-detail-title">
                {course.grade}학년 {course.subject_name}
              </h1>
              <span className="course-detail-meta">{detailMeta}</span>
            </div>
          </div>

          <div className="course-detail-nav">
            <nav
              aria-label="수업·평가 문서 전환"
              className="ep-page-tabs course-detail-tabs"
            >
              <button
                type="button"
                aria-current={annualTab ? "page" : undefined}
                onClick={() => onNavigate("annual")}
              >
                연간 평가계획
              </button>
              <button
                type="button"
                aria-current={lessonTab ? "page" : undefined}
                onClick={() => onNavigate("lesson")}
              >
                교수학습계획
              </button>
              <button
                type="button"
                aria-current={assessmentTab ? "page" : undefined}
                onClick={() => onNavigate("assessment")}
              >
                평가계획
              </button>
            </nav>

            {isAuthorTab && course.semester === 0 && (
              <ReaderViewSegment
                label="학기 선택"
                value={String(term)}
                onChange={(v) => switchTerm(Number(v))}
                options={[
                  { value: "1", label: "1학기" },
                  { value: "2", label: "2학기" },
                ]}
              />
            )}
          </div>

          <div className="course-detail-actions">
            {!editable ? (
              <span
                className="scope-tag"
                data-archived={course.archived || undefined}
              >
                {course.archived ? "보관된 계획" : "조회 전용"}
              </span>
            ) : (
              <>
                <span
                  className="course-detail-state"
                  data-dirty={hasUnsaved ? "true" : undefined}
                >
                  {m.pending || dynamicSaving
                    ? "저장 중…"
                    : hasUnsaved
                      ? "변경됨"
                      : "저장됨"}
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={!hasUnsaved || busy || versionConflict}
                  onClick={handleUnifiedSave}
                >
                  <Save size={14} aria-hidden="true" />
                  저장
                </Button>
              </>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={openExportModal}
            >
              <Printer size={14} aria-hidden="true" />
              인쇄·출력
            </Button>

            <ReaderMoreMenu label="문서 더보기">
              {(close) => (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      close();
                      setSubmissionOpen(true);
                    }}
                  >
                    제출 및 점검 ({issues.length})
                  </Button>
                  {editable && !lessonTab && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        close();
                        setPendingImportOpen(true);
                        onNavigate("lesson");
                      }}
                    >
                      HWPX 가져오기
                    </Button>
                  )}
                  {lessonTab && (
                    <LessonMenuSlot close={close} onHost={setLessonMenuHost} />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      close();
                      setFormatModalOpen(true);
                    }}
                  >
                    양식 관리 및 기본 정보
                  </Button>
                  {managesCourse && !course.archived && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={dirty || dynamicDirty || busy}
                      onClick={() => {
                        close();
                        setEditing(true);
                      }}
                    >
                      문서 연결 및 권한 설정
                    </Button>
                  )}
                  {managesCourse &&
                    !course.archived &&
                    course.visibility === "workspace" && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={dirty || dynamicDirty || busy}
                        onClick={() => {
                          close();
                          manageEditors();
                        }}
                      >
                        공동작성 담당자
                      </Button>
                    )}
                  {managesCourse && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={dirty || dynamicDirty || busy}
                      onClick={() => {
                        close();
                        void archiveCourse();
                      }}
                    >
                      {course.archived ? "보관 해제" : "문서 보관"}
                    </Button>
                  )}
                </>
              )}
            </ReaderMoreMenu>
          </div>
        </header>

        {!readOnly &&
          !editable &&
          !course.archived &&
          course.visibility === "workspace" && (
            <p className="muted-small">
              이 문서는 조회 전용입니다. 공동작성하려면 기존 작성자에게 권한을
              요청하세요.
            </p>
          )}

        <RecoveryDraft
          key={`${c.userId}:${c.workspace.id}:${course.id}`}
          userId={c.userId}
          workspaceId={c.workspace.id}
          courseId={course.id}
          version={course.version}
          document={doc}
          dirty={dirty || dynamicDirty}
          lesson={localLesson}
          editable={editable}
          onRestore={(value, lesson) => {
            if (lesson) {
              setLessonSemester(lesson.semester);
              setRecoveryLesson(lesson);
              setDynamicDirty(true);
              setLiveTable(lesson.table);
              onNavigate("lesson");
            }
            change({
              ...value,
              lesson_status: "작성 중",
              evaluations: value.evaluations.map((e) => ({
                ...e,
                status: "작성 중",
              })),
            });
          }}
        />
        <InlineNotice mutation={m} />

        {dirty && m.notice.error && !versionConflict && !busy && (
          <Button variant="outline" size="sm" onClick={m.refresh}>
            최신 저장본 확인
          </Button>
        )}

        {versionConflict && (
          <p role="alert" className="notice notice-error">
            다른 곳에서 이 계획이 변경되었습니다. 현재 입력은 유지했습니다.
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCompareConflict(true)}
            >
              현재 입력과 서버 저장본 비교
            </Button>
          </p>
        )}

        {versionConflict && (
          <Modal
            open={compareConflict}
            onOpenChange={setCompareConflict}
            title="변경된 계획 비교"
            wide
          >
            <p>
              현재 입력은 유지됩니다. 두 버전을 확인한 후 필요한 문장을
              복사하세요.
            </p>
            <div className="mobile-recovery-diff">
              <section>
                <h3>내 입력 · 기준 v{course.version}</h3>
                <pre>{JSON.stringify(projected, null, 2)}</pre>
              </section>
              <section>
                <h3>서버 저장본 · v{serverCourse.version}</h3>
                <pre>
                  {JSON.stringify(
                    c.teaching!.plans.find((p) => p.course_id === course.id)
                      ?.document,
                    null,
                    2,
                  )}
                </pre>
              </section>
            </div>
          </Modal>
        )}

        {isAuthorTab &&
          canAuthor &&
          lessonTables &&
          !lessonReleaseError &&
          termIssues.length > 0 && (
            <Disclosure compact label={`수업 연계 확인 ${termIssues.length}건`}>
              {termIssues.map((issue, i) => (
                <p key={i} className="reference-warning">
                  {issue.message}
                </p>
              ))}
            </Disclosure>
          )}

        {/* 1. 연간 평가계획 */}
        {annualTab && (
          <AnnualAssessmentPlan
            context={c}
            course={course}
            doc={doc}
            disabled={!editable || busy || versionConflict}
            onChange={change}
            onOpenSemesterAssessment={openSemesterAssessment}
          />
        )}

        {/* 2. 교수학습계획 (kept mounted while authoring so liveTable stays linked) */}
        <div hidden={!lessonTab}>
          {lessonReleaseError ? (
            <div>
              <p role="alert">{lessonReleaseError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={retryLessonRelease}
              >
                작성표 다시 불러오기
              </Button>
            </div>
          ) : !lessonTables ? (
            <p role="status">저장된 교수학습 표를 불러오는 중…</p>
          ) : (
            <DynamicLessonAuthor
              feedbackHost={assessmentTab ? assessmentFeedback : null}
              actions={lessonActions}
              active={isAuthorTab}
              controlsHost={null}
              menuHost={lessonMenuHost}
              key={course.id + ":" + term}
              context={c}
              course={course}
              semester={term}
              document={doc}
              tables={lessonTables}
              onLiveTable={setLiveTable}
              recoveryTable={recoveryLesson?.table}
              onRecovered={setRecoveryLesson}
              flow={
                canAuthor
                  ? {
                      dirty,
                      onChange: change,
                      format: formatInput,
                      onAssessment: (id) => openAssessment(id, term),
                      onReview: () => setSubmissionOpen(true),
                    }
                  : undefined
              }
              editable={
                editable &&
                !m.pending &&
                !versionConflict &&
                !submissionPending &&
                !referencePending &&
                !restorePending
              }
              onDirtyChange={setDynamicDirty}
              onSavingChange={setDynamicSaving}
              onSaved={(version, document, tables) => {
                setDynamicDirty(false);
                setLiveTable(null);
                setDirty(false);
                setDoc(document);
                setCourse((value) => ({ ...value, version }));
                setLessonRelease({ version, tables });
              }}
            />
          )}
        </div>

        {/* 3. 학기별 평가계획 */}
        {canAuthor ? (
          <div hidden={!assessmentTab}>
            <div ref={setAssessmentFeedback} />
            <AssessmentPlan
              active={assessmentTab}
              key={term}
              context={c}
              course={course}
              semester={term}
              doc={doc}
              projected={projected}
              table={lessonTables && !lessonReleaseError ? liveTable : null}
              lessonSource={lessonSource}
              onTable={(table) => lessonActions.current?.replaceTable(table)}
              onChange={change}
              onLesson={openLesson}
              onAssessment={openAssessment}
              disabled={!editable || busy || versionConflict}
              policy={policyInput}
              format={formatInput}
              showAllFields={showAllFields}
              onRefreshPolicy={refreshPolicy}
            />
          </div>
        ) : (
          assessmentTab && (
            <AssessmentReader
              context={c}
              course={course}
              value={ev}
              units={projected.units}
              timingIssues={termIssues.map((issue) => issue.message)}
              schoolFormat={schoolFormat}
              showAllFields={showAllFields}
              policyInput={policyInput}
              onRefreshPolicy={refreshPolicy}
              selectedId={selectedAssessment}
              onSelect={setSelectedAssessment}
              calendar={linkedTeachingCalendar(c, term, course.grade)}
              onOpenLesson={openLesson}
              lessonLinkSource={lessonSource}
              onOpenLessonPlan={() => onNavigate("lesson")}
            />
          )
        )}

        {/* 4. 인쇄 미리보기 */}
        {tab === "document" && (
          <>
            <div className="teaching-document-actions no-print">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigate(previewOrigin)}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                {previewOrigin === "annual"
                  ? "연간 평가계획"
                  : previewOrigin === "assessment"
                    ? "평가계획"
                    : "교수학습계획"}
                으로 돌아가기
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canPrintMode(previewMode)}
                onClick={() => print(previewMode)}
              >
                <Printer size={14} aria-hidden="true" />
                인쇄 / PDF 저장
              </Button>
            </div>
            {headerInput.kind === "error" && (
              <p role="alert" className="notice notice-error">
                문서 기본 정보를 불러오지 못했습니다. 새로고침 후 출력하세요.
              </p>
            )}
            <TeachingPrint
              context={c}
              course={course}
              document={reportDocument}
              lessonTables={reportTables}
              headerInput={headerInput}
              formatInput={formatInput}
              policyInput={policyInput}
              dirty={dirty || dynamicDirty}
              mode={previewMode}
              preview
            />
          </>
        )}

        {/* Modal: 문서 출력 및 인쇄 */}
        <Modal
          open={exportModalOpen}
          onOpenChange={setExportModalOpen}
          title="문서 인쇄 및 출력"
          description="출력할 문서를 선택하세요. 교수학습계획과 평가계획을 함께 선택하면 「교수학습 및 평가 운영 계획」으로 통합 출력됩니다."
        >
          <div className="form-stack">
            <div className="doc-export-choices">
              <label
                className="doc-export-choice"
                data-selected={exportChoices.annual}
              >
                <input
                  type="checkbox"
                  checked={exportChoices.annual}
                  onChange={(e) =>
                    setExportChoices((prev) => ({
                      ...prev,
                      annual: e.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>연간 평가계획</strong>
                  <small>1·2학기 전체 평가과제, 반영 비율, 성취기준 총괄표</small>
                </span>
              </label>

              <label
                className="doc-export-choice"
                data-selected={exportChoices.lesson}
              >
                <input
                  type="checkbox"
                  checked={exportChoices.lesson}
                  onChange={(e) =>
                    setExportChoices((prev) => ({
                      ...prev,
                      lesson: e.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>교수학습계획</strong>
                  <small>주차별 수업·평가 통합 표 및 수업 연계 주안점</small>
                </span>
              </label>

              <label
                className="doc-export-choice"
                data-selected={exportChoices.assessment}
              >
                <input
                  type="checkbox"
                  checked={exportChoices.assessment}
                  onChange={(e) =>
                    setExportChoices((prev) => ({
                      ...prev,
                      assessment: e.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>평가계획</strong>
                  <small>
                    평가 목적·방침·성취수준·평가 총괄표·수행평가 세부계획 및 루브릭
                  </small>
                </span>
              </label>
            </div>

            {exportChoices.lesson && exportChoices.assessment && (
              <p className="muted-small">
                교수학습계획과 평가계획을 함께 선택하여 학교 제출용 「교수학습 및
                평가 운영 계획」으로 통합 출력합니다.
              </p>
            )}

            {(dirty || dynamicDirty) && (
              <p className="info-box">
                저장하지 않은 변경 사항이 있어 출력물에 미저장 초안 표시가
                포함됩니다.
              </p>
            )}

            {headerInput.kind === "error" && (
              <p role="alert" className="notice notice-error">
                문서 기본 정보를 불러오지 못했습니다. 새로고침 후 다시 시도하세요.
              </p>
            )}

            {exportNotice && <p role="status">{exportNotice}</p>}

            <div className="doc-export-actions">
              <Button
                type="button"
                variant="outline"
                disabled={!selectedExportMode || !canPrintMode(selectedExportMode)}
                onClick={() => {
                  if (!selectedExportMode) return;
                  setExportModalOpen(false);
                  showPreview(
                    tab === "document" ? previewOrigin : tab,
                    selectedExportMode,
                  );
                }}
              >
                <Eye size={14} aria-hidden="true" />
                인쇄 미리보기
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!selectedExportMode || !canPrintMode(selectedExportMode)}
                onClick={() => {
                  if (!selectedExportMode) return;
                  setExportModalOpen(false);
                  print(selectedExportMode);
                }}
              >
                <Printer size={14} aria-hidden="true" />
                인쇄 / PDF 저장
              </Button>
              <Button
                type="button"
                disabled={
                  !selectedExportMode ||
                  exportingHwpx ||
                  !canPrintMode(selectedExportMode)
                }
                onClick={() => void downloadSelectedHwpx()}
              >
                <Download size={14} aria-hidden="true" />
                {exportingHwpx ? "HWPX 만드는 중…" : "HWPX 다운로드"}
              </Button>
            </div>
          </div>
        </Modal>

        {/* Drawer: 제출 및 점검 */}
        <Drawer
          open={submissionOpen}
          onOpenChange={setSubmissionOpen}
          title="제출 및 점검"
          description="반영 비율 합계, 평가과제 만점·루브릭 총점, 필수 입력 및 연간·학기 데이터 일치를 확인하고 제출합니다."
          size="lg"
          trackFormChanges={false}
        >
          <div className="form-stack">
            {missingClassMessage && (
              <div role="alert" className="notice notice-error">
                <p>{missingClassMessage}</p>
                {editable && managesCourse && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={dirty || busy || dynamicDirty}
                    onClick={() => {
                      setSubmissionOpen(false);
                      setEditing(true);
                    }}
                  >
                    수업 설정 확인
                  </Button>
                )}
              </div>
            )}

            <TeachingSubmissionPanel
              course={course}
              document={doc}
              rows={c.teaching!.submissions}
              deadlines={c.teachingDeadlines?.deadlines}
              author={
                !readOnly &&
                (course.owner_id === c.userId || assigned) &&
                !course.archived
              }
              blocked={
                busy ||
                versionConflict ||
                !lessonTables ||
                !!lessonReleaseError
              }
              dirty={dirty || dynamicDirty}
              errors={issues.filter((i) => i.level === "오류").length}
              checks={issues.filter((i) => i.level !== "오류").length}
              onBusyChange={setSubmissionPending}
            />

            <TeachingReview
              course={course}
              issues={issues}
              editable={managesCourse && !course.archived && !busy}
              dirty={dirty}
              onRestored={saved}
              onBusyChange={setRestorePending}
              onPrint={(mode) => {
                setSubmissionOpen(false);
                print(mode);
              }}
              formatInput={formatInput}
              onRefreshFormat={refreshSchoolFormat}
              policyInput={policyInput}
              onRefreshPolicy={refreshPolicy}
              onPreview={() => {
                setSubmissionOpen(false);
                showPreview(tab === "document" ? previewOrigin : tab, "both");
              }}
              onLocate={(issue) => {
                setSubmissionOpen(false);
                if (issue.assessment_id)
                  openAssessment(
                    issue.assessment_id,
                    issue.semester ?? lessonSemester,
                  );
                else if (issue.unit_id) openLesson(issue.unit_id);
              }}
            />

            <Disclosure compact className="teaching-legacy-status" label="계획 상태 및 기준 문서">
              <div className="form-stack">
                <label className="plan-status-control">
                  교수학습계획 상태
                  <select
                    aria-label="교수학습계획 상태"
                    value={doc.lesson_status}
                    disabled={!editable || busy}
                    onChange={(e) =>
                      change({
                        ...doc,
                        lesson_status: e.target
                          .value as TeachingDocument["lesson_status"],
                      })
                    }
                  >
                    {planStatuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                {doc.evaluations.map((item) => (
                  <label className="plan-status-control" key={item.semester}>
                    {item.semester}학기 평가계획 상태
                    <select
                      aria-label={
                        doc.evaluations.length === 1
                          ? "평가계획 상태"
                          : `${item.semester}학기 평가계획 상태`
                      }
                      value={item.status}
                      disabled={!editable || busy}
                      onChange={(e) =>
                        change({
                          ...doc,
                          evaluations: doc.evaluations.map((v) =>
                            v.semester === item.semester
                              ? {
                                  ...v,
                                  status: e.target.value as typeof v.status,
                                }
                              : v,
                          ),
                        })
                      }
                    >
                      {planStatuses.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <ReferencePanel
                  context={c}
                  course={course}
                  editable={managesCourse && !course.archived && !busy}
                  dirty={dirty}
                  onSaved={saved}
                  onBusyChange={setReferencePending}
                />
              </div>
            </Disclosure>

            <Disclosure compact label="성취기준 추적 및 수업·평가 연계">
              <div className="form-stack">
                <CourseStandardTrace
                  doc={projected}
                  standards={c.teaching!.standards}
                  weeks={calendar.weeks}
                  terms={c.semesters}
                  onOpenLesson={(id) => {
                    setSubmissionOpen(false);
                    openLesson(id);
                  }}
                  onOpenAssessment={(id, sem) => {
                    setSubmissionOpen(false);
                    openAssessment(id, sem);
                  }}
                />
                <TeachingConnections
                  doc={projected}
                  standards={c.teaching!.standards}
                  onOpenLesson={(id) => {
                    setSubmissionOpen(false);
                    openLesson(id);
                  }}
                  onOpenAssessment={(id, sem) => {
                    setSubmissionOpen(false);
                    openAssessment(id, sem);
                  }}
                />
              </div>
            </Disclosure>
          </div>
        </Drawer>

        {/* Drawer: 양식 관리 및 문서 기본 정보 */}
        <Drawer
          open={formatModalOpen}
          onOpenChange={(open) => {
            setFormatModalOpen(open);
            if (!open) setHeaderEditing(false);
          }}
          title="양식 관리 및 문서 기본 정보"
          description="학교 공통 양식, 문서 상단 기본 정보(편성 시수·지도교사 등), 항목 구성과 출력 서식을 관리합니다."
          size="lg"
          trackFormChanges={false}
        >
          <div className="form-stack">
            <div className="teaching-school-format-strip no-print">
              <span>
                {schoolFormatState.kind === "loading"
                  ? "학교 공통 양식을 불러오는 중…"
                  : schoolFormatState.kind === "error"
                    ? "학교 공통 양식 조회 실패 · 모든 작성 항목을 표시합니다."
                    : schoolFormat
                      ? `학교 공통 양식 · ${schoolFormat.name} (v${schoolFormatState.version})`
                      : "공통 양식 미설정"}
              </span>
              {schoolFormat && (
                <label>
                  <input
                    type="checkbox"
                    checked={showAllFields}
                    onChange={(e) => setShowAllFields(e.target.checked)}
                  />{" "}
                  모든 작성 항목 표시
                </label>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={schoolFormatState.kind === "loading"}
                onClick={refreshSchoolFormat}
              >
                양식 다시 불러오기
              </Button>
            </div>

            <TeachingDocumentHeader
              key={course.id + ":" + course.version}
              context={c}
              course={course}
              editable={managesCourse && !course.archived}
              blocked={
                dirty ||
                dynamicDirty ||
                baseBusy ||
                serverCourse.version > course.version
              }
              pending={m.pending}
              onEditing={setHeaderEditing}
              onSave={saveHeader}
              onManageEditors={
                managesCourse &&
                !course.archived &&
                course.visibility === "workspace"
                  ? (ids) => {
                      setFormatModalOpen(false);
                      setHeaderEditing(false);
                      manageEditors(ids);
                    }
                  : undefined
              }
            />

            <ReportFormatEditor
              context={c}
              course={course}
              document={doc}
              printDocument={reportDocument}
              lessonTables={reportTables}
              headerInput={headerInput}
              formatInput={formatInput}
              onRefreshFormat={refreshSchoolFormat}
              policyInput={policyInput}
              dirty={dirty || dynamicDirty}
              editable={editable && !busy}
              onChange={(report) =>
                change({
                  ...doc,
                  report,
                  lesson_status:
                    doc.lesson_status === "확정" ? "작성 중" : doc.lesson_status,
                  evaluations: doc.evaluations.map((e) => ({
                    ...e,
                    status: e.status === "확정" ? "작성 중" : e.status,
                  })),
                })
              }
            />
          </div>
        </Drawer>

        {/* Drawer: 문서 연결 및 권한 설정 */}
        <Drawer
          open={!readOnly && editing}
          onOpenChange={setEditing}
          title="문서 연결 및 권한 설정"
          size="md"
        >
          <CourseForm
            context={c}
            course={course}
            onDone={() => {
              setEditing(false);
              saved();
            }}
          />
        </Drawer>

        {/* Drawer: 공동작성 담당자 */}
        <Drawer
          open={!readOnly && collaborating}
          onOpenChange={setCollaborating}
          title="공동작성 담당자"
          size="sm"
        >
          <CourseEditors
            context={c}
            course={course}
            initialIds={editorPreset}
            key={course.id + ":" + course.version + ":" + editorPreset.join(",")}
            onDone={() => {
              setCollaborating(false);
              setEditorPreset([]);
            }}
          />
        </Drawer>
      </div>

      {tab !== "submissions" && (
        <TeachingPrint
          context={c}
          course={course}
          document={reportDocument}
          lessonTables={reportTables}
          headerInput={headerInput}
          formatInput={formatInput}
          policyInput={policyInput}
          dirty={dirty || dynamicDirty}
          mode={printMode}
        />
      )}
    </>
  );
}

// The editor renders its own actions through a portal. Share the menu's close
// callback with that portal without tying the editor to the trigger's markup.
function LessonMenuSlot({
  close,
  onHost,
}: {
  close: () => void;
  onHost: (host: LessonMenuHost | null) => void;
}) {
  const bind = useCallback(
    (element: HTMLDivElement | null) => {
      onHost(element ? { element, close } : null);
    },
    [close, onHost],
  );
  return <div ref={bind} className="ep-page-more-actions" />;
}

function CourseEditors({
  context,
  course,
  onDone,
  initialIds = [],
}: {
  context: Context;
  course: Row<"teaching_courses">;
  onDone: () => void;
  initialIds?: string[];
}) {
  const mutation = useMutation();
  const assigned = new Set(
    context.teaching!.editors
      .filter((editor) => editor.course_id === course.id)
      .map((editor) => editor.user_id),
  );
  const [selected, setSelected] = useState<string[]>(() => [
    ...new Set([
      ...assigned,
      ...initialIds.filter(
        (id) =>
          id !== course.owner_id &&
          context.members.some((m) => m.user_id === id),
      ),
    ]),
  ]);
  const candidates = context.members.filter(
    (item) => item.user_id !== course.owner_id,
  );
  const suggestions = sharedPlanEditorSuggestions(context, course);
  const eligible = new Set(candidates.map((m) => m.user_id));
  const suggested = new Set(suggestions.map((s) => s.userId));
  const pendingSuggestions = suggestions.filter(
    (s) => !selected.includes(s.userId),
  );
  const classNames = (ids: string[]) =>
    context.classes
      .filter((cl) => ids.includes(cl.id))
      .map((cl) => cl.class_number + "반")
      .join(", ");
  const retained = selected.filter((id) => !eligible.has(id));
  const valid = selected.length <= 50 && !retained.length;
  const changed =
    selected.length !== assigned.size ||
    selected.some((id) => !assigned.has(id));
  return (
    <form
      className="form-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!valid || !changed || mutation.pending) return;
        if (
          !(await confirmDialog(
            "공동작성 담당자를 변경할까요? 선택한 구성원은 이 계획 전체를 작성할 수 있습니다.",
          ))
        )
          return;
        mutation.execute(
          () => setTeachingPlanEditors(course.id, course.version, selected),
          onDone,
        );
      }}
    >
      <p>
        <strong>
          {course.grade}학년 {course.subject_name} · {period(course.semester)}
        </strong>{" "}
        ·{" "}
        {classNames(
          context.teaching!.classes
            .filter((l) => l.course_id === course.id)
            .map((l) => l.class_id),
        ) || "학급 미연결"}
      </p>
      <p>
        공동작성자는 연결된 모든 학급의 교수학습·평가계획을 함께 수정하고 제출할
        수 있습니다.
        {course.semester === 0
          ? " 연간 계획은 1·2학기 모두에 대한 권한을 부여합니다."
          : ""}{" "}
        대표 담당 교사와 계획 소유자의 기존 권한은 유지됩니다.
      </p>
      {suggestions.length > 0 && (
        <div className="info-box">
          <strong>확정 시간표 기반 추천</strong>
          <p className="muted-small">
            해당 계획에 담당 학급이 모두 연결된 계정만 추천합니다. 기존 선택은
            유지됩니다.
          </p>
          {suggestions.map((s) => (
            <p key={s.userId}>
              {s.teacherName} · {classNames(s.classIds)}
              {selected.includes(s.userId) ? " · 선택됨" : ""}
            </p>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={
              mutation.pending ||
              !pendingSuggestions.length ||
              new Set([
                ...selected,
                ...pendingSuggestions.map((s) => s.userId),
              ]).size > 50
            }
            onClick={() =>
              setSelected((prev) => [
                ...new Set([
                  ...prev,
                  ...pendingSuggestions.map((s) => s.userId),
                ]),
              ])
            }
          >
            추천 담당자 추가
          </Button>
        </div>
      )}
      {!suggestions.length && (
        <p className="muted-small">
          자동 추천할 담당자가 없습니다. 시간표·학급·교원 계정 연결을 확인하거나
          아래에서 직접 지정하세요.
        </p>
      )}
      {retained.length > 0 && (
        <p role="alert" className="notice notice-error">
          현재 구성원 목록에 없는 기존 공동작성자가 있습니다. 구성원 정보를
          확인한 뒤 변경하세요.
        </p>
      )}
      {selected.length > 50 && (
        <p role="alert" className="notice notice-error">
          공동작성 담당자는 최대 50명입니다.
        </p>
      )}
      <p className="muted-small">선택 {selected.length}명</p>
      {candidates.length ? (
        <fieldset className="course-classes" disabled={mutation.pending}>
          <legend>공동작성할 학교 구성원</legend>
          {candidates.map((member) => (
            <label key={member.user_id}>
              <input
                type="checkbox"
                name="editors"
                value={member.user_id}
                checked={selected.includes(member.user_id)}
                onChange={(event) =>
                  setSelected((prev) =>
                    event.target.checked
                      ? [...new Set([...prev, member.user_id])]
                      : prev.filter((id) => id !== member.user_id),
                  )
                }
              />
              {member.display_name}
              {suggested.has(member.user_id) ? " · 시간표 추천" : ""}
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="muted">현재 지정할 수 있는 학교 구성원이 없습니다.</p>
      )}
      <InlineNotice mutation={mutation} />
      <Button type="submit" disabled={mutation.pending || !valid || !changed}>
        {mutation.pending ? "저장 중…" : "담당자 저장"}
      </Button>
    </form>
  );
}
