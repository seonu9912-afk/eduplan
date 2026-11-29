"use client";
import { useMemo, useState } from "react";
import { Disclosure } from "@/components/ui/disclosure";
import type { calculateAcademic } from "@/lib/academic";
import { type curriculumTargets, hoursRange, activityComparisonAreas, activityHours } from "@/lib/academic-rebuild";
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
export function SemesterHours({context:c,report,targets,semester,setSemester,openEvent}:{context:Context;report:Report;targets:Targets;semester:number;setSemester:(n:number)=>void;openEvent:(id:string)=>void}){
  const [compare,setCompare]=useState(true),[area,setArea]=useState("all");
  const byGrade=c.grades.map(grade=>({grade,rows:scopes(report,grade,semester),target:targets.find(t=>t.grade===grade&&t.semester===semester)}));
  const rows=useMemo(()=>allocationRows(report,semester),[report,semester]);
  const filtered=rows.filter(r=>area==="all"||Object.values(r.labels).some(label=>label.includes(area)));
  return <>
    <div className="ar-line"><h3>시수 현황</h3><div className="ar-annual-display" role="group" aria-label="학기 선택">{[1,2].map(n=><button key={n} type="button" aria-pressed={semester===n} onClick={()=>setSemester(n)}>{n}학기</button>)}</div></div>
    <div className="ar-scroll"><table className="ar-hours ar-compact-hours"><thead><tr><th>학년</th>{columns.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
    {byGrade.map(g=><tr key={g.grade}><th>{g.grade}학년</th>{columns.map(k=>{
      const values=g.rows.map(r=>value(r.counts,k));const target=k==="교과"?g.target?.subject:k==="창체"?g.target?.creative:undefined;
      const provisional=g.rows.some(r=>r.conflicts||r.unconfigured);
      return <td key={k} className={target!=null&&!provisional&&values.some(n=>n<target)?"ar-hours-short":undefined}><strong>{values.length?hoursRange(values):"—"}</strong>{compare&&target!=null&&<small> / {target}</small>}{provisional&&k==="교과"&&<small>잠정</small>}</td>;
    })}</tr>)}</tbody></table></div>
    <div className="ar-line"><p className="ar-muted">편성 시수 기준 · 학급 간 차이는 범위로 표시합니다. 교과 시수는 개별 교과 배정 전 확보 시수입니다.</p><label className="ar-check"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>기준 시수 표시</label></div>
    {byGrade.filter(g=>columns.some(k=>new Set(g.rows.map(r=>value(r.counts,k))).size>1)).map(g=><Disclosure key={g.grade} className="ar-panel" label={g.grade+"학년 학급별 시수 차이"}><div className="ar-scroll"><table className="ar-hours ar-compact-hours"><thead><tr><th>학급</th>{columns.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{g.rows.map(r=><tr key={r.name}><th>{r.name}</th>{columns.map(k=><td key={k}>{value(r.counts,k)}</td>)}</tr>)}</tbody></table></div></Disclosure>)}
    <Disclosure className="ar-panel" label="창의적 체험활동 세부 시수 비교">
      <p className="ar-muted">교육과정에 실제 등록된 영역별 기준 시수를 표시합니다. 확보 시수가 기준보다 많아도 정상입니다. 스포츠클럽은 기존 반복 활동명 또는 명시된 행사명으로 구분하며, 기준이 없는 영역은 미설정으로 표시합니다.</p>
      <div className="ar-scroll"><table className="ar-hours ar-compact-hours"><thead><tr><th>학년</th>{activityComparisonAreas.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
      {byGrade.map(g=><tr key={g.grade}><th>{g.grade}학년</th>{activityComparisonAreas.map(k=>{
        const values=g.rows.map(r=>activityHours(r,k)),target=g.target?.activityTargets[k];
        const provisional=g.rows.some(r=>r.conflicts||r.unconfigured);
        return <td key={k} className={target!=null&&!provisional&&values.some(n=>n<target)?"ar-hours-short":undefined}>
          <strong>{values.length?hoursRange(values):"—"}</strong><small>{provisional?"잠정":target==null?"기준 미설정":"/ "+target}</small>
        </td>;
      })}</tr>)}</tbody></table></div>
      <p className="ar-muted">동아리 합계는 일반 동아리와 학교스포츠클럽을 포함합니다. 자유학기 세부 영역은 별도 배정 지원 전까지 비교하지 않습니다.</p>
    </Disclosure>
    <div className="ar-line"><h3>{semester}학기 창체·학교자율시간 편성 내역 · {filtered.length}건</h3><label>영역 <select value={area} onChange={e=>setArea(e.target.value)}>{["all","자율·자치","동아리","진로","봉사","학교자율시간"].map(k=><option key={k} value={k}>{k==="all"?"전체 영역":k}</option>)}</select></label></div>
    <div className="ar-scroll ar-assignment-list"><table className="ar-hours ar-compact-hours"><thead><tr>{["날짜","교시","활동명","담당 부서",...c.grades.map(g=>g+"학년")].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{filtered.map((r,i)=><tr key={i}><td>{r.date.slice(5)}</td><td>{periodsText(r.periods)}</td><td className="ar-activity-name">{r.eventId&&c.events.some(e=>e.id===r.eventId)?<button type="button" onClick={()=>openEvent(r.eventId!)}>{r.title}</button>:r.title}{r.source==="recurring"&&<small>반복</small>}</td><td>{r.department||"—"}</td>{c.grades.map(g=><td key={g}>{r.labels[g]??"—"}</td>)}</tr>)}</tbody></table>{!filtered.length&&<p className="ar-muted">해당 학기에 집계된 활동이 없습니다.</p>}</div>
    <p className="ar-muted">시수 집계에 실제 반영된 배정만 표시합니다. 행사 우선 적용, 반복 활동 제외일, 학급별 예외를 반영하며 중복·범위 이탈은 편성 점검에서 확인합니다. 세부 시수 비교에서는 등록된 활동 영역별 기준을 확인할 수 있습니다.</p>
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
   if(t.subject==null||t.creative==null)add("target:"+t.grade+":"+t.semester,"시수 점검",t.grade+"학년 "+t.semester+"학기 기준 시수 미설정","교육과정에서 기준 시수를 확인해 주세요.");
   for(const [k,target] of [["교과",t.subject],["창체",t.creative]] as const){
     if(target==null)continue;
     for(const r of rows){if(r.conflicts||r.unconfigured)continue;const n=value(r.counts,k);if(n<target)add("short:"+t.grade+":"+t.semester+":"+k,"시수 점검",t.grade+"학년 "+t.semester+"학기 "+k+" 시수 부족",r.name+" · "+n+" / "+target+"시간 ("+(target-n)+"시간 부족)");}
   }
 }
 const issues=[...groups.values()].sort((a,b)=>(a.date??"9999").localeCompare(b.date??"9999"));
 const types=["전체","교시 중복","운영 범위 이탈","시수 점검","기타 확인"];
 const validDates=new Set(report.days.map(d=>d.date));
 return <section className="ar-checks">
   <div className="ar-line"><h3>편성 점검 결과</h3><span className="ar-muted">확인 필요 {issues.length}개 항목</span></div>
   <div className="ar-check-summary">{types.map(t=><button key={t} type="button" aria-pressed={filter===t} onClick={()=>setFilter(t)}><span>{t}</span><strong>{t==="전체"?issues.length:issues.filter(i=>i.type===t).length}</strong></button>)}</div>
   {issues.filter(i=>filter==="전체"||i.type===filter).map(i=><Disclosure className="ar-panel ar-issue" key={i.key} label={<span className="ar-issue-heading"><span className="ar-issue-type" data-kind={i.type}>{i.type}</span><span>{i.date?i.date.slice(5)+" · ":""}{i.title}</span><small>{i.details.length}개 세부 항목</small></span>}><ul>{i.details.map(d=><li key={d}>{d}</li>)}</ul>{i.date&&validDates.has(i.date)&&<div className="ar-tools"><button type="button" onClick={()=>openDate(i.date!)}>연간 학사력 확인</button><button type="button" onClick={()=>openEvents(i.date!)}>행사 편성으로 이동</button></div>}</Disclosure>)}
   {!issues.some(i=>filter==="전체"||i.type===filter)&&<p className="ar-panel">해당 유형에서 확인이 필요한 항목이 없습니다.</p>}
   <p className="ar-muted">경고는 숨기거나 삭제하지 않습니다. 개별 교과 시간표 배치는 이 단계의 오류로 처리하지 않습니다.</p>
 </section>;
}
