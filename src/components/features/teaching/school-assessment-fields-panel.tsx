"use client";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {moveItem} from "@/lib/dynamic-table";
import {schoolAssessmentFieldLimit,schoolAssessmentFieldsSchema,schoolAssessmentFixedLabels,type SchoolAssessmentField} from "@/lib/school-assessment-fields";

export function SchoolAssessmentFieldsPanel({fields,disabled,onChange}:{fields:SchoolAssessmentField[];disabled:boolean;onChange:(fields:SchoolAssessmentField[])=>void}){
 const issues=schoolAssessmentFieldsSchema.safeParse(fields);
 return <Disclosure compact label="학교 평가계획 작성 항목">
   <p className="muted-small">이 학년도에 새로 만드는 평가계획에 공통 적용됩니다. 이미 작성하거나 제출한 계획은 바뀌지 않습니다.</p>
   <p className="muted-small">고정 항목: {schoolAssessmentFixedLabels.join(" · ")}. 학교 추가 항목은 선택 입력이며 성적 계산에 사용되지 않습니다.</p>
   {fields.length>0&&<ol className="school-assessment-field-settings">{fields.map((field,i)=><li key={field.id}>
     <label>추가 항목 {i+1}<input value={field.name} maxLength={60} disabled={disabled} placeholder="예: 피드백 방법" onChange={e=>onChange(fields.map(f=>f.id===field.id?{...f,name:e.target.value}:f))}/></label>
     <div className="dt-toolbar">
       <Button type="button" size="sm" variant="outline" disabled={disabled||i===0} aria-label={i+1+"번 추가 항목 위로"} onClick={()=>onChange(moveItem(fields,i,i-1))}>↑</Button>
       <Button type="button" size="sm" variant="outline" disabled={disabled||i===fields.length-1} aria-label={i+1+"번 추가 항목 아래로"} onClick={()=>onChange(moveItem(fields,i,i+1))}>↓</Button>
       <Button type="button" size="sm" variant="outline" disabled={disabled} aria-label={i+1+"번 추가 항목 새 양식에서 빼기"} onClick={()=>onChange(fields.filter(f=>f.id!==field.id))}>새 양식에서 빼기</Button>
     </div>
   </li>)}</ol>}
   {!issues.success&&<p role="status" className="reference-warning">{issues.error.issues[0]?.message}</p>}
   <Button type="button" size="sm" variant="outline" disabled={disabled||fields.length>=schoolAssessmentFieldLimit} onClick={()=>onChange([...fields,{id:crypto.randomUUID(),name:""}])}>평가 작성 항목 추가</Button>
   <p className="muted-small">아래 ‘양식 저장’을 누르면 새 계획에 적용됩니다.</p>
 </Disclosure>;
}
