"use client";
import { compareTeachingSubjects } from "@/lib/teaching-subject-order";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { Field, InlineNotice, useMutation } from "@/components/common";
import { saveTeachingCourse } from "@/app/teaching-actions";
import { curriculumReference } from "@/lib/teaching";
import { canPlan } from "@/lib/planning-completion";
import type { Context, Row } from "@/lib/models";
export function CourseForm({
  context: c,
  course,
  initial,
  onDone,
}: {
  context: Context;
  course?: Row<"teaching_courses">;
  initial?:import("@/lib/teaching-targets").TeachingSetupTarget;
  onDone: (id: string) => void;
}) {
  const toast = useToast();
  const manager=c.role==="admin"||canPlan(c,"assessment");
  const mine=(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId);
  const self=mine.length===1?mine[0]:undefined;
  const selfCreate=!course&&!manager;
  const [grade, setGrade] = useState(course?.grade ?? initial?.grade ?? c.grades[0] ?? 1),
    [semester, setSemester] = useState(course?.semester ?? initial?.semester ?? 0),
    [subject, setSubject] = useState(course?.subject_id ?? initial?.subjectId ?? ""),
    [teacher,setTeacher]=useState(course?.teacher_id ?? initial?.teacherId ?? (selfCreate?self?.id??"":"")),
    [copy, setCopy] = useState(""),
    [copyScope, setCopyScope] = useState<"all" | "lesson" | "assessment">("all");
  const partialTimetableScope=initial?.setupSource==="timetable"&&c.classes.some(cl=>cl.grade===initial.grade&&!initial.classIds.includes(cl.id));
  const [planScope,setPlanScope]=useState<"grade"|"separate"|"legacy">(course?.plan_scope??(course?"legacy":partialTimetableScope?"separate":initial?.subjectId?"grade":"legacy"));
  const sharedSetup=!course&&!!initial&&initial.assignmentState==="confirmed"&&new Set(initial.assignmentPairs.map(p=>p.teacherId)).size>1&&initial.classIds.length>0;
  const m = useMutation(),
    data = c.teaching!;
  const ref = curriculumReference(c, grade, semester, subject || null),
    linked = ref.amount !== null;
  return (
    <form
      className="form-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if(planScope==="grade"&&!subject)return;
        if(planScope==="separate"&&!f.getAll("class_ids").length){toast.warning("별도 계획의 적용 학급을 선택해 주세요.");return;}
        if(course&&planScope!==(course.plan_scope??"legacy")&&!(await confirmDialog({title:"계획 적용 범위를 변경할까요?",description:"이전 제출본은 보존되지만 다시 제출해야 할 수 있습니다.",confirmLabel:"변경"})))return;
        if(selfCreate&&(!self||teacher!==self.id))return;
        if(sharedSetup&&(!teacher||!initial!.assignmentPairs.some(p=>p.teacherId===teacher)))return;
        m.execute(
          () =>
            saveTeachingCourse(
              {
                workspace_id: c.workspace.id,
                academic_year_id: c.year!.id,
                grade,
                semester,
                subject_id: subject || null,
                subject_name: subject
                  ? c.subjects.find((s) => s.id === subject)?.name
                  : String(f.get("subject_name")),
                teacher_name: teacher?c.operations?.directory.find(t=>t.id===teacher)?.display_name:f.get("teacher_name"),
                teacher_id:teacher||null,link_reason:String(f.get("link_reason")??"").trim()||(!teacher||!subject?"직접 작성 · 연결은 선택 사항":""),
                visibility: f.get("visibility"),
                plan_scope:planScope,
                class_ids: planScope==="grade"?[]:f.getAll("class_ids"),
                copy_scope: copy ? copyScope : undefined,
                manual_hours: linked
                  ? (course?.manual_hours ?? null)
                  : f.get("manual_hours") === ""
                    ? null
                    : Number(f.get("manual_hours")),
              },
              course?.id ?? null,
              course?.version ?? 0,
              copy || null,
            ),
          onDone,
        );
      }}
    >
      <fieldset disabled={m.pending} className="form-stack">
        <div className="form-two">
          <Field label="수업 학년" id="course-grade">
            <select
              id="course-grade"
              value={grade}
              disabled={!!course||!!initial}
              onChange={(e) => setGrade(Number(e.target.value))}
            >
              {c.grades.map((g) => (
                <option key={g} value={g}>
                  {g}학년
                </option>
              ))}
            </select>
          </Field>
          <Field label="수업 기간" id="course-semester">
            <select
              id="course-semester"
              value={semester}
              disabled={!!course||!!initial}
              onChange={(e) => {
                setSemester(Number(e.target.value));
                setCopy("");
              }}
            >
              <option value={1}>1학기</option>
              <option value={2}>2학기</option>
              <option value={0}>연간 (평가는 학기별)</option>
            </select>
          </Field>
        </div>
        <Field label="연결 과목" id="course-subject">
          <select
            id="course-subject"
            value={subject}
            disabled={!!course?.subject_id||!!initial}
            onChange={(e) => {setSubject(e.target.value);if(!e.target.value&&planScope==="grade")setPlanScope("legacy");}}
          >
            <option value="">직접 등록</option>
            {[...c.subjects].sort((a,b)=>compareTeachingSubjects(a.name,b.name)).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {!subject && (
          <Field label="수업 과목명" id="course-name">
            <input
              id="course-name"
              name="subject_name"
              defaultValue={course?.subject_name ?? ""}
              required
              maxLength={120}
            />
          </Field>
        )}
        <div className="info-box">
          {linked
            ? `편성 기준 ${ref.amount}${ref.unit === "credits" ? "학점" : "시간"}${ref.unit === "credits" ? ` · ${ref.amount! * 16}차시 환산 (1학점=16회)` : ""}. 참고용 시수이며 단원별 계획 차시와 일치할 필요는 없습니다.`
            : "교육과정 편성 시수가 없어도 계획을 작성할 수 있습니다. 기준 차시는 직접 입력하거나 비워 둘 수 있습니다."}
        </div>
        {!linked && (
          <Field label="기준 차시 (선택)" id="course-hours">
            <input
              id="course-hours"
              name="manual_hours"
              type="number"
              min={0}
              max={10000}
              step="0.5"
              defaultValue={
                course?.manual_hours ?? course?.expected_hours ?? ""
              }
            />
          </Field>
        )}
        {initial&&<p className="field-hint">{initial.assignmentNote}{initial.teacherName?" · "+initial.teacherName:""}. 추천된 교과를 확인하세요. 학급은 별도 계획에서만 지정합니다.</p>}
        <Field
          label={sharedSetup ? "대표 담당 교사" : "공통 교원 명부 연결"}
          id="course-staff"
          hint={sharedSetup ? "공통 계획을 저장한 다음 공동작성 담당자에서 나머지 교사를 명시적으로 추가하세요." : undefined}
        >
          <select
            id="course-staff"
            value={teacher}
            disabled={!manager}
            required={sharedSetup || selfCreate}
            onChange={e => setTeacher(e.target.value)}
          >
            <option value="">{sharedSetup ? "대표 교사 선택" : "미연결 · 담당 확인 필요"}</option>
            {c.operations?.directory
              .filter(t => (manager || t.id === teacher) && (!sharedSetup || initial!.assignmentPairs.some(p => p.teacherId === t.id)))
              .map(t => <option value={t.id} key={t.id}>{t.display_name}</option>)}
          </select>
        </Field>
        {(!teacher||!subject)&&<Field label="미연결 사유 (특색 교육과정·담당 미정 등)" id="course-link-reason"><input id="course-link-reason" name="link_reason" maxLength={500} defaultValue={course?.link_reason??""}/></Field>}
        {!teacher&&<Field label="담당교사 표시명" id="course-teacher">
          <input
            id="course-teacher"
            name="teacher_name"
            readOnly={!manager&&!!course}
            maxLength={80}
            defaultValue={course?.teacher_name ?? (initial ? "" : c.profile.display_name)}
            required
          />
        </Field>}
        <Field
          label="계획 적용 범위"
          id="course-plan-scope"
          hint={planScope === "grade" ? "해당 학년·교과·학기의 공통 계획입니다. 학급을 직접 지정하지 않습니다. 현재 등록된 학급은 시간표 연계용으로 자동 연결합니다." : undefined}
        >
          <select
            id="course-plan-scope"
            value={planScope}
            onChange={e => setPlanScope(e.target.value as typeof planScope)}
          >
            <option value="grade" disabled={!subject}>학년·교과 공통 계획</option>
            <option value="separate">별도 계획 (예외)</option>
            <option value="legacy">{course ? "기존 학급 범위 유지" : "적용 학급 나중에 설정"}</option>
          </select>
        </Field>
        {planScope !== "grade" && <fieldset className="course-classes">
          <legend>{planScope==="separate"?"별도 적용 학급":"적용 학급 (선택)"}</legend>
          {c.classes
            .filter((cl) => cl.grade === grade)
            .map((cl) => (
              <label key={cl.id}>
                <input
                  type="checkbox"
                  name="class_ids"
                  value={cl.id}
                  defaultChecked={initial?.classIds.includes(cl.id) || data.classes.some(
                    (a) => a.course_id === course?.id && a.class_id === cl.id,
                  )}
                />
                {cl.grade}학년 {cl.class_number}반
              </label>
            ))}
          {!c.classes.some((cl) => cl.grade === grade) && (
            <p className="muted">
              등록된 학급이 없습니다. 별도 계획은 학급을 등록한 후 연결하세요.
            </p>
          )}
        </fieldset>}
        <Field label="계획 공유 범위" id="course-visibility"
          hint="학교 공유 계획은 지정된 담당 교사와 공동작성자가 작성할 수 있습니다. 전체 공개 여부는 별도 권한에 따릅니다.">
          <select
            id="course-visibility"
            name="visibility"
            defaultValue={course?.visibility ?? (c.workspace.kind==="school" ? "workspace" : "private")}
          >
            {!sharedSetup&&<option value="private">나만 보기</option>}
            {c.workspace.kind === "school" && (
              <option value="workspace">학교 공유</option>
            )}
          </select>
        </Field>
        {!course && <>
          <Field label="기존 계획 복사 (선택)" id="course-copy">
            <select
              id="course-copy"
              value={copy}
              onChange={(e) => setCopy(e.target.value)}
            >
              <option value="">빈 계획으로 시작</option>
              {data.copies
                .filter((p) => p.semester === semester)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {c.years.find((y) => y.id === p.academic_year_id)?.year}
                    학년도 · {p.grade}학년 {p.subject_name} · {p.teacher_name}
                  </option>
                ))}
            </select>
          </Field>
          {copy && <Field label="복사 범위" id="course-copy-scope"
            hint="복사한 날짜와 차시를 새 학년도에 맞게 확인하세요. 복사본은 작성 중으로 시작합니다.">
            <select id="course-copy-scope" value={copyScope}
              onChange={(e) => setCopyScope(e.target.value as typeof copyScope)}>
              <option value="all">교수학습·평가계획 전체</option>
              <option value="lesson">교수학습계획만</option>
              <option value="assessment">평가계획만</option>
            </select>
          </Field>}
        </>}
      </fieldset>
      <InlineNotice mutation={m} />
      <Button disabled={m.pending||(selfCreate&&!self)||(planScope==="grade"&&!subject)}>
        {m.pending ? "저장 중…" : course ? "문서 설정 저장" : "문서 만들기"}
      </Button>
    </form>
  );
}
