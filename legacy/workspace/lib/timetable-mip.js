import {movementCost} from './timetable-replanning.js';
import { scheduledLesson, occupiedTeachers, audienceResources, withinGradePeriods, roomCapacity, lessonHours } from './lesson-domain.js';
// Deterministic mixed-integer assignment model. All timetable rules are encoded
// as binary decision variables and one-per-task / resource-capacity constraints.
// Build/parsing are pure; the HiGHS WASM runtime is loaded by the isolated API.
import {WDAYS,buildTimetableTasks,checkScheduledSlots,timetableConfig,validateTimetableInput,dayPeriodRange} from './timetable-solver.js';
import {workloadPolicy,teacherQuality,teachingSegments,teacherHoursPreflight} from './teacher-workload.js';
const slotKey=(type,id,weekday,period)=>`${type}:${id}:${weekday}:${period}`;
export function buildMipProblem(plan,config=timetableConfig(plan),variant=0){
  const validation=validateTimetableInput(plan,config);
  if(validation.errors.length)return validation;
  const built=buildTimetableTasks(plan,config);
  const errors=[...validation.errors,...built.errors,...teacherHoursPreflight(plan,config)], warnings=[...validation.warnings];
  if(errors.length)return {errors,warnings};
  const capacities=new Map(),resources=new Map(),byTask=new Map(),candidates=[];
  const teacherDays=new Map(),teacherTotals=lessonHours(plan,config.lessons||[]).teacherOccupancy,quality=teacherQuality(config);
  const unavailable=new Set((config.unavailable||[]).map(x=>slotKey('t',x.teacherId,Number(x.weekday),Number(x.period))));
  for(let index=0;index<built.tasks.length;index++){
    const task=built.tasks[index], options=[];
    for(const day of WDAYS){
      const {start,end}=dayPeriodRange(config,day);
      for(let period=start;period+task.length-1<=end;period++){
      if(task.fixedDay&&task.fixedDay!==day||task.fixedPeriod&&task.fixedPeriod!==period)continue;
      const keys=new Map();let valid=true;
      for(let offset=0;offset<task.length&&valid;offset++)for(const block of task.blocks){
        const p=period+offset;
        const items=[...audienceResources(plan,block.row).map(cid=>slotKey('c',cid,day,p))];
        if(!withinGradePeriods(plan,config,block.row,day,p)){valid=false;break;}
        for(const id of occupiedTeachers(block.row))items.push(slotKey('t',id,day,p));
        if(block.row.room){const key=slotKey('r',block.row.room,day,p); items.push(key); capacities.set(key,roomCapacity(config,block.row.room));}
        for(const key of items){const count=(keys.get(key)||0)+1;if(count>(capacities.get(key)||1)||unavailable.has(key)){valid=false;break;}keys.set(key,count);}
        if(!valid)break;
      }
      if(!valid)continue;
      const column=candidates.length,variable=`x${column}`;
      candidates.push({column,variable,taskIndex:index,weekday:day,period});options.push(column);
      for(const teacherId of new Set(task.blocks.flatMap(b=>occupiedTeachers(b.row)))){
        const key=`${teacherId}:${day}`;if(!teacherDays.has(key))teacherDays.set(key,[]);teacherDays.get(key).push({column,variable,period,length:task.length});
      }
      for(const [key,count] of keys){if(!resources.has(key))resources.set(key,[]);resources.get(key).push({column,count});}
    }
    }
    if(!options.length)errors.push(`${task.id}에 배정 가능한 교시가 없습니다.`);
    byTask.set(index,options);
  }
  if(errors.length)return {errors,warnings};
  if(candidates.length>35000||built.tasks.length>1500)return {errors:['시간표 문제가 최대 지원 규모를 초과합니다. 범위를 나누어 편성해 주세요.'],warnings};
  const lines=['Minimize'];
  const changes=movementCost(plan.weekly??[]);
  const subjectDays=new Map();
  if(variant===2)for(const c of candidates){
    const task=built.tasks[c.taskIndex],keys=new Set();
    for(const block of task.blocks)for(const audience of audienceResources(plan,block.row))
      keys.add(JSON.stringify([audience,block.row.subjectId,c.weekday]));
    for(const key of keys){
      if(!subjectDays.has(key))subjectDays.set(key,[]);
      subjectDays.get(key).push(c.variable);
    }
  }
  // Teacher workload fairness is part of the optimization, not a post-hoc label.
  // Two continuous deviation variables per teaching day favor an even workload.
  const deviations=[];let aux=0;
  for(const teacherId of teacherTotals.keys())for(const day of WDAYS){
    const key=`${teacherId}:${day}`,daily=teacherDays.get(key)||[];
    if(!daily.length)continue;
    deviations.push({teacherId,day,daily,up:`over${aux}`,down:`under${aux}`,target:teacherTotals.get(teacherId)/WDAYS.length});aux++;
  }
  // Objective: reduce daily workload spread. Tie-breakers generate reproducible alternatives.
  const teacherWeight=variant===1?4:1;
  const costs=candidates.map(c=>{
    const tie=((c.column*19+variant*53+7)%193+1)/10000000;
    const cost=tie+(variant===3?100*changes(built.tasks[c.taskIndex],c.weekday,c.period):0);
    return cost.toFixed(7)+' '+c.variable;
  });
  lines.push(' objective: '+[...deviations.flatMap(d=>[teacherWeight+' '+d.up,teacherWeight+' '+d.down]),...costs].join(' + '));
  lines.push('Subject To');
  for(const [index,options] of byTask)lines.push(` task${index}: ${options.map(i=>`x${i}`).join(' + ')} = 1`);
  let row=0;
  for(const [key,variables] of resources)if(variables.length>1)lines.push(` resource${row++}: ${variables.map(({column,count})=>count===1?`x${column}`:`${count} x${column}`).join(' + ')} <= ${capacities.get(key)||1}`);
  let qualityConstraints=0;
  const penalties=[];
  function limit(name,expression,maximum,mode){
    if(mode==='off')return;
    const id=name+qualityConstraints++;
    const slack=mode==='preferred'?'slack'+id:null;
    if(slack)penalties.push(slack);
    lines.push(' '+id+': '+expression+(slack?' - '+slack:'')+' <= '+maximum);
  }
  let distribution=0;
  for(const variables of subjectDays.values())if(variables.length>1){
    const slack='repeat'+distribution++;
    lines.push(' subjectDay'+distribution+': '+variables.join(' + ')+' - '+slack+' <= 1');
    lines[1]+=' + 8 '+slack;
  }
  for(const [key,assignments] of teacherDays){
    const expression=assignments.map(a=>`${a.length} ${a.variable}`).join(' + ');
    limit('daily',expression,quality.maxDailyLessons,workloadPolicy(config,'daily'));
    const day=Number(key.split(':').at(-1));
    const windowLength=quality.maxConsecutiveLessons+1;
    for(const segment of teachingSegments(config,day))for(let start=0;start+windowLength<=segment.length;start++){
      const windowStart=segment[start], windowEnd=segment[start+windowLength-1];
      const parts=assignments.map(a=>{const overlap=Math.max(0,Math.min(a.period+a.length-1,windowEnd)-Math.max(a.period,windowStart)+1);return overlap?`${overlap} ${a.variable}`:null;}).filter(Boolean);
      if(parts.length)limit('streak',parts.join(' + '),quality.maxConsecutiveLessons,workloadPolicy(config,'consecutive'));
    }
  }
  for(const d of deviations){
    lines.push(` fairness${qualityConstraints++}: ${d.daily.map(a=>`${a.length} ${a.variable}`).join(' + ')} - ${d.up} + ${d.down} = ${d.target}`);
  }
  if(penalties.length)lines[1]+=' + '+penalties.map(name=>'20 '+name).join(' + ');
  lines.push('Bounds');
  for(const slack of penalties)lines.push(' 0 <= '+slack);
  for(const d of deviations){lines.push(` 0 <= ${d.up}`);lines.push(` 0 <= ${d.down}`);}
  lines.push('Binaries');
  for(let i=0;i<candidates.length;i+=30)lines.push(candidates.slice(i,i+30).map(c=>c.variable).join(' '));
  lines.push('End');
  return {lp:lines.join('\n'),candidates,tasks:built.tasks,warnings,errors,resourceConstraints:row,qualityConstraints,quality,teacherCount:teacherTotals.size};
}
export function parseMipSchedule(plan,config,model,solution){
  const columns=solution?.Columns||{};
  const chosen=model.candidates.filter(c=>Number(columns[c.variable]?.Primal||0)>.5);
  if(chosen.length!==model.tasks.length)throw Error(`자동편성이 완료되지 않았습니다. 요청한 수업 묶음 ${model.tasks.length}개 중 ${chosen.length}개만 배치됐습니다.`);
  const perTask=new Set(),slots=[];
  for(const c of chosen){if(perTask.has(c.taskIndex))throw Error('중복 배정된 수업 묶음이 있습니다.');perTask.add(c.taskIndex);
    const task=model.tasks[c.taskIndex];
    for(const block of task.blocks)for(let off=0;off<task.length;off++){
      slots.push(scheduledLesson(block,off,c.weekday,c.period+off));
    }
  }
  const issues=checkScheduledSlots(plan,slots,config);
  if(issues.length)throw Error(`생성된 시간표 검증 실패: ${issues.slice(0,3).join('; ')}`);
  return slots;
}
