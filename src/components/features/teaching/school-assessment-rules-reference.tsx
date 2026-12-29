"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { basicScoreRuleWarnings } from "@/lib/assessment-score-policy";
import { readSchoolAssessmentRules } from "@/app/school-assessment-rules-actions";
import { achievementProfileScoreBands, checkSchoolAssessmentRules, type SchoolAssessmentRules } from "@/lib/school-assessment-rules";
import type { TeachingDocument } from "@/lib/teaching";
import "./school-assessment-rules-reference.css";

type Evaluation = TeachingDocument["evaluations"][number];
type Snapshot = { version: number; rules: SchoolAssessmentRules | null; updated_at: string | null };
type LoadState = { kind:"loading" } | { kind:"error"; message:string } | { kind:"ready"; snapshot:Snapshot };
const bases = { each_exam:"개별 정기시험 배점", exam_total:"지필평가 전체 반영 비율", semester_total:"학기말 전체 성적" };
const basicLabels = { unspecified:"별도 공통 기준 없음", allowed:"기본점수 부여 허용", required:"학교 규정에 따라 부여", prohibited:"기본점수 부여 금지" };
const statusLabels = { pass:"충족", fail:"미충족", review:"확인 필요", not_applicable:"적용 제외" };
const formatPercent = (value:number) => new Intl.NumberFormat("ko-KR",{maximumFractionDigits:6}).format(value)+"%";

