"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import {useState} from "react";
import {Plus,Trash2,TriangleAlert} from "lucide-react";
import type {Context} from "@/lib/models";
import type {CurriculumDocument,CohortChoiceSet} from "@/lib/curriculum-design";
import {cohortChoiceHours} from "@/lib/curriculum-design";

import { orderedCurriculumSubjectsV3 } from "@/lib/curriculum-standards";

export function CohortChoiceManager({context:c,doc,editable,onEdit,unit}:{
  context:Context;doc:CurriculumDocument;editable:boolean;unit:"시간"|"학점";
  onEdit:(next:CurriculumDocument)=>void;
}){
  const [open,setOpen]=useState(false);
  const [name,setName]=useState("");
  const [grade,setGrade]=useState(1);
  const [semester,setSemester]=useState(1);
  const [selected,setSelected]=useState<string[]>([]);
  const [requiredCount,setRequiredCount]=useState(1);
  const [error,setError]=useState("");
  const groups=doc.choiceSets??[];
  const ordered=orderedCurriculumSubjectsV3(c.subjects,c.groups);
  const byId=new Map(ordered.map(subject=>[subject.id,subject]));
  function add(){
    setError("");
    if(name.trim().length<1||selected.length<2||!Number.isInteger(requiredCount)||requiredCount<1||requiredCount>=selected.length){
      setError("과목군 이름과 선택 과목 수를 확인해 주세요.");return;
    }
    if(selected.some(id=>(doc.excludedSubjectIds??[]).includes(id)||groups.some(g=>
      g.grade===grade&&g.semester===semester&&g.subjectIds.includes(id)))){
      setError("운영 제외 과목이나 같은 학기의 다른 선택과목군에 속한 과목은 중복 배정할 수 없습니다.");return;
    }
    const choice:CohortChoiceSet={id:crypto.randomUUID(),name:name.trim(),grade,semester,
      subjectIds:[...selected],requiredCount};
    onEdit({...doc,choiceSets:[...groups,choice]});setOpen(false);setName("");setSelected([]);
  }
  const amount=(value:number|null)=>value===null?"확인 필요":value.toLocaleString()+" "+unit;
  return <section className="cv4-choices" id="curriculum-choices" aria-labelledby="curriculum-choices-title">
    <div className="cv4-choices-head"><div><h3 id="curriculum-choices-title">선택과목군 · 학생 선택 경로</h3>
      <p>동시에 개설되는 과목 중 실제 선택 수를 지정합니다. 학생 이수시수는 과목을 단순 합산하지 않습니다.</p></div>
      {editable&&<button type="button" onClick={()=>setOpen(!open)}><Plus size={13}/>선택과목군 추가</button>}
    </div>
    <div className="cv4-choice-list">
      {groups.length?groups.map(choice=>{
        const {offered,student}=cohortChoiceHours(doc,choice);
        return <article key={choice.id}>
          <strong>{choice.name}</strong>
          <span>{choice.grade}학년 {choice.semester}학기 · {choice.subjectIds.length}개 중 {choice.requiredCount}개 선택</span>
          <small>{choice.subjectIds.map(id=>byId.get(id)?.name??"등록되지 않은 과목").join(" · ")}</small>
          <span>개설 합계: {amount(offered)}</span>
          <span>학생 1인 이수: {amount(student)}</span>
          {student===null&&<p className="cv4-choice-warn"><TriangleAlert size={12}/>{
            offered===null?"해당 학기의 과목별 편성값을 확인해 주세요.":"선택 과목별 편성값이나 선택 수가 달라 학생 이수를 하나의 값으로 표시할 수 없습니다."
          }</p>}
          {editable&&<button type="button" onClick={async ()=>{
            if((await confirmDialog(choice.name+" 선택과목군을 삭제할까요?")))onEdit({...doc,choiceSets:groups.filter(x=>x.id!==choice.id)});
          }}><Trash2 size={13}/>삭제</button>}
        </article>;
      }):<p className="cv4-choice-empty">선택과목군이 아직 없습니다. 여러 과목 중 학생이 일부만 선택해 수강하는 경우 등록해 주세요.</p>}
    </div>
    {open&&editable&&<div className="cv4-choice-editor no-print">
      {error&&<p role="alert">{error}</p>}
      <input type="text" maxLength={100} aria-label="선택과목군 이름" placeholder="선택과목군 이름" value={name} onChange={e=>setName(e.target.value)}/>
      <select aria-label="선택과목군 학년" value={grade} onChange={e=>setGrade(Number(e.target.value))}>
        {c.grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select>
      <select aria-label="선택과목군 학기" value={semester} onChange={e=>setSemester(Number(e.target.value))}>
        {[1,2].map(s=><option key={s} value={s}>{s}학기</option>)}</select>
      <label>선택 수 <input type="number" min={1} max={49} value={requiredCount}
        onChange={e=>setRequiredCount(Number(e.target.value))}/></label>
      <div className="cv4-choice-options">{ordered.filter(s=>!(doc.excludedSubjectIds??[]).includes(s.id)).map(s=><label key={s.id}>
        <input type="checkbox" checked={selected.includes(s.id)}
          onChange={e=>setSelected(list=>e.target.checked?[...list,s.id]:list.filter(id=>id!==s.id))}/>
        {s.name}</label>)}</div>
      <button type="button" disabled={!name.trim()||selected.length<2||requiredCount>=selected.length}
        onClick={add}>과목군 생성</button>
      <button type="button" onClick={()=>setOpen(false)}>취소</button>
    </div>}
  </section>;
}
