"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {SidebarSection} from "@/components/ui/workspace-content";
import {Modal} from "@/components/common";
import {annualSchema,planningAreas as areas,academicPlanningArea,type AnnualPlan} from "@/lib/academic";

type Activity=AnnualPlan["recurring"][number];
const weekdays=["","월","화","수","목","금"];
const days=[1,2,3,4,5];
export type PeriodInputs=Record<string,string>;
const cellKey=(grade:number,day:number)=>grade+":"+day;
export function periodInputs(rows:AnnualPlan["timetable"],grades:number[]):PeriodInputs{
  return Object.fromEntries(grades.flatMap(grade=>days.map(day=>{
    const row=rows.find(r=>r.grade===grade&&r.weekday===day);
    return [cellKey(grade,day),row?row.start+"~"+row.end:""];
  })));
}
export function parsePeriodInputs(inputs:PeriodInputs,rows:AnnualPlan["timetable"],grades:number[]){
  const result=rows.filter(r=>!grades.includes(r.grade));
  for(const grade of grades)for(const weekday of days){
    const value=(inputs[cellKey(grade,weekday)]??"").trim();
    if(!value)continue;
    const match=value.match(/^(\d{1,2})(?:\s*[~～–-]\s*(\d{1,2}))?$/);
    const start=Number(match?.[1]),end=Number(match?.[2]??match?.[1]);
    if(!match||start<1||end>12||start>end)throw Error(grade+"학년 "+weekdays[weekday]+"요일 운영 교시를 확인해 주세요.");
    result.push({grade,weekday,start,end});
  }
  return result;
}
function groupActivities(rows:Activity[],grades:number[]){
  const groups=new Map<string,Activity[]>();
  for(const row of rows){
    const key=JSON.stringify([row.name,row.area,row.semester,row.weekday,row.start,row.end,[...row.exclude].sort()]);
    groups.set(key,[...(groups.get(key)??[]),row]);
  }
  return [...groups.values()].flatMap(group=>group.length===grades.length&&grades.every(g=>group.filter(r=>r.grade===g).length===1)?[group]:group.map(row=>[row]));
}
export function AnnualOperationsSidebar({showRecurring=true,grades,year,inputs,recurring,disabled,onPeriods,onRecurring,dirty,saving,invalid,onSave,onCancel}:{showRecurring?:boolean;grades:number[];year:number;inputs:PeriodInputs;recurring:Activity[];disabled:boolean;onPeriods:(value:PeriodInputs)=>void;onRecurring:(value:Activity[])=>void;dirty:boolean;saving:boolean;invalid:boolean;onSave:()=>void;onCancel:()=>void}){
  const [expanded,setExpanded]=useState(false);
  const [editor,setEditor]=useState<Activity[]|null>(null);
  const [error,setError]=useState("");
  const mixed=(day:number)=>new Set(grades.map(g=>inputs[cellKey(g,day)]??"")).size>1;
  const different=days.some(mixed),showGrades=expanded||different;
  const groups=groupActivities(recurring,grades);
  const initial=editor?.[0];
  return <>
    <SidebarSection title="기본 운영 교시">
      <label className="ar-operation-toggle"><input type="checkbox" checked={showGrades} disabled={disabled||different} onChange={e=>setExpanded(e.target.checked)}/> 학년별로 다르게 설정</label>
      <div className="ep-grid-frame"><table className="ar-sidebar-periods ep-grid-table" aria-label="기본 운영 교시">
        <thead><tr><th scope="col">학년</th>{days.map(day=><th scope="col" key={day}>{weekdays[day]}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">전체</th>{days.map(day=><td key={day}><input data-slot="compact-date-input" aria-label={"전체 "+weekdays[day]+"요일 운영 교시"} value={mixed(day)?"":inputs[cellKey(grades[0],day)]??""} placeholder={mixed(day)?"다름":"—"} disabled={disabled||!grades.length} onChange={e=>{const value=e.target.value;onPeriods({...inputs,...Object.fromEntries(grades.map(g=>[cellKey(g,day),value]))});}} /></td>)}</tr>
          {showGrades&&grades.map(grade=><tr key={grade}><th scope="row">{grade}학년</th>{days.map(day=><td key={day}><input data-slot="compact-date-input" aria-label={grade+"학년 "+weekdays[day]+"요일 운영 교시"} value={inputs[cellKey(grade,day)]??""} placeholder="—" disabled={disabled} onChange={e=>onPeriods({...inputs,[cellKey(grade,day)]:e.target.value})}/></td>)}</tr>)}
        </tbody>
      </table></div>
      <small className="ar-operation-help">예: 1~7 · 전체 행을 수정하면 해당 요일의 모든 학년에 적용됩니다.</small>
      {!showRecurring&&dirty&&<div className="ep-sidebar-actions"><Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>취소</Button><Button size="sm" disabled={saving||invalid} onClick={onSave}>{saving?"저장 중…":"운영 설정 저장"}</Button></div>}
    </SidebarSection>
    {showRecurring&&<><SidebarSection title="반복 활동" detail={groups.length+"건"}>
      {groups.length===0&&<p className="ar-operation-help">등록된 반복 활동이 없습니다.</p>}
      <div className="ar-recurring-list">{groups.map(group=>{const row=group[0];return <article key={group.map(r=>r.id).join(":")}><div><strong>{row.name}</strong><small>{group.length===grades.length?"전체 학년":row.grade+"학년"} · {row.semester}학기 · {weekdays[row.weekday]} {row.start}~{row.end}교시</small><small>{academicPlanningArea(row.area)}{row.exclude.length?" · 제외일 "+row.exclude.length+"일":""}</small></div>{!disabled&&<div className="ar-recurring-actions"><Button size="sm" variant="ghost" onClick={()=>{setEditor(group);setError("");}}>수정</Button><Button size="sm" variant="ghost" onClick={()=>onRecurring(recurring.filter(r=>!group.some(g=>g.id===r.id)))}>삭제</Button></div>}</article>;})}</div>
      {!disabled&&<Button size="sm" variant="outline" onClick={()=>{setEditor([]);setError("");}}>반복 활동 추가</Button>}
      {dirty&&<div className="ep-sidebar-actions"><Button size="sm" variant="ghost" disabled={saving} onClick={onCancel}>취소</Button><Button size="sm" disabled={saving||invalid} onClick={onSave}>{saving?"저장 중…":"운영 설정 저장"}</Button></div>}
    </SidebarSection>
    <Modal open={editor!==null} onOpenChange={open=>{if(!open)setEditor(null);}} title={initial?"반복 활동 수정":"반복 활동 추가"}>
      {editor!==null&&<form className="ar ar-recurring-form" onSubmit={e=>{
        e.preventDefault();if(disabled)return;
        const f=new FormData(e.currentTarget),selected=String(f.get("grade")),targets=selected==="all"?grades:[Number(selected)];
        const values={name:String(f.get("name")).trim(),area:String(f.get("area")),semester:Number(f.get("semester")),weekday:Number(f.get("weekday")),start:Number(f.get("start")),end:Number(f.get("end")),exclude:String(f.get("exclude")??"").split(",").map(s=>s.trim()).filter(Boolean)};
        if(values.exclude.some(d=>d<year+"-03-01"||d>=(year+1)+"-03-01")){setError("제외일은 해당 학년도 안에서 입력해 주세요.");return;}
        const rows=[...recurring.filter(r=>!editor.some(old=>old.id===r.id)),...targets.map(grade=>({...values,grade,id:editor.find(r=>r.grade===grade)?.id??crypto.randomUUID()}))];
        const parsed=annualSchema.shape.recurring.safeParse(rows);
        if(!parsed.success){setError("활동명, 교시 및 제외일(YYYY-MM-DD)을 확인해 주세요.");return;}
        onRecurring(parsed.data);setEditor(null);
      }}>
        <label>활동명<input name="name" required maxLength={100} defaultValue={initial?.name??""}/></label>
        <div className="ar-fields"><label>대상 학년<select name="grade" defaultValue={initial&&editor.length!==grades.length?String(initial.grade):"all"}><option value="all">전체 학년</option>{grades.map(g=><option key={g} value={g}>{g}학년</option>)}</select></label>
        <label>학기<select name="semester" defaultValue={initial?.semester??1}><option value={1}>1학기</option><option value={2}>2학기</option></select></label>
        <label>요일<select name="weekday" defaultValue={initial?.weekday??1}>{days.map(d=><option key={d} value={d}>{weekdays[d]}요일</option>)}</select></label>
        <label>영역<select name="area" defaultValue={academicPlanningArea(initial?.area??"자율·자치")}>{areas.filter(a=>a!=="없음"&&(a!=="교과"||academicPlanningArea(initial?.area??"자율·자치")==="교과")).map(a=><option key={a}>{a}</option>)}</select></label>
        <label>시작교시<input type="number" name="start" min={1} max={12} required defaultValue={initial?.start??1}/></label>
        <label>종료교시<input type="number" name="end" min={1} max={12} required defaultValue={initial?.end??1}/></label></div>
        <label>제외일 (쉼표 구분)<input name="exclude" defaultValue={initial?.exclude.join(", ")??""} placeholder={year+"-05-04"}/></label>
        {error&&<p role="alert">{error}</p>}
        <div className="ep-sidebar-actions"><Button type="button" variant="ghost" onClick={()=>setEditor(null)}>취소</Button><Button type="submit" disabled={disabled}>적용</Button></div>
      </form>}
    </Modal></>}
  </>;
}
