"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useState } from "react";
import type { Context } from "@/lib/models";
import { NationalReferenceBrowser } from "./national-reference-browser";
import { EvaluationPolicyFields } from "./evaluation-policy-fields";
import { Disclosure } from "@/components/ui/disclosure";
import { Button } from "@/components/ui/button";
import {
  emptyEvaluationDetail,
  type EvaluationDetail,
  type ReportFormat,
} from "@/lib/teaching-format";
import { minimumRubricPoints, type ReportPolicy } from "@/lib/teaching-report";
import type { AssessmentItem } from "@/lib/teaching";
import { authoringSectionEnabled } from "@/lib/school-teaching-format";
import { NarrativeLevelTools } from "./narrative-level-tools";
import {levelOriginStatus} from "@/lib/achievement-level-origin";
import type {LevelRow} from "@/lib/reference-level-authoring";

type NarrativeRow = LevelRow;
export function NarrativeRows({
  name,
  value,
  onChange,
  editable,
  label = "수준",
  description = "내용",
  standards,
  levelAuthoring=false,
  reading=false,
  scoreBandLabels,
}: {
  name: string;
  value: NarrativeRow[];
  onChange: (v: NarrativeRow[]) => void;
  editable: boolean;
  label?: string;
  description?: string;
  levelAuthoring?: boolean;
  reading?: boolean;
  scoreBandLabels?: string[];
  standards?: {
    id: string;
    code: string;
    content: string;
    curriculum_version: string;
    subject?:string; school_type?:string;
  }[];
}) {
  if (reading) {
    return value.length ? <section className="assessment-reading-rows">
      <h4>{name}</h4>
      <dl>{value.map((row, i) => <div key={i}>
        <dt>{row.label || label + " " + (i+1)}</dt>
        <dd>{row.description || "미입력"}</dd>
      </div>)}</dl>
    </section> : null;
  }
  return (
    <div className="report-rows">
      <h4>{name}</h4>
      {levelAuthoring&&<NarrativeLevelTools rows={value} standards={standards} scoreBandLabels={scoreBandLabels} editable={editable} onChange={onChange}/>}
      {value.map((row, i) => (
        <div className="report-row" key={i}>
          {standards&&<div className="muted-small"><strong>{({unrecorded:"출처 미기록",teacher:"직접 작성란에서 생성",extracted:"참고 추출문과 일치",adapted:"참고 추출문 또는 연결 기준 변경"} as const)[levelOriginStatus(row)]}</strong>{row.origin?.kind==="extracted"&&<Disclosure compact label="가져온 출처 및 원문"><p>{row.origin.title} · PDF {row.origin.pdf_pages.join(", ")}쪽 · {row.origin.code}</p><p>원문 표기: {row.origin.original_label}</p><p>{row.origin.original_description}</p><small>자료 SHA-256: {row.origin.source_sha256} · 저장 당시 참고 추출문이며 공식 검수 증명은 아닙니다.</small></Disclosure>}</div>}
          {standards && (
            <label>
              성취기준
              <select
                aria-label={`${name} ${i + 1} 연결 기준`}
                disabled={!editable}
                value={row.standard_id ?? ""}
                onChange={(e) =>
                  onChange(
                    value.map((r, n) =>
                      n === i
                        ? { ...r, standard_id: e.target.value || null }
                        : r,
                    ),
                  )
                }
              >
                <option value="">기준 연결 필요</option>
                {row.standard_id&&!standards.some(s=>s.id===row.standard_id)&&<option value={row.standard_id}>기존 연결 원본 확인 필요</option>}
                {standards.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} ({s.curriculum_version}) {s.content}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {label}
            <input
              aria-label={`${name} ${i + 1} ${label}`}
              value={row.label}
              maxLength={160}
              disabled={!editable}
              onChange={(e) =>
                onChange(
                  value.map((r, n) =>
                    n === i ? { ...r, label: e.target.value } : r,
                  ),
                )
              }
            />
          </label>
          <label>
            {description}
            <textarea
              aria-label={`${name} ${i + 1} ${description}`}
              rows={3}
              maxLength={10000}
              value={row.description}
              disabled={!editable}
              onChange={(e) =>
                onChange(
                  value.map((r, n) =>
                    n === i ? { ...r, description: e.target.value } : r,
                  ),
                )
              }
            />
          </label>
          {editable && (
            <Button
              variant="ghost"
              aria-label={`${name} ${i + 1} 삭제`}
              onClick={async () => {if(!editable)return;if((row.label.trim()||row.description.trim())&&!(await confirmDialog("작성된 행을 삭제할까요?")))return;onChange(value.filter((_,n)=>n!==i));}}
            >
              삭제
            </Button>
          )}
        </div>
      ))}
      {editable && (
        <Button
          variant="outline"
          size="sm"
          disabled={value.length >= (standards?50:30)}
          onClick={() => onChange([...value, { label: "", description: "", ...(standards?{origin:{kind:"teacher" as const}}:{}) }])}
        >
          {name} 추가
        </Button>
      )}
    </div>
  );
}
export function EvaluationFields({
  context,subject,grade,
  policyInput,onRefreshPolicy,
  schoolFormat,showAllFields,reading = false,
  value,
  onChange,
  editable,
  weighted,
}: {
  context?:Context;subject?:string;grade?:number;
  policyInput?:ReportPolicy;onRefreshPolicy?:()=>void;
  schoolFormat?:ReportFormat|null;showAllFields?:boolean;reading?:boolean;
  value?: EvaluationDetail;
  onChange: (v: EvaluationDetail) => void;
  editable: boolean;
  weighted: boolean;
}) {
  const d = value ?? emptyEvaluationDetail();
  const [areaReference,setAreaReference]=useState(false);
  const enabled=(key:ReportFormat["sections"][number]["key"])=>authoringSectionEnabled(schoolFormat,key,showAllFields);
  const fields = (<>
      {!reading && <p className="muted">
        학교 공통 방침을 참고하고 교과에 필요한 내용을 작성하세요. 성취도 구간과 성취수준은 행을 추가해 구성합니다.
      </p>}
      <EvaluationPolicyFields
        reading={reading}
        showPurpose={enabled("purpose")}
        showPolicy={enabled("policy")}
        policyInput={policyInput}
        onRefreshPolicy={onRefreshPolicy}
        year={context?.year?.year}
        value={d}
        onChange={onChange}
        editable={editable}
      />
      {weighted && enabled("criteria") && (
        <NarrativeRows reading={reading}
          name="기준 성취율"
          label="성취도"
          description="성취율 범위"
          value={d.score_bands}
          editable={editable}
          onChange={(score_bands) => onChange({ ...d, score_bands })}
        />
      )}
      {enabled("semester_levels")&&context&&subject&&grade!==undefined&&<><Button type="button" size="sm" variant="outline" onClick={()=>setAreaReference(v=>!v)}>{areaReference?"영역별 참고 자료 닫기":"영역별 성취수준 참고"}</Button>{areaReference&&<NationalReferenceBrowser context={context} subject={subject} grade={grade} mode="areas" editable={editable}/>}</>}
      {enabled("semester_levels")&&<NarrativeRows reading={reading}
        name="학기 단위 성취수준"
        levelAuthoring
        scoreBandLabels={weighted?d.score_bands.map(r=>r.label).filter(Boolean):undefined}
        value={d.semester_levels}
        editable={editable}
        onChange={(semester_levels) => onChange({ ...d, semester_levels })}
      />}
      {enabled("additional")&&<NarrativeRows reading={reading}
        name="학교 추가 항목"
        label="제목"
        value={d.additional}
        editable={editable}
        onChange={(additional) => onChange({ ...d, additional })}
      />}
  </>);
  return reading ? fields : (
    <Disclosure className="report-fields" compact label="평가 운영 기준 · 학교 제출 항목">
      {fields}
    </Disclosure>
  );
}
export function AssessmentDetailFields({
  context,subject,grade,
  item,
  standards,
  onChange,
  editable,
  name,
  weighted,
}: {
  context?:Context;subject?:string;grade?:number;
  item: AssessmentItem;
  standards: {
    id: string;
    code: string;
    content: string;
    curriculum_version: string;
    subject?:string; school_type?:string;
  }[];
  onChange: (v: NonNullable<AssessmentItem["detail"]>) => void;
  editable: boolean;
  name: string;
  weighted: boolean;
}) {
  const [levelReference,setLevelReference]=useState(false);
  const d = item.detail ?? {
    lessons: null,
    unit_content: "",
    methods: "",
    competencies: "",
    standard_levels: [],
  };
  return (
    <Disclosure className="report-fields" compact label="세부 운영 · 평가 유형·역량·성취수준">
      <div className="report-field-grid">
        <label>
          평가 차시
          <input
            aria-label={`${name} 평가 차시`}
            type="number"
            min={0}
            max={10000}
            step={0.5}
            value={d.lessons ?? ""}
            disabled={!editable}
            onChange={(e) =>
              onChange({
                ...d,
                lessons: e.target.value === "" ? null : Number(e.target.value),
              })
            }
          />
        </label>
        {(
          [
            ["unit_content", "평가 단원·내용"],
            ["methods", "평가 유형 상세"],
            ["competencies", "교과 역량"],
          ] as const
        ).map(([key, title]) => (
          <label key={key}>
            {title}
            <textarea
              aria-label={`${name} ${title}`}
              rows={3}
              value={d[key]}
              maxLength={key === "unit_content" ? 3000 : 2000}
              disabled={!editable}
              placeholder={
                key === "methods"
                  ? "예: 토론·토의, 관찰평가, 자기평가"
                  : key === "competencies"
                    ? "예: 비판적 사고, 의사소통·협업"
                    : ""
              }
              onChange={(e) => onChange({ ...d, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {context&&subject&&grade!==undefined&&<><Button type="button" size="sm" variant="outline" onClick={()=>setLevelReference(v=>!v)}>{levelReference?"성취수준 자료 닫기":"성취기준별 성취수준 참고·가져오기"}</Button>{levelReference&&<NationalReferenceBrowser context={context} subject={subject} grade={grade} mode="levels" selectedStandards={standards} levelRows={d.standard_levels} onLevels={standard_levels=>onChange({...d,standard_levels})} editable={editable}/>}</>}
      <p className="muted-small">위 자료는 성취수준 참고 추출본이며 아래 작성란은 교과의 평가계획 원본입니다. 가져온 문구도 교사가 검토·재구성하고, 채점기준이나 학기 단위 성취수준으로 자동 변환하지 않습니다.</p>
      <NarrativeRows
        name={`${name} 성취기준별 성취수준`}
        levelAuthoring
        label="수준 (기존 코드 표기 유지 가능)"
        standards={standards}
        value={d.standard_levels}
        editable={editable}
        onChange={(standard_levels) => onChange({ ...d, standard_levels })}
      />
      <p className="muted">
        성취기준별 수준은 해당 기준의 수행 정도입니다. 학기 단위 성취수준과 개별
        과제의 채점 점수는 각각 따로 작성합니다.
      </p>
      {weighted && (
        <p>
          평가과제별 평가요소 최하점 합계:{" "}
          <strong>
            {minimumRubricPoints(item) === null
              ? "모든 평정수준 점수 입력 후 계산"
              : `${minimumRubricPoints(item)}점`}
          </strong>
        </p>
      )}
    </Disclosure>
  );
}
