import {lessonHours,lessonParticipants} from './lesson-domain.js';
import {checkScheduledSlots} from './timetable-solver.js';
import {teacherWorkloadReport} from './teacher-workload.js';

export function weeklyDistribution(plan,slots,config) {
  const periods=new Map(), classes=new Map(),subjects=new Map();
  for(const slot of slots){
    const key=slot.weekday+':'+slot.period;
    if(!periods.has(key))periods.set(key,[]);
    periods.get(key).push(slot);
    if(!subjects.has(slot.subjectId))subjects.set(slot.subjectId,{days:[0,0,0,0,0],morning:0,afternoon:0,blocks:new Set()});
    const stats=subjects.get(slot.subjectId);
    stats.days[slot.weekday-1]++;
    const time=config.bell?.find(row=>row.type==='lesson'&&row.period===slot.period)?.start;
    if(time && time<'12:00')stats.morning++;
    if(time && time>='12:00')stats.afternoon++;
    if(slot.blockLength>1)stats.blocks.add(JSON.stringify([slot.allocationId,slot.blockIndex]));
  }
  for(const rows of periods.values()){
    const day=rows[0].weekday-1, summary=lessonHours(plan,rows);
    for(const [id,hours] of summary.classHours){
      if(!classes.has(id))classes.set(id,{days:[0,0,0,0,0],subjectDays:new Map()});
      const stats=classes.get(id);stats.days[day]+=hours;
      for(const [subject,count] of summary.classSubjects.get(id)??[]){
        if(!stats.subjectDays.has(subject))stats.subjectDays.set(subject,[0,0,0,0,0]);
        stats.subjectDays.get(subject)[day]+=count;
      }
    }
  }
  return {classes,subjects};
}

export function manualPlacement(plan,config,sourceId,day,period) {
  const source=plan.weekly.find(slot=>slot.id===sourceId);
  if(!source)throw Error('이동할 수업을 선택하세요.');
  const target=plan.weekly.find(slot=>slot.scope===source.scope && slot.scopeId===source.scopeId && slot.weekday===day && slot.period===period);
  if(target===source)throw Error('다른 교시를 선택하세요.');
  for(const slot of [source,target].filter(Boolean)){
    if(slot.locked)throw Error('수업 고정을 먼저 해제하세요.');
    const allocation=config.lessons?.find(row=>row.id===slot.allocationId);
    const moved=slot===source?{day,period}:{day:source.weekday,period:source.period};
    if((allocation?.fixedDay && allocation.fixedDay!==moved.day)||(allocation?.fixedPeriod && allocation.fixedPeriod!==moved.period-(slot.blockOffset??0)))
      throw Error('배당표의 고정 요일·교시와 충돌합니다.');
  }
  const next=plan.weekly.map(slot=>slot===source?{...slot,weekday:day,period}:slot===target?{...slot,weekday:source.weekday,period:source.period}:slot);
  const issues=checkScheduledSlots(plan,next,config);
  if(issues.length)throw Error(issues[0]);
  if(teacherWorkloadReport(plan,next,config).hardViolations)throw Error('교원 하루·연속 수업의 필수 상한을 초과합니다.');
  return next;
}

export function comparePlacements(before,after) {
  const previous=new Map(before.map(row=>[row.id,row])),changes=[];
  const fields=row=>JSON.stringify([row.scope,row.scopeId,row.subjectId,row.weekday,row.period,row.room,lessonParticipants(row),
    row.blockLength,row.blockIndex,row.blockOffset,row.syncKey,!!row.locked]);
  for(const row of after){
    const old=previous.get(row.id);
    if(!old||fields(old)!==fields(row))changes.push({id:row.id,before:old,after:row});
    previous.delete(row.id);
  }
  for(const old of previous.values())changes.push({id:old.id,before:old,after:null});
  return changes;
}
