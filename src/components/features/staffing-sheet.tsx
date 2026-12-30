"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {DynamicTableEditor} from "@/components/ui/dynamic-table";
import {fixedSheet,type DynamicTable,type CellValue} from "@/lib/dynamic-table";
import type {Context} from "@/lib/models";
import {demandKey,type StaffingReport,type StaffingScenario} from "@/lib/staffing";

const round=(n:number|null|undefined)=>n==null?null:Number(n.toFixed(2));
type Amount=number|null|undefined;
type Row={id:string;label:string;value:(id:string)=>Amount;edit?:"quota"|"hours"|"weekly"|"staffCounts"|"targetHours";sum?:boolean;auto?:(id:string)=>Amount};

export function StaffingSheet({context:c,report,baseline,scenario,previous,revision,update}:{
  context:Context; report:StaffingReport; baseline:StaffingReport; scenario:StaffingScenario;
  previous?:StaffingReport; revision:number; update:(s:StaffingScenario)=>void
}){
  const term=report.semester;
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [hours,setHours]=useState("");
  const subjects=c.subjects;
  const names=new Map(subjects.map(s=>[s.id,s.name]));
  const byId=new Map(report.rows.map(r=>[r.subjectId,r]));
  const original=new Map(baseline.rows.map(r=>[r.subjectId,r]));
  const supply=(id:string)=>report.supply![id];
  const quota=(id:string)=>scenario.quotas?.[id];
  const adjustments=(id:string)=>scenario.hours?.[term]?.[id];
  const rows:Row[]=[
    {id:"subject",label:"① 교과 수업 시수",value:id=>supply(id).subject,sum:true},
    {id:"creative",label:"창체 시수",edit:"hours",value:id=>adjustments(id)?.creative,auto:id=>supply(id).activity,sum:true},
    {id:"total",label:"총 담당 시수",value:id=>supply(id).total,sum:true},
    {id:"average",label:"② 주당 평균 시수",value:id=>supply(id).average},
    {id:"existing",label:"③ 기존 정원",value:id=>quota(id)?.existing,edit:"quota",sum:true},
    {id:"vacancies",label:"④ 결원",value:id=>quota(id)?.vacancies,edit:"quota",sum:true},
    {id:"current",label:"⑤ 현원",value:id=>supply(id).current,sum:true},
    {id:"delta",label:"⑥ 정원 증감 요청",value:id=>quota(id)?.delta,edit:"quota",sum:true},
    {id:"requested",label:"⑦ 요청 정원",value:id=>supply(id).requested,sum:true},
    {id:"senior",label:"수석교사",value:id=>quota(id)?.senior,edit:"quota",sum:true},
    {id:"outgoing",label:"⑧ 교내 지원할 시수",value:id=>supply(id).outgoing,sum:true},
    {id:"incoming",label:"⑨ 교내 받을 시수",value:id=>supply(id).incoming,sum:true},
    {id:"externalIn",label:"⑩ 타교 받을 시수",value:id=>adjustments(id)?.externalIn,edit:"hours",sum:true},
    {id:"externalOut",label:"⑩ 타교 지원할 시수",value:id=>adjustments(id)?.externalOut,edit:"hours",sum:true},
    {id:"cut",label:"⑪ 감원 1순위",value:id=>quota(id)?.cut,edit:"quota",sum:true},
    {id:"secondCut",label:"⑫ 추가 감원",value:id=>quota(id)?.secondCut,edit:"quota",sum:true},
    {id:"increase",label:"⑬ 증원",value:id=>quota(id)?.increase,edit:"quota",sum:true},
    ...c.grades.map((grade):Row=>({
      id:String(grade),label:grade+"학년 학급당 주당 시수",edit:"weekly",
      value:id=>scenario.weekly[demandKey(id,grade,term)],
      auto:id=>report.details.find(d=>d.subjectId===id&&d.grade===grade)?.weekly,
    })),
    {id:"original",label:"교육과정 주당 시수",value:id=>original.get(id)?.incomplete?null:original.get(id)?.totalWeekly??0,sum:true},
    {id:"staff",label:"명부 인원",value:id=>original.get(id)?.staffCount??0,sum:true},
    {id:"staffCounts",label:"가상 교원 수",edit:"staffCounts",value:id=>scenario.staffCounts[id],auto:id=>original.get(id)?.staffCount??0,sum:true},
    {id:"targetHours",label:"1인 목표 시수",edit:"targetHours",value:id=>scenario.targetHours[id],auto:id=>original.get(id)?.target??18},
    {id:"mean",label:"가상 1인 평균",value:id=>byId.get(id)?.average},
    {id:"capacity",label:"가상 가용 시수",value:id=>byId.get(id)?.capacity??0,sum:true},
    {id:"shortage",label:"교과 초과(+)·여유(−)",value:id=>byId.get(id)?.shortage,sum:true},
    {id:"needed",label:"목표 기준 필요 인원",value:id=>byId.get(id)?.needed,sum:true},
    {id:"assigned",label:"시간표 실제 배정",value:id=>byId.get(id)?.assigned??0,sum:true},
  ];
  if(previous){
    rows.push({id:"prior",label:"저장안 주당 시수",value:id=>previous.rows.find(r=>r.subjectId===id&&!r.incomplete)?.totalWeekly});
    if(previous.supply)rows.push({id:"priorRequest",label:"저장안 요청 정원",value:id=>previous.supply?.[id]?.requested},
      {id:"priorMean",label:"저장안 주당 평균",value:id=>previous.supply?.[id]?.average});
  }
  const specs=new Map(rows.map(row=>[row.id,row]));
  const table=fixedSheet([{id:"label",name:"항목",width:184},{id:"sum",name:"계",type:"number",width:76},
    ...subjects.map(s=>({id:s.id,name:s.name,type:"number",width:98}))],
    rows.map(row=>{
      const cells:Record<string,CellValue>={label:row.label};
      let sum=0, filled=false, incomplete=false;
      for(const {id} of subjects){
        const value=row.value(id), shown=value??row.auto?.(id);
        cells[id]=row.edit?value??null:round(value);
        if(shown!=null){sum+=shown;filled=true;}
        else if(["subject","total","original"].includes(row.id))incomplete=true;
      }
      cells.sum=row.sum&&filled&&!incomplete?round(sum):null;
      return {id:row.id,cells};
    }));
  function change(next:DynamicTable){
    const result=structuredClone(scenario);
    for(const [i,row] of next.rows.entries()){
      const edit=specs.get(row.id)?.edit;
      if(!edit)continue;
      for(const {id} of subjects){
        const value=row.cells[id];
        if(value===table.rows[i].cells[id])continue;
        let record:Record<string,number|undefined>,key=row.id;
        if(edit==="quota")record=(result.quotas??={})[id]??={};
        else if(edit==="hours")record=((result.hours??={})[term]??={})[id]??={};
        else if(edit==="weekly"){record=result.weekly;key=demandKey(id,Number(row.id),term);}
        else {record=result[edit];key=id;}
        if(typeof value==="number")record[key]=value;else delete record[key];
      }
    }
    update(result);
  }
  const warnings=[...report.issues,...report.rows.flatMap(r=>r.warnings.map(w=>r.name+" · "+w)),
    ...report.details.filter(d=>d.weekly===null).map(d=>names.get(d.subjectId)+" "+d.grade+"학년 · "+d.source),
    ...subjects.filter(s=>(supply(s.id).total??0)<0).map(s=>s.name+" · 지원받는 시수가 담당 수업을 초과합니다.")];
  const transfers=scenario.transfers??[];
  return <>
    <h2>{c.year?.year}학년도 {term}학기 교사 수급안</h2>
    <div className="heading-actions">
      {c.grades.map(g=><label key={g}>{g}학년 학급 수 <input type="number" min={0} max={40}
        value={scenario.classCounts[g]??""} placeholder={String(c.classes.filter(a=>a.grade===g).length)}
        onChange={e=>{const classCounts={...scenario.classCounts};if(e.target.value==="")delete classCounts[g];else classCounts[g]=Number(e.target.value);update({...scenario,classCounts});}}/></label>)}
      <details><summary>교내 지원 {transfers.filter(t=>t.semester===term).length}건</summary>
        <div className="heading-actions no-print">
          <label>지원할 교과 <select value={from} onChange={e=>setFrom(e.target.value)}><option value="">선택</option>
            {subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>받을 교과 <select value={to} onChange={e=>setTo(e.target.value)}><option value="">선택</option>
            {subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>지원 시수 <input type="number" min={0} max={2000} value={hours} onChange={e=>setHours(e.target.value)}/></label>
          <Button variant="outline" disabled={!from||!to||from===to||!(Number(hours)>0)||Number(hours)>2000}
            onClick={()=>{update({...scenario,transfers:[...transfers,{from,to,hours:Number(hours),semester:term===1?1:2}]});setHours("");}}>지원 추가</Button>
        </div>
        {transfers.map((t,i)=>t.semester===term&&<div key={i}>{names.get(t.from)} → {names.get(t.to)} {t.hours}시간
          <Button variant="ghost" className="no-print" onClick={()=>update({...scenario,transfers:transfers.filter(x=>x!==t)})}>제외</Button></div>)}
      </details>
    </div>
    <p className="muted-small">③~⑦은 두 학기에 함께 적용돼요. 연한 글씨는 자동으로 가져온 값이며 입력값을 지우면 복원돼요. 정원은 직접 입력해 주세요.</p>
    {!!warnings.length&&<details><summary className="operations-warning">확인할 항목 {warnings.length}건</summary>
      {warnings.map((w,i)=><p key={i}>{w}</p>)}</details>}
    <DynamicTableEditor table={table} tableLabel="교과별 교원 수급 분석" mode="write" frameless
      allowFormatting={false} allowArchive={false} historyKey={term+"-"+revision}
      derivedIds={["label","sum"]} cellLocked={row=>!specs.get(row.id)?.edit}
      cellLabel={(r,col)=>col.name+" "+specs.get(r.id)?.label}
      renderDisplay={({row,column,value})=>{
        const spec=specs.get(row.id);
        if(value==null&&spec?.auto&&names.has(column.id))return <span className="muted-small">{round(spec.auto(column.id))??"미정"}</span>;
        if(column.id==="label"&&["average","requested","total"].includes(row.id))return <strong>{spec?.label}</strong>;
      }}
      onChange={change}/>
    <div className="staffing-print" aria-hidden="true">
      {Array.from({length:Math.ceil(subjects.length/8)},(_,i)=>{
        const part=subjects.slice(i*8,i*8+8);
        return <section key={i}>
          <h2>{c.year?.year}학년도 {term}학기 교사 수급안 · {scenario.name}</h2>
          <p>{c.grades.map(g=>g+"학년 "+(scenario.classCounts[g]??c.classes.filter(a=>a.grade===g).length)+"학급").join(" · ")}　계는 전체 교과 기준</p>
          <table><thead><tr><th>항목</th><th>계</th>{part.map(s=><th key={s.id}>{s.name}</th>)}</tr></thead>
            <tbody>{rows.map((r,j)=><tr key={r.id}>
              <th>{r.label}</th><td>{String(table.rows[j].cells.sum??"")}</td>
              {part.map(s=><td key={s.id}>{round(r.value(s.id)??r.auto?.(s.id))??""}</td>)}
            </tr>)}</tbody></table>
          {transfers.filter(t=>t.semester===term&&part.some(s=>s.id===t.from)).map((t,j)=><p key={j}>{names.get(t.from)} → {names.get(t.to)} {t.hours}시간</p>)}
        </section>;
      })}
    </div>
    <details><summary>시수 계산과 입력 기준</summary>
      <p>교과와 창체 시수에 지원할 시수를 더하고 지원받을 시수를 뺀 뒤 요청 정원으로 나눠요. 요청 정원이 0이면 평균도 0이에요. 창체 활동을 교과로 옮기면 원래 활동 열에서도 해당 시수를 빼 주세요.</p>
      <p>수석교사와 감원·증원 후보는 해당 교과에 1을 입력하세요. 명부와 시간표, 교육과정 원본은 유지됩니다. 가상 교원 수·목표 시수를 바꾸면 경감 시수를 별도로 고려해 주세요.</p>
    </details>
  </>;
}
