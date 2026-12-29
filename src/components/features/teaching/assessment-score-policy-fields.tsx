"use client";
import {Disclosure} from "@/components/ui/disclosure";
import {emptyScorePolicy,scorePolicyIssues,type AssessmentScorePolicy} from "@/lib/assessment-score-policy";
import {minimumRubricPoints} from "@/lib/teaching-report";
import type {AssessmentItem} from "@/lib/teaching";
export function AssessmentScorePolicyFields({item,weighted,editable,onChange}:{item:AssessmentItem;weighted:boolean;editable:boolean;onChange:(policy:AssessmentScorePolicy)=>void}){
 const p=item.score_policy??emptyScorePolicy();
 const min=minimumRubricPoints(item);
 const update=(patch:Partial<AssessmentScorePolicy>)=>{if(editable)onChange({...p,...patch});};
 return <Disclosure compact className="report-fields" label="기본점수 · 미응시·미제출 처리">
 <p className="muted-small">평가요소별 최하점의 합계와 별도로 부여하는 기본점수는 같은 개념이 아닙니다. 학교 규정에 맞게 작성하세요. 학생 개인별 점수는 입력하지 않습니다.</p>
 {weighted&&<>
 <p>영역 배점 {item.points??"미설정"}점 · 평가요소 최하점 합계 {min===null?"확인 필요":min+"점"}</p>
 <div className="report-field-grid"><label>기본점수 부여 방식<select value={p.basic_mode} disabled={!editable} onChange={e=>update({basic_mode:e.target.value as AssessmentScorePolicy["basic_mode"]})}><option value="undecided">미설정</option><option value="none">별도 기본점수 없음</option><option value="fixed">고정 점수 명시</option><option value="rule">별도 산정 기준</option></select></label>
 {p.basic_mode==="fixed"&&<label>별도 기본점수<input type="number" min={0} max={10000} step="any" value={p.basic_points??""} disabled={!editable} onChange={e=>{const n=e.target.value===""?null:e.target.valueAsNumber;if(n===null||Number.isFinite(n)&&n>=0&&n<=10000)update({basic_points:n});}}/><small>명시적인 0점과 미입력을 구분합니다.</small></label>}
 <label>기본점수 산정·적용 조건<textarea maxLength={3000} rows={3} disabled={!editable} value={p.basic_note} onChange={e=>update({basic_note:e.target.value})}/></label></div>
 {scorePolicyIssues(item,weighted).map(message=><p key={message} className="notice notice-error" role="alert">{message}</p>)}
 </>}
 {!weighted&&<p className="muted-small">비율 없는 평가에서는 기존 기본점수 입력을 보존하되 적용하지 않습니다.</p>}
 <div className="report-field-grid"><label>미응시 처리 기준<textarea maxLength={3000} rows={3} value={p.absence_note} disabled={!editable} onChange={e=>update({absence_note:e.target.value})} placeholder="추가 응시 기회 및 학교 규정에 따른 처리"/></label><label>미제출 처리 기준<textarea maxLength={3000} rows={3} value={p.non_submission_note} disabled={!editable} onChange={e=>update({non_submission_note:e.target.value})} placeholder="추가 제출 기회 및 학교 규정에 따른 처리"/></label></div>
 <p className="muted-small">학교 공통 평가 방침과 기존 평가 유의사항을 대체하지 않습니다. 설정에 따라 점수를 자동 산출하지 않습니다.</p>
 </Disclosure>;
}
