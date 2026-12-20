"use client";
import { SummaryMetrics } from "@/components/ui/workspace-content";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {assessmentComposition,assessmentPeriodLabel,assessmentTypes,fillRemainingAssessmentRatio,ratioLabel} from "@/lib/assessment-composition";
import {schoolAssessmentValueLimit,setSchoolAssessmentValue} from "@/lib/school-assessment-fields";
import type {AssessmentItem,TeachingDocument} from "@/lib/teaching";
import "./assessment-composition.css";
type Evaluation=TeachingDocument["evaluations"][number];
const label={empty:"평가 항목을 추가하세요.",invalid:"유효하지 않은 반영 비율이 있습니다.",over:"입력한 비율이 100%를 초과했습니다.",incomplete:"반영 비율이 미입력된 항목이 있습니다.",under:"반영 비율 합계가 100%에 미달합니다.",complete:"반영 비율 합계 100% 충족",descriptive:"비율 없는 평가"} as const;
export function AssessmentTypeTotals({ result }: { result: ReturnType<typeof assessmentComposition> }) {
  return <>
    <SummaryMetrics className="assessment-composition-totals" layout="tiles" label="유형별 평가 구성"
      items={result.byType.map(row => ({
        label: result.weighted ? row.type + " " + row.count + "개" : row.type,
        value: result.weighted ? (row.ratio === null ? "미정" : row.ratio + "%") : row.count + "개",
      }))}/>
    {result.weighted&&<p className="assessment-composition-status" data-valid={result.state==="complete"} role="status">{label[result.state]}{result.missingRatios>0?" · 비율 미입력 "+result.missingRatios+"개":""}{result.missingPoints>0?" · 배점 미입력 "+result.missingPoints+"개":""}{result.invalidPoints>0?" · 배점 오류 "+result.invalidPoints+"개":""}</p>}
  </>;
}

