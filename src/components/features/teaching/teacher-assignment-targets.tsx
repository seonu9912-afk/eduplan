"use client";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import type { Context } from "@/lib/models";
import type { TeacherPlanTarget,TeachingTarget } from "@/lib/teaching-targets";
import "./teacher-assignment-targets.css";

export function TeacherAssignmentTargets({context:c,rows,management=false,onOpen,onSetup}:{
  context:Context;rows:TeacherPlanTarget[];management?:boolean;
  onOpen:(id:string)=>void;onSetup?:(target:TeachingTarget)=>void;
}){
  const classNames=(ids:string[])=>c.classes.filter(cl=>ids.includes(cl.id)).sort((a,b)=>a.class_number-b.class_number).map(cl=>cl.class_number+"반").join(", ")||"학급 확인 필요";
  const labels={linked:"계획 연결",partial:"일부 학급 연결",unlinked:"계획 연결 확인 필요",review:"배정 확인 필요"} as const;
  const sorted=[...rows].sort((a,b)=>a.target.semester-b.target.semester||a.target.grade-b.target.grade||a.target.subjectName.localeCompare(b.target.subjectName,"ko")||a.teacherName.localeCompare(b.teacherName,"ko"));
  const linked=rows.filter(t=>t.state==="linked").length;
  const accountMatches=(c.operations?.directory??[]).filter(t=>t.active&&t.user_id===c.userId);
  return <Disclosure className="panel teaching-assignment-targets" label={management?"교사별 작성 대상 · "+rows.length+"건":"나의 작성 대상 · "+rows.length+"건"} open={!management}>
    <p className="muted-small">{management?"확정 시간표 배정 근거로 교사별 담당 과목과 연결된 계획을 확인합니다. 복수 담당은 공통 계획 또는 공동작성 범위를 확인한 후 지정하세요.":"시간표에 연결된 내 담당 과목과 학급입니다. 등록된 계획은 바로 열 수 있으며, 아직 연결되지 않은 경우 평가 담당자가 설정합니다."}</p>
    <p className="muted-small">현재 조회 가능한 계획 기준 · 연결 {linked}건 / 확인 필요 {rows.length-linked}건. 미연결 표시는 실제 미작성이나 미제출로 확정하지 않습니다.</p>
    {!rows.length&&<p className="muted-small">{!management&&accountMatches.length!==1?"공통 교원 명부의 계정 연결을 확인하세요. 기존 계획은 아래에서 열 수 있습니다.":"조회 조건에 해당하는 확정 시간표 배정 근거가 없습니다. 기존 계획은 그대로 이용할 수 있습니다."}</p>}
    <div className="teaching-assignment-list">
      {sorted.map(row=>{
        const t=row.target;
        const canSetup=management&&!!onSetup&&row.state==="unlinked"&&!t.exists&&t.assignmentState==="confirmed"&&t.teacherId===row.teacherId;
        return <article key={t.grade+":"+t.semester+":"+t.subjectId+":"+row.teacherId} className="teaching-assignment-row">
          <div><strong>{t.grade}학년 {t.subjectName} · {t.semester}학기</strong><p>{management?row.teacherName+" · ":""}{classNames(row.classIds)} · 편성 {t.hours}{t.unit==="credits"?"학점":"시간"}{t.curriculumSource?" · "+(t.curriculumSource==="published"?"공개 편성":"현재 편성 원본"):""}</p><small>{labels[row.state]}{row.state==="review"?" · "+t.assignmentNote:row.state==="partial"?" · 연결 "+classNames(row.coveredClassIds):""}</small></div>
          <div className="teaching-assignment-actions">
            {row.courseIds.map((id,i)=><Button type="button" variant="outline" size="sm" key={id} onClick={()=>onOpen(id)}>계획 열기{row.courseIds.length>1?" "+(i+1):""}</Button>)}
            {canSetup&&<Button type="button" variant="outline" size="sm" onClick={()=>onSetup?.(t)}>배정대로 계획 설정</Button>}
            {row.state!=="linked"&&!canSetup&&<span className="muted-small">{management?"연결 범위 확인":"평가 담당자 확인 필요"}</span>}
          </div>
        </article>;
      })}
    </div>
  </Disclosure>;
}
