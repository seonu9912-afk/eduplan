"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Disclosure} from "@/components/ui/disclosure";
import {minimumLevelTotal,rubricSummary,rubricTemplateTargets,applyRubricLevelTemplate} from "@/lib/rubric-authoring";
import type {RubricElement} from "@/lib/teaching";
import "./rubric-overview.css";
const labels={descriptive:"비율 없는 평가",empty:"평가요소를 추가하세요.",invalid:"배점 오류",incomplete:"배점 미입력",unconfigured:"영역 배점 미설정",complete:"요소 배점 합계 일치",over:"요소 배점 초과",under:"요소 배점 부족"} as const;
export function RubricOverview({value,weighted,expectedPoints,editable,onChange,onOpen,onScores}:{value:RubricElement[];weighted:boolean;expectedPoints?:number|null;editable:boolean;onChange:(v:RubricElement[])=>void;onOpen:(id:string)=>void;onScores:(id:string)=>void}){
 const [sourceId,setSourceId]=useState("");
 const [withPoints,setWithPoints]=useState(false);
 const [selected,setSelected]=useState<string[]>([]);
 const summary=rubricSummary(value,expectedPoints,weighted);
 const minimum=weighted?minimumLevelTotal(value):null;
 const targets=rubricTemplateTargets(value,sourceId,withPoints&&weighted,weighted);
 const checked=targets.filter(r=>selected.includes(r.id));
 const update=(id:string,patch:Partial<RubricElement>)=>onChange(value.map(r=>r.id===id?{...r,...patch}:r));
 return <section className="rubric-overview" aria-label="평가요소 구성표">
 {weighted && <p role="status" className="rubric-totals">
   <strong>요소 배점 합계 {summary.total}점{expectedPoints != null && ` / ${expectedPoints}점`}</strong>
   <span className="rubric-sum-status" data-valid={summary.state==="complete"}>
     {labels[summary.state]}{summary.missing ? ` · 미입력 ${summary.missing}개` : ""}
   </span>
   <span>최하점 합계 {minimum === null ? "미정" : minimum + "점"}</span>
 </p>}
 <div className="operations-scroll">
   <table className="operations-table rubric-overview-table" aria-label="평가요소별 배점 구성">
     <thead><tr>
       <th>평가요소</th>{weighted && <th>배점</th>}
       <th>{weighted ? "세부 배점" : "평정수준"}</th><th>점검</th><th>세부 작성</th>
     </tr></thead>
     <tbody>
       {value.map((r,i)=>{
         const row=summary.rows[i];
         const scores = r.levels.map(l => l.points ?? "—").join(" / ");
         const checks = [
           !r.levels.length && "수준 미작성",
           row.missingLevels > 0 && `명칭·기준 미입력 ${row.missingLevels}개`,
           row.missingScores > 0 && `점수 미입력 ${row.missingScores}개`,
           row.invalidScores > 0 && "점수 범위 확인",
           row.maxMismatch && "최고점 확인",
         ].filter(Boolean);
         return <tr key={r.id}>
           <td><input placeholder="평가요소명" aria-label={i+1+"번 구성 평가요소명"} value={r.element} maxLength={200}
             disabled={!editable} onChange={e=>update(r.id,{element:e.target.value})}/></td>
           {weighted && <td className="rubric-cap"><input placeholder="배점" aria-label={i+1+"번 구성 요소 배점"} type="number" min={0} max={10000}
             step="any" value={r.points??""} disabled={!editable} onChange={e=>{
               const n=e.target.value===""?null:e.target.valueAsNumber;
               if(n===null||Number.isFinite(n)&&n>=0&&n<=10000)update(r.id,{points:n});
             }}/></td>}
           <td className="rubric-scores">{weighted ? editable ?
             <Button type="button" size="sm" variant="soft" aria-label={i+1+"번 요소 세부 배점"}
               title={scores || "점수 입력"} onClick={()=>onScores(r.id)}><span>{scores || "점수 입력"}</span></Button>
             : scores || "—" : r.levels.length+"개"}</td>
           <td className="rubric-checks">{checks.join(" · ") || "입력 확인"}</td>
           <td className="rubric-open"><Button type="button" size="sm" variant="outline" onClick={()=>onOpen(r.id)}>열기</Button></td>
         </tr>;
       })}
     </tbody>
   </table>
 </div>
 {editable&&value.length>1&&<Disclosure compact label="평정수준 구성 재사용">
 <p className="muted-small">기존 요소의 평정수준 이름을 비어 있는 요소에 가져옵니다. 판단 기준 문장은 직접 작성합니다. 점수 복사는 동일한 배점인 요소에만 가능합니다.</p>
 <label>원본 평가요소<select value={sourceId} onChange={e=>{setSourceId(e.target.value);setSelected([]);}}><option value="">선택</option>{value.filter(r=>r.levels.length>0).map(r=><option key={r.id} value={r.id}>{r.element||"이름 없는 요소"}</option>)}</select></label>
 {weighted&&<label className="rubric-template-check"><input type="checkbox" checked={withPoints} onChange={e=>{setWithPoints(e.target.checked);setSelected([]);}}/> 동일 배점 요소의 점수도 복사</label>}
 {sourceId&&<><p className="muted-small">적용 가능 {targets.length}개 · 기존 평정수준이 있는 요소에는 적용하지 않습니다.</p>{targets.map(r=><label key={r.id} className="rubric-template-check"><input type="checkbox" checked={selected.includes(r.id)} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,r.id])]:prev.filter(id=>id!==r.id))}/>{r.element||"이름 없는 요소"}{weighted?" · "+(r.points??"미설정")+"점":""}</label>)}
 <div className="teaching-actions"><Button type="button" size="sm" variant="outline" disabled={!targets.length} onClick={()=>setSelected(targets.map(r=>r.id))}>가능한 요소 모두 선택</Button><Button type="button" size="sm" disabled={!checked.length} onClick={async ()=>{if((await confirmDialog(checked.length+"개 빈 요소에 평정수준 "+(withPoints&&weighted?"명칭과 점수":"명칭")+"를 추가할까요? 기존 판단 기준은 유지됩니다."))){onChange(applyRubricLevelTemplate(value,sourceId,checked.map(r=>r.id),withPoints&&weighted,weighted));setSelected([]);}}}>선택 요소에 적용</Button></div></>}
 </Disclosure>}
 </section>;
}
