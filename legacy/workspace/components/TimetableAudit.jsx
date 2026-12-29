'use client';
import {ArrowRight,AlertTriangle,CheckCircle2} from 'lucide-react';
import {checkScheduledSlots,timetableConfig} from '../lib/timetable-solver.js';
import {unplacedAllocations} from '../lib/timetable-replanning.js';
import {timetableIssues} from '../../../src/lib/school-operations';

export default function TimetableAudit({plan,summary,onFocus,onTab}){
  const cfg=timetableConfig(plan);
  const baseErrors=checkScheduledSlots(plan,plan.weekly||[],cfg);
  const issueTargets=new Map();
  for(const message of baseErrors){
    const match=message.match(/^(학급 중복|교사 중복|수업 불가 시간|특별실 중복): (\S+) (.*)$/);
    if(!match)continue;
    const [,type,id,suffix]=match;
    const kind=type==='학급 중복'?'class':type==='특별실 중복'?'room':'teacher';
    const name=kind==='room'?plan.roomLabels?.[id]:kind==='class'?plan.classes.find(c=>c.id===id)?.label:plan.teachers.find(t=>t.id===id)?.label;
    if(name)issueTargets.set(message,{kind,id,label:type+': '+name+' '+suffix});
  }
  const pending=cfg.pendingActivities?.length??0;
  if(pending)baseErrors.push("미구성 N+1 배당 "+pending+"건");
  if(!plan.weekly?.length)baseErrors.push("편성된 수업이 없습니다.");
  for(const {row,remaining} of unplacedAllocations(cfg.lessons??[],plan.weekly??[])){
    const teacher=plan.teachers.find(p=>p.id===row.teacherId)?.label??"교사 미지정";
    const subject=plan.subjects.find(p=>p.id===row.subjectId)?.label??"과목 미지정";
    baseErrors.push(teacher+" · "+subject+" 미배치 "+remaining+"시간 ("+row.id+")");
  }
  const publishIssues=timetableIssues(plan);
  const issues=[...new Set([...summary.conflicts.map(c=>c.message),...baseErrors,...publishIssues])];
  const focus=(kind,id)=>onFocus(kind,id);
  const issueAction=message=>{
    if(message.includes("N+1"))return ["수업 구성",()=>onTab("groups")];
    const target=issueTargets.get(message);
    if(target)return ['해당 시간표',()=>focus(target.kind,target.id)];
    if(/일과표|시각|운영 교시|시정표/.test(message))return ['기본 설정',()=>onTab('settings')];
    if(/날짜별|\d{4}-\d{2}-\d{2}/.test(message))return ['수업 운영',()=>onTab('exceptions')];
    if(/미등록|미지정|등록되지 않은/.test(message))return ['수업 배당',()=>onTab('assign')];
    return ['시간표 편성',()=>onTab('solve')];
  };
  return <section className="tt-audit-section">
    <h3>편성 점검</h3>
    {issues.length?issues.map(message=>{
      const [label,action]=issueAction(message);
      return <div className="tt-audit-issue" key={message}>
        <AlertTriangle size={17}/><span>{issueTargets.get(message)?.label??message}</span>
        <button type="button" className="tt-btn slim" onClick={action}>{label} <ArrowRight size={13}/></button>
      </div>;
    }):<p role="status"><CheckCircle2 size={18}/> 편성 점검을 완료했습니다.</p>}
  </section>;
}
