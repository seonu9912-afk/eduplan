import test from 'node:test';
import assert from 'node:assert/strict';
import {EMPTY_TIMETABLE_CONFIG,checkScheduledSlots,solveTimetable,validateTimetableInput,extractDemands,buildTimetableTasks,timetableConfig} from '../lib/timetable-solver.js';
import {createAcademic,planForDate,plusDays} from '../lib/academic.js';
const base=()=>{const p=createAcademic(2027);p.classes=p.classes.slice(0,2);p.subjects=p.subjects.slice(0,3);p.teachers=[{id:'t1',label:'교사A'},{id:'t2',label:'교사B'}];p.weekly=[];p.rooms=['과학실'];return p;};
const lesson=(id,scopeId,subjectId,teacherId,hours,other={})=>({id,scope:'class',scopeId,subjectId,teacherId,hours,room:'',block:1,syncKey:'',fixedDay:0,fixedPeriod:0,...other});
test('automatic solver respects teacher unavailability and class/teacher/room collisions',()=>{
 const p=base();const [a,b]=p.classes;
 const cfg=timetableConfig(p);cfg.periods={1:4,2:4,3:4,4:4,5:4};
 cfg.lessons=[lesson('a',a.id,'korean','t1',3,{room:'과학실',fixedDay:1,fixedPeriod:2}),lesson('b',b.id,'math','t2',3,{room:'과학실'}),lesson('c',b.id,'korean','t1',3)];
 cfg.unavailable=[{teacherId:'t1',weekday:4,period:4},{teacherId:'t2',weekday:2,period:3}];
 const out=solveTimetable(p,{config:cfg});
 assert.equal(out.ok,true,JSON.stringify(out.errors));assert.equal(out.slots.length,9);
 assert.equal(checkScheduledSlots(p,out.slots,cfg).length,0);
 assert.ok(out.slots.some(x=>x.scopeId===a.id&&x.subjectId==='korean'&&x.weekday===1&&x.period===2));
 assert.ok(!out.slots.some(x=>x.teacherId==='t1'&&x.weekday===4&&x.period===4));
 assert.equal(p.weekly.length,0,'solver must not mutate the original plan');
});
test('consecutive double lessons are contiguous and remain intact',()=>{
 const p=base(),cfg=timetableConfig(p);cfg.periods={1:4,2:4,3:4,4:4,5:4};
 cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',4,{block:2,room:'과학실'})];
 const out=solveTimetable(p,{config:cfg});assert.equal(out.ok,true,JSON.stringify(out.errors));
 const grouped=new Map();for(const s of out.slots){const key=s.id.split('-').slice(0,-1).join('-');if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(s);}
 assert.equal(grouped.size,2);for(const group of grouped.values()){assert.equal(group.length,2);assert.equal(group[0].weekday,group[1].weekday);assert.equal(Math.abs(group[0].period-group[1].period),1);}
});
test('synchronized common hours share the same weekday and period',()=>{
 const p=base(),cfg=timetableConfig(p);cfg.periods={1:4,2:4,3:4,4:4,5:4};
 cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',2,{syncKey:'공통시간',fixedDay:5,fixedPeriod:2}),lesson('b',p.classes[1].id,'math','t2',2,{syncKey:'공통시간',fixedDay:5,fixedPeriod:2})];
 const out=solveTimetable(p,{config:cfg});assert.equal(out.ok,true,JSON.stringify(out.errors));
 const a=out.slots.filter(x=>x.scopeId===p.classes[0].id).map(x=>`${x.weekday}-${x.period}`).sort();
 const b=out.slots.filter(x=>x.scopeId===p.classes[1].id).map(x=>`${x.weekday}-${x.period}`).sort();
 assert.deepEqual(a,b);assert.ok(a.includes('5-2'));
});
test('reject a schedule when all teacher capacity is blocked',()=>{
 const p=base(),cfg=timetableConfig(p);cfg.periods={1:1,2:1,3:1,4:1,5:1};
 cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',4)];
 cfg.unavailable=[1,2,3,4].map(weekday=>({teacherId:'t1',weekday,period:1}));
 const out=solveTimetable(p,{config:cfg});assert.equal(out.ok,false);assert.match(out.errors.join(' '),/수업 가능/);
});
test('reject overlapping synchronized sessions that occupy the same class',()=>{
 const p=base(),cfg=timetableConfig(p);cfg.periods={1:1,2:1,3:1,4:1,5:1};
 cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',1,{syncKey:'공통'}),lesson('b',p.classes[0].id,'math','t2',1,{syncKey:'공통'})];
 const out=solveTimetable(p,{config:cfg});assert.equal(out.ok,false);
});
test('reject over-capacity class and mismatched synced load',()=>{
 const p=base(),cfg=timetableConfig(p);cfg.periods={1:2,2:2,3:2,4:2,5:2};
 cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',10),lesson('b',p.classes[0].id,'math','t2',2)];
 assert.match(validateTimetableInput(p,cfg).errors.join(' '),/초과/);
 cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',3,{syncKey:'함께'}),lesson('b',p.classes[1].id,'math','t2',2,{syncKey:'함께'})];
 assert.match(validateTimetableInput(p,cfg).errors.join(' '),/다릅니다/);
});
test('import existing weekly plan as lessons without modifying the source',()=>{
 const p=createAcademic(2027),len=p.weekly.length;
 const out=extractDemands(p);
 assert.ok(out.length>0);assert.equal(out.reduce((n,x)=>n+x.hours,0),len);assert.equal(p.weekly.length,len);
});
test('academic date-based planner uses applied weekly results and date overrides',()=>{
 const p=base(),cfg=timetableConfig(p);cfg.lessons=[lesson('a',p.classes[0].id,'korean','t1',2)];
 const out=solveTimetable(p,{config:cfg});assert.ok(out.ok);
 p.weekly=out.slots;
 const day=out.slots[0].weekday;
 let date='2027-03-01';while(new Date(date+'T12:00:00Z').getUTCDay()!==day)date=plusDays(date,1);
 const daily=planForDate(p,date,[]);assert.ok(daily.find(s=>s.scopeId===p.classes[0].id&&s.subjectId==='korean'));
 p.dayRules=[{date,kind:'vacation',label:'방학',weekdayOverride:0}];
 assert.ok(!planForDate(p,date,[]).some(s=>s.scopeId===p.classes[0].id));
});

