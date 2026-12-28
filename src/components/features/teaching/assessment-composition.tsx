"use client";
import { SummaryMetrics } from "@/components/ui/workspace-content";
import { assessmentComposition } from "@/lib/assessment-composition";
import "./assessment-composition.css";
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
