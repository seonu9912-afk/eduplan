"use client";
import { compareTeachingSubjects } from "@/lib/teaching-subject-order";
import { ReaderMoreMenu, ReaderViewSegment, ReaderYearPicker } from "../reader-controls";
import "../reader-controls.css";
import { PageToolbar, ToolbarGroup, ToolbarIconGroup, ToolbarIconButton } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { Disclosure } from "@/components/ui/disclosure";
import "./teaching-display.css";
import { canPlan } from "@/lib/planning-completion";
import {
  teachingSetupSuggestions,
  type TeachingSetupTarget,
} from "@/lib/teaching-targets";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  ArrowLeft,
  Plus,
  Settings2,
  ClipboardList,
  FileText,
  Inbox,
  Printer,
  LayoutGrid,
  List,
} from "lucide-react";
import { ManagementTabs } from "@/components/ui/management-tabs";
import { Button } from "@/components/ui/button";
import { Empty, Modal } from "@/components/common";
import { archiveTeachingCourse } from "@/app/teaching-actions";
import { teachingDocumentSchema } from "@/lib/teaching";
import type { Context, Row } from "@/lib/models";
import { CourseForm } from "./course-form";
import { QuickDocumentForm } from "./quick-document-form";
import { ReceivedWritingRequests } from "./writing-request-panel";
import { SchoolTeachingReview } from "./school-review";
import { SubmissionManagement } from "./submission-management";
import { SchoolAssessmentRulesPanel } from "./school-assessment-rules-panel";
import { SchoolAssessmentPolicyPanel } from "./school-assessment-policy-panel";
import { SchoolTeachingFormatPanel } from "./school-teaching-format-panel";
import { SchoolCrossCurricularPanel } from "./school-cross-curricular-panel";
import { CourseEditor, type TeachingTab as Tab } from "./course-editor";
const tabs: [Tab, string][] = [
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
  readOnly = false,
}: {
  context: Context;
  initialSubmissionCourse?: string;
  initialManage?: boolean;
  readOnly?: boolean;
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
          <label>학년도 <select className="ep-period-select" aria-label={visibleTab === "format" ? "공통 양식 학년도" : visibleTab === "policy" ? "공통 평가 방침 학년도" : "의무교육·범교과 학년도"} disabled={rulesSaving} value={c.year.year} onChange={event=>{
            if (!canLeave()) return;
            changed(false);
            router.push(`/app/${c.workspace.id}/teaching?year=${event.target.value}&view=manage`);
          }}>{c.years.map(y=><option key={y.id} value={y.year}>{y.year}학년도</option>)}</select></label>
        </div>}
        {visibleTab === "cross" ? <SchoolCrossCurricularPanel key={c.workspace.id+":"+c.year.id} context={c} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving} onOpenCourse={id=>{if(rulesSaving||!canLeave())return;changed(false);setFilters(old=>({...old,semester:"",grade:"",subject:"",classId:"",ownership:"all",archived:false}));setReturnTab("overview");setSelected(id);setTab("lesson");}} onRefresh={()=>router.refresh()}/> : visibleTab === "format" ? <SchoolTeachingFormatPanel context={c} key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} years={c.years} onDirtyChange={changed} onSavingChange={setRulesSaving}/> : visibleTab === "policy" ? <SchoolAssessmentPolicyPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving}/> : <SchoolAssessmentRulesPanel key={c.workspace.id+":"+c.year.id} workspace={c.workspace.id} yearId={c.year.id} year={c.year.year} onDirtyChange={changed} onSavingChange={setRulesSaving} yearControl={<select className="ep-period-select" aria-label="평가 운영 기준 학년도" disabled={rulesSaving} value={c.year.year} onChange={event=>{
            if (!canLeave()) return;
            changed(false);
            router.push(`/app/${c.workspace.id}/teaching?year=${event.target.value}&view=manage`);
          }}>{c.years.map(y=><option key={y.id} value={y.year}>{y.year}학년도</option>)}</select>}/>}
      </div>
    </div>
  );
  const canCreate=!!c.year&&!readOnly;
  const canAdvancedCreate=c.role==="admin"||canPlan(c,"assessment")||(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId).length===1;
  const suggestions=creating?teachingSetupSuggestions(c):[];
  const shownCourses=courses.filter(p=>!courseQuery.trim()||[p.subject_name,p.teacher_name,p.grade+"학년"].join(" ").toLocaleLowerCase("ko").includes(courseQuery.trim().toLocaleLowerCase("ko"))).sort((a,b)=>a.grade-b.grade||compareTeachingSubjects(a.subject_name,b.subject_name)||a.teacher_name.localeCompare(b.teacher_name,"ko")||a.semester-b.semester||a.id.localeCompare(b.id));
  const hasSearchConditions = !!(courseQuery.trim() || filters.grade || filters.classId || filters.subject || filters.semester);
  const clearSearchConditions = () => {
    setCourseQuery("");
    // Keep the user's ownership and archive scope when broadening a search.
    filter({ semester: "", grade: "", subject: "", classId: "" });
  };
  const removableCourses=readOnly?[]:shownCourses.filter(p=>p.owner_id===c.userId||(canReview&&p.visibility==="workspace"&&canPlan(c,"assessment")));
  const selectedRemovable=removableCourses.filter(p=>selectedPlans.includes(p.id));
  const stopPlanSelection=()=>{setPlanSelectionMode(false);setSelectedPlans([]);};
  const removePlans=async()=>{
    if(readOnly||planRemoving||!selectedRemovable.length)return;
    const restore=filters.archived;
    if(!window.confirm(restore?`선택한 ${selectedRemovable.length}개 계획을 복원할까요?`:`선택한 ${selectedRemovable.length}개 계획을 현재 목록에서 제거할까요? 작성 내용과 제출 이력은 유지되며 검색 필터의 보관된 수업에서 복원할 수 있습니다.`))return;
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
        {readOnly&&<p className="muted-small" role="status">모바일에서는 문서를 조회할 수 있습니다. 작성 및 수정은 PC에서 이용해 주세요.</p>}
        {canReview && !isEditor && <TeachingManagementNav value={visibleTab} onChange={changeManagementTab} disabled={rulesSaving} />}
        {!isEditor && visibleTab!=="overview" && <>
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
              className="ep-period-select" aria-label="수업 학년도"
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
              className="ep-period-select ep-period-select-secondary" aria-label="수업 학기 필터"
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
        {isEditor&&<PageToolbar className="teaching-document-navigation" data-lesson-layout="compact" data-teacher-document={!canReview?"":undefined}>
          <div className="teaching-document-navigation-title">
            <Button type="button" variant="ghost" size="sm" onClick={closeDocument}><ArrowLeft aria-hidden="true"/> {canReview?(returnTab==="submissions"?"제출 목록":"문서 목록"):"과목 선택"}</Button>
            {course&&<div className="teaching-document-navigation-name"><strong className="ep-page-toolbar-title">{course.grade}학년 {course.subject_name}</strong><span>{c.year?.year}학년도 · {period(course.semester)} · {course.visibility==="private"?"개인 문서":"학교 공유"}{course.archived?" · 보관됨":""}</span></div>}
          </div>
          {course&&<nav className="teaching-tabs teaching-document-tabs ep-page-tabs" data-arrow-axis="horizontal" aria-label="문서 편집 메뉴">
            {tabs.filter(([id])=>canReview||id!=="review").map(([id,label])=><button type="button" key={id} aria-pressed={visibleTab===id||(id==="review"&&visibleTab==="document")} onClick={()=>setTab(id)}>{label}</button>)}
          </nav>}
          {!canReview&&course&&<ToolbarIconGroup className="teaching-document-output" aria-label="문서 도구">
            <ToolbarIconButton aria-label="제출·출력" aria-pressed={visibleTab==="review"||visibleTab==="document"} onClick={()=>setTab("review")}><Printer aria-hidden="true"/></ToolbarIconButton>
          </ToolbarIconGroup>}
        </PageToolbar>}
        {visibleTab === "submissions" ? (
          <><SubmissionManagement context={c} initialSemester={filters.semester} /><SchoolTeachingReview context={c} openPlan={(id) => select(id, "review")} /></>
        ) : visibleTab === "overview" ? (
          <section className={canReview?"teaching-overview teaching-school-overview":"teaching-overview"}>
            <PageToolbar className="teaching-library-tools" slots={{
              period:<div className="ep-period-select-group" aria-label="수업 조회 기간">
                  <ReaderYearPicker label="수업 학년도" value={c.year.year} years={c.years.map(y=>y.year)} onChange={year=>{if(canLeave()){changed(false);router.push(`/app/${c.workspace.id}/teaching?year=${year}${initialManage?"&view=manage":""}`);}}}/>
                  <select className="ep-period-select ep-period-select-secondary" aria-label="수업 학기 필터" value={filters.semester} onChange={e=>filter({semester:e.target.value})}><option value="">전체 학기</option><option value="1">1학기</option><option value="2">2학기</option><option value="0">연간</option></select>
                </div>,
              search:<SearchField className="teaching-course-search" aria-label="교과·담당 교사 검색" placeholder="교과·담당 교사 검색" value={courseQuery} onChange={e=>setCourseQuery(e.target.value)}
                  filters={[
                    {id:"grade",label:"학년",value:filters.grade,options:libraryGrades.map(grade=>({value:String(grade),label:grade+"학년"})),onChange:value=>filter({grade:value,classId:""})},
                    {id:"subject",label:"과목",value:filters.subject,options:[...new Set(data.courses.map(p=>p.subject_name))].sort(compareTeachingSubjects).map(name=>({value:name,label:name})),onChange:value=>filter({subject:value})},
                    {id:"class",label:"학급",value:filters.classId,options:c.classes.filter(cl=>!filters.grade||cl.grade===Number(filters.grade)).map(cl=>({value:cl.id,label:cl.grade+"학년 "+cl.class_number+"반"})),onChange:value=>filter({classId:value})},
                    ...(canReview?[{id:"ownership",label:"열람 범위",value:filters.ownership==="mine"?"mine":"",options:[{value:"mine",label:"내 담당 수업"}],allLabel:"학교 공유 포함",onChange:(value:string)=>filter({ownership:value||"all"})}]:[]),
                    {id:"archived",label:"보관 여부",value:filters.archived?"archived":"",options:[{value:"archived",label:"보관된 수업"}],allLabel:"현재 수업",onChange:value=>filter({archived:value==="archived"})}
                  ]} onResetFilters={()=>filter({grade:"",subject:"",classId:"",ownership:canReview?"all":"mine",archived:false})}/>,
              menu:<ReaderViewSegment variant="page" className="teaching-library-view" label={canReview?"문서 보기 방식":"과목 보기 방식"} options={[{value:"cards",label:"카드형",icon:<LayoutGrid size={15} aria-hidden="true"/>},{value:"list",label:"목록형",icon:<List size={15} aria-hidden="true"/>}] as const} value={libraryLayout} onChange={setLibraryLayout}/>,
              icons:canCreate && !filters.archived && (canReview||filters.ownership==="mine") && (
            <ToolbarIconGroup aria-label="계획 도구"><ToolbarIconButton aria-label={canReview?"새 문서":"계획 작성"} title={canReview?"새 문서":"계획 작성"}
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
              <Plus size={18}/>
            </ToolbarIconButton></ToolbarIconGroup>
          ),
              more:removableCourses.length>0&&!planSelectionMode&&<ReaderMoreMenu label="계획 더보기">{close=><Button type="button" size="sm" variant="ghost" disabled={planRemoving} onClick={()=>{close();setPlanSelectionMode(true);}}>{filters.archived?"계획 복원 선택":"계획 제거 선택"}</Button>}</ReaderMoreMenu>,
            }}/>
            <PageToolbar className="section-title teaching-overview-heading">
              <div>
                <h2>
                  {canReview ? "학교 계획 문서" : filters.archived?"보관된 계획":"담당 교과목"} <span>{shownCourses.length}</span>
                </h2>
                {canReview&&<p>학교의 교수학습·평가계획을 확인하고 관리합니다.</p>}
              </div>
            </PageToolbar>
            {!readOnly&&!canReview&&c.workspace.kind==="school"&&filters.ownership==="mine"&&!filters.archived&&<ReceivedWritingRequests context={c} onOpen={id=>{setFilters(old=>({...old,semester:"",grade:"",subject:"",classId:"",archived:false,ownership:"mine"}));setReturnTab("overview");setSelected(id);setTab("lesson");}}/>}
            {!readOnly&&planSelectionMode&&<ToolbarGroup className="teaching-library-tools teaching-selection-tools">
              <Button type="button" size="sm" variant="secondary" disabled={planRemoving} onClick={stopPlanSelection}>선택 취소</Button>
              {planSelectionMode&&<><label><input type="checkbox" disabled={planRemoving} checked={removableCourses.length>0&&selectedRemovable.length===removableCourses.length} onChange={e=>setSelectedPlans(e.target.checked?removableCourses.map(p=>p.id):[])}/> 전체 선택</label><Button type="button" size="sm" variant={filters.archived?"soft":"destructive"} disabled={planRemoving||!selectedRemovable.length} onClick={()=>void removePlans()}>{planRemoving?"처리 중…":`${selectedRemovable.length}개 ${filters.archived?"복원":"목록에서 제거"}`}</Button></>}
            </ToolbarGroup>}
            {planRemovalNotice&&<p role="status" className="notice">{planRemovalNotice}</p>}
            {!shownCourses.length ? (
              <Empty
                icon={<BookOpen />}
                title={hasSearchConditions ? "선택 조건에 맞는 계획이 없습니다"
                  : filters.archived ? "보관된 문서가 없습니다"
                  : filters.ownership === "all" ? "학교 공유 문서가 없습니다"
                  : readOnly ? "조회할 계획이 없습니다" : "작성할 교과목을 선택하세요"}
                description={hasSearchConditions ? "검색어와 학기·학년·과목·학급 조건을 지우고 다시 조회할 수 있습니다."
                  : filters.archived ? "검색 필터에서 현재 수업으로 돌아갈 수 있습니다."
                  : readOnly ? "계획 작성은 PC에서 이용해 주세요."
                  : canReview ? "학교 공유 계획을 직접 등록할 수 있습니다."
                  : "학년·기간·교과명만 선택해 개인 문서를 시작할 수 있습니다."}
                action={<ToolbarGroup>
                  {hasSearchConditions && <Button type="button" variant="outline" disabled={planRemoving}
                    onClick={clearSearchConditions}>검색 조건 초기화</Button>}
                  {canCreate && !filters.archived && (canReview || filters.ownership === "mine") && !courseQuery.trim() && (
                    <Button type="button" disabled={planRemoving} onClick={() => {if(canLeave()){setInitialTarget(undefined);setCreating(true);}}}>
                      {canReview ? "첫 문서 만들기" : "과목 선택 후 계획 작성"}
                    </Button>
                  )}
                </ToolbarGroup>}
              />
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
                      if(!readOnly&&planSelectionMode)return <label key={p.id} className="teaching-course-card"><span className="teaching-course-card-title"><input type="checkbox" disabled={planRemoving||!removableCourses.some(v=>v.id===p.id)} checked={selectedPlans.includes(p.id)} onChange={e=>setSelectedPlans(ids=>e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/><strong>{p.subject_name}</strong></span><span className="teaching-course-card-meta">{period(p.semester)} · {p.teacher_name} · {scope}</span><span className="teaching-course-card-status">{status}</span></label>;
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
          readOnly={readOnly}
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