test('weekday starts at 3rd period and never schedules Monday 1st or 2nd',()=>{
 const p=base(),cfg=timetableConfig(p);
 cfg.periods={1:7,2:7,3:7,4:7,5:7};
 cfg.starts={1:3,2:1,3:1,4:1,5:1};
 cfg.lessons=[
   lesson('fixed',p.classes[0].id,'korean','t1',1,{fixedDay:1,fixedPeriod:3}),
   lesson('other',p.classes[0].id,'math','t2',8)
 ];
 const result=solveTimetable(p,{config:cfg,maxNodes:30000,limitMs:4000});
 assert.equal(result.ok,true,JSON.stringify(result.errors));
 assert.equal(checkScheduledSlots(p,result.slots,cfg).length,0);
 assert.ok(result.slots.some(row=>row.weekday===1&&row.period===3));
 assert.ok(result.slots.every(row=>row.weekday!==1||row.period>=3&&row.period<=7));
 assert.match(checkScheduledSlots(p,[{...result.slots[0],weekday:1,period:2}],cfg).join(' '),/운영 교시 범위 밖/);
 const old=timetableConfig({timetableConfig:{periods:{1:7,2:7,3:7,4:7,5:7}}});
 assert.equal(old.starts[1],1);
});
test('weekly capacity counts inclusive start~end ranges',()=>{
 const p=base(),cfg=timetableConfig(p);
 cfg.starts={1:3,2:3,3:3,4:3,5:3};
 cfg.periods={1:7,2:7,3:7,4:7,5:7};
 cfg.lessons=[lesson('capacity',p.classes[0].id,'korean','t1',26)];
 const check=validateTimetableInput(p,cfg);
 assert.equal(check.available,25);
 assert.match(check.errors.join(' '),/초과/);
});
test('invalid operating ranges and fixed lessons outside them fail validation',()=>{
 const p=base(),cfg=timetableConfig(p);
 cfg.periods={1:7,2:7,3:7,4:7,5:7};
 cfg.starts={1:3,2:1,3:1,4:1,5:1};
 cfg.lessons=[lesson('fixed',p.classes[0].id,'korean','t1',1,{fixedDay:1,fixedPeriod:2})];
 assert.match(validateTimetableInput(p,cfg).errors.join(' '),/고정 교시.*범위/);
 cfg.lessons=[lesson('fixed',p.classes[0].id,'korean','t1',1)];
 cfg.starts[1]=8;
 assert.match(validateTimetableInput(p,cfg).errors.join(' '),/시작.*종료/);
});

