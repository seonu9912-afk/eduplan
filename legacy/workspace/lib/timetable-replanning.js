import {lessonParticipants,lessonTarget,scheduledLesson} from './lesson-domain.js';

function inScope(plan,lesson,scope) {
  if (!scope) return true;
  return scope.kind==='teacher' ? lessonParticipants(lesson).some(p=>p.teacherId===scope.id)
    : lessonTarget(plan,lesson).classIds.includes(scope.id);
}

function sameAllocation(slot,row) {
  return slot.scope===row.scope && slot.scopeId===row.scopeId && slot.subjectId===row.subjectId &&
    slot.teacherId===row.teacherId && slot.room===row.room;
}

// Explicit allocation IDs take precedence. A legacy placement counts only if its original row is unambiguous.
export function unplacedAllocations(lessons,slots) {
  const placed=new Map();
  for(const slot of slots){
    const matches=slot.allocationId ? lessons.filter(row=>row.id===slot.allocationId&&sameAllocation(slot,row))
      : lessons.filter(row=>sameAllocation(slot,row));
    if(matches.length===1){
      const id=matches[0].id;
      placed.set(id,(placed.get(id)??0)+1);
    }
  }
  return lessons.map(row=>({row,remaining:row.hours-(placed.get(row.id)??0)})).filter(entry=>entry.remaining>0);
}

// A confirmed occurrence may have an older stable ID. Match its allocation/block identity first.
export function movementCost(weekly) {
  const keys=new Map();
  const origin=(id,index,offset)=>JSON.stringify([id,index,offset]);
  for(const slot of weekly){
    keys.set(slot.id,slot);
    if(slot.allocationId && slot.blockIndex!=null && slot.blockOffset!=null)
      keys.set(origin(slot.allocationId,slot.blockIndex,slot.blockOffset),slot);
  }
  return (task,day,period)=>{
    let changed=0;
    for(const block of task.blocks)for(let offset=0;offset<block.length;offset++){
      const old=keys.get(origin(block.row.id,block.index,offset))??keys.get(scheduledLesson(block,offset,day,period).id);
      if(old && (old.weekday!==day||old.period!==period+offset))changed++;
    }
    return changed;
  };
}

// Pin an occurrence in the solver model. A block or synchronized task keeps one
// start time, even if only one of its periods was fixed by hand.
export function pinTimetableTasks(plan,tasks,scope) {
  const errors=[], candidates=[];
  for(const task of tasks)for(const block of task.blocks)for(let offset=0;offset<block.length;offset++){
    candidates.push({task,block,offset,id:scheduledLesson(block,offset,1,1).id});
  }
  for(const slot of plan.weekly||[]) {
    if(!slot.locked && slot.source!=='manual' && inScope(plan,slot,scope))continue;
    let match=candidates.find(c=>c.id===slot.id || (slot.allocationId===c.block.row.id && slot.blockIndex===c.block.index && slot.blockOffset===c.offset));
    if(!match){
      const choices=candidates.filter(c=>!c.block.preserved?.[c.offset] && sameAllocation(slot,c.block.row) && !slot.allocationId);
      const ids=new Set(choices.map(c=>c.block.row.id));
      if(ids.size===1)match=choices.find(c=>!c.task.fixedDay || (c.task.fixedDay===slot.weekday&&c.task.fixedPeriod===slot.period-c.offset));
      if(!match && (choices.length||slot.allocationId)) {
        errors.push(`${slot.id}: 고정 배치의 원본 배당·블록을 확인하세요.`); continue;
      }
    }
    if(!match){
      const block={row:slot,index:0,length:1,preserved:[slot]};
      tasks.push({id:'manual:'+slot.id,length:1,blocks:[block],fixedDay:slot.weekday,fixedPeriod:slot.period});
      continue;
    }
    const {task,block,offset}=match,start=slot.period-offset;
    if(!sameAllocation(slot,block.row)||block.preserved?.[offset] || start<1 || (task.fixedDay && (task.fixedDay!==slot.weekday||task.fixedPeriod!==start))){
      errors.push(`${slot.id}: 고정 배치와 수업 배당의 조건이 충돌합니다.`);continue;
    }
    task.fixedDay=slot.weekday;task.fixedPeriod=start;
    block.preserved??={};block.preserved[offset]=slot;
    // When the protected slot has different staffing, avoid scheduling with a
    // resource model different from the final timetable.
    if(JSON.stringify(lessonParticipants(slot))!==JSON.stringify(lessonParticipants(block.row)))
      errors.push(`${slot.id}: 고정 수업과 배당의 참여 교원이 다릅니다.`);
  }
  return {tasks:tasks.filter(task=>!scope||task.blocks.some(b=>b.preserved||inScope(plan,b.row,scope))),errors};
}

export function relationIssues(slots) {
  const blocks=new Map(), sync=new Map(), issues=new Set();
  for(const slot of slots){
    if(!slot.allocationId || slot.blockIndex==null)continue;
    const origin=JSON.stringify([slot.weekday,slot.period-slot.blockOffset]);
    if(slot.blockLength>1){
      const key=JSON.stringify([slot.allocationId,slot.blockIndex]);
      if(!blocks.has(key))blocks.set(key,{origin,offsets:new Set(),size:slot.blockLength});
      const b=blocks.get(key);
      if(origin!==b.origin || b.offsets.has(slot.blockOffset))issues.add(`${slot.allocationId}: 연속수업 블록의 요일·교시가 일치하지 않습니다.`);
      b.offsets.add(slot.blockOffset);
    }
    if(slot.syncKey){
      const key=JSON.stringify([slot.syncKey,slot.blockIndex]);
      if(sync.has(key)&&origin!==sync.get(key))issues.add(`${slot.syncKey}: 동시수업의 배치가 다릅니다.`);
      sync.set(key,origin);
    }
  }
  for(const b of blocks.values())if(b.size!==b.offsets.size)issues.add('연속수업 블록에 빠진 교시가 있습니다.');
  return [...issues];
}
