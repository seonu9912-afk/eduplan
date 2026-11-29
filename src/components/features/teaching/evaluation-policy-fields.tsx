"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { readSchoolAssessmentPolicy } from "@/app/school-assessment-policy-actions";
import type { SchoolAssessmentPolicy } from "@/lib/school-assessment-policy";
import type { EvaluationDetail } from "@/lib/teaching-format";
import "./evaluation-policy-fields.css";

const labels = {
  purpose: "평가의 목적",
  direction: "평가의 기본 방향",
  policy: "평가 방침 및 유의사항",
  absence_policy: "미응시자·학적변동자 처리",
} as const;
type Field = keyof typeof labels;
type Snapshot = {version:number;policy:SchoolAssessmentPolicy|null;updated_at:string|null};
type LoadState = {kind:"loading"}|{kind:"unavailable"}|{kind:"error";message:string}|{kind:"ready";snapshot:Snapshot};

export function EvaluationPolicyFields({workspace,yearId,year,value,onChange,editable}:{
  workspace?:string;yearId?:string;year?:number;value:EvaluationDetail;
  onChange:(detail:EvaluationDetail)=>void;editable:boolean;
}) {
  const [state,setState]=useState<LoadState>(()=>workspace&&yearId?{kind:"loading"}:{kind:"unavailable"});
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    if(!workspace||!yearId)return;
    let active=true;
    readSchoolAssessmentPolicy(workspace,yearId).then(result=>{
      if(active)setState(result.ok?{kind:"ready",snapshot:result.data}:{kind:"error",message:result.error});
    }).catch(()=>{if(active)setState({kind:"error",message:"공통 평가 방침을 불러오지 못했습니다."});});
    return()=>{active=false;};
  },[workspace,yearId,reload]);
  const snapshot=state.kind==="ready"?state.snapshot:null;
  const policy=snapshot?.policy;
  const configured=!!policy&&(
    (Object.keys(labels) as Field[]).some(key=>policy[key].trim())||!!policy.ai_policy.trim()
  );
  return <div className="evaluation-policy-fields">
    {state.kind!=="unavailable"&&<section className="evaluation-policy-status" aria-label="학교 공통 평가 방침">
      <div className="evaluation-policy-heading">
        <div><h4>학교 공통 평가 방침</h4><p className="muted-small">{year}학년도{snapshot?.version?" · 현재 방침 v"+snapshot.version:""}</p></div>
        <Button type="button" size="sm" variant="outline" disabled={state.kind==="loading"} onClick={()=>{setState({kind:"loading"});setReload(n=>n+1);}}>다시 불러오기</Button>
      </div>
      {state.kind==="loading"&&<p role="status" className="muted-small">공통 평가 방침을 불러오는 중…</p>}
      {state.kind==="error"&&<p role="alert" className="notice notice-error">{state.message} 공통 방침을 확인할 수 없지만 교과별 내용은 계속 작성할 수 있습니다.</p>}
      {state.kind==="ready"&&!configured&&<p className="muted-small">등록된 공통 평가 방침이 없습니다. 교과별 평가 방침을 작성하세요.</p>}
      {configured&&<p className="muted-small">학교 공통 문구는 아래에 조회 전용으로 표시됩니다. 교과별 입력란에는 필요한 추가 내용만 작성하세요. 기존 입력 내용은 자동 삭제하거나 변경하지 않습니다. 현재 화면은 최신 방침 참고용이며, 현재 작성본 출력에는 조회한 학교 방침이 반영되며, 제출할 때 당시의 공통 방침 버전과 문구가 함께 보존됩니다.</p>}
    </section>}
    <div className="report-field-grid">
      {(Object.keys(labels) as Field[]).map(key=>{
        const common=policy?.[key];
        const hasCommon=!!common?.trim();
        const duplicate=hasCommon&&value[key].trim()===common?.trim();
        return <div className="evaluation-policy-field" key={key}>
          {hasCommon&&<Disclosure compact label={"학교 공통 · "+labels[key]}><p className="evaluation-policy-text">{common}</p></Disclosure>}
          <label>
            {hasCommon?"교과별 추가 · "+labels[key]:labels[key]}
            <textarea aria-label={labels[key]} rows={5} maxLength={15000} disabled={!editable} value={value[key]}
              placeholder={hasCommon?"교과에 필요한 추가 내용 (선택)":undefined}
              onChange={event=>onChange({...value,[key]:event.target.value})}/>
          </label>
          {duplicate&&<p className="muted-small">현재 입력 내용이 학교 공통 방침과 같습니다. 중복 여부를 확인하세요. 기존 내용은 유지됩니다.</p>}
        </div>;
      })}
    </div>
    {!!policy?.ai_policy.trim()&&<Disclosure compact label="학교 공통 · 인공지능 활용 관련 유의사항"><p className="evaluation-policy-text">{policy.ai_policy}</p><p className="muted-small">교과별 AI 활용 유의사항은 위 평가 방침 및 유의사항 입력란에 추가할 수 있습니다.</p></Disclosure>}
  </div>;
}
