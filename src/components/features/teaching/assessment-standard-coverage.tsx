"use client";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {assessmentStandardCoverage,addAssessmentStandards} from "@/lib/teaching-authoring";
import type {AssessmentItem,TeachingUnit} from "@/lib/teaching";
import type {Row} from "@/lib/models";
import "./assessment-standard-coverage.css";
export function AssessmentStandardCoverage({item,units,standards,editable,onChange,onRubric,onSchedule}:{item:AssessmentItem;units:TeachingUnit[];standards:Row<"achievement_standards">[];editable:boolean;onChange:(next:Partial<AssessmentItem>)=>void;onRubric:()=>void;onSchedule:()=>void}){
  const {rows,suggestions}=assessmentStandardCoverage(item,units,standards);
  const criteriaCount=rows.filter(r=>r.criteria.length>0).length;
  const taughtCount=rows.filter(r=>r.preparation.length||r.implementation.length).length;
  const names=(units:TeachingUnit[])=>[...new Set(units.map(u=>[u.period,u.title].filter(Boolean).join(" · ")||"수업명 미입력"))].join(" / ");
  const add=(id:string)=>{
    const next=addAssessmentStandards(item,[id],standards);
    if(next!==item&&editable)onChange({standard_ids:next.standard_ids});
  };
  return <section className="assessment-standard-coverage" aria-label="성취기준 연계 현황">
    <h4>성취기준 연계 현황</h4>
    <p className="muted-small">연결된 기준 {rows.length}개 · 준비·실시 수업 연결 {taughtCount}개{item.type==="수행평가"?" · 채점 요소 연결 "+criteriaCount+"개":""}. 연결 여부는 평가의 타당성을 보장하지 않습니다.</p>
    {!rows.length&&<p className="muted-small">기본 정보에서 평가과제의 성취기준을 선택하세요.</p>}
    {rows.map(row=><Disclosure compact key={row.id} label={<><strong>{row.standard?.code??"성취기준 확인 필요"}</strong> <small>{row.standard?.curriculum_version??""} · {row.preparation.length||row.implementation.length?"학습 기회 연결":"준비·실시 수업 확인"}{item.type==="수행평가"?" · 채점 요소 "+row.criteria.length+"개":""}</small></>}>
      {row.standard?<><p>{row.standard.content}</p><p className="muted-small">{row.standard.school_type} · {row.standard.subject} · {row.standard.grade_band} · {row.standard.source}</p></>:<p role="status">등록된 성취기준 원본을 조회할 수 없습니다. 코드만으로 다른 기준을 연결하지 않습니다.</p>}
      <dl><div><dt>준비</dt><dd>{names(row.preparation)||"미연결"}</dd></div><div><dt>실시</dt><dd>{names(row.implementation)||"미연결"}</dd></div><div><dt>피드백</dt><dd>{names(row.feedback)||"미연결"}</dd></div><div><dt>평가 요소</dt><dd>{row.criteria.map(r=>r.element||"요소명 미입력").join(" / ")||"미연결"}</dd></div><div><dt>교과 작성 성취수준</dt><dd>{row.levels.length?row.levels.map(l=>l.label).join(" / "):"작성된 수준 없음"}</dd></div></dl>
    </Disclosure>)}
    {suggestions.length>0&&<Disclosure compact label={"연결된 준비·실시 수업의 다른 성취기준 · "+suggestions.length+"개"}>
      <p className="muted-small">관련 수업에 포함되었다는 이유만으로 평가 대상이 되는 것은 아닙니다. 실제 평가할 기준만 직접 추가하세요.</p>
      {suggestions.map(s=><article key={s.id}><strong>{s.standard.code} · {s.standard.curriculum_version}</strong><p>{s.standard.content}</p><small>{s.standard.school_type} · {s.standard.subject} · {s.standard.grade_band} · {names(s.units)}</small><Button type="button" size="sm" variant="outline" disabled={!editable||item.standard_ids.length>=50} onClick={()=>add(s.id)}>이 기준 추가</Button></article>)}
    </Disclosure>}
    <div className="teaching-actions"><Button type="button" size="sm" variant="outline" onClick={onRubric}>채점기준 확인</Button><Button type="button" size="sm" variant="outline" onClick={onSchedule}>연결 수업 확인</Button></div>
  </section>;
}