export function SchoolAssessmentRulesReference({workspace,yearId,year,evaluation,editable,onApplyBands}:{
  workspace:string; yearId:string; year:number; evaluation:Evaluation; editable:boolean;
  onApplyBands:(bands:{label:string;description:string}[])=>void;
}) {
  const [state,setState] = useState<LoadState>({kind:"loading"});
  const [reload,setReload] = useState(0);
  const [profileId,setProfileId] = useState("");
  useEffect(()=>{
    let active=true;
    readSchoolAssessmentRules(workspace,yearId).then(result=>{
      if(!active)return;
      setState(result.ok?{kind:"ready",snapshot:result.data}:{kind:"error",message:result.error});
    }).catch(()=>{if(active)setState({kind:"error",message:"학교 공통 평가 기준을 불러오지 못했습니다."});});
    return()=>{active=false;};
  },[workspace,yearId,reload]);
  const refresh=()=>{setState({kind:"loading"});setReload(n=>n+1);};
  const snapshot=state.kind==="ready"?state.snapshot:null;
  const rules=snapshot?.rules;
  const categoryLabel=rules?.written_rule?.category==="response"?"서답형":"서·논술형";
  const results=rules?checkSchoolAssessmentRules(rules,evaluation):[];
  const profile=rules?.achievement_profiles.find(p=>p.id===profileId);
  const weighted=evaluation.mode==="weighted";
  const currentBands=evaluation.detail?.score_bands??[];
  const selectedBands=profile?achievementProfileScoreBands(profile):[];
  const sameBands=!!profile&&JSON.stringify(currentBands)===JSON.stringify(selectedBands);
  async function applyProfile(){
    if(!editable||!weighted||!profile||sameBands)return;
    if(currentBands.length&&!(await confirmDialog("현재 계획서의 기준 성취율을 선택한 학교 유형으로 교체할까요? 다른 평가 내용은 유지됩니다.")))return;
    onApplyBands(selectedBands);
  }
  return <section className="school-rule-reference" aria-label="학교 공통 평가 기준">
    <div className="school-rule-reference-heading">
      <div><h3>학교 공통 평가 기준</h3><p className="muted-small">{year}학년도{snapshot?.version?" · 현재 규정 v"+snapshot.version:""}</p></div>
      <Button type="button" size="sm" variant="outline" onClick={refresh} disabled={state.kind==="loading"}>다시 불러오기</Button>
    </div>
    {state.kind==="loading"&&<p role="status" className="muted-small">학교 기준을 불러오는 중…</p>}
    {state.kind==="error"&&<p role="alert" className="notice notice-error">{state.message} 규정 충족 여부를 확인할 수 없습니다.{editable && " 초안 작성은 계속할 수 있습니다."}</p>}
    {state.kind==="ready"&&!rules&&<p className="muted-small">학교에서 등록한 공통 평가 운영 기준이 없습니다.{editable && " 기존 계획 작성은 그대로 이용할 수 있습니다."}</p>}
    {rules&&<>
      <p className="muted-small">현재 학교 규정에 대한 초안 점검입니다. 평가계획 제출 시 서버에서 해당 시점의 학교 규정을 다시 검증하고 적용 버전을 기록합니다. 이전 제출본은 변경하지 않습니다.</p>
      <dl className="school-rule-reference-summary">
        <div><dt>수행평가 최소 반영 비율</dt><dd>{rules.performance_minimum===null?"별도 기준 없음":formatPercent(rules.performance_minimum)}</dd></div>
        <div><dt>{categoryLabel} 최소 반영 비율</dt><dd>{rules.written_rule?formatPercent(rules.written_rule.minimum)+" · "+bases[rules.written_rule.basis]:"별도 기준 없음"}</dd></div>
        {rules.written_rule&&<div><dt>{categoryLabel} 적용 범위</dt><dd>{rules.written_rule.include_performance?"수행평가 포함":"지필평가만"}{rules.written_rule.exempt_without_exam?" · 지필 미실시 교과 제외":""}</dd></div>}
      </dl>
      {!weighted?<p className="muted-small">비율 없는 평가에는 점수·반영 비율 규정 검증을 적용하지 않습니다.</p>:results.length>0?<div className="school-rule-results" role="status" aria-live="polite">
        {results.map((result,i)=><div className="school-rule-result" key={result.rule+":"+(result.assessment_id??i)} data-rule-state={result.status}>
          <strong>{statusLabels[result.status]}</strong><div><span>{result.message}</span>{result.actual!==null&&<small>{result.lower_bound?"보장된 최소 ":"현재 "}{formatPercent(result.actual)}{result.lower_bound?" 이상":""} · 기준 {formatPercent(result.minimum)} 이상</small>}</div>
        </div>)}
      </div>:<p className="muted-small">설정된 수치 기준이 없습니다.</p>}
      {weighted&&rules.written_rule&&results.some(r=>r.rule==="written"&&r.status==="review")&&<p className="muted-small">평가 항목 기본 정보에서 총배점과 {categoryLabel} 배점, 반영 비율을 확인하세요. 해당 문항이 없으면 0점을 입력합니다. 미입력 값은 0점으로 간주하지 않습니다.</p>}
      <Disclosure compact label="성취도 유형 및 기타 공통 기준">
        {weighted&&rules.achievement_profiles.length>0&&<div className="school-rule-profile">
          <label>성취도 유형<select value={profileId} onChange={e=>setProfileId(e.target.value)}><option value="">유형 선택</option>{rules.achievement_profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {profile&&<>
            <dl className="school-rule-reference-summary">{selectedBands.map(b=><div key={b.label}><dt>{b.label}</dt><dd>{b.description}</dd></div>)}</dl>
            {editable&&<Button type="button" variant="outline" size="sm" disabled={sameBands} onClick={applyProfile}>{sameBands?"현재 계획에 적용된 기준":"이 성취율 기준 가져오기"}</Button>}
            {editable && <p className="muted-small">선택한 기준은 기존 계획서의 기준 성취율에 복사됩니다. 이후 학교 기준이 바뀌어도 자동으로 덮어쓰지 않습니다.</p>}
          </>}
        </div>}
        <p>기본점수: {basicLabels[rules.basic_score_policy]}</p>
        {rules.basic_score_note&&<p className="school-rule-reference-note">{rules.basic_score_note}</p>}
        {rules.additional_note&&<p className="school-rule-reference-note">{rules.additional_note}</p>}
        {basicScoreRuleWarnings(evaluation,rules.basic_score_policy).map((message,i)=><p key={i} role="status" className="muted-small">{message}</p>)}
        <p className="muted-small">수행평가 기본점수의 명시적 설정을 참고하여 확인 사항을 표시합니다. 적용 예외·대상 및 기타 서술형 규정은 교사가 확인합니다. 학교 기본점수 규정은 자동 제출 차단 기준이 아닙니다.</p>
      </Disclosure>
    </>}
  </section>;
}
