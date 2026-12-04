"use client";
import { compareTeachingSubjects } from "@/lib/teaching-subject-order";
import { SearchField } from "@/components/ui/search-field";
import { Disclosure } from "@/components/ui/disclosure";
import "./teaching-display.css";
import { RecoveryDraft } from "./recovery-draft";
import { canPlan } from "@/lib/planning-completion";
import {
  teachingSetupSuggestions,
  missingGradeCommonClasses,
  sharedPlanEditorSuggestions,
  type TeachingSetupTarget,
} from "@/lib/teaching-targets";
import {
  reconcileAssessmentLinks,
  reviewAuthoring,
} from "@/lib/teaching-authoring";
import { TeachingConnections } from "./teaching-connections";
import { CourseStandardTrace } from "./course-standard-trace";
import { ReportFormatEditor } from "./report-format-editor";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import {
  BookOpen,
  ArrowLeft,
  Plus,
  Settings2,
  Ellipsis,
  ClipboardList,
  FileText,
  Inbox,
  LayoutGrid,
  List,
} from "lucide-react";
import { ManagementTabs } from "@/components/ui/management-tabs";
import { Button } from "@/components/ui/button";
import {
  Empty,
  InlineNotice,
  Modal,
  useMutation,
} from "@/components/common";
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
import { CourseForm } from "./course-form";
import {QuickDocumentForm} from "./quick-document-form";
import {ReceivedWritingRequests} from "./writing-request-panel";
import {TeachingDocumentHeader} from "./document-header";
import {visibleTeachingHeader,type TeachingHeaderLayout,type TeachingHeaderValues,type TeachingPrintHeaderInput} from "@/lib/teaching-document-metadata";
import { DynamicLessonAuthor } from "./dynamic-lesson-author";
import { lessonTablesSchema, unitTerm, type LessonTables } from "@/lib/dynamic-lesson-bridge";
import { linkedTeachingCalendar } from "@/lib/teaching-calendar-context";
import { assessmentPlanTimingIssues } from "@/lib/assessment-plan-timing";
import { formatProjectedUnits } from "@/lib/teaching-calendar-grid";
import { AssessmentEditor } from "./assessment-editor";
import { AnnualAssessmentOverview } from "./assessment-composition";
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
  ["lesson", "교수학습계획"],
  ["assessment", "평가계획"],
  ["review", "제출·출력"],
];
const teacherSteps = [
  {id:"overview",label:"과목 선택",icon:BookOpen},
  {id:"lesson",label:"교수학습계획",icon:ClipboardList},
  {id:"assessment",label:"평가계획",icon:FileText},
  {id:"review",label:"제출·출력",icon:Inbox},
] as const;
const period = (s: number) => (s ? `${s}학기` : "연간");
const managementSteps = [
  {id:"overview",label:"학교 계획 현황",icon:ClipboardList},
  {id:"rules",label:"평가 운영 기준",icon:Settings2},
  {id:"policy",label:"공통 평가 방침",icon:FileText},
  {id:"format",label:"공통 작성·출력 양식",icon:Settings2},
  {id:"cross",label:"의무교육·범교과",icon:Settings2},
  {id:"submissions",label:"제출 관리",icon:Inbox},
] as const;
function TeachingManagementNav({value,onChange,disabled}:{value:Tab;onChange:(id:Tab)=>void;disabled:boolean}){
  return <ManagementTabs<Tab> label="수업·평가 관리 단계" items={managementSteps} value={value} onChange={onChange} disabled={disabled}/>;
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
  const [courseQuery,setCourseQuery]=useState("");
  const [planSelectionMode,setPlanSelectionMode]=useState(false);
  const [selectedPlans,setSelectedPlans]=useState<string[]>([]);
  const [planRemoving,setPlanRemoving]=useState(false);
  const [planRemovalNotice,setPlanRemovalNotice]=useState("");
  const [libraryLayout,setLibraryLayout]=useState<"cards"|"list">("cards");
  const [advancedCreate,setAdvancedCreate]=useState(false);
  const [returnTab,setReturnTab]=useState<"overview"|"submissions">("overview");
  const [initialTarget, setInitialTarget] = useState<
    TeachingSetupTarget | undefined
  >();
  const focusCourse = c.teaching?.courses.find(p=>p.id===initialSubmissionCourse&&!p.archived);
  const router = useRouter(),
    [tab, setTab] = useState<Tab>(initialManage ? "overview" : focusCourse ? "review" : "overview"),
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
  const isEditor=visibleTab==="lesson"||visibleTab==="assessment"||visibleTab==="review"||visibleTab==="document";
  const matches = (p: Row<"teaching_courses">, f: typeof filters) =>
    p.archived === f.archived &&
    (!f.semester || p.semester === 0 || String(p.semester) === f.semester) &&
    (!f.grade || String(p.grade) === f.grade) &&
    (!f.subject || p.subject_name === f.subject) &&
    (!f.classId ||
      data.classes.some(
        (l) => l.course_id === p.id && l.class_id === f.classId,
      )) &&
    (f.ownership === "all" ? (canReview || p.visibility === "workspace") :
      p.owner_id === c.userId ||
      (p.visibility === "workspace" && !!c.operations?.directory.some(t => t.active && t.id === p.teacher_id && t.user_id === c.userId)) ||
      data.editors.some(
        (editor) => editor.course_id === p.id && editor.user_id === c.userId,
      ));
  const courses = data.courses.filter((p) => matches(p, filters)),
    course = isEditor && selected ? data.courses.find(p=>p.id===selected) : undefined;
  const select = (id: string, nextTab: Tab = "lesson") => {
    if (id !== course?.id && !canLeave()) return;
    if (id !== course?.id) changed(false);
    if(!isEditor)setReturnTab(visibleTab==="submissions"&&canReview?"submissions":"overview");
    setSelected(id);
    setTab(nextTab);
  };
  const filter = (next: Partial<typeof filters>) => {if(planRemoving)return;setPlanSelectionMode(false);setSelectedPlans([]);setFilters(old=>({...old,...next}));};
  const closeDocument=()=>{
    if(!canLeave())return;
    changed(false);
    setSelected(null);
    setTab(canReview?returnTab:"overview");
  };
  const changeManagementTab = (id: Tab) => {
    if (id === visibleTab || rulesSaving || !canLeave()) return;
    changed(false);
    setSelected(null);
    setTab(id);
  };
  if ((visibleTab === "rules" || visibleTab === "policy" || visibleTab === "format" || visibleTab === "cross") && canReview) return (
    <div className="teaching-module teaching-management-layout">
      <div className="teaching-screen">
        <h1 className="ep-screen-reader-title">수업·평가 관리</h1>
        <TeachingManagementNav value={visibleTab} onChange={changeManagementTab} disabled={rulesSaving} />
        {visibleTab !== "rules" && <div className="teaching-query-summary">
          <label>학년도 <select aria-label={visibleTab === "format" ? "공통 양식 학년도" : visibleTab === "policy" ? "공통 평가 방침 학년도" : "의무교육·범교과 학년도"} disabled={rulesSaving} value={c.year.year} onChange={event=>{
            if (!canLeave()) return;
            changed(false);
            router.push(`/app/${c.workspace.id}/teaching?year=${event.target.value}&view=manage`);
          }}>{c.years.map(y=><option key={y.id} value={y.year}>{y.year}학년도</option>)}</select></label>
        </div>}
        {visibleTab === "cross" ? <SchoolCrossCurricularPanel key={c.workspace.id+":"+c.year.id} context={c} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving} onOpenCourse={id=>{if(rulesSaving||!canLeave())return;changed(false);setFilters(old=>({...old,semester:"",grade:"",subject:"",classId:"",ownership:"all",archived:false}));setReturnTab("overview");setSelected(id);setTab("lesson");}} onRefresh={()=>router.refresh()}/> : visibleTab === "format" ? <SchoolTeachingFormatPanel context={c} key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} years={c.years} onDirtyChange={changed} onSavingChange={setRulesSaving}/> : visibleTab === "policy" ? <SchoolAssessmentPolicyPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving}/> : <SchoolAssessmentRulesPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving} yearControl={<select aria-label="평가 운영 기준 학년도" disabled={rulesSaving} value={c.year.year} onChange={event=>{
            if (!canLeave()) return;
            changed(false);
            router.push(`/app/${c.workspace.id}/teaching?year=${event.target.value}&view=manage`);
          }}>{c.years.map(y=><option key={y.id} value={y.year}>{y.year}학년도</option>)}</select>}/>}
      </div>
    </div>
  );
  const canCreate=!!c.year;
  const canAdvancedCreate=c.role==="admin"||canPlan(c,"assessment")||(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId).length===1;
  const suggestions=creating?teachingSetupSuggestions(c):[];
  const shownCourses=courses.filter(p=>!courseQuery.trim()||[p.subject_name,p.teacher_name,p.grade+"학년"].join(" ").toLocaleLowerCase("ko").includes(courseQuery.trim().toLocaleLowerCase("ko"))).sort((a,b)=>a.grade-b.grade||compareTeachingSubjects(a.subject_name,b.subject_name)||a.teacher_name.localeCompare(b.teacher_name,"ko")||a.semester-b.semester||a.id.localeCompare(b.id));
  const removableCourses=shownCourses.filter(p=>p.owner_id===c.userId||(canReview&&p.visibility==="workspace"&&canPlan(c,"assessment")));
  const selectedRemovable=removableCourses.filter(p=>selectedPlans.includes(p.id));
  const stopPlanSelection=()=>{setPlanSelectionMode(false);setSelectedPlans([]);};
  const removePlans=async()=>{
    if(planRemoving||!selectedRemovable.length)return;
    const restore=filters.archived;
    if(!window.confirm(restore?`선택한 ${selectedRemovable.length}개 계획을 복원할까요?`:`선택한 ${selectedRemovable.length}개 계획을 현재 목록에서 제거할까요? 작성 내용과 제출 이력은 유지되며 조회 설정의 보관된 계획에서 복원할 수 있습니다.`))return;
    setPlanRemoving(true);setPlanRemovalNotice("");
    const failed:string[]=[];let completed=0;
    for(const plan of selectedRemovable){
      try{const result=await archiveTeachingCourse(plan.id,plan.version,!restore);if(result.ok)completed++;else failed.push(`${plan.grade}학년 ${plan.subject_name}: ${result.error}`);}
      catch{failed.push(`${plan.grade}학년 ${plan.subject_name}: 처리 결과 확인 필요`);}
    }
    setPlanRemovalNotice(`${completed}개 계획 ${restore?"복원":"목록에서 제거"} 완료.${failed.length?" 실패 "+failed.length+"개: "+failed.join(" / "):""}`);
    stopPlanSelection();setPlanRemoving(false);router.refresh();
  };
  const libraryGrades=[...new Set([...c.grades,...data.courses.map(p=>p.grade)])].sort((a,b)=>a-b);
  const courseGroups=[...new Set(shownCourses.map(p=>p.grade))].map(grade=>({grade,courses:shownCourses.filter(p=>p.grade===grade)}));
  const classNames = (id: string) =>
    c.classes
      .filter((cl) =>
        data.classes.some((l) => l.course_id === id && l.class_id === cl.id),
      )
      .map((cl) => `${cl.grade}학년 ${cl.class_number}반`)
      .join(", ") || "학급 미연결";
  return (
    <div className={canReview?"teaching-module teaching-management-layout":"teaching-module teaching-calendar-style"}>
      <div className="teaching-screen" data-document-view={isEditor?"editor":"list"}>
        <h1 className="ep-screen-reader-title">{initialManage ? "수업·평가 관리" : "수업·평가"}</h1>
        {canReview && !isEditor && <TeachingManagementNav value={visibleTab} onChange={changeManagementTab} disabled={rulesSaving} />}
        {!canReview && <ManagementTabs<Tab> label="교수학습·평가계획 작성 단계" items={teacherSteps.map(item=>({...item,disabled:item.id!=="overview"&&!course}))} value={visibleTab==="document"?"review":visibleTab} onChange={id=>{if(id==="overview"){if(isEditor)closeDocument();}else if(course)setTab(id);}} />}
        {!isEditor && <>
        <Disclosure className={canReview?"teaching-query teaching-query-management":"teaching-query"} compact label={
          <span className="teaching-query-summary">
            <span>{c.year.year}학년도 · {filters.semester ? period(Number(filters.semester)) : "전체 학기"} · {filters.ownership === "mine" ? "담당 교과목" : "학교 공유 계획"}{filters.archived?" · 보관된 수업":""}</span>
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
                .sort(compareTeachingSubjects)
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
          {canReview&&<label>
            열람 범위
            <select
              aria-label="수업 열람 범위"
              value={filters.ownership}
              onChange={(e) => filter({ ownership: e.target.value })}
            >
              <option value="mine">내 담당 수업</option>
              <option value="all">학교 공유 포함</option>
            </select>
          </label>}
          {<label>보관 여부<select aria-label="수업 보관 여부" value={filters.archived?"archived":"active"} onChange={e=>filter({archived:e.target.value==="archived"})}><option value="active">현재 수업</option><option value="archived">보관된 수업</option></select></label>}
        </section>
        </Disclosure></>}
        {isEditor&&<div className="teaching-document-navigation ep-page-toolbar" data-lesson-layout="compact">
          <div className="teaching-document-navigation-title">
            <Button type="button" variant="ghost" size="sm" onClick={closeDocument}><ArrowLeft aria-hidden="true"/> {canReview?(returnTab==="submissions"?"제출 목록":"문서 목록"):"과목 선택"}</Button>
            {course&&<div className="teaching-document-navigation-name"><strong className="ep-page-toolbar-title">{course.grade}학년 {course.subject_name}</strong><span>{c.year?.year}학년도 · {period(course.semester)} · {course.visibility==="private"?"개인 문서":"학교 공유"}{course.archived?" · 보관됨":""}</span></div>}
          </div>
          {canReview&&course&&<nav className="teaching-tabs teaching-document-tabs ep-page-tabs" data-arrow-axis="horizontal" aria-label="문서 편집 메뉴">
            {tabs.map(([id,label])=><button type="button" key={id} aria-pressed={visibleTab===id||(id==="review"&&visibleTab==="document")} onClick={()=>setTab(id)}>{label}</button>)}
          </nav>}
        </div>}
        {visibleTab === "submissions" ? (
          <><SubmissionManagement context={c} initialSemester={filters.semester} /><SchoolTeachingReview context={c} openPlan={(id) => select(id, "review")} /></>
        ) : visibleTab === "overview" ? (
          <section className={canReview?"teaching-overview teaching-school-overview":"teaching-overview"}>
            <div className="section-title teaching-overview-heading ep-page-toolbar">
              <div>
                <h2>
                  {canReview ? "학교 계획 문서" : filters.archived?"보관된 계획":"담당 교과목"} <span>{shownCourses.length}</span>
                </h2>
                {canReview&&<p>학교의 교수학습·평가계획을 확인하고 관리합니다.</p>}
              </div>
              <div className="teaching-overview-actions">
          {canCreate && !filters.archived && (canReview||filters.ownership==="mine") && (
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
              <Plus /> {canReview?"새 문서":"계획 작성"}
            </Button>
          )}

              </div>
            </div>
            {!canReview&&c.workspace.kind==="school"&&filters.ownership==="mine"&&!filters.archived&&<ReceivedWritingRequests context={c} onOpen={id=>{setFilters(old=>({...old,semester:"",grade:"",subject:"",classId:"",archived:false,ownership:"mine"}));setReturnTab("overview");setSelected(id);setTab("lesson");}}/>}
            <div className="teaching-library-tools ep-page-toolbar">
              <div className="ep-page-toolbar-group teaching-library-controls">
                <label className="teaching-library-grade-select">
                  <select aria-label="과목 학년 선택" value={filters.grade} onChange={e=>filter({grade:e.target.value,classId:""})}>
                    <option value="">전체 학년</option>
                    {libraryGrades.map(grade=><option key={grade} value={String(grade)}>{grade}학년</option>)}
                  </select>
                </label>
                <SearchField className="teaching-course-search" aria-label="교과·담당 교사 검색" placeholder="교과·담당 교사 검색" value={courseQuery} onChange={e=>setCourseQuery(e.target.value)}/>
              </div>
              <div className="ep-page-toolbar-group teaching-library-actions">
                <div className="teaching-library-view ep-page-tabs" role="group" aria-label={canReview?"문서 보기 방식":"과목 보기 방식"}>
                  <button type="button" aria-pressed={libraryLayout==="cards"} onClick={()=>setLibraryLayout("cards")}><LayoutGrid size={15} aria-hidden="true"/> 카드형</button>
                  <button type="button" aria-pressed={libraryLayout==="list"} onClick={()=>setLibraryLayout("list")}><List size={15} aria-hidden="true"/> 목록형</button>
                </div>
                {removableCourses.length>0&&!planSelectionMode&&<details className="ep-page-more">
                  <summary aria-label="계획 더보기" title="계획 더보기"><Ellipsis size={18} aria-hidden="true"/></summary>
                  <div className="ep-page-more-menu"><Button type="button" size="sm" variant="ghost" disabled={planRemoving} onClick={()=>setPlanSelectionMode(true)}>{filters.archived?"계획 복원 선택":"계획 제거 선택"}</Button></div>
                </details>}
              </div>
            </div>
            {planSelectionMode&&<div className="teaching-library-tools teaching-selection-tools ep-page-toolbar-group">
              <Button type="button" size="sm" variant="outline" disabled={planRemoving} onClick={stopPlanSelection}>선택 취소</Button>
              {planSelectionMode&&<><label><input type="checkbox" disabled={planRemoving} checked={removableCourses.length>0&&selectedRemovable.length===removableCourses.length} onChange={e=>setSelectedPlans(e.target.checked?removableCourses.map(p=>p.id):[])}/> 전체 선택</label><Button type="button" size="sm" variant="outline" disabled={planRemoving||!selectedRemovable.length} onClick={()=>void removePlans()}>{planRemoving?"처리 중…":`${selectedRemovable.length}개 ${filters.archived?"복원":"목록에서 제거"}`}</Button></>}
            </div>}
            {planRemovalNotice&&<p role="status" className="notice">{planRemovalNotice}</p>}
            {!shownCourses.length ? (
              <div className="panel teaching-empty">
                <BookOpen size={32} />
                <h3>
                  {data.courses.length||courseQuery.trim()
                    ? "선택 조건에 맞는 계획이 없습니다"
                    : filters.archived?"보관된 문서가 없습니다":filters.ownership==="all"?"학교 공유 문서가 없습니다":"작성할 교과목을 선택하세요"}
                </h3>
                <p>{canReview?"학교 공유 계획을 직접 등록할 수 있습니다.":"학년·기간·교과명만 선택해 개인 문서를 시작할 수 있습니다."}</p>
                {canCreate && !filters.archived && (canReview||filters.ownership==="mine") && !courseQuery.trim() && (
                  <Button onClick={() => {if(canLeave()){setInitialTarget(undefined);setCreating(true);}}}>
                    {canReview?"첫 문서 만들기":"과목 선택 후 계획 작성"}
                  </Button>
                )}
              </div>
            ) : (
              <div className="teaching-library-groups" aria-label={canReview?"학년별 문서 목록":"학년별 교과목 목록"}>
                {courseGroups.map(group=><section className="teaching-library-grade" key={group.grade} aria-labelledby={"teaching-library-grade-"+group.grade}>
                  <header className="teaching-library-grade-heading"><h3 id={"teaching-library-grade-"+group.grade}>{group.grade}학년</h3><span>{group.courses.length}개 {canReview?"문서":"계획"}</span></header>
                  <div className={libraryLayout==="cards"?"teaching-course-cards":"teaching-course-list"}>
                    {group.courses.map(p=>{
                      const doc=teachingDocumentSchema.safeParse(data.plans.find(d=>d.course_id===p.id)?.document);
                      const status=doc.success?<><span>교수학습 <b className="course-plan-state" data-status={doc.data.lesson_status}>{doc.data.lesson_status}</b></span>{doc.data.evaluations.map(ev=><span key={ev.semester}>{ev.semester}학기 평가 <b className="course-plan-state" data-status={ev.status}>{ev.status}</b></span>)}</>:<span>원본 확인 필요</span>;
                      const scope=p.plan_scope==="grade"?"학년 공통":classNames(p.id);
                      const visibility=p.visibility==="private"?"나만 보기":"학교 공유";
                      if(planSelectionMode)return <label key={p.id} className="teaching-course-card"><span className="teaching-course-card-title"><input type="checkbox" disabled={planRemoving||!removableCourses.some(v=>v.id===p.id)} checked={selectedPlans.includes(p.id)} onChange={e=>setSelectedPlans(ids=>e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/><strong>{p.subject_name}</strong></span><span className="teaching-course-card-meta">{period(p.semester)} · {p.teacher_name} · {scope}</span><span className="teaching-course-card-status">{status}</span></label>;
                      return libraryLayout==="cards"?
                        <button type="button" className="teaching-course-card" key={p.id} onClick={()=>select(p.id)}>
                          <span className="teaching-course-card-title"><FileText size={16} aria-hidden="true"/><strong>{p.subject_name}</strong><span aria-hidden="true" className="teaching-course-card-arrow">›</span></span>
                          <span className="teaching-course-card-meta">{period(p.semester)} · {p.teacher_name} · {scope} · {visibility}</span>
                          <span className="teaching-course-card-status">{status}</span>
                        </button>:
                        <button type="button" className="teaching-course-list-row" key={p.id} onClick={()=>select(p.id)}>
                          <span className="teaching-course-list-main"><strong>{p.subject_name}</strong><span>{period(p.semester)} · {p.teacher_name} · {scope} · {visibility}</span></span>
                          <span className="teaching-course-list-status">{status}</span>
                          <span className="teaching-course-list-arrow" aria-hidden="true">›</span>
                        </button>;
                    })}
                  </div>
                </section>)}
              </div>
            )}
          </section>
        ) : null}
      </div>
      {isEditor && course ? (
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
        isEditor && (
          <Empty
            title="문서를 불러오는 중이거나 열 수 없습니다"
            description="새 문서가 목록에 반영되지 않았다면 새로고침하거나 문서 목록에서 다시 열어 주세요."
          />
        )
      )}
      {canCreate && <Modal
        open={creating}
        onOpenChange={open=>{setCreating(open);if(!open)setAdvancedCreate(false);}}
        title={canReview?"새 문서":"교과목 선택 및 계획 작성"}
        description={canReview?"개인 문서를 바로 만들거나 학교 공유 계획을 설정합니다.":"담당 학년, 학기, 교과목을 선택하여 계획을 작성합니다."}
        wide
      >
        {suggestions.length>0&&<label className="teaching-suggestion-select">내 담당 교과 추천 (선택)<select value={initialTarget?initialTarget.grade+":"+initialTarget.semester+":"+initialTarget.subjectId:""} onChange={e=>setInitialTarget(suggestions.find(t=>t.grade+":"+t.semester+":"+t.subjectId===e.target.value))}><option value="">직접 선택</option>{suggestions.map(t=><option key={t.grade+":"+t.semester+":"+t.subjectId} value={t.grade+":"+t.semester+":"+t.subjectId}>{t.grade}학년 {t.subjectName} · {t.semester}학기{t.setupSource==="timetable"?" · 시간표 기준":""}</option>)}</select></label>}
        {!canReview&&!initialTarget&&!advancedCreate?<><QuickDocumentForm context={c} initialSemester={Number(filters.semester)} onDone={id=>{setCreating(false);setAdvancedCreate(false);setFilters({...filters,semester:"",grade:"",subject:"",classId:"",archived:false,ownership:"mine"});setReturnTab("overview");setSelected(id);setTab("lesson");}}/>{canAdvancedCreate&&<Button type="button" variant="ghost" onClick={()=>setAdvancedCreate(true)}>학교 공유·배정 설정</Button>}</>:<><CourseForm
          key={
            initialTarget
              ? `${initialTarget.grade}:${initialTarget.semester}:${initialTarget.subjectId}`
              : "manual"
          }
          initial={initialTarget}
          context={c}
          onDone={(id) => {
            setCreating(false);
            setAdvancedCreate(false);
            setFilters({
              ...filters,
              semester: "",
              grade: "",
              subject: "",
              classId: "",
              archived: false,
              ownership: canReview ? "all" : "mine",
            });
            setReturnTab("overview");
            setSelected(id);
            setTab("lesson");
          }}
        />{!canReview&&!initialTarget&&<Button type="button" variant="ghost" onClick={()=>setAdvancedCreate(false)}>개인 문서로 만들기</Button>}</>}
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
    [editing, setEditing] = useState(false),
    [collaborating, setCollaborating] = useState(false),
    [referencePending, setReferencePending] = useState(false),
    [restorePending, setRestorePending] = useState(false),
    [submissionPending, setSubmissionPending] = useState(false),
    [evaluation, setEvaluation] = useState(course.semester || 1),
    [lessonSemester, setLessonSemester] = useState(course.semester || 1),
    [selectedAssessment, setSelectedAssessment] = useState<string | null>(null),
    [printMode, setPrintMode] = useState<"lesson" | "assessment" | "both">(
      "both",
    );
  const { policyInput, refreshPolicy } = useReportSchoolPolicy(c.workspace.id, c.year?.id);
  const {state:schoolFormatState,refresh:refreshSchoolFormat}=useSchoolTeachingFormat(c.workspace.id,c.year?.id);
  const schoolFormat=schoolFormatState.kind==="ready"?schoolFormatState.settings?.format??null:null;
  const formatInput:ReportFormatInput=schoolFormatState.kind==="ready"?{kind:"ready",version:schoolFormatState.version,format:schoolFormat}:{kind:schoolFormatState.kind};
  const [showAllFields,setShowAllFields]=useState(false);
  const [lessonRelease,setLessonRelease]=useState<{version:number;tables:LessonTables;error?:string}|null>(null);
  const lessonTables=lessonRelease?.version===course.version?lessonRelease.tables:null;
  const lessonReleaseError=lessonRelease?.version===course.version?lessonRelease.error:undefined;
  const [lessonRetry,setLessonRetry]=useState(0);
  const releaseIsCurrent=lessonRelease?.version===course.version&&!lessonRelease.error;
  useEffect(()=>{
    if(releaseIsCurrent)return;
    const request=new AbortController();
    const params=new URLSearchParams({courseId:course.id,version:String(course.version)});
    let expired=false;
    let cancelled=false;
    const timeout=setTimeout(()=>{expired=true;request.abort();},45_000);
    fetch("/api/teaching-lesson-release?"+params,{signal:request.signal,cache:"no-store"})
      .then(async response=>{
        const body=await response.json();
        if(!request.signal.aborted)setLessonRelease(response.ok
          ? {version:course.version,tables:lessonTablesSchema.parse(body.tables)}
          : {version:course.version,tables:[],error:typeof body.error==="string"?body.error:"저장한 교수학습 표를 불러오지 못했습니다."});
      }).catch(()=>{
        if(!cancelled)setLessonRelease({version:course.version,tables:[],error:expired
          ?"저장한 교수학습 표의 응답이 지연되고 있습니다."
          :"저장한 교수학습 표를 불러오지 못했습니다."});
      }).finally(()=>clearTimeout(timeout));
    return()=>{cancelled=true;clearTimeout(timeout);request.abort();};
  },[course.id,course.version,lessonRetry,releaseIsCurrent]);
  const retryLessonRelease=()=>{setLessonRelease(null);setLessonRetry(n=>n+1);};
  const [dynamicDirty,setDynamicDirty]=useState(false);
  const [assessmentUndo,setAssessmentUndo]=useState<TeachingDocument|null>(null);
  const [headerEditing,setHeaderEditing]=useState(false);
  const [lessonSaveHost,setLessonSaveHost]=useState<HTMLDivElement|null>(null),[lessonMenuHost,setLessonMenuHost]=useState<HTMLDivElement|null>(null);
  const [editorPreset,setEditorPreset]=useState<string[]>([]);
  const lessonMenu=useRef<HTMLDetailsElement>(null);
  const [printHeader,setPrintHeader]=useState<{key:string;layout?:TeachingHeaderLayout;values?:TeachingHeaderValues}|null>(null);
  const headerKey=course.id+":"+course.version;
  useEffect(()=>{
    let active=true;
    readTeachingDocumentHeader(course.id).then(r=>{
      if(active)setPrintHeader(r.ok?{key:headerKey,...r.data}:{key:headerKey});
    }).catch(()=>{if(active)setPrintHeader({key:headerKey});});
    return()=>{active=false;};
  },[course.id,headerKey]);
  const selectedHeader=printHeader?.key===headerKey?printHeader:null;
  const headerHours=course.expected_hours??course.manual_hours;
  const headerInput:TeachingPrintHeaderInput=selectedHeader?.layout&&selectedHeader.values?{kind:"ready",fields:visibleTeachingHeader(selectedHeader.layout,selectedHeader.values,{
    school:c.workspace.name,grade:course.grade+"학년",subject:course.subject_name,teachers:course.teacher_name,hours:headerHours===null?"":String(headerHours),
  })}:{kind:selectedHeader?"error":"loading"};

  const [dynamicSaving,setDynamicSaving]=useState(false);
  useEffect(()=>{onDirtyChange(dirty||dynamicDirty||headerEditing);},[dirty,dynamicDirty,headerEditing,onDirtyChange]);
  const [authoringOptions,setAuthoringOptions]=useState(false);
  const revision = useRef(0);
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
    (managesCourse || assigned) && !course.archived && !headerEditing;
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
  const change = (next: TeachingDocument, undoable = false) => {
    setAssessmentUndo(undoable ? doc : null);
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
    setAssessmentUndo(null);
    setDirty(false);
    onDirtyChange(dynamicDirty);
  };
  const baseBusy = m.pending || referencePending || restorePending || submissionPending || dynamicSaving;
  const busy=baseBusy||headerEditing;
  const manageEditors=(ids:string[]=[])=>{setEditorPreset(ids);setCollaborating(true);};
  const archiveCourse=()=>{if(dirty||dynamicDirty||busy||!managesCourse)return;if(window.confirm(course.archived?"보관을 해제할까요?":"수업을 보관할까요? 내용과 이력은 유지됩니다."))m.execute(()=>archiveTeachingCourse(course.id,course.version,!course.archived),saved,"수업 보관 상태를 변경했습니다.");};
  const ev =
    doc.evaluations.find((v) => v.semester === evaluation) ??
    doc.evaluations[0];
  const calendar = linkedTeachingCalendar(c, course.semester, course.grade);

  const projected = {
    ...doc,
    units: lessonTables?.length ? doc.units : formatProjectedUnits(calendar.weeks, doc.units),
  };
  const reportDocument =
    doc.lesson_status === "확정" || lessonTables?.length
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
  const assessmentScheduleIssues=assessmentPlanTimingIssues(doc);
  if (!c.teaching!.classes.some((l) => l.course_id === course.id))
    issues.push({
      section: "수업 설정",
      level: "확인 필요",
      message: "담당 학급이 연결되지 않았습니다.",
    });
  const missingClasses=missingGradeCommonClasses(c.classes,c.teaching!.classes,course);
  const missingClassMessage=missingClasses.length
    ? "학년 공통 계획에 연결되지 않은 학급: "+missingClasses.map(cl=>cl.grade+"학년 "+cl.class_number+"반").join(", ")+". 수업 설정에서 적용 학급을 확인하고 저장하세요."
    : "";
  if(missingClassMessage)issues.push({section:"수업 설정",level:"확인 필요",message:missingClassMessage});
  const save = () => {
    if (dynamicSaving) return;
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
  const saveHeader=(values:TeachingHeaderValues,done:()=>void)=>{
    if(!managesCourse||course.archived||dirty||dynamicDirty||baseBusy||serverCourse.version>course.version)return;
    m.execute(()=>saveTeachingDocumentHeader(course.id,course.version,values),(version)=>{done();setCourse(current=>({...current,version}));},"문서 기본 정보를 저장했습니다.");
  };
  const versionConflict =
    dirty && serverCourse.version > course.version && !m.pending;
  const print = (mode: "lesson" | "assessment") => {
    if (headerInput.kind!=="ready" || (mode === "lesson" && (!lessonTables || lessonReleaseError)) || formatInput.kind !== "ready" || (mode === "assessment" && policyInput.kind !== "ready")) return;
    flushSync(() => setPrintMode(mode));
    window.print();
  };
  const openLesson = (id: string) => {
    const unit=doc.units.find(u=>u.id===id);
    const term=lessonTables?.find(v=>v.table.rows.some(row=>row.id===id))?.semester ?? (unit ? unitTerm(unit,course.semester,c.semesters) : undefined);
    flushSync(() => { if(course.semester===0&&term)setLessonSemester(term); onNavigate("lesson"); });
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
        className={`teaching-screen ${tab === "overview" || tab === "submissions" ? "teaching-editor-hidden" : ""}`} data-authoring={tab === "lesson" || tab === "assessment" ? "" : undefined} data-lesson-layout="compact" data-work-stage={tab}
      >
        <div className="teaching-document-workhead ep-page-toolbar">
          {<TeachingDocumentHeader key={course.id} compact context={c} course={course} editable={managesCourse&&!course.archived} blocked={dirty||dynamicDirty||baseBusy||serverCourse.version>course.version} pending={m.pending} onEditing={setHeaderEditing} onSave={saveHeader} onManageEditors={managesCourse&&!course.archived&&course.visibility==="workspace"?manageEditors:undefined}/>}
        <div className="teaching-lesson-main-actions ep-page-toolbar-group">
          <details className="teaching-document-more ep-page-more" ref={lessonMenu}>
            <summary aria-label="문서 더보기" title="문서 더보기"><Ellipsis size={18} aria-hidden="true"/></summary>
            <div className="teaching-document-more-menu ep-page-more-menu">
              {managesCourse&&!course.archived&&<Button type="button" variant="ghost" disabled={dirty||dynamicDirty||busy} onClick={()=>{if(lessonMenu.current)lessonMenu.current.open=false;setEditing(true);}}>문서 연결 설정</Button>}
              <Button type="button" variant="ghost" onClick={()=>{if(lessonMenu.current)lessonMenu.current.open=false;setAuthoringOptions(true);}}>문서 양식 및 참고 정보</Button>
              {tab==="lesson"&&<div ref={setLessonMenuHost}/>}
              <Button type="button" variant="ghost" onClick={()=>{if(lessonMenu.current)lessonMenu.current.open=false;onNavigate("review");}}>제출·출력 및 변경 이력</Button>
              {managesCourse&&<Button type="button" variant="ghost" disabled={dirty||dynamicDirty||busy} onClick={()=>{if(lessonMenu.current)lessonMenu.current.open=false;archiveCourse();}}>{course.archived?"보관 해제":"문서 보관"}</Button>}
            </div>
          </details>
          {!editable?<span className="scope-tag">{course.archived?"보관된 계획":"조회 전용"}</span>:dirty?<Button type="button" size="sm" disabled={busy||versionConflict} onClick={save}>저장</Button>:tab==="lesson"||dynamicDirty||dynamicSaving?<div ref={setLessonSaveHost}/>:<Button type="button" size="sm" disabled>저장</Button>}
        </div>
        </div>
        {!editable&&!course.archived&&course.visibility==="workspace"&&<p className="muted-small">
          이 문서는 조회 전용입니다. 공동작성하려면 기존 작성자에게 권한을 요청하세요.
        </p>}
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
        
        {missingClassMessage&&tab!=="lesson"&&tab!=="assessment"&&<div role="alert" className="notice notice-error">
          <p>{missingClassMessage}</p>
          {editable&&managesCourse&&<Button type="button" size="sm" variant="outline" disabled={dirty||busy||dynamicDirty} onClick={()=>setEditing(true)}>수업 설정 확인</Button>}
        </div>}
        {dirty &&
          (m.notice.error) &&
          !versionConflict &&
          !busy &&
          (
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
        {<Modal open={authoringOptions} onOpenChange={setAuthoringOptions} title="작성 설정 및 참고 정보" wide>
          <div className="teaching-school-format-strip no-print">
          <span>{schoolFormatState.kind==="loading"?"학교 공통 양식을 불러오는 중…":schoolFormatState.kind==="error"?"학교 공통 양식 조회 실패 · 모든 작성 항목을 표시합니다.":schoolFormat?"학교 공통 양식 · "+schoolFormat.name+" (v"+schoolFormatState.version+")":"공통 양식 미설정"}</span>
          {tab==="assessment"&&schoolFormat&&<label><input type="checkbox" checked={showAllFields} onChange={e=>setShowAllFields(e.target.checked)}/> 모든 작성 항목 표시</label>}
          <Button type="button" size="sm" variant="outline" disabled={schoolFormatState.kind==="loading"} onClick={refreshSchoolFormat}>양식 다시 불러오기</Button>
        </div>
          {tab === "lesson" && <p className="muted-small">교육과정 편성 시수는 참고용입니다. 단원별 계획 차시는 선택 입력이며, 실제 수업 가능 횟수와 비교하지 않습니다.</p>}
        </Modal>}

        <div hidden={tab !== "lesson"}>
          {course.semester === 0 && <div className="assessment-status-row"><label>교수학습 학기<select aria-label="교수학습 학기" value={lessonSemester} disabled={dynamicSaving} onChange={e=>{if(dynamicDirty&&!window.confirm("저장하지 않은 변경을 버릴까요?"))return;setDynamicDirty(false);setLessonSemester(Number(e.target.value));}}><option value={1}>1학기</option><option value={2}>2학기</option></select></label></div>}
          {assessmentScheduleIssues.filter(issue=>issue.semester===(course.semester||lessonSemester)).map((issue,i)=><p key={i} className="reference-warning" role="status">{issue.message}</p>)}
          {lessonReleaseError ? <div><p role="alert">{lessonReleaseError}</p><Button type="button" size="sm" variant="outline" onClick={retryLessonRelease}>작성표 다시 불러오기</Button></div> : !lessonTables ? <p role="status">저장된 교수학습 표를 불러오는 중…</p> :
            <DynamicLessonAuthor active={tab==="lesson"} controlsHost={lessonSaveHost} menuHost={lessonMenuHost} key={course.id+":"+(course.semester||lessonSemester)} context={c} course={course} semester={(course.semester||lessonSemester)===2?2:1} document={doc} tables={lessonTables}
              editable={editable&&!m.pending&&!dirty&&!submissionPending&&!referencePending&&!restorePending} onDirtyChange={setDynamicDirty} onSavingChange={setDynamicSaving}
              onSaved={(version,document,tables)=>{setDoc(document);setCourse(value=>({...value,version}));setLessonRelease({version,tables});}}/>}
          {dirty&&tab==="lesson"&&<p className="muted-small">평가계획 등 다른 변경을 먼저 저장해 주세요.</p>}
        </div>
        {tab === "assessment" && (
          <>
            {assessmentUndo&&editable&&!busy&&<div className="notice" role="status">평가 항목 또는 작성 내용을 삭제했습니다. <Button type="button" size="sm" variant="outline" onClick={()=>{change(assessmentUndo);setSelectedAssessment(null);}}>삭제 실행 취소</Button></div>}
            {assessmentScheduleIssues.filter(issue=>issue.semester===ev.semester).map((issue,i)=><p key={i} className="reference-warning" role="status">{issue.message}</p>)}
            {course.semester === 0 && <AnnualAssessmentOverview evaluations={doc.evaluations} onOpen={(semester,id)=>openAssessment(id,semester)}/>}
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
              lessonLinkSource={lessonTables&&!lessonReleaseError?(lessonTables.some(plan=>plan.semester===ev.semester)?"table":"legacy"):"loading"}
              onOpenLessonPlan={()=>{setLessonSemester(ev.semester);onNavigate("lesson");}}
              editable={editable && !busy}
              onChange={(next, undoable) =>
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
                }, undoable)
              }
            />
          </>
        )}
        {tab === "review" && (
          <>
            <TeachingSubmissionPanel course={course} document={doc} rows={c.teaching!.submissions} deadlines={c.teachingDeadlines?.deadlines} author={(course.owner_id === c.userId || assigned) && !course.archived} blocked={busy || versionConflict || !lessonTables || !!lessonReleaseError} dirty={dirty || dynamicDirty} errors={issues.filter(i => i.level === "오류").length} checks={issues.filter(i => i.level !== "오류").length} onBusyChange={setSubmissionPending} />
            <Disclosure compact className="teaching-legacy-status" label="계획 확정 및 연동 기준">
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
              lessonTables={lessonTables ?? undefined}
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
        {headerInput.kind==="error"&&(tab==="review"||tab==="document")&&
          <p role="alert" className="notice notice-error">문서 기본 정보를 불러오지 못했습니다. 새로고침 후 출력하세요.</p>}
        {tab === "document" && (
          <>
          <div className="teaching-document-actions"><Button variant="outline" onClick={() => onNavigate("review")}>제출·출력으로 돌아가기</Button></div>
          <TeachingPrint
            context={c}
            course={course}
            document={reportDocument}
            lessonTables={lessonTables ?? undefined}
            headerInput={headerInput}
            formatInput={formatInput}
            policyInput={policyInput}
            dirty={dirty || dynamicDirty}
            mode="both"
            preview
          />
          </>
        )}

        <Modal
          open={editing}
          onOpenChange={setEditing}
          title="문서 연결 및 권한 설정"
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
            initialIds={editorPreset} key={course.id+":"+course.version+":"+editorPreset.join(",")} onDone={() => {setCollaborating(false);setEditorPreset([]);}}
          />
        </Modal>
      </div>
      {tab !== "submissions" && <TeachingPrint
        context={c}
        course={course}
        document={reportDocument}
        lessonTables={lessonTables ?? undefined}
        headerInput={headerInput}
        formatInput={formatInput}
        policyInput={policyInput}
        dirty={dirty || dynamicDirty}
        mode={printMode}
      />}
    </>
  );
}

function CourseEditors({
  context,
  course,
  onDone,
  initialIds=[],
}: {
  context: Context;
  course: Row<"teaching_courses">;
  onDone: () => void;
  initialIds?:string[];
}) {
  const mutation = useMutation();
  const assigned = new Set(context.teaching!.editors.filter(editor=>editor.course_id===course.id).map(editor=>editor.user_id));
  const [selected,setSelected]=useState<string[]>(()=>[...new Set([...assigned,...initialIds.filter(id=>id!==course.owner_id&&context.members.some(m=>m.user_id===id))])]);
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
