"use client";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import type { ReportPolicy } from "@/lib/teaching-report";
import type { EvaluationDetail } from "@/lib/teaching-format";
import "./evaluation-policy-fields.css";

const labels = {
  purpose: "평가의 목적",
  direction: "평가의 기본 방향",
  policy: "평가 방침 및 유의사항",
  absence_policy: "미응시자·학적변동자 처리",
} as const;
type Field = keyof typeof labels;
export function EvaluationPolicyFields({policyInput,onRefreshPolicy,year,value,onChange,editable,reading=false,showPurpose=true,showPolicy=true}:{
  policyInput?:ReportPolicy;onRefreshPolicy?:()=>void;year?:number;value:EvaluationDetail;
  onChange:(detail:EvaluationDetail)=>void;editable:boolean;reading?:boolean;showPurpose?:boolean;showPolicy?:boolean;
}) {
  // Current editing and output use the same policy snapshot from CourseEditor.
  const snapshot=policyInput?.kind==="ready"?policyInput:null;
  const policy=snapshot?.policy;
  const configured=!!policy&&(
    (Object.keys(labels) as Field[]).some(key=>policy[key].trim())||!!policy.ai_policy.trim()
  );
  return <div className="evaluation-policy-fields">
    {policyInput&&<section className="evaluation-policy-status" aria-label="학교 공통 평가 방침">
      <div className="evaluation-policy-heading">
        <div><h4>학교 공통 평가 방침</h4><p className="muted-small">{year}학년도{snapshot?.version?" · 현재 방침 v"+snapshot.version:""}</p></div>
        {onRefreshPolicy&&<Button type="button" size="sm" variant="outline" disabled={policyInput.kind==="loading"} onClick={onRefreshPolicy}>다시 불러오기</Button>}
      </div>
      {policyInput.kind==="loading"&&<p role="status" className="muted-small">공통 평가 방침을 불러오는 중…</p>}
      {policyInput.kind==="error"&&<p role="alert" className="notice notice-error">공통 평가 방침을 불러오지 못했습니다. {!reading && "공통 방침을 확인할 수 없지만 교과별 내용은 계속 작성할 수 있습니다."}</p>}
      {policyInput.kind==="ready"&&!configured&&<p className="muted-small">등록된 공통 평가 방침이 없습니다. {!reading && "교과별 평가 방침을 작성하세요."}</p>}
      {!reading&&configured&&<p className="muted-small">학교 공통 문구는 아래에 조회 전용으로 표시됩니다. 교과별 입력란에는 필요한 추가 내용만 작성하세요. 기존 입력 내용은 자동 삭제하거나 변경하지 않습니다. 작성 화면과 현재 작성본 출력은 동일한 방침을 사용합니다. 제출 시에는 서버에서 그 시점의 방침 버전과 문구를 보존합니다.</p>}
    </section>}
    {!showPurpose&&!showPolicy&&<p className="muted-small">공통 양식에서 서술 항목을 숨겼습니다. 모든 작성 항목 표시로 기존 내용을 확인할 수 있습니다.</p>}
    <div className="report-field-grid">
      {(Object.keys(labels) as Field[]).filter(key=>key==="purpose"||key==="direction"?showPurpose:showPolicy).map(key=>{
        const common=policy?.[key];
        const hasCommon=!!common?.trim();
        const duplicate=hasCommon&&value[key].trim()===common?.trim();
        if (reading && !hasCommon && !value[key].trim()) return null;
        return <div className="evaluation-policy-field" key={key}>
          {hasCommon&&<Disclosure compact label={"학교 공통 · "+labels[key]}><p className="evaluation-policy-text">{common}</p></Disclosure>}
          {reading ? (value[key].trim() && !duplicate && <div>
            <h4>{hasCommon ? "교과별 추가 · " + labels[key] : labels[key]}</h4>
            <p className="evaluation-policy-text">{value[key]}</p>
          </div>) : <label>
            {hasCommon?"교과별 추가 · "+labels[key]:labels[key]}
            <textarea aria-label={labels[key]} rows={5} maxLength={15000} disabled={!editable} value={value[key]}
              placeholder={hasCommon?"교과에 필요한 추가 내용 (선택)":undefined}
              onChange={event=>onChange({...value,[key]:event.target.value})}/>
          </label>}
          {!reading&&duplicate&&<p className="muted-small">현재 입력 내용이 학교 공통 방침과 같습니다. 중복 여부를 확인하세요. 기존 내용은 유지됩니다.</p>}
        </div>;
      })}
    </div>
    {showPolicy&&!!policy?.ai_policy.trim()&&<Disclosure compact label="학교 공통 · 인공지능 활용 관련 유의사항"><p className="evaluation-policy-text">{policy.ai_policy}</p>{!reading && <p className="muted-small">교과별 AI 활용 유의사항은 위 평가 방침 및 유의사항 입력란에 추가할 수 있습니다.</p>}</Disclosure>}
  </div>;
}