export function AssessmentComposition({value,editable,onChange,onSelect,onAdd}:{value:Evaluation;editable:boolean;onChange:(v:Evaluation)=>void;onSelect:(id:string)=>void;onAdd:(type:AssessmentItem["type"])=>void}){
  const result=assessmentComposition(value);
  const fields=value.school_fields??[];
  const update=(id:string,patch:Partial<AssessmentItem>)=>onChange({...value,items:value.items.map(a=>a.id===id?{...a,...patch}:a)});
  const number=(raw:string,max:number)=>raw===""?null:Number.isFinite(Number(raw))&&Number(raw)>=0&&Number(raw)<=max?Number(raw):undefined;
  const fill=result.remainder;
  const missingItem=fill?value.items.find(a=>a.id===fill.itemId):undefined;
  return <section className="assessment-composition" aria-label="학기 평가 구성">
    <div className="section-title"><div><h3>학기 평가 구성</h3><p className="muted-small">평가 예정 시기를 월이나 월 범위로 적을 수 있어요. 세부 작성에도 같은 내용이 표시됩니다.</p></div></div>
    <AssessmentTypeTotals result={result}/>
    <div className="operations-scroll"><table className="operations-table assessment-composition-table">
      <thead><tr><th>평가 유형</th><th>실시 예정 시기</th><th>평가명</th>{result.weighted&&<><th>배점</th><th>반영 비율</th></>}{fields.map(field=><th scope="col" key={field.id}>{field.name}</th>)}<th>세부 작성</th></tr></thead>
      <tbody>{value.items.map((a,i)=><tr key={a.id}>
        <td><select aria-label={i+1+"번 구성 평가 유형"} value={a.type} disabled={!editable} onChange={e=>update(a.id,{type:e.target.value as AssessmentItem["type"]})}>{assessmentTypes.map(t=><option key={t}>{t}</option>)}</select></td>
        <td>{editable ? (
          <input aria-label={i+1+"번 구성 실시 예정 시기"} value={a.period}
            maxLength={100} placeholder={a.start||a.end ? assessmentPeriodLabel(a) : "예: 9~10월"}
            onChange={e=>update(a.id,{period:e.target.value})}/>
        ) : <span className="assessment-read-value">{assessmentPeriodLabel(a)}</span>}</td>
        <td>{editable ? (
          <input aria-label={i+1+"번 구성 평가명"} value={a.name} maxLength={200}
            placeholder="평가명" onChange={e=>update(a.id,{name:e.target.value})}/>
        ) : <span className="assessment-read-value">{a.name || "미입력"}</span>}</td>
        {result.weighted&&<><td><input aria-label={i+1+"번 구성 영역 배점"} type="number" min={0} max={10000} step="any" placeholder="미입력" value={a.points??""} disabled={!editable} onChange={e=>{const points=number(e.target.value,10000);if(points!==undefined)update(a.id,{points});}}/></td>
        <td><input aria-label={i+1+"번 구성 반영 비율"} type="number" min={0} max={100} step="any" placeholder="미입력" value={a.ratio??""} disabled={!editable} onChange={e=>{const ratio=number(e.target.value,100);if(ratio!==undefined)update(a.id,{ratio});}}/></td></>}
        {fields.map(field=><td key={field.id}><textarea rows={2} maxLength={schoolAssessmentValueLimit} aria-label={i+1+"번 평가 "+field.name}
          disabled={!editable} value={a.school_values?.[field.id]??""} onChange={e=>update(a.id,{school_values:setSchoolAssessmentValue(a.school_values,field.id,e.target.value)})}/></td>)}
        <td><Button type="button" size="sm" variant="outline" onClick={()=>onSelect(a.id)}>열기</Button></td>
      </tr>)}</tbody>
    </table></div>
    {editable&&<div className="assessment-composition-actions">
      <Button type="button" variant="outline" size="sm" disabled={value.items.length>=200} onClick={()=>onAdd("정기시험")}>정기시험 추가</Button>
      <Button type="button" variant="outline" size="sm" disabled={value.items.length>=200} onClick={()=>onAdd("수행평가")}>수행평가 추가</Button>
      {fill&&<Button type="button" variant="outline" size="sm" onClick={()=>{if(window.confirm((missingItem?.name||"미입력 평가")+"의 반영 비율을 "+fill.ratio+"%로 입력할까요? 기존 반영 비율은 유지됩니다."))onChange(fillRemainingAssessmentRatio(value));}}>남은 {fill.ratio}% 입력</Button>}
    </div>}
    {!result.weighted&&<p className="muted-small">비율 없는 평가로 전환해도 이전 배점과 비율은 보존됩니다.</p>}
  </section>;
}


export function AnnualAssessmentOverview({evaluations,onOpen}:{evaluations:Evaluation[];onOpen:(semester:number,id:string)=>void}) {
  return <Disclosure compact className="annual-assessment-overview" label="연간 평가계획 한눈에 보기">
    <p className="muted-small">1·2학기 계획을 함께 봅니다. 반영 비율과 작성 상태는 학기별로 관리합니다.</p>
    <div className="operations-scroll"><table className="operations-table assessment-composition-table" aria-label="연간 평가계획">
      <thead><tr><th>학기</th><th>실시 예정 시기</th><th>평가명</th><th>평가 유형</th><th>반영 비율</th></tr></thead>
      <tbody>{[...evaluations].sort((a,b)=>a.semester-b.semester).map(ev=>
        ev.items.length ? ev.items.map(item=><tr key={ev.semester+":"+item.id}>
          <th scope="row">{ev.semester}학기</th><td>{assessmentPeriodLabel(item)}</td>
          <td><button type="button" className="text-link" onClick={()=>onOpen(ev.semester,item.id)}>{item.name.trim()||"이름 없는 평가"}</button></td>
          <td>{item.type}</td><td>{ev.mode==="weighted"?ratioLabel(item):"해당 없음"}</td>
        </tr>) : <tr key={ev.semester}><th scope="row">{ev.semester}학기</th><td colSpan={4}>등록한 평가 없음</td></tr>
      )}</tbody>
    </table></div>
  </Disclosure>;
}
