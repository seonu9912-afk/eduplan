"use client";
import { SummaryMetrics } from "@/components/ui/workspace-content";
import {Disclosure} from "@/components/ui/disclosure";
import {assessmentComposition,assessmentPeriodLabel,ratioLabel} from "@/lib/assessment-composition";
import type {TeachingDocument} from "@/lib/teaching";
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
