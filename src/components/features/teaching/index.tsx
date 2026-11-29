"use client";
import { Disclosure } from "@/components/ui/disclosure";
import "./teaching-display.css";
import { RecoveryDraft } from "./recovery-draft";
import { canPlan } from "@/lib/planning-completion";
import {
  curriculumTeachingTargets,
  myTeachingTargets,
  teacherPlanTargets,
  sharedPlanEditorSuggestions,
  sharedPlanSetupTarget,
  type TeachingTarget,
} from "@/lib/teaching-targets";
import {
  assessmentChoices,
  reconcileAssessmentLinks,
  reviewAuthoring,
} from "@/lib/teaching-authoring";
import { TeachingConnections } from "./teaching-connections";
import { CourseStandardTrace } from "./course-standard-trace";
import { ReportFormatEditor } from "./report-format-editor";
import { useState, useEffect, useRef, useEffectEvent, useMemo } from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import {
  BookOpen,
  Check,
  Plus,
  Save,
  Settings2,
  Archive,
  LockKeyhole,
  Users,
  ClipboardList,
  FileText,
  Inbox,
} from "lucide-react";
import { ManagementTabs } from "@/components/ui/management-tabs";
import { Button } from "@/components/ui/button";
import {
  Empty,
  InlineNotice,
  Modal,
  SaveStatus,
  useMutation,
} from "@/components/common";
import {
  saveTeachingPlan,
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
import { CourseForm } from "./course-form";
import { TeacherAssignmentTargets } from "./teacher-assignment-targets";
import { WeeklyPlanGrid } from "./weekly-plan-grid";
import { linkedTeachingCalendar } from "@/lib/teaching-calendar-context";
import { teachingAvailability } from "@/lib/teaching-availability";
import { TimetableReference } from "./timetable-reference";
import { formatProjectedUnits } from "@/lib/teaching-calendar-grid";
import { calendarAdjustmentRows } from "@/lib/teaching-calendar-adjustment";
import { AssessmentEditor } from "./assessment-editor";
import { ReferencePanel } from "./reference-panel";
import { TeachingReview } from "./review";
import { TeachingSubmissionPanel } from "./submission-panel";
import { TeachingPrint } from "./teaching-print";
import { useReportSchoolPolicy } from "./use-report-school-policy";
import { useSchoolTeachingFormat } from "./use-school-teaching-format";
import type { ReportFormatInput } from "@/lib/teaching-report";
import { SchoolTeachingReview } from "./school-review";
import { SubmissionManagement } from "./submission-management";
import { SchoolAssessmentRulesPanel } from "./school-assessment-rules-panel";
import { SchoolAssessmentPolicyPanel } from "./school-assessment-policy-panel";
import { SchoolTeachingFormatPanel } from "./school-teaching-format-panel";
import { SchoolCrossCurricularPanel } from "./school-cross-curricular-panel";
type Tab = "overview" | "lesson" | "assessment" | "review" | "document" | "submissions" | "rules" | "policy" | "format" | "cross";
const tabs: [Tab, string][] = [
  ["overview", "수업 현황"],
  ["lesson", "교수학습계획"],
  ["assessment", "평가계획"],
  ["review", "제출·출력"],
];
const period = (s: number) => (s ? `${s}학기` : "연간");
const managementSteps = [
  {id:"overview",label:"학교 계획 현황",icon:ClipboardList},
  {id:"rules",label:"평가 운영 기준",icon:Settings2},
  {id:"policy",label:"공통 평가 방침",icon:FileText},
  {id:"format",label:"공통 작성·출력 양식",icon:Settings2},
  {id:"cross",label:"범교과 주제학습",icon:Settings2},
  {id:"submissions",label:"제출 관리",icon:Inbox},
] as const;
function TeachingManagementNav({value,onChange,disabled}:{value:Tab;onChange:(id:Tab)=>void;disabled:boolean}){
  const active=managementSteps.some(step=>step.id===value);
  return <div className="teaching-management-navigation no-print">
    <div className="teaching-management-desktop"><ManagementTabs<Tab> label="수업·평가 관리 단계" items={managementSteps} value={value} onChange={onChange} disabled={disabled}/></div>
    <label className="teaching-management-mobile">
      <span className="sr-only">수업·평가 관리 단계</span>
      <select aria-label="수업·평가 관리 단계" value={active?value:"editing"} disabled={disabled} onChange={e=>{const next=managementSteps.find(step=>step.id===e.target.value);if(next)onChange(next.id);}}>
        {!active&&<option value="editing" disabled>수업 계획 편집</option>}
        {managementSteps.map(step=><option key={step.id} value={step.id}>{step.label}</option>)}
      </select>
    </label>
  </div>;
}

export function TeachingModule({
  context: c,
  onDirtyChange,
  initialSubmissionCourse,
  initialManage = false,
}: {
  context: Context;
  initialSubmissionCourse?: string;
  initialManage?: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [rulesSaving, setRulesSaving] = useState(false);
  const [sharedEditorId,setSharedEditorId]=useState<string|null>(null);
  const [initialTarget, setInitialTarget] = useState<
    TeachingTarget | undefined
  >();
  const focusCourse = c.teaching?.courses.find(p=>p.id===initialSubmissionCourse&&!p.archived);
  const router = useRouter(),
    [tab, setTab] = useState<Tab>(initialManage ? "submissions" : focusCourse ? "review" : "overview"),
    [selected, setSelected] = useState<string | null>(focusCourse?.id??null),
    [dirty, setDirty] = useState(false),
    [creating, setCreating] = useState(false);
  const [filters, setFilters] = useState(() => {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
    const term = c.semesters.find((item) => item.start_date <= today && today <= item.end_date);
    return {
    semester: focusCourse ? (focusCourse.semester ? String(focusCourse.semester) : "") : term ? String(term.number) : "",
    grade: "",
    subject: "",
    classId: "",
    ownership: initialManage ? "all" : "mine",
    archived: false,
    };
  });
  const changed = (value: boolean) => {
    setDirty(value);
    onDirtyChange(value);
  };
  const canLeave = () =>
    !dirty ||
    window.confirm(
      "저장하지 않은 계획이 있습니다. 변경 내용을 버리고 이동할까요?",
    );
  if (!c.year || !c.teaching)
    return (
      <>
      <div className="page-heading teaching-page-heading"><h1>{initialManage ? "수업·평가 관리" : "수업·평가"}</h1></div>
      <Empty
        title="학년도를 먼저 설정해 주세요"
        description="작업공간 설정에서 학년도를 개설하면 수업·평가 계획을 작성할 수 있습니다."
      />
      </>
    );
  const data = c.teaching;
  const canReview = initialManage && (c.role === "admin" || canPlan(c, "assessment"));
  const visibleTab = (tab === "submissions" || tab === "rules" || tab === "policy" || tab === "format" || tab === "cross") && !canReview ? "overview" : tab;
  const visibleTabs: [Tab,string][] = canReview ? [["overview","학교 계획 현황"], ["submissions","제출 관리"], ...(visibleTab === "overview" || visibleTab === "submissions" ? [] : tabs.filter(([id]) => id !== "overview"))] : tabs;
  const matches = (p: Row<"teaching_courses">, f: typeof filters) =>
    p.archived === f.archived &&
    (!f.semester || p.semester === 0 || String(p.semester) === f.semester) &&
    (!f.grade || String(p.grade) === f.grade) &&
    (!f.subject || p.subject_name === f.subject) &&
    (!f.classId ||
      data.classes.some(
        (l) => l.course_id === p.id && l.class_id === f.classId,
      )) &&
    (f.ownership === "all" ||
      p.owner_id === c.userId ||
      (p.visibility === "workspace" && !!c.operations?.directory.some(t => t.active && t.id === p.teacher_id && t.user_id === c.userId)) ||
      data.editors.some(
        (editor) => editor.course_id === p.id && editor.user_id === c.userId,
      ));
  const courses = data.courses.filter((p) => matches(p, filters)),
    course = data.courses.find((p) => p.id === (selected ?? courses[0]?.id));
  const select = (id: string, nextTab: Tab = "lesson") => {
    if (id !== course?.id && !canLeave()) return;
    if (id !== course?.id) changed(false);
    setSelected(id);
    setTab(nextTab);
  };
  const filter = (next: Partial<typeof filters>) => {
    const f = { ...filters, ...next },
      available = data.courses.filter((p) => matches(p, f)),
      id = available.some((p) => p.id === course?.id)
        ? course!.id
        : (available[0]?.id ?? null);
    if (id !== course?.id && !canLeave()) return;
    if (id !== course?.id) changed(false);
    setFilters(f);
    setSelected(id);
    // Filtering the overview should not open an editor automatically.
    if (id && tab !== "overview" && tab !== "submissions") setTab("lesson");
  };
  const changeManagementTab = (id: Tab) => {
    if (id === visibleTab || rulesSaving) return;
    if (id === "rules" || id === "policy" || id === "format" || id === "cross" || visibleTab === "rules" || visibleTab === "policy" || visibleTab === "format" || visibleTab === "cross") {
      if (!canLeave()) return;
      changed(false);
    }
    if (!selected && courses[0]) setSelected(courses[0].id);
    setTab(id);
  };
  if ((visibleTab === "rules" || visibleTab === "policy" || visibleTab === "format" || visibleTab === "cross") && canReview) return (
    <div className="teaching-module">
      <div className="teaching-screen">
        <h1 className="ep-screen-reader-title">수업·평가 관리</h1>
        <TeachingManagementNav value={visibleTab} onChange={changeManagementTab} disabled={rulesSaving} />
        {visibleTab !== "rules" && <div className="teaching-query-summary">
          <label>학년도 <select aria-label={visibleTab === "format" ? "공통 양식 학년도" : visibleTab === "policy" ? "공통 평가 방침 학년도" : "범교과 주제학습 학년도"} disabled={rulesSaving} value={c.year.year} onChange={event=>{
            if (!canLeave()) return;
            changed(false);
            router.push(`/app/${c.workspace.id}/teaching?year=${event.target.value}&view=manage`);
          }}>{c.years.map(y=><option key={y.id} value={y.year}>{y.year}학년도</option>)}</select></label>
        </div>}
        {visibleTab === "cross" ? <SchoolCrossCurricularPanel key={c.workspace.id+":"+c.year.id} context={c} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving} onOpenCourse={id=>{if(rulesSaving||!canLeave())return;changed(false);setFilters(old=>({...old,semester:"",grade:"",subject:"",classId:"",ownership:"all",archived:false}));setSelected(id);setTab("lesson");}} onRefresh={()=>router.refresh()}/> : visibleTab === "format" ? <SchoolTeachingFormatPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving}/> : visibleTab === "policy" ? <SchoolAssessmentPolicyPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving}/> : <SchoolAssessmentRulesPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving} yearControl={<select aria-label="평가 운영 기준 학년도" disabled={rulesSaving} value={c.year.year} onChange={event=>{
            if (!canLeave()) return;
            changed(false);
            router.push(`/app/${c.workspace.id}/teaching?year=${event.target.value}&view=manage`);
          }}>{c.years.map(y=><option key={y.id} value={y.year}>{y.year}학년도</option>)}</select>}/>}
      </div>
    </div>
  );
  const assignmentTargets=visibleTab==="overview"?curriculumTeachingTargets(c):[];
  const scopedTargets=assignmentTargets.filter(t=>(!filters.semester||String(t.semester)===filters.semester)&&(!filters.grade||String(t.grade)===filters.grade)&&(!filters.subject||t.subjectName===filters.subject));
  const personalTargets=canReview?[]:myTeachingTargets(c,scopedTargets).filter(t=>!filters.classId||t.classIds.includes(filters.classId));
  const staffTargets=canReview?(c.operations?.directory??[]).filter(t=>t.active).flatMap(t=>teacherPlanTargets(c,scopedTargets,t.id)).filter(t=>!filters.classId||t.classIds.includes(filters.classId)):[];
  const classNames = (id: string) =>
    c.classes
      .filter((cl) =>
        data.classes.some((l) => l.course_id === id && l.class_id === cl.id),
      )
      .map((cl) => `${cl.grade}학년 ${cl.class_number}반`)
      .join(", ") || "학급 미연결";
  return (
    <div className="teaching-module">
      <div className="teaching-screen">
        <h1 className="ep-screen-reader-title">{initialManage ? "수업·평가 관리" : "수업·평가"}</h1>
        {canReview && <TeachingManagementNav value={visibleTab} onChange={changeManagementTab} disabled={rulesSaving} />}
        <Disclosure className={canReview?"teaching-query teaching-query-management":"teaching-query"} compact label={
          <span className="teaching-query-summary">
            <span>{c.year.year}학년도 · {filters.semester ? period(Number(filters.semester)) : "전체 학기"} · {filters.ownership === "mine" ? "내 담당 수업" : "학교 공유 포함"}{filters.archived?" · 보관된 수업":""}</span>
            <span className="teaching-query-action"><Settings2 size={16} /> 조회 설정</span>
          </span>
        }>
        <section className="teaching-filters" aria-label="수업 선택 조건">
          <label>
            학년도
            <select
              aria-label="수업 학년도"
              value={c.year.year}
              onChange={(e) => {
                if (canLeave()) {
                  changed(false);
                  router.push(
                    `/app/${c.workspace.id}/teaching?year=${e.target.value}${initialManage ? "&view=manage" : ""}`,
                  );
                }
              }}
            >
              {c.years.map((y) => (
                <option key={y.id} value={y.year}>
                  {y.year}학년도
                </option>
              ))}
            </select>
          </label>
          <label>
            학기
            <select
              aria-label="수업 학기 필터"
              value={filters.semester}
              onChange={(e) => filter({ semester: e.target.value })}
            >
              <option value="">전체</option>
              <option value="1">1학기</option>
              <option value="2">2학기</option>
              <option value="0">연간</option>
            </select>
          </label>
          <label>
            학년
            <select
              aria-label="수업 학년 필터"
              value={filters.grade}
              onChange={(e) => filter({ grade: e.target.value, classId: "" })}
            >
              <option value="">전체</option>
              {c.grades.map((g) => (
                <option key={g} value={g}>
                  {g}학년
                </option>
              ))}
            </select>
          </label>
          <label>
            과목
            <select
              aria-label="수업 과목 필터"
              value={filters.subject}
              onChange={(e) => filter({ subject: e.target.value })}
            >
              <option value="">전체</option>
              {[...new Set(data.courses.map((p) => p.subject_name))]
                .sort()
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          </label>
          <label>
            학급
            <select
              aria-label="수업 학급 필터"
              value={filters.classId}
              onChange={(e) => filter({ classId: e.target.value })}
            >
              <option value="">공통 계획 전체</option>
              {c.classes
                .filter(
                  (cl) => !filters.grade || cl.grade === Number(filters.grade),
                )
                .map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.grade}학년 {cl.class_number}반
                  </option>
                ))}
            </select>
          </label>
          <label>
            열람 범위
            <select
              aria-label="수업 열람 범위"
              value={filters.ownership}
              onChange={(e) => filter({ ownership: e.target.value })}
            >
              <option value="mine">내 담당 수업</option>
              <option value="all">학교 공유 포함</option>
            </select>
          </label>
          {canReview&&<label>보관 여부<select aria-label="수업 보관 여부" value={filters.archived?"archived":"active"} onChange={e=>filter({archived:e.target.value==="archived"})}><option value="active">현재 수업</option><option value="archived">보관된 수업</option></select></label>}
        </section>
        </Disclosure>
        {(!canReview || visibleTabs.length > 2) && (
        <nav
          className="teaching-tabs"
          data-submissions={canReview ? "true" : undefined}
          data-management-summary={canReview && visibleTabs.length === 2 ? "true" : undefined}
          data-arrow-axis="horizontal"
          aria-label="수업·평가 보기"
        >
          {(canReview ? visibleTabs.filter(([id]) => id !== "overview" && id !== "submissions") : visibleTabs).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={visibleTab === id || (id === "review" && visibleTab === "document")}
              onClick={() => {
                if (!selected && courses[0]) setSelected(courses[0].id);
                setTab(id);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        )}

        {visibleTab === "submissions" ? (
          <SubmissionManagement context={c} initialSemester={filters.semester} />
        ) : visibleTab === "overview" ? (
          <section className={canReview?"teaching-overview teaching-school-overview":"teaching-overview"}>
            {canReview && (
              <div className="teaching-overview-management">
                <Disclosure compact className="teaching-assignment-group" label={<span className="teaching-assignment-group-label"><span>작성 대상 및 배정 관리</span><small>교사별 {staffTargets.length}건</small></span>}>
        <Disclosure compact className="panel" label="교육과정에서 계산한 작성 대상">
          <p>
            현재 운영 학년도의 입학년도별 편성에서 실제 시수가 있는 학년·과목만
            표시합니다. 기존 계획은 보존하고 새 계획의 학사 주차·행사는 공통
            자료에서 표시합니다.
          </p>
          <div className="operations-scroll">
            <table className="operations-table">
              <thead>
                <tr>
                  <th>학년·학기</th>
                  <th>과목</th>
                  <th>편성 기준</th>
                  <th>시간표 담당</th>
                  <th>작성 상태</th>
                </tr>
              </thead>
              <tbody>
                {assignmentTargets.map((target) => (
                  <tr
                    key={`${target.grade}:${target.semester}:${target.subjectId}`}
                  >
                    <td>
                      {target.grade}학년 {target.semester}학기
                    </td>
                    <td>{target.subjectName}</td>
                    <td>
                      {target.hours}
                      {target.unit === "credits" ? "학점" : "시간"}<small className="muted-small" style={{display:"block"}}>{target.curriculumSource==="published"?"공개 편성":"현재 편성 원본"}{target.curriculumVersion!==undefined?" v"+target.curriculumVersion:""}</small>
                    </td>
                    <td>{target.teacherName || "담당 확인 필요"}<small className="muted-small" style={{display:"block"}}>{target.assignmentNote}</small></td>
                    <td>
                      {target.exists ? (
                        "기존 계획 있음"
                      ) : canReview ? (
                        <Button
                          variant="outline"
                          onClick={() => {
                            if (canLeave()) {
                              setInitialTarget(target);
                              setCreating(true);
                            }
                          }}
                        >
                          이 과목 계획 시작
                        </Button>
                      ) : (
                        "미작성"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
              <TeacherAssignmentTargets context={c} rows={staffTargets} management onOpen={id=>select(id,"lesson")} onSetup={target=>{if(canLeave()){setInitialTarget(target);setCreating(true);}}}/>
              <Disclosure compact className="panel" label="복수 담당 교사 공통 계획 설정">
                <p className="muted-small">같은 학년·학기의 같은 과목을 여러 교사가 담당하는 경우, 하나의 학교 공유 계획을 사용하고 공동작성자를 지정할 수 있습니다. 기존 계획을 자동 합치거나 권한을 자동 부여하지 않습니다.</p>
                {scopedTargets.filter(t=>new Set(t.assignmentPairs.map(p=>p.teacherId)).size>1).map(t=>{
                  const candidates=data.courses.filter(p=>!p.archived&&p.grade===t.grade&&p.subject_id===t.subjectId&&(p.semester===0||p.semester===t.semester));
                  const setup=sharedPlanSetupTarget(t);
                  return <div className="teaching-assignment-row" key={t.grade+":"+t.semester+":"+t.subjectId}><div><strong>{t.grade}학년 {t.subjectName} · {t.semester}학기</strong><p>{t.teacherName} · {t.assignmentNote}</p>{candidates.length>1&&<small>기존 계획이 여러 개 있습니다. 공통 계획으로 사용할 대상을 직접 확인하세요.</small>}</div><div className="teaching-assignment-actions">
                    {candidates.filter(p=>p.visibility==="workspace").map(p=><Button key={p.id} variant="outline" size="sm" onClick={()=>{if(canLeave()){setSharedEditorId(p.id);}}}>{p.teacher_name} · {period(p.semester)} · 공동작성 설정</Button>)}
                    {setup&&<Button variant="outline" size="sm" onClick={()=>{if(canLeave()){setInitialTarget(setup);setCreating(true);}}}>공통 계획 설정</Button>}
                    {!setup&&!candidates.some(p=>p.visibility==="workspace")&&<span className="muted-small">배정 또는 공유 범위 확인 필요</span>}
                  </div></div>;
                })}
                {!scopedTargets.some(t=>new Set(t.assignmentPairs.map(p=>p.teacherId)).size>1)&&<p className="muted-small">조회 조건에 해당하는 복수 담당 과목이 없습니다.</p>}
              </Disclosure>
                </Disclosure>
              <SchoolTeachingReview context={c} openPlan={(id) => select(id, "review")} />
              </div>
            )}
            {!canReview&&!filters.archived&&<TeacherAssignmentTargets context={c} rows={personalTargets} onOpen={id=>select(id,"lesson")}/>}
            <div className="section-title teaching-overview-heading">
              <div>
                <h2>
                  {canReview ? "학교 수업 계획" : "담당 수업"} <span>{courses.length}</span>
                </h2>
                <p>여러 학급에 하나의 공통 계획을 연결할 수 있습니다.</p>
              </div>
              <div className="teaching-overview-actions">
          {canReview && (
            <Button
              onClick={() => {
                if (canLeave()) {
                  changed(false);
                  setSelected(null);
                  setTab("overview");
                  setInitialTarget(undefined);
                  setCreating(true);
                }
              }}
            >
              <Plus /> 새 수업 설정
            </Button>
          )}
              {!canReview&&<label className="archive-toggle">
                <input
                  type="checkbox"
                  checked={filters.archived}
                  onChange={(e) => filter({ archived: e.target.checked })}
                />{" "}
                보관된 수업
              </label>}
              </div>
            </div>
            {!courses.length ? (
              <div className="panel teaching-empty">
                <BookOpen size={32} />
                <h3>
                  {data.courses.length
                    ? "선택 조건에 맞는 수업이 없습니다"
                    : "첫 수업을 설정하세요"}
                </h3>
                <p>{canReview?"편성 과목을 불러오거나 직접 등록할 수 있습니다.":"위 담당 과목을 확인하세요. 아직 연결된 계획이 없다면 평가 담당자에게 수업 설정을 요청할 수 있습니다."}</p>
                {canReview && (
                  <Button onClick={() => setCreating(true)}>
                    첫 수업 만들기
                  </Button>
                )}
              </div>
            ) : (
              <div className="course-cards">
                {courses.map((p) => {
                  const doc = teachingDocumentSchema.parse(
                    data.plans.find((d) => d.course_id === p.id)!.document,
                  );
                  return (
                    <article className="panel course-card" key={p.id}>
                      <div className="course-card-meta">
                        <span>
                          {p.grade}학년 · {period(p.semester)}
                        </span>
                        <span>
                          {p.visibility === "private" ? (
                            <LockKeyhole size={13} />
                          ) : (
                            <Users size={13} />
                          )}{" "}
                          {p.visibility === "private"
                            ? "나만 보기"
                            : "학교 공유"}
                        </span>
                      </div>
                      <h3>{p.subject_name}</h3>
                      <p className="course-teacher">
                        {p.teacher_name} ·{" "}
                        {p.owner_id === c.userId
                          ? "내 계획"
                          : data.editors.some(
                                (editor) =>
                                  editor.course_id === p.id &&
                                  editor.user_id === c.userId,
                              )
                            ? "공동작성"
                            : "공유 계획"}
                      </p>
                      <p className="course-class-list">{classNames(p.id)}</p>
                      <div className="course-hours">
                        <b>
                          {doc.units.length}
                          <small>등록된 수업계획</small>
                        </b>
                        <span>
                          기준 {p.expected_hours ?? "미설정"}
                          {p.expected_hours !== null ? "차시" : ""}
                        </span>
                      </div>
                      <dl>
                        <div>
                          <dt>교수학습계획</dt>
                          <dd>
                            <span className="course-plan-state" data-status={doc.lesson_status}>{doc.lesson_status}</span><small>{doc.units.length ? `${doc.units.length}개 수업` : "등록된 수업 없음"}</small>
                          </dd>
                        </div>
                        {doc.evaluations.map((ev) => (
                          <div key={ev.semester}>
                            <dt>{ev.semester}학기 평가</dt>
                            <dd>
                              <span className="course-plan-state" data-status={ev.status}>{ev.status}</span><small>{ev.items.length ? `${ev.items.length}항목` : "등록된 평가 없음"}</small>
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <Button variant="outline" onClick={() => select(p.id)}>
                        계획 열기
                      </Button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <div className="course-picker">
            <label>
              <span className="sr-only">{filters.ownership === "mine" ? "내 담당 수업" : "조회할 수업"}</span>
              <select
                aria-label="편집할 수업"
                value={course?.id ?? ""}
                onChange={(e) => select(e.target.value, tab)}
              >
                <option value="" disabled>
                  수업 선택
                </option>
                {courses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.grade}학년 {p.subject_name} · {period(p.semester)}{matches(p, { ...filters, ownership: "mine" }) ? "" : ` · ${p.teacher_name}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>
      {course ? (
        <CourseEditor
          key={course.id}
          context={c}
          course={course}
          tab={visibleTab}
          managementView={canReview}
          onNavigate={setTab}
          onDirtyChange={changed}
        />
      ) : (
        visibleTab !== "overview" && visibleTab !== "submissions" && (
          <Empty
            title="수업을 선택해 주세요"
            description="수업 현황에서 계획을 열거나 새 수업을 설정하세요."
          />
        )
      )}
      {canReview && <Modal open={!!sharedEditorId} onOpenChange={open=>{if(!open)setSharedEditorId(null);}} title="공통 계획 공동작성 담당자" description="현재 학교 공유 계획의 학급과 작성 권한을 확인합니다.">
        {data.courses.filter(p=>p.id===sharedEditorId&&p.visibility==="workspace"&&!p.archived).map(p=><CourseEditors key={p.id+":"+p.version} context={c} course={p} onDone={()=>{setSharedEditorId(null);router.refresh();}}/>)}
      </Modal>}
      {canReview && <Modal
        open={creating}
        onOpenChange={setCreating}
        title="새 수업 설정"
        description="같은 학년·과목의 여러 학급에 공통 계획을 연결합니다."
        wide
      >
        <CourseForm
          key={
            initialTarget
              ? `${initialTarget.grade}:${initialTarget.semester}:${initialTarget.subjectId}`
              : "manual"
          }
          initial={initialTarget}
          context={c}
          onDone={(id) => {
            setCreating(false);
            setFilters({
              ...filters,
              semester: "",
              grade: "",
              subject: "",
              classId: "",
              archived: false,
              ownership: canReview ? "all" : "mine",
            });
            setSelected(id);
            setTab("lesson");
          }}
        />
      </Modal>}
    </div>
  );
}
function CourseEditor({
  context: c,
  course: serverCourse,
  tab,
  managementView = false,
  onDirtyChange,
  onNavigate,
}: {
  context: Context;
  course: Row<"teaching_courses">;
  tab: Tab;
  managementView?: boolean;
  onNavigate: (tab: Tab) => void;
  onDirtyChange: (v: boolean) => void;
}) {
  const [course, setCourse] = useState(serverCourse);
  const [doc, setDoc] = useState<TeachingDocument>(() =>
      teachingDocumentSchema.parse(
        c.teaching!.plans.find((p) => p.course_id === course.id)!.document,
      ),
    ),
    [dirty, setDirty] = useState(false),
    [weeklyDraft, setWeeklyDraft] = useState(false),
    [autoActive, setAutoActive] = useState(false),
    [autoError, setAutoError] = useState(""),
    [editing, setEditing] = useState(false),
    [collaborating, setCollaborating] = useState(false),
    [referencePending, setReferencePending] = useState(false),
    [restorePending, setRestorePending] = useState(false),
    [submissionPending, setSubmissionPending] = useState(false),
    [evaluation, setEvaluation] = useState(course.semester || 1),
    [selectedAssessment, setSelectedAssessment] = useState<string | null>(null),
    [printMode, setPrintMode] = useState<"lesson" | "assessment" | "both">(
      "both",
    );
  const { policyInput, refreshPolicy } = useReportSchoolPolicy(c.workspace.id, c.year?.id);
  const {state:schoolFormatState,refresh:refreshSchoolFormat}=useSchoolTeachingFormat(c.workspace.id,c.year?.id);
  const schoolFormat=schoolFormatState.kind==="ready"?schoolFormatState.settings?.format??null:null;
  const formatInput:ReportFormatInput=schoolFormatState.kind==="ready"?{kind:"ready",version:schoolFormatState.version,format:schoolFormat}:{kind:schoolFormatState.kind};
  const [showAllFields,setShowAllFields]=useState(false);
  const revision = useRef(0);
  const autoInFlight = useRef(false);
  const attempted = useRef(-1);
  const m = useMutation();
  const managesCourse =
    (course.owner_id === c.userId ||
      (managementView && course.visibility === "workspace" && canPlan(c, "assessment")));
  const assigned =
    course.visibility === "workspace" &&
    (c.teaching!.editors.some(
      (editor) => editor.course_id === course.id && editor.user_id === c.userId,
    ) || !!c.operations?.directory.some((teacher) => teacher.id === course.teacher_id && teacher.user_id === c.userId));
  const editable =
    (managesCourse || assigned) && !course.archived;
  // Revalidation must never replace unsaved teacher input. Keep the loaded
  // version for CAS until a successful save or an explicit navigation.
  if (
    serverCourse.version > course.version &&
    !dirty &&
    !m.pending &&
    !autoActive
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
    const normalized = reconcileAssessmentLinks(next);
    if (JSON.stringify(normalized.units) !== JSON.stringify(doc.units)) {
      if (doc.lesson_status === "확정") normalized.lesson_status = "작성 중";
      normalized.evaluations = normalized.evaluations.map((e) => ({
        ...e,
        status: e.status === "확정" ? "작성 중" : e.status,
      }));
    }
    revision.current++;
    setDoc(normalized);
    setDirty(true);
    onDirtyChange(true);
  };
  const saved = () => {
    setDirty(false);
    setWeeklyDraft(false);
    setAutoError("");
    onDirtyChange(false);
  };
  const busy = m.pending || referencePending || restorePending || submissionPending;
  const serverPlan = c.teaching!.plans.find((p) => p.course_id === course.id);
  const previousDocument =
    serverPlan && teachingDocumentSchema.safeParse(serverPlan.document).data;
  const previousUnitsLocked =
    previousDocument?.lesson_status === "확정" ||
    !!previousDocument?.evaluations.some((v) => v.status === "확정");
  const automaticSave = useEffectEvent(async () => {
    if (!navigator.onLine) {
      setAutoError("오프라인 · 연결 복구 후 계획 저장을 눌러 주세요.");
      return;
    }
    const submittedRevision = revision.current;
    if (
      autoInFlight.current ||
      m.isInFlight() ||
      attempted.current === submittedRevision ||
      !dirty ||
      !weeklyDraft
    )
      return;
    autoInFlight.current = true;
    attempted.current = submittedRevision;
    setAutoActive(true);
    setAutoError("");
    try {
      const response = await saveTeachingPlan(
        course.id,
        course.version,
        doc,
        false,
      );
      if (!response.ok) {
        setAutoError(response.error);
        return;
      }
      setCourse((value) => ({ ...value, version: response.data }));
      if (revision.current === submittedRevision) saved();
    } catch {
      setAutoError(
        "서버 연결을 확인해 주세요. 입력 내용은 이 화면에 유지됩니다.",
      );
    } finally {
      autoInFlight.current = false;
      setAutoActive(false);
    }
  });
  const hasConfirmation =
    doc.lesson_status === "확정" ||
    doc.evaluations.some((v) => v.status === "확정");
  useEffect(() => {
    if (
      !dirty ||
      !weeklyDraft ||
      !editable ||
      busy ||
      autoActive ||
      previousUnitsLocked ||
      hasConfirmation
    )
      return;
    const timer = window.setTimeout(() => void automaticSave(), 1000);
    return () => window.clearTimeout(timer);
  }, [
    doc,
    course.version,
    dirty,
    weeklyDraft,
    editable,
    busy,
    autoActive,
    previousUnitsLocked,
    hasConfirmation,
  ]);
  const ev =
    doc.evaluations.find((v) => v.semester === evaluation) ??
    doc.evaluations[0];
  const calendar = linkedTeachingCalendar(c, course.semester, course.grade);
  const availability=useMemo(()=>teachingAvailability(c,course),[c,course]);
  const projected = {
    ...doc,
    units: formatProjectedUnits(calendar.weeks, doc.units),
  };
  const reportDocument =
    doc.lesson_status === "확정"
      ? doc
      : {
          ...doc,
          units: formatProjectedUnits(calendar.weeks, doc.units, true),
        };
  const issues = reviewTeaching(
    projected,
    course,
    c.year!.year,
    c.semesters,
    c.teaching!.standards,
    c.schoolType,
  );
  issues.push(...reviewAuthoring(doc, c.teaching!.standards));
  if(!calendar.issue){const changes=calendarAdjustmentRows(calendar.weeks,doc.units).filter(r=>r.state!=="aligned");if(changes.length)issues.push({section:"교수학습계획",level:"확인 필요",message:"저장된 수업 날짜와 현재 학사일정의 범위가 일치하지 않거나 겹치는 계획 "+changes.length+"건을 확인하세요. 기존 날짜는 자동 변경하지 않습니다."});}
  if(availability.issue||availability.totals.some(t=>t.unknownDays))issues.push({section:"수업 설정",level:"확인 필요",message:availability.issue??"수업 가능 차시의 일부 기간을 확인할 수 없습니다."});
  if(course.expected_hours!==null&&availability.totals.some(t=>!t.unknownDays&&t.available<course.expected_hours!))issues.push({section:"교수학습계획",level:"확인 필요",message:"일부 학급의 확정 시간표상 수업 가능 차시가 편성 기준보다 적습니다. 학급별 시수를 확인하세요."});
  if (!c.teaching!.classes.some((l) => l.course_id === course.id))
    issues.push({
      section: "수업 설정",
      level: "확인 필요",
      message: "담당 학급이 연결되지 않았습니다.",
    });
  const save = () => {
    if (autoInFlight.current) return;
    const confirm =
      doc.lesson_status === "확정" ||
      doc.evaluations.some((v) => v.status === "확정");
    if (
      confirm &&
      !window.confirm(
        `확정은 EduPlan 내부 관리 상태이며 학교의 공식 심의·결재를 대체하지 않습니다. 현재 점검 ${issues.length}건을 확인하고 저장할까요?`,
      )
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
  const versionConflict =
    dirty && serverCourse.version > course.version && !autoActive && !m.pending;
  const saveState =
    autoActive || m.pending
      ? "saving"
      : versionConflict
        ? "conflict"
        : m.notice.error || autoError
          ? "error"
          : dirty
            ? "dirty"
            : "saved";
  const print = (mode: "lesson" | "assessment") => {
    if (formatInput.kind !== "ready" || (mode === "assessment" && policyInput.kind !== "ready")) return;
    flushSync(() => setPrintMode(mode));
    window.print();
  };
  const openLesson = (id: string) => {
    flushSync(() => onNavigate("lesson"));
    document.getElementById(`lesson-${id}`)?.focus();
  };
  const openAssessment = (id: string, semester: number) => {
    flushSync(() => {
      setEvaluation(semester);
      setSelectedAssessment(id);
      onNavigate("assessment");
    });
    document.getElementById(`assessment-${id}`)?.focus();
  };
  return (
    <>
      <div
        className={`teaching-screen ${tab === "overview" || tab === "submissions" ? "teaching-editor-hidden" : ""}`}
      >
        <div className="plan-savebar teaching-compact-savebar">
          <div className="teaching-save-meta">
            <div className="teaching-save-summary">
            <SaveStatus state={saveState}>
              {saveState === "saved" && <Check size={13} aria-hidden="true" />}
              {saveState === "saving" ? "저장 중" :
                saveState === "conflict" ? "저장 충돌" :
                saveState === "error" ? "저장 실패" :
                saveState === "dirty" ? "저장 필요" : "저장 완료"}
            </SaveStatus>
            </div>
          </div>
          <div className="teaching-actions">
            {editable && (
              <>
                {managesCourse && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="수업 설정"
                    title="수업 설정"
                    disabled={dirty || busy}
                    onClick={() => setEditing(true)}
                  >
                    <Settings2 aria-hidden="true" />
                  </Button>
                )}
                {managesCourse && course.visibility === "workspace" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="공동작성 담당자"
                    title="공동작성 담당자"
                    disabled={dirty || busy}
                    onClick={() => setCollaborating(true)}
                  >
                    <Users aria-hidden="true" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="계획 저장"
                  title="계획 저장"
                  disabled={!dirty || busy || autoActive || versionConflict}
                  onClick={() => save()}
                >
                  <Save aria-hidden="true" />
                </Button>
              </>
            )}
            {!editable && (
              <span className="scope-tag">
                {course.archived ? "보관된 계획" : "조회 전용"}
              </span>
            )}
          </div>
        </div>
        <RecoveryDraft
          userId={c.userId}
          workspaceId={c.workspace.id}
          courseId={course.id}
          version={course.version}
          document={doc}
          dirty={dirty}
          editable={editable}
          onRestore={(value) =>
            change({
              ...value,
              lesson_status: "작성 중",
              evaluations: value.evaluations.map((e) => ({
                ...e,
                status: "작성 중",
              })),
            })
          }
        />
        <InlineNotice mutation={m} />
        {autoError && (
          <p role="alert" className="notice notice-error">
            {autoError}
          </p>
        )}
        {dirty &&
          (autoError || m.notice.error) &&
          !versionConflict &&
          !busy &&
          !autoActive && (
            <Button variant="outline" onClick={m.refresh}>
              최신 저장본 확인
            </Button>
          )}
        {versionConflict && (
          <p role="alert" className="notice notice-error">
            다른 곳에서 이 계획이 변경되었습니다. 현재 입력은 유지했습니다.
            필요한 내용을 복사해 둔 뒤 새로고침하여 최신 계획과 비교하세요.
          </p>
        )}
        {(tab === "lesson" || tab === "assessment") && <div className="teaching-school-format-strip no-print">
          <span>{schoolFormatState.kind==="loading"?"학교 공통 양식을 불러오는 중…":schoolFormatState.kind==="error"?"학교 공통 양식 조회 실패 · 모든 작성 항목을 표시합니다.":schoolFormat?"학교 공통 양식 · "+schoolFormat.name+" (v"+schoolFormatState.version+")":"공통 양식 미설정 · 기존 작성 방식"}</span>
          {schoolFormat&&<label><input type="checkbox" checked={showAllFields} onChange={e=>setShowAllFields(e.target.checked)}/> 모든 작성 항목 표시</label>}
          <Button type="button" size="sm" variant="outline" disabled={schoolFormatState.kind==="loading"} onClick={refreshSchoolFormat}>양식 다시 불러오기</Button>
        </div>}
        {tab === "lesson" && (
          <>
            <TimetableReference context={c} course={course} availability={availability}/>
            <WeeklyPlanGrid
              availability={availability}
              schoolFormat={schoolFormat}
              showAllFields={showAllFields}
              calendar={calendar}
              context={c}
              course={course}
              units={doc.units}
              choices={assessmentChoices(doc)}
              onOpenAssessment={openAssessment}
              editable={editable && !busy}
              onChange={(units) => {
                setWeeklyDraft(true);
                change({
                  ...doc,
                  units,
                  lesson_status:
                    doc.lesson_status === "확정"
                      ? "작성 중"
                      : doc.lesson_status,
                });
              }}
            />
          </>
        )}
        {tab === "assessment" && (
          <>
            {course.semester === 0 && <div className="assessment-status-row">
                <label>
                  평가 학기
                  <select
                    aria-label="평가 학기"
                    value={evaluation}
                    onChange={(e) => { setEvaluation(Number(e.target.value)); setSelectedAssessment(null); }}
                  >
                    <option value={1}>1학기</option>
                    <option value={2}>2학기</option>
                  </select>
                </label>
            </div>}
            <AssessmentEditor
              schoolFormat={schoolFormat}
              showAllFields={showAllFields}
              policyInput={policyInput}
              onRefreshPolicy={refreshPolicy}
              key={ev.semester}
              selectedId={selectedAssessment}
              onSelect={setSelectedAssessment}
              context={c}
              course={course}
              value={ev}
              units={doc.units}
              calendar={linkedTeachingCalendar(c,ev.semester,course.grade)}
              onChangeUnits={(units) => change({ ...doc, units })}
              onOpenLesson={openLesson}
              editable={editable && !busy}
              onChange={(next) =>
                change({
                  ...doc,
                  evaluations: doc.evaluations.map((v) =>
                    v.semester === next.semester
                      ? {
                          ...next,
                          status: v.status === "확정" ? "작성 중" : next.status,
                        }
                      : v,
                  ),
                })
              }
            />
          </>
        )}
        {tab === "review" && (
          <>
            <TeachingSubmissionPanel course={course} document={doc} rows={c.teaching!.submissions} deadlines={c.teachingDeadlines?.deadlines} author={(course.owner_id === c.userId || assigned) && !course.archived} blocked={busy || autoActive || versionConflict} dirty={dirty} errors={issues.filter(i => i.level === "오류").length} checks={issues.filter(i => i.level !== "오류").length} onBusyChange={setSubmissionPending} />
            <Disclosure compact className="teaching-legacy-status" label="기존 계획 확정 및 연동 기준 (임시)">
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
              {doc.evaluations.map((item) => <label className="plan-status-control" key={item.semester}>
                {item.semester}학기 평가계획 상태
                <select aria-label={doc.evaluations.length === 1 ? "평가계획 상태" : `${item.semester}학기 평가계획 상태`} value={item.status} disabled={!editable || busy} onChange={(e) => change({ ...doc, evaluations: doc.evaluations.map(v => v.semester === item.semester ? { ...v, status: e.target.value as typeof v.status } : v) })}>
                  {planStatuses.map(v => <option key={v}>{v}</option>)}
                </select>
              </label>)}
        <ReferencePanel
          availability={availability}
          context={c}
          course={course}
          editable={managesCourse && !course.archived && !busy}
          dirty={dirty}
          onSaved={saved}
          onBusyChange={setReferencePending}
        />

            </Disclosure>
            <CourseStandardTrace doc={doc} standards={c.teaching!.standards} weeks={calendar.weeks} terms={c.semesters} onOpenLesson={openLesson} onOpenAssessment={openAssessment}/>
            <Disclosure compact label="교수학습·평가 연계 확인">
            <TeachingConnections
              doc={doc}
              standards={c.teaching!.standards}
              onOpenLesson={openLesson}
              onOpenAssessment={openAssessment}
            />
            </Disclosure>
            <TeachingReview
              course={course}
              issues={issues}
              editable={managesCourse && !course.archived && !busy}
              dirty={dirty}
              onRestored={saved}
              onBusyChange={setRestorePending}
              onPrint={print}
              formatInput={formatInput}
              onRefreshFormat={refreshSchoolFormat}
              policyInput={policyInput}
              onRefreshPolicy={refreshPolicy}
              onPreview={() => onNavigate("document")}
              onLocate={(issue) => {
                if (issue.assessment_id)
                  openAssessment(
                    issue.assessment_id,
                    issue.semester ?? evaluation,
                  );
                else if (issue.unit_id) openLesson(issue.unit_id);
              }}
            />
            <Disclosure compact label="출력 양식 설정">
            <ReportFormatEditor
              context={c}
              course={course}
              document={doc}
              printDocument={reportDocument}
              formatInput={formatInput}
              onRefreshFormat={refreshSchoolFormat}
              policyInput={policyInput}
              dirty={dirty}
              editable={editable && !busy}
              onChange={(report) =>
                change({
                  ...doc,
                  report,
                  lesson_status:
                    doc.lesson_status === "확정"
                      ? "작성 중"
                      : doc.lesson_status,
                  evaluations: doc.evaluations.map((e) => ({
                    ...e,
                    status: e.status === "확정" ? "작성 중" : e.status,
                  })),
                })
              }
            />
            </Disclosure>
          </>
        )}
        {tab === "document" && (
          <>
          <div className="teaching-document-actions"><Button variant="outline" onClick={() => onNavigate("review")}>제출·출력으로 돌아가기</Button></div>
          <TeachingPrint
            context={c}
            course={course}
            document={reportDocument}
            formatInput={formatInput}
            policyInput={policyInput}
            dirty={dirty}
            mode="both"
            preview
          />
          </>
        )}
        <footer className="teaching-plan-footer">
          <p>
            확정은 내부 관리 상태입니다. 학생별 채점·시간표 자동 배정·공식 결재
            연동은 제공하지 않습니다.
          </p>
          {managesCourse && (
            <Button
              variant="ghost"
              disabled={dirty || busy}
              onClick={() => {
                if (
                  window.confirm(
                    course.archived
                      ? "보관을 해제할까요?"
                      : "수업을 보관할까요? 내용과 이력은 유지됩니다.",
                  )
                )
                  m.execute(
                    () =>
                      archiveTeachingCourse(
                        course.id,
                        course.version,
                        !course.archived,
                      ),
                    saved,
                    "수업 보관 상태를 변경했습니다.",
                  );
              }}
            >
              <Archive />
              {course.archived ? "보관 해제" : "수업 보관"}
            </Button>
          )}
        </footer>
        <Modal
          open={editing}
          onOpenChange={setEditing}
          title="수업 설정 수정"
          wide
        >
          <CourseForm
            context={c}
            course={course}
            onDone={() => {
              setEditing(false);
              saved();
            }}
          />
        </Modal>
        <Modal
          open={collaborating}
          onOpenChange={setCollaborating}
          title="공동작성 담당자"
        >
          <CourseEditors
            context={c}
            course={course}
            onDone={() => setCollaborating(false)}
          />
        </Modal>
      </div>
      {tab !== "submissions" && <TeachingPrint
        context={c}
        course={course}
        document={reportDocument}
        formatInput={formatInput}
        policyInput={policyInput}
        dirty={dirty}
        mode={printMode}
      />}
    </>
  );
}

function CourseEditors({
  context,
  course,
  onDone,
}: {
  context: Context;
  course: Row<"teaching_courses">;
  onDone: () => void;
}) {
  const mutation = useMutation();
  const assigned = new Set(context.teaching!.editors.filter(editor=>editor.course_id===course.id).map(editor=>editor.user_id));
  const [selected,setSelected]=useState<string[]>(()=>[...assigned]);
  const candidates=context.members.filter(item=>item.user_id!==course.owner_id);
  const suggestions=sharedPlanEditorSuggestions(context,course);
  const eligible=new Set(candidates.map(m=>m.user_id));
  const suggested=new Set(suggestions.map(s=>s.userId));
  const pendingSuggestions=suggestions.filter(s=>!selected.includes(s.userId));
  const classNames=(ids:string[])=>context.classes.filter(cl=>ids.includes(cl.id)).map(cl=>cl.class_number+"반").join(", ");
  const retained=selected.filter(id=>!eligible.has(id));
  const valid=selected.length<=50&&!retained.length;
  const changed=selected.length!==assigned.size||selected.some(id=>!assigned.has(id));
  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if(!valid||!changed||mutation.pending)return;
        if(!window.confirm("공동작성 담당자를 변경할까요? 선택한 구성원은 이 계획 전체를 작성할 수 있습니다."))return;
        mutation.execute(
          () => setTeachingPlanEditors(course.id, course.version, selected),
          onDone,
        );
      }}
    >
      <p><strong>{course.grade}학년 {course.subject_name} · {period(course.semester)}</strong> · {classNames(context.teaching!.classes.filter(l=>l.course_id===course.id).map(l=>l.class_id))||"학급 미연결"}</p>
      <p>공동작성자는 연결된 모든 학급의 교수학습·평가계획을 함께 수정하고 제출할 수 있습니다.{course.semester===0?" 연간 계획은 1·2학기 모두에 대한 권한을 부여합니다.":""} 대표 담당 교사와 계획 소유자의 기존 권한은 유지됩니다.</p>
      {suggestions.length>0&&<div className="info-box"><strong>확정 시간표 기반 추천</strong><p className="muted-small">해당 계획에 담당 학급이 모두 연결된 계정만 추천합니다. 기존 선택은 유지됩니다.</p>{suggestions.map(s=><p key={s.userId}>{s.teacherName} · {classNames(s.classIds)}{selected.includes(s.userId)?" · 선택됨":""}</p>)}<Button type="button" variant="outline" size="sm" disabled={mutation.pending||!pendingSuggestions.length||new Set([...selected,...pendingSuggestions.map(s=>s.userId)]).size>50} onClick={()=>setSelected(prev=>[...new Set([...prev,...pendingSuggestions.map(s=>s.userId)])])}>추천 담당자 추가</Button></div>}
      {!suggestions.length&&<p className="muted-small">자동 추천할 담당자가 없습니다. 시간표·학급·교원 계정 연결을 확인하거나 아래에서 직접 지정하세요.</p>}
      {retained.length>0&&<p role="alert" className="notice notice-error">현재 구성원 목록에 없는 기존 공동작성자가 있습니다. 구성원 정보를 확인한 뒤 변경하세요.</p>}
      {selected.length>50&&<p role="alert" className="notice notice-error">공동작성 담당자는 최대 50명입니다.</p>}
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
                onChange={event=>setSelected(prev=>event.target.checked?[...new Set([...prev,member.user_id])]:prev.filter(id=>id!==member.user_id))}
              />
              {member.display_name}{suggested.has(member.user_id)?" · 시간표 추천":""}
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="muted">현재 지정할 수 있는 학교 구성원이 없습니다.</p>
      )}
      <InlineNotice mutation={mutation} />
      <Button
        type="submit"
        disabled={mutation.pending || !valid || !changed}
      >
        {mutation.pending ? "저장 중…" : "담당자 저장"}
      </Button>
    </form>
  );
}
