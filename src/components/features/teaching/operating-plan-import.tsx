"use client";
import {useState} from "react";
import {Notice} from "@/components/common";
import {Drawer} from "@/components/ui/drawer";
import {Button} from "@/components/ui/button";
import {linkWeeks,weekLinks} from "@/lib/operating-plan";
import type {ImportedPlan} from "@/lib/operating-plan-import";

export function PlanImport({subject,grade,semester,year,onClose,onApply,blocked}:{
  subject:string;grade:number;semester:number;year:number;onClose:()=>void;onApply:(plan:ImportedPlan)=>void;blocked:boolean;
}){
  const [plans,setPlans]=useState<ImportedPlan[]>([]);
  const [position,select]=useState(0);
  const [pending,setPending]=useState(false);
  const [picked,setPicked]=useState<number[]>([]);
  const [error,setError]=useState("");
  const matches=(p:ImportedPlan)=>p.grade===grade&&p.semester===semester&&p.year===year&&p.subject.trim()===subject.trim();
  const plan=plans[position];
  async function read(file:File){
    setPending(true);setError("");setPlans([]);setPicked([]);
    try{
      const {readOperatingPlans}=await import("@/lib/operating-plan-import");
      const result=await readOperatingPlans(file);
      setPlans(result);select(Math.max(0,result.findIndex(matches)));
    }catch(e){setError(e instanceof Error&&/[가-힣]/.test(e.message)?e.message:"HWPX 파일을 읽지 못했습니다. 파일 형식과 내용을 확인해 주세요.");}
    finally{setPending(false);}
  }
  function apply(){
    if(!plan||blocked||!matches(plan))return;
    let table=plan.draft.table;
    for(const i of picked){
      const candidate=plan.candidates[i];
      const ids=weekLinks(table).filter(w=>w.ids.includes(candidate.task)).map(w=>w.id);
      table=linkWeeks(table,candidate.task,new Set([...ids,candidate.row]));
      table={...table,rows:table.rows.map(r=>r.id!==candidate.row?r:{...r,cells:{...r.cells,
        "base:assessment_method":String(r.cells["base:assessment_method"] ?? "").replace(candidate.marker,"").trim()}})};
    }
    onApply({...plan,draft:{...plan.draft,table}});
  }
  return <Drawer
    open
    onOpenChange={open=>{if(!open)onClose();}}
    size="lg"
    title="한글 운영 계획 가져오기"
    footer={
      <>
        <Button type="button" variant="outline" onClick={onClose}>취소</Button>
        <Button type="button" disabled={!plan||blocked||!matches(plan)} onClick={apply}>선택한 학년 초안에 넣기</Button>
      </>
    }
  >
    <div className="form-stack">
      <p>학년별 주차표와 평가 세부계획이 이어진 HWPX 양식(12MB 이하)을 이 브라우저에서 읽습니다. 원본 파일과 지도교사 이름은 전송하지 않습니다.</p>
      <label>운영 계획 파일<input type="file" accept=".hwpx" disabled={pending} onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value="";}}/></label>
      {pending&&<p role="status">양식과 표를 읽고 있습니다…</p>}<Notice message={error} error/>
      {plan&&<>
        <label>가져올 계획<select value={position} onChange={e=>{select(Number(e.target.value));setPicked([]);}}>
          {plans.map((p,i)=><option key={i} value={i}>{p.year}학년도 {p.grade}학년 {p.semester}학기 {p.subject}</option>)}
        </select></label>
        <p>주차 {plan.draft.table.rows.length}행 · 병합 {plan.draft.table.presentation?.merges.length}곳 · 평가 {plan.document.evaluations[0].items.length}개 · 연결 {plan.links+picked.length}곳</p>
        <ul>{plan.document.evaluations[0].items.map(a=><li key={a.id}>{a.name} · {a.period} · {a.ratio??"미정"}% · 채점 요소 {a.rubric.length}개</li>)}</ul>
        {plan.warnings.map((w,i)=><p className="notice" key={i}>{w}</p>)}
        {plan.candidates.map((c,i)=><label key={i} className="op-choice"><input type="checkbox" checked={picked.includes(i)} onChange={e=>setPicked(e.target.checked?[...picked,i]:picked.filter(j=>j!==i))}/>
          {weekLinks(plan.draft.table).find(w=>w.id===c.row)?.label} · {c.marker} → {c.name} 연결</label>)}
        <p className="muted-small">성취기준은 원문으로 유지합니다. 선택하지 않은 ★ 표시는 문장으로 남습니다. 학교 양식과 권한은 그대로 유지되며, 문서를 저장하기 전까지 서버에 반영되지 않습니다.</p>
        {!matches(plan)&&<p role="alert">현재 문서와 학년도·학년·학기·과목이 일치하는 계획을 선택하세요.</p>}
      </>}
      {blocked&&<p role="alert">해당 학기의 빈 개인 문서에서만 가져올 수 있습니다. 이미 작성한 내용과 제출본은 유지됩니다.</p>}
    </div>
  </Drawer>;
}
