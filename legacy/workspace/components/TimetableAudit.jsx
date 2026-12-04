'use client';
import {useState} from 'react';
import {ArrowRight,AlertTriangle,CheckCircle2,Download} from 'lucide-react';
import {weeklyDistribution} from '../lib/weekly-review.js';
import {teacherWorkloadReport} from '../lib/teacher-workload.js';
import {checkScheduledSlots,timetableConfig} from '../lib/timetable-solver.js';

export default function TimetableAudit({plan,summary,targets,tab,onFocus,onTab,onOpenCalendar,onOpenCurriculum,onExport,onExportSchedule}){
  const [onlyIssues,setOnlyIssues]=useState(false);
  const [grade,setGrade]=useState('');
  const cfg=timetableConfig(plan);
  const workload=teacherWorkloadReport(plan,plan.weekly||[],cfg);
  const distribution=weeklyDistribution(plan,plan.weekly||[],cfg);
  const baseErrors=checkScheduledSlots(plan,plan.weekly||[],cfg);
  const calendarReady=!summary.warnings.some(w=>w.message.includes('학사일정 미등록'));
  const classRows=plan.classes.map(c=>{
    const terms=targets.filter(t=>t.grade===c.grade);
    const ready=terms.length===2&&terms.every(t=>t.subject!==null&&t.creative!==null);
    const target=ready?terms.reduce((n,t)=>n+t.subject+t.creative,0):null;
    const actual=calendarReady?(summary.totals[c.id]?.total??0):null;
    const weekly=new Set((plan.weekly||[]).filter(s=>s.scope==='class'?s.scopeId===c.id:(plan.groups||[]).some(g=>g.id===s.scopeId&&g.classIds.includes(c.id))).map(s=>s.weekday+':'+s.period)).size;
    return {id:c.id,grade:c.grade,label:c.label,target,actual,weekly,delta:target===null||actual===null?null:actual-target};
  });
  const shortages=classRows.filter(r=>r.delta!==null&&r.delta<0);
  const unknown=classRows.filter(r=>r.delta===null);
  const issueTargets=new Map();
  for(const message of baseErrors){
    const match=message.match(/^(학급 중복|교사 중복|수업 불가 시간|특별실 중복): (\S+) (.*)$/);
    if(!match)continue;
    const [,type,id,suffix]=match;
    const kind=type==='학급 중복'?'class':type==='특별실 중복'?'room':'teacher';
    const name=kind==='room'?plan.roomLabels?.[id]:kind==='class'?plan.classes.find(c=>c.id===id)?.label:plan.teachers.find(t=>t.id===id)?.label;
    if(name)issueTargets.set(message,{kind,id,label:type+': '+name+' '+suffix});
  }
  const issues=[...new Set([...summary.conflicts.map(c=>c.message),...baseErrors])];
  const selectedRows=classRows.filter(r=>(!grade||String(r.grade)===grade)&&(!onlyIssues||r.delta===null||r.delta<0));
  const focus=(kind,id)=>onFocus(kind,id);
  const issueAction=message=>{
    const target=issueTargets.get(message);
    if(target)return ['해당 시간표',()=>focus(target.kind,target.id)];
    if(/일과표|시각|운영 교시|시정표/.test(message))return ['기본 설정',()=>onTab('settings')];
    if(/날짜별|\d{4}-\d{2}-\d{2}/.test(message))return ['수업 운영',()=>onTab('exceptions')];
    if(/미등록|미지정|등록되지 않은/.test(message))return ['수업 배당',()=>onTab('assign')];
    return ['시간표 편성',()=>onTab('solve')];
  };
  const summaryItems=[['audit','시수 부족 학급',shortages.length+'개',unknown.length?'미산정 '+unknown.length+'개 학급':'연간 총 시수 비교'],['audit-conflicts','편성 점검',issues.length+'건','중복 제거한 점검 항목'],['audit-workload','교사 수업 부담',workload.flagged+'명','학교 편성 기준'],['audit-publish','확정·배포','검토','저장본 기준']];
  const empty=message=><div className="tt-audit-empty"><CheckCircle2 size={18}/><span>{message}</span></div>;
  return <div className="tt-audit-workbench">
    <div className="tt-audit-overview" aria-label="점검 현황">{summaryItems.map(([id,label,value,caption])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>onTab(id)}><span>{label}</span><strong>{value}</strong><small>{caption}</small></button>)}</div>
    {tab==='audit'&&<section className="tt-audit-section">
      <div className="tt-audit-toolbar"><h3>학급별 연간 예상 편성시수</h3><div className="tt-actions"><select aria-label="학년 선택" value={grade} onChange={e=>setGrade(e.target.value)}><option value="">전 학년</option>{[...new Set(classRows.map(r=>r.grade))].map(g=><option key={g} value={g}>{g}학년</option>)}</select><label><input type="checkbox" checked={onlyIssues} onChange={e=>setOnlyIssues(e.target.checked)}/> 부족·미산정만</label><button type="button" className="tt-btn" onClick={onExport}><Download size={15}/> 시수 CSV</button></div></div>
      <p className="tt-caption">공통 학사일정 기준 수업일 {summary.daysTotal}일 · 교육과정 목표는 해당 입학 연도별 두 학기의 등록 시수 합계입니다.</p>
      {classRows.some(r=>r.target===null)&&<p className="tt-caption">교육과정 목표가 미등록된 학급도 주당 기본 시간표 배정 교시와 충돌·교사 수업 부담을 확인할 수 있습니다. 연간 목표 비교만 보류합니다.</p>}
      {!calendarReady&&<p className="tt-audit-warning">학사일정 자료가 없어 예상 편성시수를 계산할 수 없습니다. <button type="button" onClick={onOpenCalendar}>학사일정 편성 →</button></p>}
      <div className="tt-table-scroll"><table className="tt-table tt-audit-table"><thead><tr><th>학급</th><th>주당 배정</th><th>목표 시수</th><th>예상 편성</th><th>차이</th><th>확인</th></tr></thead><tbody>{selectedRows.map(r=><tr key={r.id}><th>{r.label}</th><td>{r.weekly}교시</td><td>{r.target??'미등록'}</td><td>{r.actual??'미산정'}</td><td className={r.delta!==null&&r.delta<0?'tt-audit-negative':''}>{r.delta===null?'—':r.delta>0?'+'+r.delta:r.delta}</td><td><button type="button" className="tt-btn slim" onClick={()=>r.target===null?onOpenCurriculum():r.actual===null?onOpenCalendar():focus('class',r.id)}>{r.target===null?'교육과정':r.actual===null?'학사일정':'시간표'} <ArrowRight size={13}/></button></td></tr>)}</tbody></table>{!selectedRows.length&&<p className="tt-empty">표시할 학급이 없습니다.</p>}</div>
      <details className="tt-preview-details"><summary>학급별 요일 분포와 교과 집중</summary><div className="tt-table-scroll"><table className="tt-table">
        <thead><tr>{['학급','월','화','수','목','금','하루 2교시 이상인 교과'].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{selectedRows.map(row=>{const stats=distribution.classes.get(row.id);return <tr key={row.id}><th><button className="tt-audit-link" type="button" onClick={()=>focus('class',row.id)}>{row.label}</button></th>
          {(stats?.days??[0,0,0,0,0]).map((n,i)=><td key={i}>{n}</td>)}<td>{[...(stats?.subjectDays??[])].filter(([,days])=>Math.max(...days)>=2).map(([id,days])=>(plan.subjects.find(s=>s.id===id)?.label??id)+' '+Math.max(...days)+'교시').join(' · ')||'—'}</td></tr>;})}</tbody>
      </table></div></details>
      <details className="tt-preview-details"><summary>교과별 수업 분포</summary><div className="tt-table-scroll"><table className="tt-table"><thead><tr>
        {['교과','월','화','수','목','금','정오 이전 시작','정오 이후 시작','연속 블록'].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{[...distribution.subjects].map(([id,stats])=><tr key={id}><th>{plan.subjects.find(s=>s.id===id)?.label??id}</th>{stats.days.map((n,i)=><td key={i}>{n}</td>)}<td>{stats.morning}</td><td>{stats.afternoon}</td><td>{stats.blocks.size}</td></tr>)}</tbody></table></div></details>
      {summary.warnings.length>0&&<details className="tt-preview-details"><summary>기존 목표 및 계산 관련 안내 {summary.warnings.length}건</summary>{summary.warnings.map((w,i)=><p key={i}>{w.message}</p>)}</details>}
      <p className="tt-caption">연간 총량 비교이며 선택과목별 이수, 교과별 인정 시수, 학기별 차이 및 실제 실시 시수까지 보장하지 않습니다. 학점제 자료는 시수 목표로 환산하지 않습니다.</p>
    </section>}
    {tab==='audit-conflicts'&&<section className="tt-audit-section"><div className="tt-audit-toolbar"><h3>충돌 및 배정 조건 점검</h3><button type="button" className="tt-btn" onClick={onExportSchedule}><Download size={15}/> 날짜별 시간표 CSV</button></div>
      {issues.length?issues.map((message,i)=>{const [label,action]=issueAction(message);return <div className="tt-audit-issue" key={i}><AlertTriangle size={17}/><span>{issueTargets.get(message)?.label??message}</span><button type="button" className="tt-btn slim" onClick={action}>{label} <ArrowRight size={13}/></button></div>}):empty('현재 계산에서 발견된 충돌이 없습니다.')}
      <p className="tt-caption">기본 시간표와 날짜별 변경, 교사·학급·특별실 중복, 등록 자료와 배정 조건을 점검합니다. 같은 문구는 한 번만 표시합니다.</p>
    </section>}
    {tab==='audit-workload'&&<section className="tt-audit-section"><div className="tt-audit-toolbar"><h3>교사별 수업 부담</h3><label><input type="checkbox" checked={onlyIssues} onChange={e=>setOnlyIssues(e.target.checked)}/> 확인 필요만</label><button type="button" className="tt-btn" onClick={()=>onTab('rules')}>편성 기준 수정</button></div><p className="tt-caption">하루 최대 {workload.settings.maxDailyLessons}교시 · 연속 최대 {workload.settings.maxConsecutiveLessons}교시 · 권장 요일 편차 {workload.settings.targetDailySpread}교시</p>
      <div className="tt-table-scroll"><table className="tt-table tt-audit-table"><thead><tr>{['교사','월','화','수','목','금','주당','최대 연속','요일 편차','첫 교시','마지막 교시','점심 전후','확인'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{workload.rows.filter(r=>!onlyIssues||r.issues.length).map(r=><tr key={r.id}><th><button type="button" className="tt-audit-link" onClick={()=>focus('teacher',r.id)}>{r.label} <ArrowRight size={13}/></button></th>{r.counts.map((n,i)=><td key={i} className={n>workload.settings.maxDailyLessons?'tt-audit-negative':''}>{n}</td>)}<td><strong>{r.total}</strong></td><td className={r.maxRun>workload.settings.maxConsecutiveLessons?'tt-audit-negative':''}>{r.maxRun}</td><td>{r.spread}</td><td>{r.firstPeriods}</td><td>{r.lastPeriods}</td><td>{r.acrossLunch}</td><td>{r.issues.length?r.issues.join(' · '):'양호'}</td></tr>)}</tbody></table></div>
      {!workload.rows.filter(r=>!onlyIssues||r.issues.length).length&&<p className="tt-empty">표시할 교원 수업 부담 기록이 없습니다.</p>}
      <p className="tt-caption">기본 시간표의 수업 교시를 기준으로 하며, 보직·담임·행정·생활지도 부담은 포함하지 않습니다. 중복 수업은 충돌 점검에서 확인하세요.</p>
    </section>}
    {tab==='audit-publish'&&<section className="tt-audit-section"><h3>확정 전 검토</h3><p>시수 부족 학급 {shortages.length}개 · 목표 또는 계산 미확인 {unknown.length}개 · 점검 항목 {issues.length}건 · 수업 부담 확인 {workload.flagged}명</p><p className="tt-caption">상단에서 작업본을 저장한 후 적용 시작일과 확정·배포를 선택하세요. 저장과 배포는 별개이며, 최종 배포 가능 여부는 기존 서버 검증이 판단합니다. 이 점검은 법령 충족 인증이 아닙니다.</p></section>}
  </div>;
}
