"use client";
import {useRef,useState,type ReactNode} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {Modal} from "@/components/common";
import type {Context,Row} from "@/lib/models";
import {emptyAssessment,reviewTeaching,type AssessmentItem,type TeachingDocument} from "@/lib/teaching";
import {effectiveReportFormat,type ReportPolicy,type ReportFormatInput} from "@/lib/teaching-report";
import {defaultReportFormat,emptyEvaluationDetail} from "@/lib/teaching-format";
import {assessmentComposition,assessmentTypes} from "@/lib/assessment-composition";
import {changeAssessmentStandards,reviewAuthoring,type AuthoringIssue} from "@/lib/teaching-authoring";
import type {TeachingWeek} from "@/lib/teaching-calendar-grid";
import {differentWording,calendarDifferences,applyCalendarDifferences,linkWeeks,taskColumns,weekLinks,updateEvaluation,type Evaluation,type PlanTable} from "@/lib/operating-plan";
import type {ImportedPlan} from "@/lib/operating-plan-import";
import {EvaluationPolicyFields} from "./evaluation-policy-fields";
import {AssessmentDetailFields,NarrativeRows} from "./report-fields";
import {StandardPicker} from "./standards-picker";
import {OperatingRubric,DocumentNumber} from "./operating-rubric";
import {PlanImport} from "./operating-plan-import";
import "./operating-plan.css";

export type PlanFlow={
  dirty:boolean;onChange:(doc:TeachingDocument)=>void;
  policy?:ReportPolicy;format?:ReportFormatInput;onRefreshPolicy?:()=>void;
  onAssessment:(id:string)=>void;onReview:()=>void;onPreview:()=>void;
};
export function jumpToPlan(id:string){
  const target=document.getElementById(id);
  if(!target)return;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:id.startsWith("lesson-")?"center":"start",inline:"nearest"});
}

type Props={
  context:Context;course:Row<"teaching_courses">;semester:1|2;doc:TeachingDocument;
  flow:PlanFlow;table:PlanTable;projected:TeachingDocument;onTable:(t:PlanTable)=>void;
  calendar:TeachingWeek[];canImport:boolean;onImport:(value:ImportedPlan)=>void;disabled:boolean;
  changed:boolean;save:()=>void;children:ReactNode;error:string;
};

