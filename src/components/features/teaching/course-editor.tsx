"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ReaderMoreMenu } from "../reader-controls";
import { Disclosure } from "@/components/ui/disclosure";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { Button } from "@/components/ui/button";
import { alertDialog, confirmDialog } from "@/components/ui/feedback-dialog";
import { InlineNotice, Modal, useMutation } from "@/components/common";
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
import { projectOperatingPlan,type PlanTable } from "@/lib/operating-plan";
import { formatProjectedUnits } from "@/lib/teaching-calendar-grid";
import type { ReportFormatInput } from "@/lib/teaching-report";
import { RecoveryDraft,type RecoveryLesson } from "./recovery-draft";
import { TeachingConnections } from "./teaching-connections";
import { CourseStandardTrace } from "./course-standard-trace";
import { ReportFormatEditor } from "./report-format-editor";
import { CourseForm } from "./course-form";
import { TeachingDocumentHeader } from "./document-header";
import { DynamicLessonAuthor, type LessonMenuHost, type LessonActions } from "./dynamic-lesson-author";
import { AssessmentReader } from "./assessment-reader";
import { AssessmentPlan } from "./assessment-plan";
import { jumpToPlan } from "./operating-plan";
import { AnnualAssessmentOverview } from "./assessment-composition";
import { ReferencePanel } from "./reference-panel";
import { TeachingReview } from "./review";
import { TeachingSubmissionPanel } from "./submission-panel";
import { TeachingPrint } from "./teaching-print";
import { useReportSchoolPolicy } from "./use-report-school-policy";
import { useSchoolTeachingFormat } from "./use-school-teaching-format";

export type TeachingTab =
  | "overview"
  | "lesson"
  | "assessment"
  | "review"
  | "document"
  | "submissions"
  | "rules"
  | "policy"
  | "format"
  | "cross";

const period = (s: number) => (s ? `${s}학기` : "연간");

