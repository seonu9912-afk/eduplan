"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {emptyRubric,type AssessmentItem,type RubricElement} from "@/lib/teaching";
import {minimumLevelTotal,rubricSummary} from "@/lib/rubric-authoring";
import {RubricScoreDialog} from "./rubric-score-dialog";

export function DocumentNumber({name,value,onChange,max=10000,disabled}:{disabled?:boolean;name:string;value?:number|null;onChange:(n:number|null)=>void;max?:number}){
  return <input type="number" disabled={disabled} aria-label={name} min={0} max={max} step="any" value={value??""}
    onChange={e=>{if(e.target.value==="")onChange(null);else if(Number.isFinite(e.target.valueAsNumber))onChange(e.target.valueAsNumber);}}/>;
}

export function OperatingRubric({item,weighted,update,disabled}:{item:AssessmentItem;weighted:boolean;update:(patch:Partial<AssessmentItem>)=>void;disabled:boolean}){
  const [editing,setEditing]=useState("");
  const {rubric,stages=[]}=item;
  const selected=rubric.find(r=>r.id===editing);
  const patch=(r:RubricElement,value:Partial<RubricElement>)=>update({rubric:rubric.map(row=>row.id===r.id?{...row,...value}:row)});
  const summary=rubricSummary(rubric,item.points,weighted);
  const min=minimumLevelTotal(rubric);
  const longest=Math.max(1,...rubric.map(r=>r.levels.length));
  const add=()=>{const row=emptyRubric();update({rubric:[...rubric,row]});if(weighted)setEditing(row.id);};
  return <>
    <div className="op-line"><h4>평가 기준 및 배점</h4>
      {weighted&&<span className="op-total" data-alert={summary.state!=="complete"}>요소 합계 {summary.total} / {item.points??"미정"}점 · 최하점 합계 {min===null?"미정":min+"점"}{summary.missing>0?" · 배점 미입력 "+summary.missing+"개":""}</span>}
      <Button type="button" size="sm" variant="outline" onClick={add} disabled={rubric.length>=100}>채점 요소 추가</Button>
    </div>
    {rubric.length>0&&<div className="op-scroll">
      <table className="op-grid op-rubric" aria-label={(item.name||"과제")+" 평가 기준 및 배점"} style={{minWidth:300+longest*164}}>
        <colgroup><col style={{width:138}}/><col style={{width:154}}/>{weighted&&<col style={{width:92}}/>}<col/></colgroup>
        <thead><tr><th>진행 단계</th><th>채점 요소</th>{weighted&&<th>배점</th>}<th>수준별 판단 기준{weighted&&" 및 점수"}</th></tr></thead>
        <tbody>{rubric.map((r,i)=>{
          const prefix=(i+1)+"번 요소 ";
          const editLevel=(index:number,patchLevel:Partial<RubricElement["levels"][number]>)=>patch(r,{levels:r.levels.map((l,j)=>index===j?{...l,...patchLevel}:l)});
          const check=summary.rows[i];
          return <tr key={r.id}>
            <td><select aria-label={prefix+"단계"} value={r.stage_id??""} onChange={e=>patch(r,{stage_id:e.target.value||null})}>
              <option value="">미지정</option>{stages.map((s,index)=><option key={s.id} value={s.id}>{s.title||index+1+"단계"}</option>)}
            </select></td>
            <td><textarea rows={2} aria-label={prefix+"채점 요소"} maxLength={200} placeholder="판단할 내용" value={r.element} onChange={e=>patch(r,{element:e.target.value})}/>
              <Button type="button" size="sm" variant="ghost" onClick={async ()=>{if((await confirmDialog("채점 요소와 해당 판단 기준을 삭제할까요?")))update({rubric:rubric.filter(x=>x!==r)});}}>요소 삭제</Button>
            </td>
            {weighted&&<td>
              <DocumentNumber name={prefix+"배점"} value={r.points} onChange={points=>patch(r,{points})}/>
              <Button type="button" size="sm" variant="outline" aria-label={prefix+"세부 배점"} onClick={()=>setEditing(r.id)}>세부 배점</Button>
              {(check.invalidScores>0||check.maxMismatch||check.missingScores>0)&&<small className="op-warning">점수 확인</small>}
            </td>}
            <td><div className="op-levels">{r.levels.map((level,j)=><div key={level.id}>
               <div className="op-level-name">
                 <input aria-label={prefix+(j+1)+"수준 이름"} value={level.label} maxLength={100} onChange={e=>editLevel(j,{label:e.target.value})}/>
                 {weighted&&<><DocumentNumber name={prefix+(j+1)+"수준 점수"} value={level.points} onChange={points=>editLevel(j,{points})}/>점</>}
               </div>
               <textarea rows={3} aria-label={prefix+(j+1)+"수준 판단 기준"} placeholder="판단 기준" maxLength={3000} value={level.description} onChange={e=>editLevel(j,{description:e.target.value})}/>
            </div>)}</div>
            {(!weighted||!r.levels.length)&&<Button type="button" size="sm" variant="ghost" disabled={r.levels.length>=50} onClick={()=>patch(r,{levels:[...r.levels,{id:crypto.randomUUID(),label:"수준 "+(r.levels.length+1),description:"",points:null}]})}>수준 추가</Button>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {selected&&!disabled&&<RubricScoreDialog key={selected.id} element={selected} onClose={()=>setEditing("")} onApply={levels=>{patch(selected,levels);setEditing("");}}/>}
  </>;
}