export function OperatingPlan({context:c,course,semester,doc,flow,table,projected,onTable,calendar,canImport,onImport,disabled,changed,save,children,error}:Props){
  const [calendarRows,selectRows]=useState<string[]|null>(null);
  const [importOpen,setImportOpen]=useState(false);
  const [linking,setLinking]=useState<{item:AssessmentItem;selected:string[]}|null>(null);
  const [history,setHistory]=useState<{version:number;entries:{evaluation:Evaluation;removed?:{id:string;weeks:string[]}}[]}>({version:course.version,entries:[]});
  const lastCell=useRef<HTMLElement|null>(null);
  const ev=doc.evaluations.find(e=>e.semester===semester);
  if(!ev)return children;
  const detail=ev.detail??emptyEvaluationDetail();
  const composition=assessmentComposition(ev);
  const {weighted,sum}=composition;
  const format=effectiveReportFormat(doc,flow.format);
  const weeks=weekLinks(table);
  const differences=calendarDifferences(table,calendar);
  const issues:AuthoringIssue[]=[...reviewTeaching(projected,course,c.year!.year,c.semesters,c.teaching!.standards,c.schoolType),...reviewAuthoring(projected,c.teaching!.standards)];
  const historyRows=history.version===course.version?history.entries:[];
  const change=(next:Partial<Evaluation>,removed?:{id:string;weeks:string[]})=>{
    if(disabled)return;
    setHistory({version:course.version,entries:[...historyRows.slice(-29),{evaluation:ev,removed}]});
    flow.onChange(updateEvaluation(doc,{...ev,...next}));
  };
  const update=(item:AssessmentItem,patch:Partial<AssessmentItem>)=>change({items:ev.items.map(a=>a.id===item.id?{...a,...patch}:a)});
  const linkRows=(id:string)=>weeks.filter(w=>w.ids.includes(id));
  const remove=(a:AssessmentItem)=>{
    const related=linkRows(a.id);
    if(!window.confirm("‘"+(a.name||"이름 없는 과제")+"’ 과제를 삭제할까요? "+(related.length?"함께 해제할 주차 · "+related.map(w=>w.label).join(", "):"연결된 주차 없음")))return;
    if(related.length)onTable(linkWeeks(table,a.id,new Set()));
    change({items:ev.items.filter(i=>i!==a)},{id:a.id,weeks:related.map(w=>w.id)});
  };
  const addTask=()=>{
    const item=emptyAssessment();
    change({items:[...ev.items,item]});
    requestAnimationFrame(()=>document.getElementById("op-name-"+item.id)?.focus());
  };
  const disabledSections=format.sections.filter(s=>!s.enabled);
  const showWeeks=()=>{
    if(lastCell.current?.isConnected){lastCell.current.focus({preventScroll:true});lastCell.current.scrollIntoView({block:"center",inline:"nearest"});}
    else jumpToPlan("op-weeks");
  };
  const mismatch=weeks.flatMap(w=>w.ids.flatMap(id=>{
    const item=ev.items.find(a=>a.id===id);
    if(!item)return [{w,id,text:"삭제되었거나 다른 학기의 과제 연결 확인"}];
    const codes=(s:string):string[]=>s.match(/\[[^\]]+\]/g)??[];
    const itemCodes=codes(item.element);
    const sourceCodes=codes(w.standards.join(" "));
    const wording=w.standards.some(text=>differentWording(text,item.element));
    const conflict=wording||(itemCodes.length&&sourceCodes.length&&!sourceCodes.some(code=>itemCodes.includes(code)))||
      (item.standard_ids.length&&w.standards.some(s=>c.teaching!.standards.some(r=>r.id===s))&&!item.standard_ids.some(s=>w.standards.includes(s)));
    return conflict?[{w,id,text:(item.name||"과제")+(wording?" · 같은 코드의 성취기준 문장이 다릅니다.":" · 수업과 평가의 성취기준 확인")}]:[];
  }));
  const label=(s:string,n:number)=>s+" "+(n+1);
  return <div className="operating-plan">
    <div className="op-bar">
      <nav aria-label="운영 계획 목차" className="ep-page-tabs op-toc">
        <button type="button" onClick={showWeeks}>주차표</button>
        <button type="button" onClick={()=>jumpToPlan("op-policy")}>평가 방침</button>
        <button type="button" onClick={()=>jumpToPlan("op-levels")}>성취수준</button>
        <button type="button" onClick={()=>jumpToPlan("op-composition")}>평가 구성표</button>
        {ev.items.map((a,i)=><button type="button" key={a.id} title={a.name} onClick={()=>jumpToPlan("op-"+a.id)}>과제 {i+1}</button>)}
        <button type="button" onClick={()=>jumpToPlan("op-review")}>점검·제출</button>
      </nav>
      <span className="op-state">{changed?"저장 필요":"저장 v"+course.version}</span>
      <Button type="button" size="sm" disabled={disabled||!changed} onClick={save}>문서 저장</Button>
    </div>
    {error&&<p className="notice notice-error" role="alert">{error}</p>}
    <div className="op-title">
      <div><p>{c.year?.year}학년도　{semester}학기　{course.grade}학년　</p>
        <h2>{course.subject_name} {format.lesson_title}</h2></div>
      <label className="op-week-hours">주당 시수<DocumentNumber disabled={disabled} name="주당 시수" value={doc.report?.weekly_hours} onChange={weekly_hours=>{
        if(!disabled)flow.onChange({...doc,lesson_status:"작성 중",report:{format:doc.report?.format??defaultReportFormat(),weekly_hours}});
      }}/></label>
      {!!differences.length&&<Button type="button" variant="outline" disabled={disabled} onClick={()=>selectRows([])}>학사일정 비교 ({differences.length})</Button>}
      <Button type="button" variant="outline" disabled={disabled} onClick={()=>setImportOpen(true)}>HWPX 가져오기</Button>
    </div>
    <section id="op-weeks" tabIndex={-1} className="op-weeks" onFocusCapture={e=>{if(e.target.closest(".dt-grid"))lastCell.current=e.target;}}>
      <h3><span>01</span> 교수학습계획 <small>{weeks.length}행</small></h3>{children}
    </section>
    <fieldset className="op-paper" disabled={disabled}>
      <div className="op-line"><h2>{format.assessment_title}</h2>
        <Button type="button" variant="outline" size="sm" disabled={!historyRows.length} onClick={()=>{
          const previous=historyRows.at(-1);if(!previous)return;
          let updated=table;
          if(previous.removed?.weeks.length&&taskColumns(table).length)updated=linkWeeks(table,previous.removed.id,new Set(previous.removed.weeks));
          for(const added of ev.items.filter(item=>!previous.evaluation.items.some(old=>old.id===item.id))){
            if(linkRows(added.id).length)updated=linkWeeks(updated,added.id,new Set());
          }
          if(updated!==table)onTable(updated);
          flow.onChange(updateEvaluation(doc,previous.evaluation));setHistory({...history,entries:historyRows.slice(0,-1)});
        }}>평가 입력 실행 취소</Button>
      </div>
      {disabledSections.length>0&&<p className="notice">출력 양식에서 제외된 항목 · {disabledSections.map(s=>s.title).join(", ")}</p>}
      <section id="op-policy" tabIndex={-1}>
        <h3><span>02</span> 평가 목적 및 방침</h3>
        <EvaluationPolicyFields year={c.year?.year} value={detail} editable={!disabled} policyInput={flow.policy} onRefreshPolicy={flow.onRefreshPolicy} onChange={detail=>change({detail})}/>
      </section>
      <section id="op-levels" tabIndex={-1}>
        <h3><span>03</span> 평가 기준 및 성취수준</h3>
        {weighted&&<NarrativeRows name="기준 성취율" label="성취도" description="성취율" editable={!disabled} value={detail.score_bands} onChange={score_bands=>change({detail:{...detail,score_bands}})}/>}
        <NarrativeRows name="학기 단위 성취수준" editable={!disabled} value={detail.semester_levels} levelAuthoring scoreBandLabels={detail.score_bands.map(r=>r.label)} onChange={semester_levels=>change({detail:{...detail,semester_levels}})}/>
      </section>
      <section id="op-composition" tabIndex={-1}>
        <div className="op-line"><h3><span>04</span> 평가의 종류와 반영비율</h3>
          <Button type="button" variant="outline" size="sm" disabled={ev.items.length>=200} onClick={addTask}>평가과제 추가</Button>
        </div>
        <div className="op-line">
          <strong>{ev.items.length}개 과제</strong>
          {weighted?<span className="op-total" data-alert={composition.state!=="complete"}>반영비율 합계 {sum}% {composition.missingRatios?"· 미입력 "+composition.missingRatios+"개":composition.state==="complete"?"· 100% 충족":"· "+Number(Math.abs(100-sum!).toFixed(6))+"%p "+(sum!>100?"초과":"부족")}</span>:<span>점수·비율 없는 평가</span>}
        </div>
        {ev.items.length>0&&<div className="op-scroll">
          <table className="op-grid op-composition" aria-label="평가 구성표" style={{minWidth:154+ev.items.length*215}}>
            <colgroup><col style={{width:152}}/>{ev.items.map(a=><col key={a.id}/>)}</colgroup>
            <thead><tr><th>영역</th>{ev.items.map((a,i)=><th key={a.id}><input id={"op-name-"+a.id} aria-label={label("과제명",i)} value={a.name} placeholder={"과제 "+(i+1)} maxLength={200} onChange={e=>update(a,{name:e.target.value})}/></th>)}</tr></thead>
            <tbody>
              <tr><th>평가 종류</th>{ev.items.map((a,i)=><td key={a.id}><select aria-label={label("평가 종류",i)} value={a.type} onChange={e=>update(a,{type:e.target.value as AssessmentItem["type"]})}>{assessmentTypes.map(t=><option key={t}>{t}</option>)}</select></td>)}</tr>
              {weighted&&(["ratio","points"] as const).map(k=><tr key={k}><th>{k==="ratio"?"반영비율 (%)":"만점 (점)"}</th>{ev.items.map((a,i)=><td key={a.id}><DocumentNumber name={label(k==="ratio"?"반영비율":"만점",i)} value={a[k]} max={k==="ratio"?100:10000} onChange={v=>update(a,{[k]:v})}/></td>)}</tr>)}
              {(["method","period"] as const).map(k=><tr key={k}><th>{k==="method"?"평가 방법":"평가 시기"}</th>{ev.items.map((a,i)=><td key={a.id}><textarea rows={1} maxLength={k==="period"?100:2000} placeholder={k==="period"?"예) 9~10월, 수시":"평가 방법"} aria-label={label(k==="method"?"평가 방법":"평가 시기",i)} value={a[k]} onChange={e=>update(a,{[k]:e.target.value})}/></td>)}</tr>)}
              <tr><th>차시</th>{ev.items.map((a,i)=><td key={a.id}><DocumentNumber name={label("차시",i)} value={a.detail?.lessons} onChange={lessons=>update(a,{detail:{unit_content:"",methods:"",competencies:"",standard_levels:[],...a.detail,lessons}})}/></td>)}</tr>
              <tr><th>세부계획</th>{ev.items.map((a,i)=><td key={a.id}><Button type="button" variant="ghost" size="sm" onClick={()=>jumpToPlan("op-"+a.id)}>과제 {i+1}로 이동 ↓</Button>
                <Button type="button" variant="ghost" size="sm" onClick={()=>remove(a)}>과제 삭제</Button></td>)}</tr>
            </tbody>
          </table>
        </div>}
      </section>
      {ev.items.map((item,i)=>{
        const patch=(changes:Partial<AssessmentItem>)=>update(item,changes);
        const selected=linkRows(item.id);
        const name=item.name||"과제 "+(i+1);
        const stages=item.stages??[];
        return <section key={item.id} id={"op-"+item.id} tabIndex={-1} className="op-task">
          <div className="op-line"><h3><span>05.{i+1}</span> {name}</h3>
            <Button type="button" size="sm" variant="ghost" onClick={()=>jumpToPlan("op-composition")}>구성표 ↑</Button></div>
          <div className="op-task-meta">
            <span>시기 <b>{item.period||[item.start,item.end].filter(Boolean).join(" ~ ")||"미정"}</b></span>
            {weighted&&<span>반영비율 <b>{item.ratio??"미정"}%</b></span>}
            <span>운영 <b>{item.detail?.lessons??"미정"}차시</b></span>
            {weighted&&<span>만점 <b>{item.points??"미정"}점</b></span>}
          </div>
          <div className="op-line"><strong>관련 수업</strong>
            {selected.map(w=><Button key={w.id} type="button" variant="ghost" size="sm" onClick={()=>jumpToPlan("lesson-"+w.id)}>{w.label} ↑</Button>)}
            <Button type="button" size="sm" variant="outline" disabled={!taskColumns(table).length} onClick={()=>setLinking({item,selected:selected.map(w=>w.id)})}>주차 연결</Button>
            {!taskColumns(table).length&&<small>주차표에 평가 연결 열을 추가하세요.</small>}
          </div>
          <Disclosure compact label="평가 내용·성취기준 및 진행 단계">
            <div className="form-stack">
              <label>평가 내용·원문 성취기준<textarea rows={2} maxLength={3000} value={item.element} onChange={e=>patch({element:e.target.value})}/></label>
              <StandardPicker context={c} subject={course.subject_name} grade={course.grade} disabled={disabled} value={item.standard_ids} onChange={ids=>patch(changeAssessmentStandards(item,ids))} label={name+" 성취기준 연결"}/>
              {stages.map((s,j)=><label key={s.id}>진행 단계 {j+1}<input value={s.title} maxLength={200} onChange={e=>patch({stages:stages.map(v=>v===s?{...v,title:e.target.value}:v)})}/></label>)}
              <Button type="button" variant="outline" size="sm" disabled={stages.length>=50} onClick={()=>patch({stages:[...stages,{id:crypto.randomUUID(),title:stages.length+1+"단계",description:""}]})}>진행 단계 추가</Button>
              <label>비고<textarea rows={2} maxLength={3000} value={item.notes} onChange={e=>patch({notes:e.target.value})}/></label>
            </div>
          </Disclosure>
          <AssessmentDetailFields context={c} subject={course.subject_name} grade={course.grade} name={name} item={item} weighted={weighted}
            standards={c.teaching!.standards.filter(s=>item.standard_ids.includes(s.id))} editable={!disabled} onChange={detail=>patch({detail})}/>
          <OperatingRubric item={item} weighted={weighted} update={patch} disabled={disabled}/>
          <Button type="button" size="sm" variant="ghost" onClick={()=>flow.onAssessment(item.id)}>과제 상세 편집</Button>
        </section>;
      })}
      <section id="op-review" tabIndex={-1}>
        <h3><span>06</span> 추가 사항 및 제출 전 점검</h3>
        <NarrativeRows name="추가 사항" label="제목" editable={!disabled} value={detail.additional} onChange={additional=>change({detail:{...detail,additional}})}/>
        <label>평가계획 비고<textarea rows={2} value={ev.notes} maxLength={5000} onChange={e=>change({notes:e.target.value})}/></label>
        <p>주차 {weeks.length}행 · 평가과제 {ev.items.length}개 · 수업 연결 {weeks.reduce((n,w)=>n+w.ids.length,0)}곳 · 점검 {issues.length+mismatch.length}건</p>
        {mismatch.map(({w,id,text})=><div className="op-line" key={w.id+id}>{text}
          <Button variant="outline" type="button" size="sm" onClick={()=>jumpToPlan("lesson-"+w.id)}>{w.label}</Button>
          {ev.items.some(a=>a.id===id)&&<Button variant="outline" type="button" size="sm" onClick={()=>jumpToPlan("op-"+id)}>과제 보기</Button>}
        </div>)}
        {!!issues.length&&<Disclosure compact label={"점검 결과 "+issues.length+"건"}>
          <ul>{issues.map((issue,i)=><li key={i}>{issue.level} · {issue.message}
            {(issue.unit_id||issue.assessment_id)&&<Button variant="ghost" size="sm" type="button" onClick={()=>jumpToPlan(issue.unit_id?"lesson-"+issue.unit_id:"op-"+issue.assessment_id)}>위치로 이동</Button>}
          </li>)}</ul>
        </Disclosure>}
        <div className="op-line"><Button type="button" disabled={!changed} onClick={save}>전체 저장</Button>
          <Button type="button" variant="outline" onClick={flow.onPreview}>인쇄 미리보기</Button>
          <Button type="button" variant="outline" onClick={flow.onReview}>제출·출력 및 변경 이력</Button>
        </div>
      </section>
    </fieldset>
    {calendarRows&&<Modal open onOpenChange={open=>{if(!open)selectRows(null);}} title="학사일정과 다른 주차">
      <div className="form-stack"><p>선택한 행의 시작일·종료일을 맞추고 새 행사만 비고에 추가합니다. 이전 행사와 직접 쓴 메모는 남습니다.</p>
        {differences.map(({id,from,to,extra})=><label key={id} className="op-choice">
          <input type="checkbox" checked={calendarRows.includes(id)} onChange={e=>selectRows(e.target.checked?[...calendarRows,id]:calendarRows.filter(r=>r!==id))}/>
          {from.start} ~ {from.end}{(from.start!==to.start||from.end!==to.end)&&" → "+to.start+" ~ "+to.end} {extra&&" · 추가 "+extra}
        </label>)}
        <Button type="button" disabled={disabled||!calendarRows.length} onClick={()=>{onTable(applyCalendarDifferences(table,differences.filter(r=>calendarRows.includes(r.id))));selectRows(null);}}>선택한 주차 반영</Button>
      </div>
    </Modal>}
    {importOpen&&<PlanImport grade={course.grade} year={c.year!.year} subject={course.subject_name} semester={semester} blocked={!canImport||disabled}
      onClose={()=>setImportOpen(false)} onApply={plan=>{onImport(plan);setImportOpen(false);}}/>}
    {linking&&<Modal open onOpenChange={open=>{if(!open)setLinking(null);}} title={(linking.item.name||"과제")+" · 주차 연결"}>
      <div className="form-stack"><p>여러 주를 선택할 수 있습니다. 평가 차시와 직접 작성한 문장은 유지됩니다.</p>
        {weeks.map(w=><label key={w.id} className="op-choice"><input type="checkbox" checked={linking.selected.includes(w.id)} onChange={e=>setLinking({...linking,selected:e.target.checked?[...linking.selected,w.id]:linking.selected.filter(id=>id!==w.id)})}/>
          {w.label}　{w.title||w.period}</label>)}
        <Button type="button" disabled={disabled} onClick={()=>{onTable(linkWeeks(table,linking.item.id,new Set(linking.selected)));setLinking(null);}}>주차 연결 적용 ({linking.selected.length})</Button>
      </div>
    </Modal>}
  </div>;
}