export function CourseEditor({
  context: c,
  course: serverCourse,
  tab,
  managementView = false,
  readOnly = false,
  onDirtyChange,
  onNavigate,
}: {
  context: Context;
  course: Row<"teaching_courses">;
  tab: TeachingTab;
  managementView?: boolean;
  readOnly?: boolean;
  onNavigate: (tab: TeachingTab) => void;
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
    // A tab may remount before its first effect has committed a request.
    queueMicrotask(()=>{
      if(cancelled)return;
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
    });
    return()=>{cancelled=true;clearTimeout(timeout);request.abort();};
  },[course.id,course.version,lessonRetry,releaseIsCurrent]);
  const retryLessonRelease=()=>{setLessonRelease(null);setLessonRetry(n=>n+1);};
  const [compareConflict,setCompareConflict]=useState(false);
  const [recoveryLesson,setRecoveryLesson]=useState<RecoveryLesson>();
  const [liveTable,setLiveTable]=useState<PlanTable|null>(null);
  const [dynamicDirty,setDynamicDirty]=useState(false);
  const [assessmentFeedback,setAssessmentFeedback]=useState<HTMLDivElement|null>(null);
  const lessonActions=useRef<LessonActions>(null);
  const [lessonTarget,setLessonTarget]=useState("");
  const [previewOrigin,setPreviewOrigin]=useState<TeachingTab>("lesson");
  const [headerEditing,setHeaderEditing]=useState(false);
  const [lessonSaveHost,setLessonSaveHost]=useState<HTMLDivElement|null>(null),[lessonMenuHost,setLessonMenuHost]=useState<LessonMenuHost|null>(null);
  const [editorPreset,setEditorPreset]=useState<string[]>([]);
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
    !readOnly && (course.owner_id === c.userId ||
      (managementView && course.visibility === "workspace" && canPlan(c, "assessment")));
  const assigned =
    course.visibility === "workspace" &&
    (c.teaching!.editors.some(
      (editor) => editor.course_id === course.id && editor.user_id === c.userId,
    ) || !!c.operations?.directory.some((teacher) => teacher.id === course.teacher_id && teacher.user_id === c.userId));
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
    if(readOnly)return;
    const normalized = reconcileAssessmentLinks(next);
    if (JSON.stringify(normalized.units) !== JSON.stringify(doc.units)) {
      if (doc.lesson_status === "확정") normalized.lesson_status = "작성 중";
      normalized.evaluations = normalized.evaluations.map(e =>
        e.status === "확정" ? {...e, status:"작성 중"} : e,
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
  const baseBusy = m.pending || referencePending || restorePending || submissionPending || dynamicSaving;
  const busy=baseBusy||headerEditing;
  const manageEditors=(ids:string[]=[])=>{setEditorPreset(ids);setCollaborating(true);};
  const archiveCourse=async ()=>{if(dirty||dynamicDirty||busy||!managesCourse)return;if((await confirmDialog(course.archived?"보관을 해제할까요?":"수업을 보관할까요? 내용과 이력은 유지됩니다.")))m.execute(()=>archiveTeachingCourse(course.id,course.version,!course.archived),saved,"수업 보관 상태를 변경했습니다.");};
  const ev =
    doc.evaluations.find((v) => v.semester === lessonSemester) ??
    doc.evaluations[0];
  const calendar = linkedTeachingCalendar(c, course.semester, course.grade);

  const term=(course.semester||lessonSemester)===2?2:1;
  const localLesson=useMemo<RecoveryLesson|undefined>(()=>recoveryLesson??(dynamicDirty&&liveTable?{semester:term,table:liveTable}:undefined),[recoveryLesson,dynamicDirty,term,liveTable]);
  const live=dynamicDirty&&liveTable&&lessonTables?projectOperatingPlan(doc,liveTable,lessonTables,term,course.semester,c.semesters):null;
  const reportTables:LessonTables|undefined=live&&lessonTables&&liveTable?
    [...lessonTables.filter(t=>t.semester!==term),{semester:term,table:liveTable}].sort((a,b)=>a.semester-b.semester) as LessonTables:lessonTables??undefined;
  const projected = live??{
    ...doc,
    units: lessonTables?.length ? doc.units : formatProjectedUnits(calendar.weeks, doc.units),
  };
  const reportDocument = live??(
    doc.lesson_status === "확정" || lessonTables?.length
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
  const assessmentScheduleIssues=assessmentPlanTimingIssues(projected);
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
  const save = async () => {
    if (readOnly || dynamicSaving || dynamicDirty || recoveryLesson) return;
    const confirm =
      doc.lesson_status === "확정" ||
      doc.evaluations.some((v) => v.status === "확정");
    if (
      confirm &&
      !(await confirmDialog(`확정은 EduPlan 내부 관리 상태이며 학교의 공식 심의·결재를 대체하지 않습니다. 현재 점검 ${issues.length}건을 확인하고 저장할까요?`,))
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
    (dirty || dynamicDirty) && serverCourse.version > course.version && !m.pending && !dynamicSaving;
  const print = (mode: "lesson" | "assessment") => {
    if (headerInput.kind!=="ready" || (mode === "lesson" && (!lessonTables || lessonReleaseError)) || formatInput.kind !== "ready" || (mode === "assessment" && policyInput.kind !== "ready")) return;
    flushSync(() => setPrintMode(mode));
    window.print();
  };
  const switchTerm=(next:number)=>{
    if(course.semester!==0||next===term)return true;
    if(dynamicDirty||dynamicSaving){
      void alertDialog({
        title: "주차표를 먼저 저장해 주세요",
        description: "현재 학기의 주차표를 저장한 후 학기를 변경할 수 있습니다.",
      });
      return false;
    }
    setLessonSemester(next);
    setSelectedAssessment(null);
    setLiveTable(null);
    setLessonTarget("");
    return true;
  };
  const openLesson=(id:string)=>{
    const unit=projected.units.find(u=>u.id===id);
    const targetTerm=reportTables?.find(v=>v.table.rows.some(row=>row.id===id))?.semester ??
      (unit?unitTerm(unit,course.semester,c.semesters):undefined);
    if(targetTerm&&!switchTerm(targetTerm))return;
    setLessonTarget(id);
    onNavigate("lesson");
  };
  useEffect(()=>{
    if(tab!=="lesson"||!liveTable||!lessonTarget)return;
    const frame=requestAnimationFrame(()=>{
      jumpToPlan("lesson-"+lessonTarget);
      setLessonTarget("");
    });
    return ()=>cancelAnimationFrame(frame);
  },[tab,liveTable,lessonTarget]);
  const openAssessment=(id:string,semester:number)=>{
    if(!switchTerm(semester))return;
    flushSync(()=>{
      setSelectedAssessment(id);
      onNavigate("assessment");
    });
    jumpToPlan((canAuthor?"op-":"assessment-")+id);
  };
  const lessonSource=lessonReleaseError?{error:lessonReleaseError,retry:retryLessonRelease}:
    !lessonTables?"loading":reportTables?.some(plan=>plan.semester===term)?"table":"legacy";
  const termIssues=assessmentScheduleIssues.filter(issue=>issue.semester===term);
  const assessmentTab=tab==="assessment";
  const isAuthorTab=tab==="lesson"||assessmentTab;
  const semesterLabel=assessmentTab?"평가 학기":"교수학습 학기";
  const showPreview=(origin:TeachingTab)=>{setPreviewOrigin(origin);onNavigate("document");};
  return (
    <>
      <div
        className={`teaching-screen ${tab === "overview" || tab === "submissions" ? "teaching-editor-hidden" : ""}`} data-authoring={tab === "lesson" || tab === "assessment" ? "" : undefined} data-lesson-layout="compact" data-work-stage={tab} data-mobile-reader={readOnly || undefined}
      >
        <PageToolbar className="teaching-document-workhead">
          {<TeachingDocumentHeader key={course.id} compact context={c} course={course} editable={managesCourse&&!course.archived} blocked={dirty||dynamicDirty||baseBusy||serverCourse.version>course.version} pending={m.pending} onEditing={setHeaderEditing} onSave={saveHeader} onManageEditors={managesCourse&&!course.archived&&course.visibility==="workspace"?manageEditors:undefined}/>}
        <ToolbarGroup className="teaching-lesson-main-actions">
          <ReaderMoreMenu label="문서 더보기">
            {close => <>
              {managesCourse&&!course.archived&&<Button type="button" variant="ghost" disabled={dirty||dynamicDirty||busy} onClick={()=>{close();setEditing(true);}}>문서 연결 설정</Button>}
              <Button type="button" variant="ghost" onClick={()=>{close();setAuthoringOptions(true);}}>문서 양식 및 참고 정보</Button>
              {tab==="lesson"&&<LessonMenuSlot close={close} onHost={setLessonMenuHost}/>}
              <Button type="button" variant="ghost" onClick={()=>{close();onNavigate("review");}}>제출·출력 및 변경 이력</Button>
              {managesCourse&&<Button type="button" variant="ghost" disabled={dirty||dynamicDirty||busy} onClick={()=>{close();archiveCourse();}}>{course.archived?"보관 해제":"문서 보관"}</Button>}
            </>}
          </ReaderMoreMenu>
          {!editable?<span className="scope-tag" data-archived={course.archived || undefined}>{course.archived?"보관된 계획":"조회 전용"}</span>:isAuthorTab?null:dirty&&!dynamicDirty?<Button type="button" size="sm" disabled={busy||versionConflict} onClick={save}>저장</Button>:dynamicDirty||dynamicSaving?<div ref={setLessonSaveHost}/>:<Button type="button" size="sm" disabled>저장</Button>}
        </ToolbarGroup>
        </PageToolbar>
        {!readOnly && !editable && !course.archived && course.visibility === "workspace" && (
          <p className="muted-small">
            이 문서는 조회 전용입니다. 공동작성하려면 기존 작성자에게 권한을 요청하세요.
          </p>
        )}
        <RecoveryDraft
          key={`${c.userId}:${c.workspace.id}:${course.id}`}
          userId={c.userId}
          workspaceId={c.workspace.id}
          courseId={course.id}
          version={course.version}
          document={doc}
          dirty={dirty||dynamicDirty}
          lesson={localLesson}
          editable={editable}
          onRestore={(value,lesson) =>{
            if(lesson){
              setLessonSemester(lesson.semester);
              setRecoveryLesson(lesson);setDynamicDirty(true);setLiveTable(lesson.table);onNavigate("lesson");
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
            <Button type="button" variant="outline" size="sm" onClick={()=>setCompareConflict(true)}>현재 입력과 서버 저장본 비교</Button>
          </p>
        )}
        {versionConflict&&<Modal open={compareConflict} onOpenChange={setCompareConflict} title="변경된 계획 비교" wide>
          <p>현재 입력은 유지됩니다. 두 버전을 확인한 후 필요한 문장을 복사하세요.</p>
          <div className="mobile-recovery-diff">
            <section><h3>내 입력 · 기준 v{course.version}</h3><pre>{JSON.stringify(projected,null,2)}</pre></section>
            <section><h3>서버 저장본 · v{serverCourse.version}</h3><pre>{JSON.stringify(c.teaching!.plans.find(p=>p.course_id===course.id)?.document,null,2)}</pre></section>
          </div>
        </Modal>}
        {<Modal open={authoringOptions} onOpenChange={setAuthoringOptions} title="작성 설정 및 참고 정보" wide>
          <div className="teaching-school-format-strip no-print">
          <span>{schoolFormatState.kind==="loading"?"학교 공통 양식을 불러오는 중…":schoolFormatState.kind==="error"?"학교 공통 양식 조회 실패 · 모든 작성 항목을 표시합니다.":schoolFormat?"학교 공통 양식 · "+schoolFormat.name+" (v"+schoolFormatState.version+")":"공통 양식 미설정"}</span>
          {tab==="assessment"&&schoolFormat&&<label><input type="checkbox" checked={showAllFields} onChange={e=>setShowAllFields(e.target.checked)}/> 모든 작성 항목 표시</label>}
          <Button type="button" size="sm" variant="outline" disabled={schoolFormatState.kind==="loading"} onClick={refreshSchoolFormat}>양식 다시 불러오기</Button>
        </div>
          {tab === "lesson" && <p className="muted-small">교육과정 편성 시수는 참고용입니다. 단원별 계획 차시는 선택 입력이며, 실제 수업 가능 횟수와 비교하지 않습니다.</p>}
        </Modal>}

        {assessmentTab&&course.semester===0&&<AnnualAssessmentOverview evaluations={doc.evaluations} onOpen={(semester,id)=>openAssessment(id,semester)}/>}
        {isAuthorTab&&course.semester===0&&<div className="assessment-status-row">
          <label>{semesterLabel}<select aria-label={semesterLabel} value={term} disabled={dynamicSaving||dynamicDirty} onChange={e=>switchTerm(Number(e.target.value))}>
            <option value={1}>1학기</option><option value={2}>2학기</option>
          </select></label>
          {dynamicDirty&&<p className="muted-small">주차표를 저장하면 다른 학기로 이동할 수 있습니다.</p>}
        </div>}
        {isAuthorTab&&canAuthor&&lessonTables&&!lessonReleaseError&&termIssues.length>0&&
          <Disclosure compact label={"수업 연계 확인 "+termIssues.length+"건"}>
            {termIssues.map((issue,i)=><p key={i} className="reference-warning">{issue.message}</p>)}
          </Disclosure>}
        <div hidden={tab !== "lesson"}>
          {lessonReleaseError ? <div><p role="alert">{lessonReleaseError}</p><Button type="button" size="sm" variant="outline" onClick={retryLessonRelease}>작성표 다시 불러오기</Button></div> : !lessonTables ? <p role="status">저장된 교수학습 표를 불러오는 중…</p> :
            <DynamicLessonAuthor feedbackHost={assessmentTab?assessmentFeedback:null} actions={lessonActions} active={isAuthorTab} controlsHost={lessonSaveHost} menuHost={lessonMenuHost} key={course.id+":"+(course.semester||lessonSemester)} context={c} course={course} semester={(course.semester||lessonSemester)===2?2:1} document={doc} tables={lessonTables}
              onLiveTable={setLiveTable} recoveryTable={recoveryLesson?.table} onRecovered={setRecoveryLesson}
              flow={canAuthor?{dirty,onChange:change,format:formatInput,
                onAssessment:id=>openAssessment(id,term),onReview:()=>onNavigate("review")}:undefined}
              editable={editable&&!m.pending&&!versionConflict&&!submissionPending&&!referencePending&&!restorePending} onDirtyChange={setDynamicDirty} onSavingChange={setDynamicSaving}
              onSaved={(version,document,tables)=>{setDynamicDirty(false);setLiveTable(null);setDirty(false);setDoc(document);setCourse(value=>({...value,version}));setLessonRelease({version,tables});}}/>}
        </div>
        {canAuthor?<div hidden={!assessmentTab}>
          <div ref={setAssessmentFeedback}/>
          <AssessmentPlan active={assessmentTab} key={term} context={c} course={course} semester={term} doc={doc} projected={projected}
            table={lessonTables&&!lessonReleaseError?liveTable:null} lessonSource={lessonSource}
            onTable={table=>lessonActions.current?.replaceTable(table)} onChange={change} onLesson={openLesson} onAssessment={openAssessment}
            disabled={!editable||busy||versionConflict} changed={dirty||dynamicDirty}
            save={()=>{if(dynamicDirty)void lessonActions.current?.save();else save();}}
            policy={policyInput} format={formatInput} showAllFields={showAllFields} onRefreshPolicy={refreshPolicy}
            onReview={()=>onNavigate("review")} onPreview={()=>showPreview("assessment")}/>
        </div>:assessmentTab&&<AssessmentReader context={c} course={course} value={ev} units={projected.units}
          timingIssues={termIssues.map(issue=>issue.message)}
          schoolFormat={schoolFormat} showAllFields={showAllFields} policyInput={policyInput} onRefreshPolicy={refreshPolicy}
          selectedId={selectedAssessment} onSelect={setSelectedAssessment}
          calendar={linkedTeachingCalendar(c,term,course.grade)} onOpenLesson={openLesson}
          lessonLinkSource={lessonSource} onOpenLessonPlan={()=>onNavigate("lesson")}/>}
        {tab === "review" && (
          <>
            <TeachingSubmissionPanel course={course} document={doc} rows={c.teaching!.submissions} deadlines={c.teachingDeadlines?.deadlines} author={!readOnly && (course.owner_id === c.userId || assigned) && !course.archived} blocked={busy || versionConflict || !lessonTables || !!lessonReleaseError} dirty={dirty || dynamicDirty} errors={issues.filter(i => i.level === "오류").length} checks={issues.filter(i => i.level !== "오류").length} onBusyChange={setSubmissionPending} />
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
            <CourseStandardTrace doc={projected} standards={c.teaching!.standards} weeks={calendar.weeks} terms={c.semesters} onOpenLesson={openLesson} onOpenAssessment={openAssessment}/>
            <Disclosure compact label="교수학습·평가 연계 확인">
            <TeachingConnections
              doc={projected}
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
              onPreview={() => showPreview("lesson")}
              onLocate={(issue) => {
                if (issue.assessment_id)
                  openAssessment(
                    issue.assessment_id,
                    issue.semester ?? lessonSemester,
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
          <div className="teaching-document-actions"><Button variant="outline" onClick={() => onNavigate(previewOrigin)}>{previewOrigin==="assessment"?"평가계획":"교수학습계획"}으로 돌아가기</Button><Button variant="outline" onClick={() => onNavigate("review")}>제출·출력으로 돌아가기</Button></div>
          <TeachingPrint
            context={c}
            course={course}
            document={reportDocument}
            lessonTables={reportTables}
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
          open={!readOnly&&editing}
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
          open={!readOnly&&collaborating}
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
        lessonTables={reportTables}
        headerInput={headerInput}
        formatInput={formatInput}
        policyInput={policyInput}
        dirty={dirty || dynamicDirty}
        mode={printMode}
      />}
    </>
  );
}

// The editor renders its own actions through a portal. Share the menu's close
// callback with that portal without tying the editor to the trigger's markup.
function LessonMenuSlot({close, onHost}: {close: () => void; onHost: (host: LessonMenuHost | null) => void}) {
  const bind = useCallback((element: HTMLDivElement | null) => {
    onHost(element ? {element, close} : null);
  }, [close, onHost]);
  return <div ref={bind} className="ep-page-more-actions"/>;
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
      onSubmit={async (event) => {
        event.preventDefault();
        if(!valid||!changed||mutation.pending)return;
        if(!(await confirmDialog("공동작성 담당자를 변경할까요? 선택한 구성원은 이 계획 전체를 작성할 수 있습니다.")))return;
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
