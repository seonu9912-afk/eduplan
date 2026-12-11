"use client";
import { useMemo, useState } from "react";
import { Disclosure } from "@/components/ui/disclosure";
import type { calculateAcademic } from "@/lib/academic";
import { type curriculumTargets, hoursRange, targetHours, hourReviewStatus, academicLinkSummary } from "@/lib/academic-rebuild";
import type { Context } from "@/lib/models";
type Report = ReturnType<typeof calculateAcademic>;
type Targets = ReturnType<typeof curriculumTargets>;
const columns = ["교과","창체","자율·자치","동아리","진로","봉사","학교자율시간"] as const;
const creative = ["자율","자율·자치","동아리","진로","봉사"];
function value(counts:Record<string,number>, area:string) {
  if(area==="창체") return creative.reduce((n,k)=>n+(counts[k]??0),0);
  if(area==="자율·자치") return (counts["자율"]??0)+(counts["자율·자치"]??0);
  return counts[area]??0;
}
function scopes(report:Report,grade:number,semester:number) {
  const classes=report.classTotals.filter(r=>r.grade===grade&&r.semester===semester);
  return classes.length?classes.map(r=>({...r,name:grade+"학년 "+r.classNumber+"반"})):report.totals.filter(r=>r.grade===grade&&r.semester===semester).map(r=>({...r,name:grade+"학년 공통"}));
}
function displayArea(area:string) {return area==="자율"?"자율·자치":area;}
function allocationRows(report:Report, semester:number) {
  type Row = {date:string;title:string;department:string;source:string;sourceId:string;eventId?:string;periods:number[];labels:Record<string,string>};
  const slots=new Map<string,Row & {areas:Map<number,Map<string,Set<number|undefined>>>}>();
  for(const a of report.assignments) {
    if(a.semester!==semester) continue;
    const key=JSON.stringify([a.date,a.period,a.source,a.sourceId,a.title,a.department]);
    let slot=slots.get(key);
    if(!slot){slot={date:a.date,title:a.title,department:a.department,source:a.source,sourceId:a.sourceId,eventId:a.eventId,periods:[a.period],labels:{},areas:new Map()};slots.set(key,slot);}
    const byArea=slot.areas.get(a.grade)??new Map<string,Set<number|undefined>>();
    const area=displayArea(a.area), classes=byArea.get(area)??new Set<number|undefined>();
    classes.add(a.classNumber);byArea.set(area,classes);slot.areas.set(a.grade,byArea);
  }
  const groups=new Map<string,Row>();
  for(const slot of slots.values()){
    for(const [grade,byArea] of slot.areas){
      const count=report.classTotals.filter(r=>r.grade===grade&&r.semester===semester).length;
      slot.labels[grade]=[...byArea].map(([area,classes])=>{
        const numbers=[...classes].filter((n):n is number=>n!==undefined).sort((a,b)=>a-b);
        return area+(count>0&&numbers.length<count?" ("+numbers.join("·")+"반)":"");
      }).join(" / ");
    }
    const key=JSON.stringify([slot.date,slot.source,slot.sourceId,slot.title,slot.department,slot.labels]);
    const existing=groups.get(key);
    if(existing)existing.periods.push(...slot.periods);else groups.set(key,slot);
  }
  return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||Math.min(...a.periods)-Math.min(...b.periods)||a.title.localeCompare(b.title,"ko"));
}
function periodsText(periods:number[]) {
  const sorted=[...new Set(periods)].sort((a,b)=>a-b);
  const ranges:string[]=[];let start=sorted[0],end=start;
  for(const p of sorted.slice(1)){if(p===end+1)end=p;else{ranges.push(start===end?String(start):start+"~"+end);start=end=p;}}
  ranges.push(start===end?String(start):start+"~"+end);return ranges.join("·")+"교시";
}
function AcademicLinkStatus({report,targets,semester}:{report:Report;targets:Targets;semester:number}){
  const rows=useMemo(()=>academicLinkSummary(report,targets,semester),[report,targets,semester]);
  const ready=rows.filter(r=>r.ready).length;
  return <Disclosure className="ar-panel" label={<span>자료 연계 현황 <small> · {report.basis==="calendar"?"계획 비교 가능":"검증 가능"} {ready}/{rows.length}개 학년</small></span>}>
    <div className="ar-scroll"><table className="ar-hours ar-compact-hours">
      <thead><tr>{["학년","교육과정 기준","수업일","행사·반복 활동",report.basis==="calendar"?"교과 가정":"기본 시간표","미확인 교시","검증 상태"].map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.grade}>
        <th>{r.grade}학년<small>{r.classes?r.classes+"개 학급 합계":"학년 공통"}</small></th>
        <td>{r.registered}/2<small>교과·창체</small></td>
        <td>{r.days}일{r.unconfigured>0&&<small>교시 미설정 {r.unconfigured}건</small>}</td>
        <td>{r.calendarPeriods}</td>
        <td>{report.basis==="calendar"?r.assumedSubjectPeriods:r.timetablePeriods}</td>
        <td>{r.missing+r.conflicts}{r.conflicts>0&&<small>충돌 {r.conflicts}</small>}</td>
        <td>{r.ready?(report.basis==="calendar"?"계획 비교 가능":"검증 가능"):"검증 보류"}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="ar-muted">{report.basis==="calendar"?"교과 가정은 기본 운영 교시 중 행사·반복 활동이 아닌 교시입니다. 계획 비교 가능은 시간표 검증이나 시수 충족을 뜻하지 않습니다.":"행사·반복 활동과 기본 시간표는 시수 계산에 적용된 출처입니다. 검증 가능은 자료 연계 상태이며 기준 시수 충족을 뜻하지 않습니다."} 학급이 등록되지 않은 학년은 학년 공통 기준으로 표시합니다.</p>
  </Disclosure>;
}
export function SemesterHours({context:c,report,targets,semester,setSemester,openEvent}:{context:Context;report:Report;targets:Targets;semester:number;setSemester:(n:number)=>void;openEvent:(id:string)=>void}){
  const [compare,setCompare]=useState(true),[area,setArea]=useState("all");
  const byGrade=c.grades.map(grade=>({grade,rows:scopes(report,grade,semester),target:targets.find(t=>t.grade===grade&&t.semester===semester)}));
  const rows=useMemo(()=>allocationRows(report,semester),[report,semester]);
  const filtered=rows.filter(r=>area==="all"||Object.values(r.labels).some(label=>label.includes(area)));
  return <>
    <div className="ar-line"><h3>시수 현황</h3><div className="ar-annual-display" role="group" aria-label="학기 선택">{[1,2].map(n=><button key={n} type="button" aria-pressed={semester===n} onClick={()=>setSemester(n)}>{n}학기</button>)}</div></div>
    <AcademicLinkStatus report={report} targets={targets} semester={semester}/>
    <div className="ar-scroll"><table className="ar-hours ar-compact-hours"><thead><tr><th>학년</th>{columns.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
    {byGrade.map(g=><tr key={g.grade}><th>{g.grade}학년</th>{columns.map(k=>{
      const values=g.rows.map(r=>value(r.counts,k));
      const target=targetHours(g.target,k);
      const statuses=g.rows.map((r,i)=>hourReviewStatus(target,values[i],r));
      const shortage=statuses.includes("short");
      const pending=target!==null&&(!statuses.length||statuses.includes("pending"));
      return <td key={k} className={shortage?"ar-hours-short":undefined}><strong>{values.length?hoursRange(values):"—"}</strong>{compare&&target!==null&&<small> / {target}</small>}{compare&&target===null&&(k==="교과"||k==="창체")&&<small>기준 미등록</small>}{pending&&<small>검증 보류</small>}{compare&&target!==null&&!pending&&statuses.length>0&&<small>{shortage?"부족":"충족"}</small>}</td>;
    })}</tr>)}</tbody></table></div>
    {byGrade.some(g=>!!g.target?.unassignedCreativeHours)&&<p className="ar-muted" role="status">소속 미지정 창체 활동의 시수는 창체 총계에 포함되지만, 세부 영역의 기준 비교는 보류합니다.</p>}
    <p className="ar-muted">교육과정 기준: {byGrade.map(g=>g.grade+"학년 "+(g.target?.source==="published"?"공개본":g.target?.source==="draft"?"저장 편성안":"미등록")).join(" · ")}</p>
    <div className="ar-line"><p className="ar-muted">편성 시수 / 교육과정 기준 · 학급 간 차이는 범위로 표시합니다. {report.basis==="calendar"?"미배정 교시는 교과로 가정한 계획 값입니다.":"기본 시간표 미배정 교시는 교과 확보 시수로 잠정 집계하며 검증을 보류합니다."}</p><label className="ar-check"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>기준 시수 표시</label></div>
    {byGrade.filter(g=>columns.some(k=>new Set(g.rows.map(r=>value(r.counts,k))).size>1)).map(g=><Disclosure key={g.grade} className="ar-panel" label={g.grade+"학년 학급별 시수 차이"}><div className="ar-scroll"><table className="ar-hours ar-compact-hours"><thead><tr><th>학급</th>{columns.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{g.rows.map(r=><tr key={r.name}><th>{r.name}</th>{columns.map(k=>{const actual=value(r.counts,k);const target=targetHours(g.target,k);const status=hourReviewStatus(target,actual,r);return <td key={k} className={status==="short"?"ar-hours-short":undefined}>{actual}{compare&&target!==null&&<small> / {target} · {status==="pending"?"검증 보류":status==="short"?"부족":"충족"}</small>}</td>;})}</tr>)}</tbody></table></div></Disclosure>)}
    <div className="ar-line"><h3>{semester}학기 창체·학교자율시간 편성 내역 · {filtered.length}건</h3><label>영역 <select value={area} onChange={e=>setArea(e.target.value)}>{["all","자율·자치","동아리","진로","봉사","학교자율시간"].map(k=><option key={k} value={k}>{k==="all"?"전체 영역":k}</option>)}</select></label></div>
    <div className="ar-scroll ar-assignment-list"><table className="ar-hours ar-compact-hours"><thead><tr>{["날짜","교시","활동명","담당 부서",...c.grades.map(g=>g+"학년")].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{filtered.map((r,i)=><tr key={i}><td>{r.date.slice(5)}</td><td>{periodsText(r.periods)}</td><td className="ar-activity-name">{r.eventId&&c.events.some(e=>e.id===r.eventId)?<button type="button" onClick={()=>openEvent(r.eventId!)}>{r.title}</button>:r.title}{r.source==="recurring"&&<small>반복</small>}{r.source==="timetable"&&<small>시간표</small>}</td><td>{r.department||"—"}</td>{c.grades.map(g=><td key={g}>{r.labels[g]??"—"}</td>)}</tr>)}</tbody></table>{!filtered.length&&<p className="ar-muted">해당 학기에 집계된 활동이 없습니다.</p>}</div>
    <p className="ar-muted">{report.basis==="calendar"?"날짜별 행사 → 반복 활동 → 교과 확보 시수 가정 순으로 집계합니다. 실제 기본 시간표는 사용하지 않습니다.":"날짜별 행사 → 반복 활동 → 적용 중인 기본시간표 순으로 한 교시를 한 번만 집계합니다. 시간표가 없는 기간은 학사일정에 등록한 활동만 집계합니다."} 공휴일·방학·학급별 예외를 반영합니다. 교육과정에 별도 기준이 등록된 창체 영역과 학교자율시간만 세부 비교합니다.</p>
  </>;
}
type Issue={key:string;type:string;date?:string;title:string;details:string[]};
export function PlanningChecks({report,targets,summer,openDate,openEvents}:{report:Report;targets:Targets;summer:boolean;openDate:(d:string)=>void;openEvents:(d:string)=>void}){
 const [filter,setFilter]=useState("전체");
 const groups=new Map<string,Issue>();
 function add(key:string,type:string,title:string,detail:string,date?:string){const current=groups.get(key);if(current){if(!current.details.includes(detail))current.details.push(detail);}else groups.set(key,{key,type,title,date,details:[detail]});}
 for(const w of report.warnings){
   const date=w.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
   const type=w.includes("중복 배정")?"교시 중복":w.includes("범위 확인")?"운영 범위 이탈":"기타 확인";
   const overlap=w.match(/중복 배정 \((.*)\)$/)?.[1];
   const range=w.match(/^\d{4}-\d{2}-\d{2} \d+학년(?: \d+반)? (.*): (?:수업일·교시|반복 활동 교시) 범위 확인$/)?.[1];
   const title=overlap||range||w;
   const key=JSON.stringify([type,date,title]);
   add(key,type,title,w,date);
 }
 if(!summer)add("summer","기타 확인","학기 경계 확인","여름방학 미설정: 학기별 수업일수 및 시수 확인 필요");
 for(const t of targets){
   const rows=scopes(report,t.grade,t.semester);
   if(t.subject==null||t.creative==null)add("target:"+t.grade+":"+t.semester,"검증 보류",t.grade+"학년 "+t.semester+"학기 기준 시수 미등록","교육과정 기준이 등록되면 검증할 수 있습니다.");
   for(const r of rows){
     if(!r.days||r.conflicts||r.unconfigured||r.missingTimetable){
       const reasons=[!r.days?"수업일 미설정":"",r.conflicts?r.conflicts+"개 교시 충돌":"",r.unconfigured?r.unconfigured+"일 기본 교시 미설정":"",r.missingTimetable?r.missingTimetable+"개 교시 시간표 미배정":""].filter(Boolean);
       add("pending:"+t.grade+":"+t.semester,"검증 보류",t.grade+"학년 "+t.semester+"학기 시수 검증 보류",r.name+" · "+reasons.join(" / "));
     }
     for(const k of columns){
       const target=targetHours(t,k),n=value(r.counts,k);
       if(target===null||hourReviewStatus(target,n,r)!=="short")continue;
       add("short:"+t.grade+":"+t.semester+":"+k,"시수 점검",t.grade+"학년 "+t.semester+"학기 "+k+" 시수 부족",r.name+" · "+n+" / "+target+"시간 ("+(target-n)+"시간 부족)");
     }
   }
 }
 const issues=[...groups.values()].sort((a,b)=>(a.date??"9999").localeCompare(b.date??"9999"));
 const types=["전체","교시 중복","운영 범위 이탈","시수 점검","검증 보류","기타 확인"];
 const validDates=new Set(report.days.map(d=>d.date));
 return <section className="ar-checks">
   <div className="ar-line"><h3>편성 점검 결과</h3><span className="ar-muted">확인 필요 {issues.length}개 항목</span></div>
   <div className="ar-check-summary">{types.map(t=><button key={t} type="button" aria-pressed={filter===t} onClick={()=>setFilter(t)}><span>{t}</span><strong>{t==="전체"?issues.length:issues.filter(i=>i.type===t).length}</strong></button>)}</div>
   {issues.filter(i=>filter==="전체"||i.type===filter).map(i=><Disclosure className="ar-panel ar-issue" key={i.key} label={<span className="ar-issue-heading"><span className="ar-issue-type" data-kind={i.type}>{i.type}</span><span>{i.date?i.date.slice(5)+" · ":""}{i.title}</span><small>{i.details.length}개 세부 항목</small></span>}><ul>{i.details.map(d=><li key={d}>{d}</li>)}</ul>{i.date&&validDates.has(i.date)&&<div className="ar-tools"><button type="button" onClick={()=>openDate(i.date!)}>연간 학사력 확인</button><button type="button" onClick={()=>openEvents(i.date!)}>행사 편성으로 이동</button></div>}</Disclosure>)}
   {!issues.some(i=>filter==="전체"||i.type===filter)&&<p className="ar-panel">해당 유형에서 확인이 필요한 항목이 없습니다.</p>}
   <p className="ar-muted">{report.basis==="calendar"?"학사일정 단독 검토 결과는 입력한 활동과 교과 확보 시수 가정에 따른 계획상의 판단입니다. 실제 시간표와 다를 수 있습니다.":"검증 보류는 시수 부족과 구분합니다. 시간표 미배정이나 기준 미등록 상태에서 계산된 값은 잠정 값입니다."}</p>
 </section>;
}
