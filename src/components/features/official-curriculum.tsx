"use client";
import {useState,Fragment} from "react";
import {Printer} from "lucide-react";
import {Button} from "@/components/ui/button";
import {addDays} from "@/lib/domain";
import type {Context} from "@/lib/models";
import {operatingPublishedTerms,publishedCurriculumRows, sumPublished, strictPublished,groupReference,publishedStudentTotal,type PublishedRow} from "@/lib/published-curriculum-table";
import "./curriculum-display.css";
const show=(n:number|null|undefined)=>n==null?"—":n===0?"":Number(n.toFixed(2));
const signed=(n:number|null)=>n==null?"—":n>0?"+"+n:n;
export function OfficialCurriculum({context:c}:{context:Context}){
 const year=c.year!.year,end=addDays((year+1)+"-03-01",-1);
 const plans=(c.curriculumPublications??[]).filter(p=>!p.starts_on||p.starts_on<=end);
 const cohorts=[...new Set(plans.map(p=>p.cohort_year))].sort((a,b)=>b-a);
 const [mode,setMode]=useState<"current"|"cohort">("current"),[selection,setSelection]=useState<{cohort:number;id?:string}|null>(null),[mobileGrade,setMobileGrade]=useState(c.grades[0]??1),[weekly,setWeekly]=useState(false);
 const preferred=selection?.cohort??year;
 const cohort=cohorts.includes(preferred)?preferred:cohorts.find(v=>v<=year)??cohorts[0];
 const history=plans.filter(p=>p.cohort_year===cohort);
 const selected=history.find(p=>p.id===selection?.id)??history[0];
 const terms=mode==="cohort"?c.grades.flatMap(grade=>[1,2].map(semester=>({grade,semester,plan:selected}))):operatingPublishedTerms(c);
 const operatingSources=c.grades.map(grade=>{
  const gradeTerms=terms.filter(t=>t.grade===grade);
  const [first,second]=gradeTerms.map(t=>t.plan);
  const source=grade+"학년 "+(year-grade+1)+"학년도 입학생";
  if(!first&&!second)return source+" (미공개)";
  if(first?.id===second?.id)return source;
  const label=(plan:typeof first)=>plan?plan.version+"차":"미공개";
  return source+" (1학기 "+label(first)+" · 2학기 "+label(second)+")";
 });
 const rows=publishedCurriculumRows(c,terms);
 const groups=[...new Set(rows.map(r=>r.category))].map(category=>({category,groups:[...new Set(rows.filter(r=>r.category===category).map(r=>r.group))].map(group=>({group,rows:rows.filter(r=>r.category===category&&r.group===group)}))}));
 const isCohort=mode==="cohort",credits=terms.some(t=>t.plan?.unit==="credits");
 const detail=terms.some(t=>t.plan?.design?.format==="eduplan-curriculum-v2")&&!credits;
 const freeCols=terms.map((_,i)=>detail&&rows.some(r=>r.values[i].free!==null&&r.values[i].free!==0));
 const anyFree=freeCols.some(Boolean)||rows.some(r=>r.category==="자유학기활동");
 const compare=isCohort&&c.schoolType==="중학교"&&!credits&&cohort>=2025;
 const baseline=compare&&anyFree&&detail;
 const unit=credits?"학점":"시수";
 const title=mode==="current"?year+"학년도 전학년 교육과정 편성표":cohort+"학년도 입학생 교육과정 편성표";
 const totalCols=3+(compare?2:0)+(baseline?2:0)+(isCohort?1:0)+terms.reduce((n,_,i)=>n+1+(detail?1:0)+(freeCols[i]?1:0),0);
 const mobileTerms=terms.map((t,i)=>({...t,i})).filter(t=>t.grade===mobileGrade);
 const hasChoices=(t:typeof terms[number])=>t.plan?.design?.choiceSets?.some(s=>s.grade===t.grade&&s.semester===t.semester);
 const choices=terms.some(hasChoices);
 const mobileChoices=mobileTerms.some(hasChoices);
 const studentTotals=terms.map((t,i)=>choices?publishedStudentTotal(rows,t,i):null);
 const mobileStudentTotals=mobileTerms.map(t=>studentTotals[t.i]);
 const totalFor=(list:PublishedRow[],index:number)=>sumPublished(list.map(r=>r.values[index].actual));
 const rowBase=(r:PublishedRow)=>strictPublished(r.values.filter(v=>v.actual!==null).map(v=>v.base));
 const sumRow=(r:PublishedRow)=>sumPublished(r.values.map(v=>v.actual));
 const totalActual=(list:PublishedRow[])=>sumPublished(list.map(sumRow));
 const totalBase=(list:PublishedRow[])=>strictPublished(list.filter(r=>sumRow(r)!==null).map(rowBase));
 function summary(label:string,list:PublishedRow[]){
  return <tr className="oc-summary"><th colSpan={3}>{label}</th>{compare&&<><td/><td/></>}{baseline&&<><td>{show(totalBase(list))}</td><td/></>}{isCohort&&<td>{show(totalActual(list))}</td>}{terms.map((_,i)=><Fragment key={i}><td>{show(totalFor(list,i))}</td>{detail&&<td>{show(strictPublished(list.filter(r=>r.values[i].actual!==null).map(r=>r.values[i].weekly)))}</td>}{freeCols[i]&&<td>{signed(sumPublished(list.map(r=>r.values[i].free)))}</td>}</Fragment>)}</tr>;
 }
 if(!plans.length)return <p className="panel school-reader-empty">공개된 교육과정 편성표가 없습니다.</p>;
 return <section className="school-plan-reader official-curriculum-display oc">
  <div className="school-reader-toolbar no-print"><div className="oc-segment" role="group" aria-label="교육과정 조회 범위"><button type="button" aria-pressed={mode==="current"} onClick={()=>setMode("current")}>당해연도</button><button type="button" aria-pressed={mode==="cohort"} onClick={()=>setMode("cohort")}>입학년도별</button></div>
   {isCohort&&<label>입학년도 <select value={cohort} onChange={e=>setSelection({cohort:Number(e.target.value)})}>{cohorts.map(v=><option key={v} value={v}>{v}학년도 입학생</option>)}</select></label>}
   {isCohort&&history.length>1&&<label>공개 버전 <select value={selected?.id} onChange={e=>setSelection({cohort,id:e.target.value})}>{history.map((p,i)=><option key={p.id} value={p.id}>{p.starts_on??p.confirmed_at.slice(0,10)} · {history.length-i}차</option>)}</select></label>}
   <Button className="oc-print" variant="outline" onClick={()=>window.print()}><Printer/> 인쇄</Button>
  </div>
  <h2 className="oc-title">{title}</h2>
  {isCohort&&selected&&<p className="muted">{selected.starts_on&&selected.starts_on+" 적용 · "}{selected.confirmed_at.slice(0,10)} 공개{selected.change_note&&" · "+selected.change_note}</p>}
  {!isCohort&&<p className="muted">{operatingSources.join(" · ")}</p>}
  {!isCohort&&rows.length>0&&[1,2].some(n=>!c.semesters.some(t=>t.number===n&&t.end_date))&&
    <p className="muted">종료일이 없는 학기는 학년도 말까지 적용된 공개본을 표시합니다.</p>}
  {!rows.length&&<p className="school-reader-empty">해당 범위에 공개된 교육과정이 없습니다.</p>}
  {!!rows.length&&<>
   <div className="official-curriculum-mobile no-print">
    <div className="oc-segment" role="group" aria-label="조회 학년">{c.grades.map(g=><button key={g} type="button" aria-pressed={mobileGrade===g} onClick={()=>setMobileGrade(g)}>{g}학년</button>)}</div>
    {detail&&<label className="oc-weekly"><input type="checkbox" checked={weekly} onChange={e=>setWeekly(e.target.checked)}/>주당 시수</label>}
    <table aria-label={mobileGrade+"학년 공개 교육과정 편성표"}><thead><tr><th>교과목</th><th>1학기</th><th>2학기</th><th>{weekly&&detail?"평균":"합계"}</th></tr></thead><tbody>
      {groups.map(cat=><Fragment key={cat.category}><tr className="oc-mobile-group"><th colSpan={4}>{cat.category}</th></tr>{cat.groups.flatMap(g=>g.rows).filter(r=>mobileTerms.some(t=>r.values[t.i].actual!==null)).map(r=>{const values=mobileTerms.map(t=>weekly&&detail?r.values[t.i].weekly:r.values[t.i].actual);const sum=sumPublished(values);return <tr key={r.id}><th>{r.name}</th>{values.map((v,i)=><td key={i}>{show(v)}</td>)}<td>{weekly&&detail?show(strictPublished(values)===null?null:(sum??0)/2):show(sum)}</td></tr>;})}</Fragment>)}
    </tbody><tfoot><tr><th>학년 {weekly&&detail?"주당 평균":"합계"}<small> (편성 과목)</small></th>{mobileTerms.map(t=><td key={t.i}>{show(weekly&&detail?strictPublished(rows.filter(r=>r.values[t.i].actual!==null).map(r=>r.values[t.i].weekly)):totalFor(rows,t.i))}</td>)}<td>{weekly&&detail?"—":show(sumPublished(mobileTerms.map(t=>totalFor(rows,t.i))))}</td></tr>
    {mobileChoices&&!(weekly&&detail)&&<tr><th scope="row">학생 이수 합계</th>{mobileTerms.map(t=><td key={t.i}>{show(studentTotals[t.i])}</td>)}<td>{show(strictPublished(mobileStudentTotals))}</td></tr>}
    </tfoot></table>
   </div>
   <div className="table-scroll official-curriculum-full"><table className="school-reader-list school-curriculum-sheet oc-detail" aria-label="공개 교육과정 편성표">
    <thead><tr><th colSpan={3} rowSpan={2}>구분</th>{compare&&<><th rowSpan={2}>기준<br/>{unit}</th><th rowSpan={2}>증감</th></>}{baseline&&<th colSpan={2}>일반학기제 환산</th>}{isCohort&&<th rowSpan={2}>편성<br/>{unit}</th>}{c.grades.map(g=><th key={g} colSpan={terms.reduce((n,t,i)=>n+(t.grade===g?1+(detail?1:0)+(freeCols[i]?1:0):0),0)}>{g}학년</th>)}</tr><tr>{baseline&&<><th>편성</th><th>증감</th></>}{terms.map((t,i)=><Fragment key={i}><th>{t.semester}학기</th>{detail&&<th>주당</th>}{freeCols[i]&&<th>자유학기<br/>조정</th>}</Fragment>)}</tr></thead>
    <tbody>{groups.map(cat=><Fragment key={cat.category}>{cat.groups.map((group,gi)=><Fragment key={group.group}>{group.rows.map((r,ri)=>{
      const ref=compare?groupReference(group.group,cohort,c.schoolType):null,actual=totalActual(group.rows),base=totalBase(group.rows);
      return <tr key={r.id}>{gi===0&&ri===0&&<th className="oc-category" rowSpan={cat.groups.reduce((n,g)=>n+g.rows.length,0)}>{cat.category}</th>}{ri===0&&<th className="oc-group" rowSpan={group.rows.length}>{group.group}</th>}<th className="oc-subject">{r.name}</th>{compare&&ri===0&&<><td className="oc-reference" rowSpan={group.rows.length}>{show(ref)}</td><td className="oc-reference" rowSpan={group.rows.length}>{signed(ref!==null&&actual!==null?actual-ref:null)}</td></>}{baseline&&<><td>{show(rowBase(r))}</td>{ri===0&&<td rowSpan={group.rows.length}>{signed(ref!==null&&base!==null?base-ref:null)}</td>}</>}{isCohort&&<td className="oc-total">{show(sumRow(r))}</td>}{r.values.map((v,i)=><Fragment key={i}><td>{show(v.actual)}</td>{detail&&<td className="oc-week">{show(v.weekly)}</td>}{freeCols[i]&&<td>{signed(v.free)}</td>}</Fragment>)}</tr>;
    })}</Fragment>)}{summary(cat.category+" 소계",cat.groups.flatMap(g=>g.rows))}</Fragment>)}
    {summary("편성 과목 합계",rows)}
    {choices&&<tr className="oc-summary"><th colSpan={totalCols-terms.reduce((n,_,i)=>n+1+(detail?1:0)+(freeCols[i]?1:0),0)}>학생 이수 합계</th>{terms.map((_,i)=><Fragment key={i}><td>{show(studentTotals[i])}</td>{detail&&<td/>}{freeCols[i]&&<td/>}</Fragment>)}</tr>}</tbody>
   </table></div>
   <p className="muted oc-footnote">공개 확정본 기준 · ‘—’는 자료 없음, 빈칸은 0입니다. {detail?"주당 시수는 확정본의 저장값이며 자유학기 조정은 명시된 항목만 표시합니다. ":"기존 공개본에 주당 시수와 자유학기 조정 정보가 없는 경우 표시하지 않습니다. "}{baseline?"일반학기제 환산은 명시된 자유학기 조정 시수만 되돌린 값입니다. ":""}{choices?"편성 과목 합계는 개설된 선택과목을 모두 더한 값입니다. 선택에 따라 이수량이 달라지면 학생 이수 합계는 표시하지 않습니다.":""}</p>
  </>}
 </section>;
}
