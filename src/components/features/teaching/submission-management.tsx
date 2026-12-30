"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InlineNotice, useMutation } from "@/components/common";
import { useToast } from "@/components/ui/work-toast";
import { Drawer } from "@/components/ui/drawer";
import { CorrectionEditor,CorrectionList,PriorCorrectionRequest } from "./submission-corrections";
import { latestCorrections,validCorrectionDraft,type CorrectionInput } from "@/lib/submission-corrections";
import { earlierSubmissions } from "@/lib/submission-diff";
import { SubmissionDiff } from "./submission-diff";
import { FinalSubmissionLibrary } from "./final-submission-library";
import { CollectionTargetEditor } from "./collection-target-editor";
import { teachingCollectionTargets,type CollectionTargetSnapshot } from "@/lib/teaching-collection-targets";
import { ClassSubmissionCoverage } from "./class-submission-coverage";
import { SubmissionCrossCurricular } from "./submission-cross-curricular";
import { readTeachingSubmission, reviewTeachingSubmission, requestTeachingCorrections, saveTeachingDeadlines } from "@/app/teaching-actions";
import { submissionReportPolicy, submissionReportFormat, submissionFormatLabel, dueForScope, type TeachingDeadline, activeSubmission, latestSubmission, submissionScopeLabel, submissionStatusLabels, type SubmissionDetail, type TeachingSubmission, type SubmissionScope } from "@/lib/teaching-submissions";
import { curriculumTeachingTargets } from "@/lib/teaching-targets";
import { emptyTeachingDocument, teachingDocumentSchema, reviewTeaching } from "@/lib/teaching";
import { assessmentPlanTimingIssues } from "@/lib/assessment-plan-timing";
import type { Context, Row } from "@/lib/models";
import { TeachingPrint } from "./teaching-print";

