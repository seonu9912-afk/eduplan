'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {DynamicTableEditor} from '../../../src/components/ui/dynamic-table';
import {Button} from '../../../src/components/ui/button';
import {confirmDialog} from '../../../src/components/ui/feedback-dialog';
import {allocations,composeActivities,composeJoint} from '../../../src/lib/allocation-sheet';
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

export function AllocationSheet({plan,cfg,editPlan,onDirty,canWrite=true}){
  const adapter=useMemo(()=>allocations(plan),[plan]);
  const [draft,setDraft]=useState(null);
  const [message,setMessage]=useState('');
  const ownUpdate=useRef(false);
  const rows=useMemo(()=>hydrate(plan,cfg),[plan,cfg]);
  const externalSignature=useMemo(()=>JSON.stringify({
    lessons:cfg.lessons??[],
    pending:cfg.pendingActivities??[],
    teachers:plan.teachers??[],
    subjects:plan.subjects??[],
    classes:plan.classes??[],
  }),[cfg.lessons,cfg.pendingActivities,plan.teachers,plan.subjects,plan.classes]);
  useEffect(()=>{
    if(ownUpdate.current){ownUpdate.current=false;return;}
    setDraft(null);
    setMessage('');
    onDirty(false);
  },[externalSignature,onDirty]);
  const table=draft??adapter.sheet(rows);
  const summaryRows=useMemo(()=>{
    const classTotals={};
    let lockedExtra=0;
    const editableIds=new Set(rows.map(r=>r.id));
    const editableSet=new Set(cfg.lessons.filter(l=>!hasSpecialRules(l)&&editableIds.has(l.rowId??l.id)&&plan.classes.some(c=>c.id===l.scopeId)));
    const groupById=new Map((plan.groups??[]).map(g=>[g.id,g]));
    for(const l of cfg.lessons??[]){
      if(editableSet.has(l))continue;
      const hours=Number(l.hours||0);
      if(l.scope==='class'){
        classTotals['class-'+l.scopeId]=(classTotals['class-'+l.scopeId]??0)+hours;
        lockedExtra+=hours;
      }else if(l.scope==='group'){
        const group=groupById.get(l.scopeId);
        for(const cid of group?.classIds??[]){
          classTotals['class-'+cid]=(classTotals['class-'+cid]??0)+hours;
        }
        lockedExtra+=hours;
      }
    }
    const cells={teacher:'학급별 합계 (특수·합반 포함)',subject:'',short:''};
    let grand=lockedExtra;
    for(const cls of plan.classes??[]){
      const key='class-'+cls.id;
      const sheetSum=table.rows.reduce((sum,r)=>sum+Number(r.cells[key]??0),0);
      const total=sheetSum+(classTotals[key]??0);
      cells[key]=total;
      grand+=sheetSum;
    }
    const extraSum=table.rows.reduce((sum,r)=>sum+Number(r.cells.extra??0),0);
    cells.extra=extraSum;
    cells.total=grand+extraSum;
    return [{id:'allocation-summary',label:'학급별 합계',cells}];
  },[cfg.lessons,plan.classes,plan.groups,rows,table.rows]);
  const update=next=>{
    if(!canWrite)return;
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
      ownUpdate.current=true;
      editPlan(p=>({...p,timetableConfig:{...timetableConfig(p),lessons:[...locked,...lessons],pendingActivities:pending}}));
      setMessage('');onDirty(false);
    }catch(error){setMessage(error.message);onDirty(true);}
    setDraft(next);
  };
  return <>
    <DynamicTableEditor mode={canWrite?'write':'read'} allowRows={canWrite} allowArchive={false} allowFormatting={false}
      calculated={adapter.calculated} summaryRows={summaryRows} table={table}
      onDeleteRows={canWrite?async(targetRows,remove)=>{
        if(await confirmDialog(`선택한 수업 배당 ${targetRows.length}개 행을 삭제할까요? 합반·특별실 조건이 있는 수업은 유지됩니다.`))remove();
      }:undefined}
      onChange={update}/>
    {message&&<p role="alert">{message}</p>}
    <p className="tt-caption">합반·특별실·연속수업 등 조건이 있는 수업은 상세 배정표에서 수정하며, 하단 합계에는 특수·합반 시수가 함께 집계됩니다.</p>
  </>;
}