test('allocation identity and participant policies survive placement, moving and reloading',async()=>{
  const {lessonParticipants,lessonTarget,scheduledLesson,lessonIdentity}=await import('../lib/lesson-domain.js');
  const plan=base(), cfg=timetableConfig(plan);
  const row=lesson('stable',plan.classes[0].id,'math','t1',3,{block:2});
  assert.deepEqual(lessonParticipants(row),[{teacherId:'t1',role:'lead',occupies:true,credit:1,absence:'replace'}]);
  assert.deepEqual(lessonParticipants({...row,teacherId:''}),[]);
  row.additionalTeachers=[{teacherId:'t2',role:'support',occupies:true,credit:0.5,absence:'continue'}];
  cfg.lessons=[row];
  const result=solveTimetable(plan,{config:cfg});
  assert.equal(result.ok,true);
  const slots=result.slots;
  assert.equal(new Set(slots.map(s=>s.id)).size,3);
  assert.deepEqual(slots.map(s=>s.allocationId),['stable','stable','stable']);
  const block={row,index:0,length:2};
  assert.deepEqual(lessonIdentity(scheduledLesson(block,0,2,1)),lessonIdentity(scheduledLesson(block,0,4,5)));
  assert.deepEqual(extractDemands({...plan,timetableConfig:cfg,weekly:JSON.parse(JSON.stringify(slots))}),[row]);
  const groups=[{id:'old-group',classIds:['a','b']}];
  assert.equal(lessonTarget({groups},{scope:'group',scopeId:'old-group'}).kind,'group');
});

test('both production engines honor planned partitions, joint teachers, room capacity and grade limits',async()=>{
  const {buildMipProblem,parseMipSchedule}=await import('../lib/timetable-mip.js');
  const highs=await (await import('highs')).default();
  const p=base(),cfg=timetableConfig(p);
  p.teachers=['a','b','c','d'].map(id=>({id,label:id}));
  p.groups=['x','y','z'].map(id=>({id,label:id,classIds:p.classes.map(c=>c.id)}));
  p.groupSplits=Object.fromEntries(p.groups.map(g=>[g.id,{bundleId:'sports',exclusive:true,coverage:'full'}]));
  cfg.gradePeriods=[{grade:p.classes[0].grade,weekday:1,start:2,end:2}];
  cfg.roomCapacities={'과학실':3};
  cfg.lessons=p.groups.map((g,i)=>lesson(g.id,g.id,'math',p.teachers[i].id,1,{scope:'group',room:'과학실',fixedDay:1,fixedPeriod:2,syncKey:'sports'}));
  cfg.lessons[0].additionalTeachers=[{teacherId:'d',role:'co',occupies:true,credit:1,absence:'replace'}];
  const model=buildMipProblem(p,cfg);
  assert.deepEqual(model.errors,[]);
  const slots=parseMipSchedule(p,cfg,model,highs.solve(model.lp,{output_flag:false}));
  assert.equal(slots.length,3);
  assert.equal(solveTimetable(p,{config:cfg}).ok,true);
  for(const mutation of [
    ()=>{cfg.roomCapacities['과학실']=2;},
    ()=>{cfg.roomCapacities['과학실']=3;cfg.unavailable=[{teacherId:'d',weekday:1,period:2}];},
    ()=>{cfg.unavailable=[];cfg.gradePeriods[0].end=1;},
  ]){
    mutation();
    assert.equal(solveTimetable(p,{config:cfg}).ok,false);
    assert.ok(buildMipProblem(p,cfg).errors.length);
  }
});

test('manual locks and unrelated classes survive complete and partial MIP/DFS runs',async()=>{
 const {buildMipProblem,parseMipSchedule}=await import('../lib/timetable-mip.js');
 const highs=await (await import('highs')).default();
 const p=base(),cfg=timetableConfig(p),[a,b]=p.classes;
 cfg.lessons=[lesson('A',a.id,'math','t1',2),lesson('B',b.id,'math','t1',2)];
 const first=solveTimetable(p,{config:cfg});assert.ok(first.ok);
 p.weekly=first.slots.map(s=>s.allocationId==='B'?s:{...s,locked:s.blockIndex===0});
 cfg.replanScope={kind:'class',id:a.id};
 const model=buildMipProblem(p,cfg);assert.deepEqual(model.errors,[]);
 for(const slots of [solveTimetable(p,{config:cfg}).slots,parseMipSchedule(p,cfg,model,highs.solve(model.lp,{output_flag:false}))]){
   assert.equal(slots.length,4);
   for(const old of p.weekly.filter(x=>x.allocationId==='B'||x.locked))assert.deepEqual(slots.find(s=>s.id===old.id),old);
 }
});

