'use client';
import {useMemo,useState} from 'react';
import {DynamicTableEditor} from '../../../src/components/ui/dynamic-table';
import {Button} from '../../../src/components/ui/button';
import {allocations,composeActivities} from '../../../src/lib/allocation-sheet';
import {timetableConfig} from '../lib/timetable-solver';
import {hasSpecialRules} from '../lib/teacher-hours-grid';

function label(items,id) {
  const name=items.find(i=>i.id===id)?.label;
  return items.filter(i=>i.label===name).length>1?name+' · '+id:name;
}
function hydrate(plan,cfg){
  const rows=new Map();
  const add=(lesson,key)=>{
    const teacher=label(plan.teachers,lesson.teacherId),subject=label(plan.subjects,lesson.subjectId);
    if(!teacher||!subject)return;
    let id=lesson.rowId??lesson.id;
    const existing=rows.get(id);
    if(existing && (existing.cells[key]!=null||existing.cells.teacher[0]!==teacher||existing.cells.subject[0]!==subject))id=lesson.id;
    const row=rows.get(id)??{id,cells:{teacher:[teacher],subject:[subject],short:lesson.short??''}};
    row.cells[key]=lesson.hours;
    rows.set(id,row);
  };
  cfg.lessons.filter(l=>!hasSpecialRules(l)&&plan.classes.some(c=>c.id===l.scopeId)).forEach(l=>add(l,'class-'+l.scopeId));
  (cfg.pendingActivities??[]).forEach(l=>add(l,'extra'));
  return [...rows.values()];
}

export function AllocationSheet({plan,cfg,editPlan,onDirty}){
  const adapter=useMemo(()=>allocations(plan),[plan]);
  const [draft,setDraft]=useState(null);
  const [message,setMessage]=useState('');
  const rows=hydrate(plan,cfg);
  const table=draft??adapter.sheet(rows);
  const update=next=>{
    try {
      const {regular,pending}=adapter.decode(next);
      // Existing demands keep their identifiers and detailed rules. Never flatten joint or blocked lessons.
      const ids=new Set(rows.map(r=>r.id));
      const editable=cfg.lessons.filter(l=>!hasSpecialRules(l)&&ids.has(l.rowId??l.id)&&plan.classes.some(c=>c.id===l.scopeId));
      const locked=cfg.lessons.filter(l=>!editable.includes(l));
      const lessons=regular.map(input=>{
        const old=editable.find(l=>(l.rowId??l.id)===input.rowId&&l.scopeId===input.scopeId);
        return {scope:'class',room:'',block:1,syncKey:'',fixedDay:0,fixedPeriod:0,...old,...input,id:old?.id??input.id};
      });
      if(new Set(lessons.map(l=>l.id)).size!==lessons.length)throw Error('배당 ID가 겹칩니다. 행을 다시 확인하세요.');
      editPlan(p=>({...p,timetableConfig:{...timetableConfig(p),lessons:[...locked,...lessons],pendingActivities:pending}}));
      setMessage('');onDirty(false);
    }catch(error){setMessage(error.message);onDirty(true);}
    setDraft(next);
  };
  return <>
    <DynamicTableEditor mode="write" documentCells keyboardNavigation allowRows allowFormatting={false}
      calculated={adapter.calculated} table={table} onChange={update}/>
    {message&&<p role="alert">{message}</p>}
    <p className="tt-caption">합반·특별실·연속수업 등 조건이 있는 수업은 상세 배정표에서 수정합니다.</p>
  </>;
}

export function ActivityBuilder({plan,cfg,editPlan}){
  const [selected,setSelected]=useState([]),[classes,setClasses]=useState([]),[error,setError]=useState('');
  const choices=cfg.pendingActivities??[];
  const toggle=(set,id)=>set(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  if(!choices.length)return null;
  function submit(){
    try{
      const bundle=composeActivities(choices.filter(x=>selected.includes(x.id)),classes,crypto.randomUUID());
      editPlan(p=>({...p,timetableModelVersion:2,groups:[...p.groups,...bundle.groups],
        groupSplits:{...p.groupSplits,...bundle.groupSplits},timetableConfig:{...timetableConfig(p),
          lessons:[...cfg.lessons,...bundle.lessons],pendingActivities:choices.filter(x=>!selected.includes(x.id))}}));
      setClasses([]);setSelected([]);setError('');
    }catch(e){setError(e.message);}
  }
  return <section className="tt-panel">
    <h3>N+1 수업 구성</h3>
    {choices.map(row=><label key={row.id}><input type="checkbox" checked={selected.includes(row.id)}
      onChange={()=>toggle(setSelected,row.id)}/>{label(plan.teachers,row.teacherId)} · {label(plan.subjects,row.subjectId)} · {row.hours}시간</label>)}
    {[...new Set(plan.classes.map(c=>c.grade))].map(grade=><div key={grade} className="heading-actions">
      <strong>{grade}학년</strong>
      {plan.classes.filter(c=>c.grade===grade).map(c=><Button key={c.id} variant={classes.includes(c.id)?"default":"outline"}
        aria-pressed={classes.includes(c.id)} onClick={()=>toggle(setClasses,c.id)}>{c.label}</Button>)}
    </div>)}
    <Button onClick={submit}>{classes.length}학급 → {selected.length}개 활동반 구성</Button>
    {error&&<p role="alert">{error}</p>}
  </section>;
}