export function ActivityBuilder({plan,cfg,editPlan,canWrite=true}){
  const [selected,setSelected]=useState([]),[classes,setClasses]=useState([]),[error,setError]=useState('');
  const choices=cfg.pendingActivities??[];
  const toggle=(set,id)=>set(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  if(!choices.length)return null;
  function submit(){
    if(!canWrite)return;
    try{
      const bundle=composeActivities(choices.filter(x=>selected.includes(x.id)),classes,crypto.randomUUID());
      const picked=new Set(selected);
      editPlan(p=>{
        const currentCfg=timetableConfig(p);
        return {...p,timetableModelVersion:2,groups:[...p.groups,...bundle.groups],
          groupSplits:{...p.groupSplits,...bundle.groupSplits},timetableConfig:{...currentCfg,
            lessons:[...(currentCfg.lessons??[]),...bundle.lessons],
            pendingActivities:(currentCfg.pendingActivities??[]).filter(x=>!picked.has(x.id))}};
      });
      setClasses([]);setSelected([]);setError('');
    }catch(e){setError(e.message);}
  }
  return <section className="tt-panel">
    <h3>N+1 수업 구성</h3>
    {choices.map(row=><label key={row.id}><input type="checkbox" disabled={!canWrite} checked={selected.includes(row.id)}
      onChange={()=>toggle(setSelected,row.id)}/>{label(plan.teachers,row.teacherId)} · {label(plan.subjects,row.subjectId)} · {row.hours}시간</label>)}
    {[...new Set(plan.classes.map(c=>c.grade))].map(grade=><div key={grade} className="heading-actions">
      <strong>{grade}학년</strong>
      {plan.classes.filter(c=>c.grade===grade).map(c=><Button key={c.id} disabled={!canWrite} variant={classes.includes(c.id)?"default":"outline"}
        aria-pressed={classes.includes(c.id)} onClick={()=>toggle(setClasses,c.id)}>{c.label}</Button>)}
    </div>)}
    <Button disabled={!canWrite} onClick={submit}>{classes.length}학급 → {selected.length}개 활동반 구성</Button>
    {error&&<p role="alert">{error}</p>}
  </section>;
}

export function JointBuilder({plan,cfg,editPlan,canWrite=true}){
  const [selected,setSelected]=useState([]),[error,setError]=useState('');
  const choices=cfg.lessons.filter(l=>l.scope==='class' && !l.syncKey && !l.additionalTeachers?.length && !l.leadPolicy);
  const joints=plan.groups.filter(g=>Array.isArray(g.jointSources));
  const bundles=[...new Set(Object.values(plan.groupSplits??{}).map(s=>s.bundleId))];
  const placed=items=>[...plan.weekly,...(plan.overrides??[])].some(s=>items.some(l=>
    s.allocationId===l.id || (s.scope===l.scope && s.scopeId===l.scopeId && (!s.allocationId || l.scope==='group'))));
  function build(){
    if(!canWrite)return;
    try{
      const rows=choices.filter(l=>selected.includes(l.id));
      if(rows.length!==selected.length || placed(rows))throw Error('배당이 변경되었거나 배치된 수업입니다. 배치를 먼저 해제하세요.');
      const {group,lesson}=composeJoint(rows,crypto.randomUUID(),'합반 · '+rows.map(l=>label(plan.classes,l.scopeId)).join(', '));
      const picked=new Set(selected);
      editPlan(p=>{
        const currentCfg=timetableConfig(p);
        return {...p,timetableModelVersion:2,groups:[...p.groups,group],
          timetableConfig:{...currentCfg,lessons:[...(currentCfg.lessons??[]).filter(l=>!picked.has(l.id)),lesson]}};
      });
      setSelected([]);setError('');
    }catch(e){setError(e.message);}
  }
  function undo(groups,originals){
    if(!canWrite)return;
    const ids=new Set(groups.map(g=>g.id));
    const items=cfg.lessons.filter(l=>l.scope==='group' && ids.has(l.scopeId));
    const remaining=cfg.lessons.filter(l=>!items.includes(l));
    if(items.length!==groups.length || groups.some(g=>items.filter(l=>l.scopeId===g.id && l.id===g.id).length!==1)
      || placed(items))return setError('구성에 연결된 배당과 기존 배치를 먼저 확인해 주세요.');
    const pending=cfg.pendingActivities??[];
    if(originals ? originals.some(r=>remaining.some(l=>l.id===r.id)) :
      items.some(l=>!l.allocationId||pending.some(r=>r.id===l.allocationId)))
      return setError('원본 배당의 식별자를 확인해 주세요.');
    editPlan(p=>{
      const currentCfg=timetableConfig(p);
      const currentPending=currentCfg.pendingActivities??[];
      const currentRemaining=(currentCfg.lessons??[]).filter(l=>!(l.scope==='group'&&ids.has(l.scopeId)));
      return {...p,groups:p.groups.filter(g=>!ids.has(g.id)),
        groupSplits:Object.fromEntries(Object.entries(p.groupSplits??{}).filter(([key])=>!ids.has(key))),
        timetableConfig:{...currentCfg,lessons:[...currentRemaining,...(originals??[])],pendingActivities:originals?currentPending:
          [...currentPending,...items.map(l=>({id:l.allocationId,subjectId:l.subjectId,teacherId:l.teacherId,short:l.short??'',hours:l.hours}))]}};
    });
    setError('');
  }
  if(choices.length<2&&!joints.length&&!bundles.length)return null;
  return <section className="tt-panel">
    <h3>일반 배당 합반</h3>
    <p>같은 과목과 시수의 학급을 묶습니다. 해제하면 합반 전의 배당과 조건으로 돌아갑니다.</p>
    <div className="tt-class-checks">{choices.map(l=><label key={l.id}>
      <input type="checkbox" disabled={!canWrite} checked={selected.includes(l.id)}
        onChange={()=>setSelected(ids=>ids.includes(l.id)?ids.filter(id=>id!==l.id):[...ids,l.id])}/>
      {label(plan.classes,l.scopeId)} · {label(plan.subjects,l.subjectId)} · {label(plan.teachers,l.teacherId)} · {l.hours}시간
    </label>)}</div>
    <div className="heading-actions">
      <Button disabled={!canWrite||selected.length<2} onClick={build}>선택한 배당 합반</Button>
      {joints.map(g=><Button variant="outline" disabled={!canWrite} key={g.id} onClick={()=>undo([g],g.jointSources)}>{g.label} 해제</Button>)}
      {bundles.map(id=>{
        const groups=plan.groups.filter(g=>plan.groupSplits?.[g.id]?.bundleId===id);
        if(!groups.length || !groups.every(g=>cfg.lessons.some(l=>l.id===g.id&&l.allocationId&&l.syncKey===id)))return null;
        return <Button key={id} variant="outline" disabled={!canWrite} onClick={()=>undo(groups)}>
          {groups[0].classIds.map(cid=>label(plan.classes,cid)).join(', ')} · 활동반 {groups.length}개 해제</Button>;
      })}
    </div>
    {error&&<p role="alert">{error}</p>}
  </section>;
}
