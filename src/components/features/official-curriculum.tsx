"use client";
import {useState,Fragment} from "react";
import {Printer} from "lucide-react";
import {useRouter} from "next/navigation";
import {Empty} from "@/components/common";
import {PageToolbar,ToolbarIconGroup,ToolbarIconButton} from "@/components/ui/page-toolbar";
import {ReaderPeriodNavigator,ReaderViewSegment,ReaderPeriodDialog} from "./reader-controls";
import {PublishedCurriculumWorksheet,publishedModel} from "./published-curriculum-worksheet";
import "./reader-controls.css";
import {addDays} from "@/lib/domain";
import {matchGroup} from "@/lib/curriculum-design";
import type {Context} from "@/lib/models";
import {operatingPublishedTerms,publishedCurriculumRows, sumPublished, strictPublished,groupReference,publishedStudentTotal,publishedSubjectCount,publishedLimitedSubjectCount,type PublishedRow} from "@/lib/published-curriculum-table";
import "./curriculum-display.css";
const show=(n:number|null|undefined)=>n==null?"—":n===0?"":Number(n.toFixed(2));
const signed=(n:number|null)=>n==null?"—":n>0?"+"+n:n;
export function OfficialCurriculum({context:c}:{context:Context}){
 const router=useRouter();
 const year=c.year!.year,end=addDays((year+1)+"-03-01",-1);
 const plans=(c.curriculumPublications??[]).filter(p=>!p.starts_on||p.starts_on<=end);
 const cohorts=[...new Set(plans.map(p=>p.cohort_year))].sort((a,b)=>b-a);
 const [mode,setMode]=useState<"current"|"cohort">("current"),[selection,setSelection]=useState<{cohort:number;id?:string}|null>(null),[mobileGrade,setMobileGrade]=useState(c.grades[0]??1),[weekly,setWeekly]=useState(false);
 const [cohortPicker,setCohortPicker]=useState(false);
 const preferred=selection?.cohort??year;
 const cohort=cohorts.includes(preferred)?preferred:cohorts.find(v=>v<=year)??cohorts[0]??year;
 const history=plans.filter(p=>p.cohort_year===cohort);
 const selected=history.find(p=>p.id===selection?.id)??history[0];
 const terms=mode==="cohort"?c.grades.flatMap(grade=>[1,2].map(semester=>({grade,semester,plan:selected}))):operatingPublishedTerms(c);
 const operatingSources=c.grades.map(grade=>{
  const [first,second]=terms.filter(t=>t.grade===grade).map(t=>t.plan);
  const source=grade+"학년 "+(year-grade+1)+"학년도 입학생";
  if(!first&&!second)return source+" (미공개)";
  if(first?.id===second?.id)return source;
  const label=(plan:typeof first)=>plan?plan.version+"차":"미공개";
  return source+" (1학기 "+label(first)+" · 2학기 "+label(second)+")";
 });
 const rows=publishedCurriculumRows(c,terms);
 const autonomyRows=rows.filter(r=>r.category==="학교자율시간");
 const displayCategory=(r:PublishedRow)=>r.category==="학교자율시간"?"교과":r.category;
 const groups=[...new Set(rows.map(displayCategory))].map(category=>({category,groups:[...new Set(rows.filter(r=>displayCategory(r)===category).map(r=>r.group))].map(group=>({group,rows:rows.filter(r=>displayCategory(r)===category&&r.group===group)}))}));
 const isCohort=mode==="cohort",credits=terms.some(t=>t.plan?.unit==="credits");
 const detail=terms.some(t=>t.plan?.design?.format==="eduplan-curriculum-v2")&&!credits;
 const freeCols=terms.map((_,i)=>detail&&rows.some(r=>r.values[i].free!==null&&r.values[i].free!==0));
 const anyFree=freeCols.some(Boolean)||rows.some(r=>r.category==="자유학기활동");
 const compare=isCohort&&c.schoolType==="중학교"&&!credits;
 const baseline=compare&&anyFree&&detail;
 const unit=credits?"학점":"시수";
 const title=mode==="current"?year+"학년도":cohort+"학년도 입학생";
 const cohortIndex=cohorts.indexOf(cohort);
 const years=[...new Set([...c.years.map(y=>y.year),year])].sort((a,b)=>a-b);
 const yearIndex=years.indexOf(year);
 function changeYear(value:number){setCohortPicker(false);if(value!==year&&years.includes(value))router.push(`/app/${c.workspace.id}/curriculum?year=${value}`);}
 const applicablePublications=Array.from(new Map(terms.flatMap(t=>t.plan?[[t.plan.id,t.plan] as const]:[])).values());
 const totalCols=3+(compare?2:0)+(baseline?2:0)+(isCohort?1:0)+terms.reduce((n,_,i)=>n+1+(detail?1:0)+(freeCols[i]?1:0),0);
 const mobileTerms=terms.map((t,i)=>({...t,i})).filter(t=>t.grade===mobileGrade);
 const hasChoices=(t:typeof terms[number])=>t.plan?.design?.choiceSets?.some(s=>s.grade===t.grade&&s.semester===t.semester);
 const choices=terms.some(hasChoices);
 const sharedCohort=!!(isCohort&&selected&&publishedModel(c,selected));
 const mobileChoices=mobileTerms.some(hasChoices);
 const studentTotals=terms.map((t,i)=>choices?publishedStudentTotal(rows,t,i):null);
 const subjectCounts=terms.map((t,i)=>publishedSubjectCount(rows,t,i));
 const limitedCounts=terms.map((t,i)=>publishedLimitedSubjectCount(rows,t,i));
 const mobileStudentTotals=mobileTerms.map(t=>studentTotals[t.i]);
 const mobileGroups=groups.map(cat=>({...cat,groups:cat.groups.map(g=>({...g,rows:g.rows.filter(r=>mobileTerms.some(t=>r.values[t.i].actual!==null))})).filter(g=>g.rows.length)})).filter(cat=>cat.groups.length);
 const mobileComplete=mobileTerms.length===2&&mobileTerms.every(t=>!!t.plan);
 const mobileValue=(r:PublishedRow,i:number)=>weekly&&detail?r.values[i].weekly:r.values[i].actual;
 const mobileTotal=(values:(number|null)[])=>{
  if(!mobileComplete)return null;
  const sum=strictPublished(values);
  return sum===null?null:weekly&&detail?sum/2:sum;
 };
 const totalFor=(list:PublishedRow[],index:number)=>sumPublished(list.map(r=>r.values[index].actual));
 const rowBase=(r:PublishedRow)=>strictPublished(r.values.filter(v=>v.actual!==null).map(v=>v.base));
 const sumRow=(r:PublishedRow)=>sumPublished(r.values.map(v=>v.actual));
 const totalActual=(list:PublishedRow[])=>sumPublished(list.map(sumRow));
 const totalBase=(list:PublishedRow[])=>strictPublished(list.filter(r=>sumRow(r)!==null).map(rowBase));
 function summary(label:string,list:PublishedRow[]){
  return <tr className="oc-summary"><th colSpan={3}>{label}</th>{compare&&<><td/><td/></>}{baseline&&<><td>{show(totalBase(list))}</td><td/></>}{isCohort&&<td>{show(totalActual(list))}</td>}{terms.map((t,i)=><Fragment key={i}><td data-grade={t.grade}>{show(totalFor(list,i))}</td>{detail&&<td data-grade={t.grade}>{show(strictPublished(list.filter(r=>r.values[i].actual!==null).map(r=>r.values[i].weekly)))}</td>}{freeCols[i]&&<td data-grade={t.grade}>{signed(sumPublished(list.map(r=>r.values[i].free)))}</td>}</Fragment>)}</tr>;
 }

 return <section className="school-plan-reader official-curriculum-display oc reader-surface" data-mode={mode}>
  <PageToolbar className="oc-page-toolbar no-print" slots={{
   period:<ReaderPeriodNavigator grouped title={title} onTitleClick={()=>setCohortPicker(true)}
     previous={isCohort?(cohortIndex>=0&&cohortIndex<cohorts.length-1?()=>setSelection({cohort:cohorts[cohortIndex+1]}):undefined):(yearIndex>0?()=>changeYear(years[yearIndex-1]):undefined)}
     next={isCohort?(cohortIndex>0?()=>setSelection({cohort:cohorts[cohortIndex-1]}):undefined):(yearIndex<years.length-1?()=>changeYear(years[yearIndex+1]):undefined)}
     previousLabel={isCohort?"이전 입학년도":"이전 학년도"} nextLabel={isCohort?"다음 입학년도":"다음 학년도"}/>,
   navigation:isCohort&&history.length>1&&(
     <label className="oc-version">
       공개 버전
       <select value={selected?.id} onChange={e=>setSelection({cohort,id:e.target.value})}>
         {history.map(p=><option key={p.id} value={p.id}>{p.starts_on??p.confirmed_at.slice(0,10)} · {p.version}차</option>)}
       </select>
     </label>
   ),
   menu:<ReaderViewSegment options={[{value:"current",label:"학년도별"},{value:"cohort",label:"입학년도별"}] as const} value={mode} label="교육과정 조회 범위" onChange={v=>{setMode(v);setCohortPicker(false);}}/>,
   icons:<ToolbarIconGroup aria-label="교육과정 도구"><ToolbarIconButton aria-label="인쇄" onClick={()=>window.print()}><Printer aria-hidden="true"/></ToolbarIconButton></ToolbarIconGroup>,
  }}/>
  <ReaderPeriodDialog open={cohortPicker} onOpenChange={setCohortPicker} period={isCohort?"cohort":"year"} date={(isCohort?cohort:year)+"-03-01"} start={(isCohort?cohort:year)+"-03-01"} end={addDays(((isCohort?cohort:year)+1)+"-03-01",-1)} years={isCohort?cohorts:years} onSelect={()=>{}} onYearSelect={v=>{if(isCohort){setSelection({cohort:v});setCohortPicker(false);}else changeYear(v);}}/>
  {!plans.length&&<Empty title="공개된 교육과정 편성표가 없습니다." description="학교에서 편성표를 공개하면 학년도별 또는 입학년도별로 조회할 수 있습니다."/>}
  {!!plans.length&&!isCohort&&<p className="muted oc-desktop-sources">{operatingSources.join(" · ")}</p>}
  {!isCohort&&rows.length>0&&[1,2].some(n=>!c.semesters.some(t=>t.number===n&&t.end_date))&&
    <p className="muted">종료일이 없는 학기는 학년도 말까지 적용된 공개본을 표시합니다.</p>}
  {!!plans.length&&!rows.length&&<p className="school-reader-empty">해당 범위에 공개된 교육과정이 없습니다.</p>}
  {!!rows.length&&<>
   {!sharedCohort&&<>
   {!isCohort&&<div className="official-curriculum-mobile no-print" data-grade={mobileGrade}>
    <div className="oc-segment oc-grade-segment" role="group" aria-label="조회 학년">{c.grades.map(g=><button key={g} type="button" data-grade={g} aria-pressed={mobileGrade===g} onClick={()=>setMobileGrade(g)}>{g}학년</button>)}</div>
    <div className="oc-mobile-tools"><span>{year-mobileGrade+1}학년도 입학생</span>
      {detail&&<div className="oc-segment oc-unit-segment" role="group" aria-label="시수 표시 단위"><button type="button" aria-pressed={!weekly} onClick={()=>setWeekly(false)}>총 시수</button><button type="button" aria-pressed={weekly} onClick={()=>setWeekly(true)}>주당 시수</button></div>}
    </div>
    {!mobileGroups.length?<p className="school-reader-empty">선택한 학년에 공개된 교육과정이 없습니다.</p>:<div className="oc-mobile-table-wrap" role="region" aria-label={mobileGrade+"학년 교육과정 표"} tabIndex={0}>
    <table className="oc-mobile-table" aria-label={mobileGrade+"학년 공개 교육과정 편성표"}>
     <colgroup><col className="oc-col-group"/><col className="oc-col-subject"/><col/><col/><col/></colgroup>
     <thead><tr><th scope="col">교과군</th><th scope="col">교과목</th>{mobileTerms.map(t=><th scope="col" key={t.i}>{t.semester}학기<small>{t.plan?t.plan.version+"차":"미공개"}</small></th>)}<th scope="col">{weekly&&detail?"평균":"합계"}</th></tr></thead>
     {mobileGroups.map(cat=><tbody key={cat.category}>
      <tr className="oc-mobile-category"><th colSpan={5}>{cat.category}</th></tr>
      {cat.groups.map(g=><Fragment key={g.group}>{g.rows.map((r,ri)=>{
       const merged=g.rows.length===1&&g.group===r.name;
       const values=mobileTerms.map(t=>mobileValue(r,t.i));
       return <tr key={r.id} className={ri===0?"oc-mobile-group-start":undefined}>
        {merged?<th scope="row" colSpan={2} className="oc-mobile-subject">{r.name}</th>:<>
         {ri===0&&<th rowSpan={g.rows.length} className="oc-mobile-group-label">{g.group}</th>}
         <th scope="row" className="oc-mobile-subject">{r.name}</th>
        </>}
        {values.map((v,i)=><td key={i} data-missing={v===null?"":undefined}>{show(v)}</td>)}
        <td className="oc-mobile-total" data-missing={mobileTotal(values)===null?"":undefined}>{show(mobileTotal(values))}</td>
       </tr>;
      })}</Fragment>)}
     </tbody>)}
     <tfoot><tr><th colSpan={2} scope="row">{weekly&&detail?"주당 시수":"편성 과목 합계"}</th>{mobileTerms.map(t=><td key={t.i}>{show(weekly&&detail?strictPublished(rows.filter(r=>r.values[t.i].actual!==null).map(r=>r.values[t.i].weekly)):totalFor(rows,t.i))}</td>)}<td>{show(mobileTotal(mobileTerms.map(t=>weekly&&detail?strictPublished(rows.filter(r=>r.values[t.i].actual!==null).map(r=>r.values[t.i].weekly)):totalFor(rows,t.i))))}</td></tr>
     {mobileChoices&&!(weekly&&detail)&&<tr><th colSpan={2} scope="row">학생 이수 합계</th>{mobileTerms.map(t=><td key={t.i}>{show(studentTotals[t.i])}</td>)}<td>{show(mobileComplete?strictPublished(mobileStudentTotals):null)}</td></tr>}
     {c.schoolType==="중학교"&&!credits&&<tr><th colSpan={2}>제한 적용 이수 과목 수</th>{mobileTerms.map(t=><td key={t.i}>{limitedCounts[t.i]===null?"—":limitedCounts[t.i]+" / 8"}</td>)}<td/></tr>}
     </tfoot>
    </table></div>}
    {!mobileComplete&&mobileGroups.length>0&&<p className="oc-mobile-note">미공개 학기가 있어 연간 합계는 표시하지 않습니다.</p>}
   </div>}
   <div className="table-scroll official-curriculum-full ep-page-surface" role="region" aria-label="전체 교육과정 편성표" tabIndex={0}><table className="school-reader-list school-curriculum-sheet oc-detail" aria-label="공개 교육과정 편성표" style={isCohort?{width:232+(totalCols-3)*66}:undefined}>
    {isCohort&&<colgroup><col style={{width:52}}/><col style={{width:80}}/><col style={{width:100}}/>{Array.from({length:totalCols-3},(_,i)=><col key={i} style={{width:66}}/>)}</colgroup>}
    <thead><tr><th className="oc-label-header" colSpan={3} rowSpan={2}>구분</th>{compare&&<><th rowSpan={2}>기준<br/>{unit}</th><th rowSpan={2}>증감</th></>}{baseline&&<th colSpan={2}>일반학기제 환산</th>}{isCohort&&<th rowSpan={2}>편성<br/>{unit}</th>}{c.grades.map(g=><th key={g} data-grade={g} colSpan={terms.reduce((n,t,i)=>n+(t.grade===g?1+(detail?1:0)+(freeCols[i]?1:0):0),0)}>{g}학년</th>)}</tr><tr>{baseline&&<><th>편성</th><th>증감</th></>}{terms.map((t,i)=><Fragment key={i}><th data-grade={t.grade}>{t.semester}학기</th>{detail&&<th data-grade={t.grade}>주당</th>}{freeCols[i]&&<th data-grade={t.grade}>자유학기<br/>조정</th>}</Fragment>)}</tr></thead>
    <tbody>{groups.map(cat=><Fragment key={cat.category}>{cat.groups.map((group,gi)=><Fragment key={group.group}>{group.rows.map((r,ri)=>{
      const ref=compare?groupReference(group.group,cohort,c.schoolType):null;
      const key=selected?.design?.autonomyGroupKeys;
      const linked=ref!==null&&key?autonomyRows.filter(r=>key[r.id]&&groupReference(group.group,cohort,c.schoolType)===ref&&key[r.id]===matchGroup(group.group)):[];
      const actual=totalActual([...group.rows,...linked]),base=totalBase([...group.rows,...linked]);
      return <tr key={r.id}>{gi===0&&ri===0&&<th className="oc-category" rowSpan={cat.groups.reduce((n,g)=>n+g.rows.length,0)}>{cat.category}</th>}{ri===0&&<th className="oc-group" rowSpan={group.rows.length}>{group.group}</th>}<th className="oc-subject">{r.name}</th>{compare&&ri===0&&<><td className="oc-reference" rowSpan={group.rows.length}>{show(ref)}</td><td className="oc-reference" rowSpan={group.rows.length}>{signed(ref!==null&&actual!==null?actual-ref:null)}</td></>}{baseline&&<><td>{show(rowBase(r))}</td>{ri===0&&<td rowSpan={group.rows.length}>{signed(ref!==null&&base!==null?base-ref:null)}</td>}</>}{isCohort&&<td className="oc-total">{show(sumRow(r))}</td>}{r.values.map((v,i)=><Fragment key={i}><td data-grade={terms[i].grade}>{show(v.actual)}</td>{detail&&<td data-grade={terms[i].grade} className="oc-week">{show(v.weekly)}</td>}{freeCols[i]&&<td data-grade={terms[i].grade}>{signed(v.free)}</td>}</Fragment>)}</tr>;
    })}</Fragment>)}{cat.category==="교과"&&autonomyRows.length>0&&summary("학교자율시간 교과 시수 합계",autonomyRows)}{summary(cat.category+" 소계",cat.groups.flatMap(g=>g.rows))}</Fragment>)}
    {summary("편성 과목 합계",rows)}
    {choices&&<tr className="oc-summary"><th colSpan={totalCols-terms.reduce((n,_,i)=>n+1+(detail?1:0)+(freeCols[i]?1:0),0)}>학생 이수 합계</th>{terms.map((t,i)=><Fragment key={i}><td data-grade={t.grade}>{show(studentTotals[i])}</td>{detail&&<td data-grade={t.grade}/>}{freeCols[i]&&<td data-grade={t.grade}/>}</Fragment>)}</tr>}
    <tr className="oc-subject-count-row"><th colSpan={totalCols-terms.reduce((n,_,i)=>n+1+(detail?1:0)+(freeCols[i]?1:0),0)}>학기당 교과 과목 수</th>{terms.map((t,i)=>{
      const entry=subjectCounts[i];
      const text=!t.plan?"—":entry.student!==null&&entry.student!==entry.offered?`${entry.student}/${entry.offered}`:`${entry.offered}과목`;
      return <Fragment key={i}><td data-grade={t.grade} colSpan={1+(detail?1:0)+(freeCols[i]?1:0)}>{text}</td></Fragment>;
    })}</tr>{c.schoolType==="중학교"&&!credits&&<tr className="oc-subject-count-row"><th colSpan={totalCols-terms.reduce((n,_,i)=>n+1+(detail?1:0)+(freeCols[i]?1:0),0)}>제한 적용 이수 교과목 수 (8개 이내)</th>{terms.map((t,i)=><td key={i} data-grade={t.grade} colSpan={1+(detail?1:0)+(freeCols[i]?1:0)}>{limitedCounts[i]===null?"—":limitedCounts[i]+" / 8"}</td>)}</tr>}</tbody>
   </table></div>
   <p className="muted oc-footnote">공개 확정본 기준 · ‘—’는 자료 없음, 빈칸은 0입니다. {detail?"주당 시수는 확정본의 저장값이며 자유학기 조정은 명시된 항목만 표시합니다. ":"기존 공개본에 주당 시수와 자유학기 조정 정보가 없는 경우 표시하지 않습니다. "}{baseline?"일반학기제 환산은 명시된 자유학기 조정 시수만 되돌린 값입니다. ":""}{choices?"편성 과목 합계는 개설된 선택과목을 모두 더한 값입니다. 선택에 따라 이수량이 달라지면 학생 이수 합계는 표시하지 않습니다.":""}</p>
   </>}
   {applicablePublications.map(p=><PublishedCurriculumWorksheet key={p.id} context={c} publication={p} operating={!isCohort}/>)}
  </>}
 </section>;
}