type CourseRow = { id:string; grade:number; semester:number; subject_name:string; teacher_name:string; course?: Row<"teaching_courses"> };
const scopeFor = (term: number): SubmissionScope => term === 1 ? "assessment_1" : "assessment_2";
function date(value:string){return new Date(value).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});}
type CellState = "미제출" | "검토 대기" | "검토 중" | "수정 요청" | "검토 완료";
function state(row?: TeachingSubmission): CellState {
  return !row || row.status === "withdrawn" ? "미제출" : submissionStatusLabels[row.status] as CellState;
}
export function SubmissionManagement({context:c,initialSemester}:{context:Context;initialSemester:string}){
  const toast=useToast();
  const [term,setTerm]=useState<1|2>(initialSemester==="2"?2:1);
  const [grade,setGrade]=useState("all");
  const [status,setStatus]=useState("all");
  const [selected,setSelected]=useState<string|null>(null);
  const [settingDeadline,setSettingDeadline]=useState(false);
  const [localCollection,setLocalCollection]=useState<CollectionTargetSnapshot|null>(null);
  const data=c.teaching!;
  if(data.submissions===undefined) return <p className="notice notice-error" role="alert">제출 기록을 불러오지 못했습니다. 새로고침 후 다시 확인하세요.</p>;
  const submissions=data.submissions;
  const collection=localCollection&&localCollection.version>=(data.collectionTargets?.version??0)?localCollection:data.collectionTargets;
  const registered=data.courses.filter(p=>p.visibility==="workspace"&&!p.archived && (p.semester===term || p.semester===0));
  const rows: CourseRow[]=registered.map(course=>({...course,course}));
  const known=new Set([...registered,...data.courses.filter(course=>course.archived)].map(course=>course.id));
  // Private drafts are not loaded by reviewers. Only actual submitted metadata is visible.
  for(const row of submissions){
    if(known.has(row.course_id) || (row.semester!==term && row.semester!==0)) continue;
    known.add(row.course_id);
    rows.push({id:row.course_id,grade:row.grade,semester:row.semester,subject_name:row.subject_name,teacher_name:row.teacher_name});
  }
  const cells=rows.map(row=>{
    const records=submissions.filter(s=>s.course_id===row.id);
    return {...row,lesson:latestSubmission(records,"lesson"),assessment:latestSubmission(records,scopeFor(term))};
  }).sort((a,b)=>a.grade-b.grade||a.subject_name.localeCompare(b.subject_name,"ko")||a.teacher_name.localeCompare(b.teacher_name,"ko"));
  const states=cells.flatMap(r=>[state(r.lesson),state(r.assessment)]);
  const summary=[{label:"미제출",count:states.filter(s=>s==="미제출").length,key:"draft"},{label:"검토 대기·중",count:states.filter(s=>s==="검토 대기"||s==="검토 중").length,key:"submitted"},{label:"수정 요청",count:states.filter(s=>s==="수정 요청").length,key:"changes_requested"},{label:"검토 완료",count:states.filter(s=>s==="검토 완료").length,key:"accepted"}];
  // Coverage requires an exact subject ID and known class/teacher association; never match names.
  const effectiveContext={...c,teaching:{...data,collectionTargets:collection}};
  const allTargets=teachingCollectionTargets(effectiveContext);
  const curriculum=curriculumTeachingTargets(c).filter(t=>t.semester===term&&c.subjects.some(subject=>subject.id===t.subjectId))
    .map(({grade,subjectId})=>({grade,subjectId,semester:term}));
  const targets=allTargets.filter(t=>t.semester===term);
  const unresolved=targets.filter(t=>!c.teaching?.courses.some(p=>!p.archived&&p.visibility==="workspace"&&p.grade===t.grade&&p.subject_id===t.subjectId&&(p.semester===term||p.semester===0)));
  const filtered=cells.filter(r=>(grade==="all"||String(r.grade)===grade)&&(status==="all"||state(r.lesson)===status||state(r.assessment)===status||(status==="pending"&&[state(r.lesson),state(r.assessment)].some(s=>s==="검토 대기"||s==="검토 중"))));
  const chosen=submissions.find(s=>s.id===selected);
  const copyPendingList=async()=>{
    const gradeMatch=(g:number)=>grade==="all"||String(g)===grade;
    const unsubmitted=cells.filter(r=>gradeMatch(r.grade)&&(state(r.lesson)==="미제출"||state(r.assessment)==="미제출")).map(r=>{
      const missing=[state(r.lesson)==="미제출"?"교수학습":"",state(r.assessment)==="미제출"?"평가계획":""].filter(Boolean).join("·");
      return `- ${r.grade}학년 ${r.subject_name} (${r.teacher_name}): ${missing} 미제출`;
    });
    const revisions=cells.filter(r=>gradeMatch(r.grade)&&(state(r.lesson)==="수정 요청"||state(r.assessment)==="수정 요청")).map(r=>{
      const scopes=[state(r.lesson)==="수정 요청"?"교수학습":"",state(r.assessment)==="수정 요청"?"평가계획":""].filter(Boolean).join("·");
      return `- ${r.grade}학년 ${r.subject_name} (${r.teacher_name}): ${scopes} 수정 요청`;
    });
    const missingCourses=unresolved.filter(t=>gradeMatch(t.grade)).map(t=>`- ${t.grade}학년 ${t.subjectName} (${t.teacherName||"담당 교사 확인 필요"})`);
    if(!unsubmitted.length&&!revisions.length&&!missingCourses.length){
      toast.info("복사할 미제출·수정 요청·미등록 대상이 없습니다.");
      return;
    }
    const sections=[`[${c.year?.year??""}학년도 ${term}학기 수업·평가계획 제출 안내${grade==="all"?"":` (${grade}학년)`}]`];
    if(unsubmitted.length)sections.push("\n[미제출]",...unsubmitted);
    if(revisions.length)sections.push("\n[수정 요청]",...revisions);
    if(missingCourses.length)sections.push("\n[문서 미등록 수합 대상]",...missingCourses);
    try{
      await navigator.clipboard.writeText(sections.join("\n"));
      toast.success(`미제출·미등록 명단(${unsubmitted.length+revisions.length+missingCourses.length}건)을 복사했습니다.`);
    }catch{
      toast.error("클립보드에 복사하지 못했습니다.");
    }
  };
  return <section className="teaching-submission-management">
    <div className="section-title"><h2>제출 관리</h2><label className="submission-term"><span className="sr-only">제출 관리 학기</span><select value={term} onChange={e=>setTerm(e.target.value==="1"?1:2)}><option value={1}>1학기</option><option value={2}>2학기</option></select></label></div>
    <div className="submission-deadline-strip">
      <div><small>교수학습계획 마감</small><strong>{dueForScope(c.teachingDeadlines?.deadlines??[],term,"lesson")??"미설정"}</strong></div>
      <div><small>평가계획 마감</small><strong>{dueForScope(c.teachingDeadlines?.deadlines??[],term,scopeFor(term))??"미설정"}</strong></div>
      <Button variant="outline" size="sm" disabled={!c.teachingDeadlines} onClick={()=>setSettingDeadline(true)}>기한 설정</Button>
    </div>
    <Drawer open={settingDeadline} onOpenChange={setSettingDeadline} size="sm" title={`${term}학기 제출 기한 설정`} description="학교 공통 제출 기한입니다. 비워 두면 기한을 해제합니다.">
      {settingDeadline&&<DeadlineSettings key={term} context={c} term={term} deadline={c.teachingDeadlines?.deadlines.find(d=>d.semester===term)} onDone={()=>setSettingDeadline(false)}/>}
    </Drawer>
    <Disclosure compact label="학년·교과별 수합 대상 설정">
      {collection?<CollectionTargetEditor key={term+":"+collection.version} context={c} term={term}
        source={collection} curriculum={curriculum} onSaved={setLocalCollection}/>:
        <p role="status">저장된 수합 대상을 불러오지 못했습니다. 새로고침 후 다시 확인하세요.</p>}
    </Disclosure>
    <FinalSubmissionLibrary key={"final:"+term+":"+grade} context={effectiveContext} targets={allTargets} submissions={submissions} term={term} grade={grade} onReview={setSelected}/>
    <ClassSubmissionCoverage key={term+":"+grade} context={c} targets={targets} submissions={submissions} term={term} grade={grade} onReview={setSelected}/>
    <div className="submission-summary">
      {summary.map(d=><button key={d.key} type="button" data-state={d.key} aria-pressed={status===(d.key==="submitted"?"pending":d.label)} onClick={()=>setStatus(status===(d.key==="submitted"?"pending":d.label)?"all":d.key==="submitted"?"pending":d.label)}><span>{d.label}</span><strong>{d.count}</strong></button>)}
      <button type="button" data-state="unresolved" onClick={()=>document.getElementById("submission-unresolved-section")?.scrollIntoView({behavior:"smooth",block:"nearest"})}><span>미등록 수합 대상</span><strong>{unresolved.length}</strong></button>
    </div>
    {states.length>0&&<div className="submission-summary-bar" aria-hidden="true">{summary.map(d=><span key={d.key} data-state={d.key} style={{width:`${100*d.count/states.length}%`}}/>)}</div>}
    <p className="muted-small">문서 범위 기준 {states.length}건 · 검토 완료 {summary[3].count}건 · 미등록 수합 대상 {unresolved.length}건.</p>
    <div className="submission-filters"><select aria-label="제출 관리 학년" value={grade} onChange={e=>setGrade(e.target.value)}><option value="all">전체 학년</option>{c.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select><select aria-label="제출 관리 상태" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">전체 상태</option><option value="pending">검토 대기·중</option>{["미제출","검토 대기","검토 중","수정 요청","검토 완료"].map(v=><option key={v}>{v}</option>)}</select><Button type="button" size="sm" variant="outline" onClick={()=>void copyPendingList()}>미제출·미등록 명단 복사</Button></div>
    <div className="table-scroll submission-table"><table className="plan-table"><thead><tr><th>교과·담당 교사</th><th>교수학습</th><th>평가계획</th></tr></thead><tbody>
      {filtered.map(r=><tr key={r.id}><th><strong>{r.grade}학년 {r.subject_name}</strong><small>{r.teacher_name}{r.semester===0?" · 연간":""}</small></th>{[r.lesson,r.assessment].map((record,i)=><td key={i}>{record?<button type="button" className="submission-cell" data-status={record.status} onClick={()=>setSelected(record.id)}>{state(record)}<small>v{record.version} · {date(record.submitted_at)}</small></button>:<span className="muted-small">미제출</span>}</td>)}</tr>)}
      {!filtered.length&&<tr><td colSpan={3}>해당하는 계획이 없습니다.</td></tr>}
    </tbody></table></div>
    <div id="submission-unresolved-section">
      <Disclosure compact open={unresolved.length>0} label={`미등록 수합 대상 확인 · ${unresolved.length}건`}>
        <p className="muted-small">수합 대상에 있으나 학교 공유 계획이 아직 등록되지 않은 교과입니다. 기존 계획과 별도 적용 범위는 위 제출 현황에서 확인합니다.</p>
        {unresolved.map(t=><div className="submission-unresolved" key={`${t.grade}:${t.subjectId}`}><strong>{t.grade}학년 {t.subjectName}</strong><span>{t.teacherName||"담당 교사 확인 필요"} · {t.assignmentNote}</span></div>)}
        {!unresolved.length&&<p>확인할 대상이 없습니다.</p>}
        {!targets.length&&<p>학교 공유 문서나 직접 지정한 수합 대상이 없습니다.</p>}
      </Disclosure>
    </div>
    <Drawer open={!!chosen} onOpenChange={open=>{if(!open)setSelected(null)}} size="lg" trackFormChanges={false} title={chosen?`${chosen.grade}학년 ${chosen.subject_name} · ${submissionScopeLabel(chosen.scope)}`:"제출본 검토"} description="제출 시점에 저장한 내용만 확인합니다.">
      {chosen&&<SubmissionReview key={chosen.id} context={c} row={chosen} records={submissions}/>}
    </Drawer>
  </section>;
}

function DeadlineSettings({context:c,term,deadline,onDone}:{context:Context;term:number;deadline?:TeachingDeadline;onDone:()=>void}){
  const [lesson,setLesson]=useState(deadline?.lesson_due??"");
  const [assessment,setAssessment]=useState(deadline?.assessment_due??"");
  const m=useMutation();
  return <form className="form-stack" onSubmit={event=>{
    event.preventDefault();
    m.execute(()=>saveTeachingDeadlines(c.workspace.id,c.year!.id,term,deadline?.version??0,lesson||null,assessment||null),onDone,"제출 기한을 저장했습니다.");
  }}>
    <label>교수학습계획<input type="date" value={lesson} onChange={e=>setLesson(e.target.value)}/></label>
    <label>평가계획<input type="date" value={assessment} onChange={e=>setAssessment(e.target.value)}/></label>
    <p className="muted-small">마감 7일 전부터 미제출 담당자에게 앱 알림이 표시됩니다. 연간 교수학습계획에는 설정된 두 학기 기한 중 가장 이른 날짜를 적용합니다. 마감 후에도 제출할 수 있습니다.</p>
    <InlineNotice mutation={m}/><Button type="submit" disabled={m.pending}>{m.pending?"저장 중…":"저장"}</Button>
  </form>;
}

function SubmissionReview({context:c,row,records}:{context:Context;row:TeachingSubmission;records:TeachingSubmission[]}){
  const [response,setResponse]=useState<{key:string;detail?:SubmissionDetail;error?:string}|null>(null);
  const requestKey=row.id+":"+row.status;
  const detail=response?.key===requestKey?response.detail:null;
  const error=response?.key===requestKey?response.error:"";
  const [note,setNote]=useState("");
  const [comments,setComments]=useState<CorrectionInput[]>([]);
  const [unadded,setUnadded]=useState(false);
  const m=useMutation();
  useEffect(()=>{
    let active=true;
    readTeachingSubmission(row.id).then(r=>{if(active)setResponse(r.ok?{key:requestKey,detail:r.data}:{key:requestKey,error:r.error});}).catch(()=>{if(active)setResponse({key:requestKey,error:"제출본을 불러오지 못했습니다."});});
    return()=>{active=false;};
  },[row.id,requestKey]);
  if(error)return <p className="notice notice-error">{error}</p>;
  if(!detail)return <p role="status">제출본을 불러오는 중…</p>;
  if(detail.status!==row.status)return <p role="alert">다른 사용자가 제출 상태를 변경했습니다. 창을 닫고 화면을 새로고침한 뒤 확인하세요.</p>;
  const lesson=detail.scope==="lesson";
  const term=lesson?detail.course.semester:detail.scope==="assessment_1"?1:2;
  const policyInput=submissionReportPolicy(detail);
  const formatInput=submissionReportFormat(detail);
  const base=emptyTeachingDocument(term);
  const parsed=teachingDocumentSchema.safeParse({...base, ...(detail.report?{report:detail.report}:{}), ...(lesson?{units:detail.content}:{evaluations:[detail.content]})});
  if(!parsed.success)return <p className="notice notice-error">저장된 제출본의 형식을 확인할 수 없습니다. 검토 처리를 중단합니다.</p>;
  const course={id:row.course_id,...detail.course,plan_scope:detail.course.plan_scope??undefined,semester:term};
  // Use only submitted class identifiers; current labels/standards are reference data.
  const cls=detail.course.classes??[];
  const snapshotContext={...c,classes:cls.map(x=>({...x,workspace_id:c.workspace.id,academic_year_id:c.year!.id} as Row<"classes">)),teaching:{...c.teaching!,classes:cls.map(x=>({course_id:row.course_id,class_id:x.id,grade:x.grade,workspace_id:c.workspace.id,academic_year_id:c.year!.id}))}};
  const issues=reviewTeaching(parsed.data,{grade:course.grade,semester:term,expected_hours:null},c.year!.year,c.semesters,c.teaching!.standards,c.schoolType).filter(i=>i.section===(lesson?"교수학습계획":"평가계획")||i.section==="수업 설정");
  // Separate submission scopes can have different versions. Compare with the
  // current saved counterpart only as a clearly labelled, non-blocking aid.
  const counterpart=teachingDocumentSchema.safeParse(c.teaching!.plans.find(p=>p.course_id===row.course_id)?.document);
  const timingIssues=counterpart.success?assessmentPlanTimingIssues(lesson
    ? {...counterpart.data,units:parsed.data.units}
    : {...counterpart.data,evaluations:parsed.data.evaluations}):[];
  const transition=async (next:"reviewing"|"changes_requested"|"accepted")=>{
    if(unadded)return;
    if(next==="changes_requested"&&(!note.trim()&&!comments.length||comments.length>0&&!validCorrectionDraft(detail.scope,detail.content,comments)))return;
    if(next!=="changes_requested"&&comments.length)return;
    if(next!=="reviewing"&&!(await confirmDialog(next==="accepted"?"이 제출 버전의 검토를 완료할까요?":"작성 교사에게 수정 요청을 보낼까요?")))return;
    m.execute(()=>next==="changes_requested"&&comments.length?requestTeachingCorrections(row.id,row.status,note,comments):reviewTeachingSubmission(row.id,row.status,next,note),()=>{setNote("");setComments([]);},"검토 상태를 저장했습니다.");
  };
  return <div className="submission-review-detail">
    <div className="teaching-submission-heading"><strong>{detail.course.teacher_name} · v{row.version}</strong><span className="teaching-submission-state" data-status={row.status}>{submissionStatusLabels[row.status]}</span></div>
    <p className="muted-small">{date(row.submitted_at)} 제출 · 성취기준 표시에는 현재 참조 정보가 사용될 수 있습니다. 양식은 보존된 제출 당시 구성을 사용합니다. 별도 제출 범위의 수업·평가 연결은 표시되지 않습니다.</p>
    {!lesson&&<p className="muted-small">제출 시 적용한 학교 평가 규정: {detail.assessment_rule_version==null?"기존 제출본 (기록 없음)":detail.assessment_rule_version===0?"미설정":"v"+detail.assessment_rule_version}</p>}
    {!lesson&&<p className="muted-small">제출 시 적용한 공통 평가 방침: {detail.assessment_policy_version==null?"기존 제출본 (기록 없음, 소급 적용하지 않음)":detail.assessment_policy_version===0?"미설정":"v"+detail.assessment_policy_version}</p>}
    <p className="muted-small">제출 시 적용한 양식: {submissionFormatLabel(detail)}</p>
    {formatInput?.kind==="error"&&<p className="notice notice-error" role="alert">보존된 출력 양식을 확인할 수 없습니다. 검토 완료 전 확인해 주세요.</p>}
    {policyInput?.kind==="error"&&<p className="notice notice-error" role="alert">보존된 공통 평가 방침을 확인할 수 없습니다. 검토 완료 전 확인해 주세요.</p>}
    {lesson&&c.year&&<SubmissionCrossCurricular key={detail.id} detail={detail} workspace={c.workspace.id} yearId={c.year.id}/>}
    {latestCorrections(detail).length>0&&<Disclosure compact label="제출본의 항목별 수정 요청"><CorrectionList comments={latestCorrections(detail)} scope={detail.scope}/></Disclosure>}
    {earlierSubmissions(records,row).find(r=>r.status==="changes_requested")&&<PriorCorrectionRequest key={detail.id} record={earlierSubmissions(records,row).find(r=>r.status==="changes_requested")!} current={detail.content}/>}
    <SubmissionDiff key={detail.id} detail={detail} row={row} records={records}/>
    <Disclosure label="제출 문서 보기" open><TeachingPrint context={snapshotContext} course={course} document={parsed.data} lessonTables={detail.dynamic_lesson??undefined} headerInput={detail.header_print?{kind:"ready",fields:detail.header_print}:undefined} mode={lesson?"lesson":"assessment"} dirty={false} policyInput={policyInput} formatInput={formatInput} preview/></Disclosure>
    <Disclosure compact label={`제출 범위 자동 점검 · 오류 ${issues.filter(i=>i.level==="오류").length}건 · 확인 필요 ${issues.filter(i=>i.level!=="오류").length}건`}>
      <ul className="review-issues">{issues.map((i,n)=><li key={n}><strong>{i.level}</strong><p>{i.message}</p></li>)}</ul>
      {!issues.length&&<p>해당 범위의 기본 점검에서 오류가 발견되지 않았습니다.</p>}
    </Disclosure>
    {counterpart.success&&<Disclosure compact label={`현재 저장 계획과 평가 연계 참고 대조 · 확인 필요 ${timingIssues.length}건`}>
      <p className="muted-small">이 제출 범위와 현재 저장된 상대 계획의 월 단위 대조입니다. 상대 계획은 제출 당시 버전과 다를 수 있으며 검토 완료를 제한하지 않습니다.</p>
      {timingIssues.length?<ul className="review-issues">{timingIssues.map((i,n)=><li key={n}><strong>{i.level}</strong><p>{i.message}</p></li>)}</ul>:<p>비교할 수 있는 시기에서 불일치 또는 실시 누락이 발견되지 않았습니다.</p>}
    </Disclosure>}
    <Disclosure compact label="제출 및 검토 이력"><ol>{detail.events.map((e,n)=><li key={n}>{submissionStatusLabels[e.status]} · {date(e.at)}{e.note&&<p>{e.note}</p>}</li>)}</ol></Disclosure>
    {activeSubmission(row)&&<>
      <CorrectionEditor detail={detail} rows={comments} onChange={setComments} onUnaddedChange={setUnadded} disabled={m.pending}/>
      {unadded&&<p className="muted-small">입력 중인 항목별 의견을 목록에 추가하거나 지운 후 검토 상태를 변경하세요.</p>}
      {comments.length>0&&<p className="muted-small">항목별 요청을 보내거나 목록에서 제거한 후 다른 검토 상태로 변경할 수 있습니다.</p>}
      <label className="submission-review-note">검토 의견<textarea rows={3} maxLength={3000} value={note} disabled={m.pending} onChange={e=>setNote(e.target.value)} placeholder="수정 요청 시 사유를 입력하세요."/></label>
      <div className="teaching-actions submission-review-actions">
        {row.status==="submitted"&&<Button variant="outline" disabled={m.pending||unadded||comments.length>0} onClick={()=>transition("reviewing")}>검토 시작</Button>}
        <Button variant="outline" disabled={m.pending||unadded||(!note.trim()&&!comments.length)||(comments.length>0&&!validCorrectionDraft(detail.scope,detail.content,comments))} onClick={()=>transition("changes_requested")}>수정 요청</Button>
        <Button disabled={m.pending||unadded||comments.length>0||policyInput?.kind==="error"||formatInput?.kind==="error"} onClick={()=>transition("accepted")}>검토 완료</Button>
      </div>
    </>}
    <InlineNotice mutation={m}/>
  </div>;
}