test('manual moves and swaps preserve placements and diagnose a locked destination',async()=>{
  const {manualPlacement,weeklyDistribution}=await import('../lib/weekly-review.js');
  const base={classes:[{id:'c',grade:1}],groups:[],teachers:[{id:'a'},{id:'b'}],subjects:[{id:'math'},{id:'art'}],rooms:[]};
  const a={id:'u',scope:'class',scopeId:'c',teacherId:'a',subjectId:'math',weekday:1,period:1,room:''};
  const b={...a,id:'v',teacherId:'b',subjectId:'art',weekday:2,period:2};
  const plan={...base,weekly:[a,b]}, config={periods:{1:4,2:4,3:4,4:4,5:4},lessons:[],bell:[]};
  const next=manualPlacement(plan,config,a.id,2,2);
  assert.deepEqual(next,[{...a,weekday:2,period:2},{...b,weekday:1,period:1}]);
  assert.deepEqual(weeklyDistribution(plan,next,config).classes.get('c').days,[1,1,0,0,0]);
  assert.throws(()=>manualPlacement({...plan,weekly:[a,{...b,locked:true}]},config,a.id,2,2),/고정/);
});

test('synthetic 6, 12 and 20 class schools preserve demand totals in the production engines',async context=>{
  const {buildMipProblem,parseMipSchedule}=await import('../lib/timetable-mip.js');
  const highs=await (await import('highs')).default();
  for(const count of [6,12,20]){
    const classes=Array.from({length:count},(_,i)=>({id:'class'+i,label:'가상 학급 '+(i+1),grade:1+i%3}));
    const subjects=Array.from({length:4},(_,i)=>({id:'s'+i,label:'가상 교과 '+i}));
    const teachers=Array.from({length:count},(_,i)=>({id:'t'+i,label:'가상 교원 '+i}));
    const plan={classes,subjects,teachers,groups:[],rooms:[],weekly:[]};
    const config={...EMPTY_TIMETABLE_CONFIG(),lessons:classes.flatMap((c,i)=>subjects.map((s,j)=>({
      id:c.id+s.id,scope:'class',scopeId:c.id,subjectId:s.id,teacherId:teachers[(i+j)%count].id,room:'',hours:2,block:2})))};
    const start=performance.now();
    let slots;
    if(count===6){const solved=solveTimetable(plan,{config,limitMs:10000});assert.equal(solved.ok,true);slots=solved.slots;}
    else{
      const model=buildMipProblem(plan,config);
      assert.deepEqual(model.errors,[]);
      const solution=highs.solve(model.lp,{output_flag:false,time_limit:20,mip_rel_gap:.08});
      slots=parseMipSchedule(plan,config,model,solution);
    }
    assert.equal(slots.length,8*count);assert.deepEqual(checkScheduledSlots(plan,slots,config),[]);
    assert.ok(config.lessons.every(row=>slots.filter(s=>s.allocationId===row.id).length===2));
    context.diagnostic(count+'학급 / '+slots.length+'교시 / '+Math.round(performance.now()-start)+' ms');
  }
});

test('minimum-change objective keeps existing feasible periods in both solvers and subject distribution spreads lessons',async()=>{
  const {buildMipProblem,parseMipSchedule}=await import('../lib/timetable-mip.js');
  const highs=await (await import('highs')).default();
  const plan=base(),config=timetableConfig(plan);
  config.lessons=[lesson('x',plan.classes[0].id,plan.subjects[0].id,'t1',2)];
  const baseline=solveTimetable(plan,{config});
  plan.weekly=baseline.slots.map((slot,i)=>({...slot,weekday:2,period:3+i}));
  const solve=variant=>{
    const model=buildMipProblem(plan,config,variant);
    return [solveTimetable(plan,{config,variant}).slots,parseMipSchedule(plan,config,model,highs.solve(model.lp,{output_flag:false}))];
  };
  for(const slots of solve(3))for(const slot of slots){
    const before=plan.weekly.find(row=>row.id===slot.id);
    assert.equal(slot.weekday,before.weekday);assert.equal(slot.period,before.period);
  }
  for(const slots of solve(2))assert.equal(new Set(slots.map(row=>row.weekday)).size,2);
});
