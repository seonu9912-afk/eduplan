import test from 'node:test';
import assert from 'node:assert/strict';
import {newExampleWorkspace} from '../lib/example-workspace.js';
const setup=()=>{const s=newExampleWorkspace(),p=s.academics['2027'];return {s,p,lessons:p.timetableConfig.lessons};};

test('split plans count whole classes only for common coverage and subjects',async()=>{
  const {lessonHours,resourceConflicts}=await import('../lib/lesson-domain.js');
  const ids=['football','badminton','tennis'];
  const plan={groups:ids.map(id=>({id,classIds:['a','b']})),groupSplits:Object.fromEntries(ids.map(id=>[id,{bundleId:'sports',exclusive:true,coverage:'full'}]))};
  const slots=ids.map((scopeId,i)=>({id:scopeId,scope:'group',scopeId,period:1,weekday:3,subjectId:'sports',teacherId:'t'+i,room:'gym'}));
  slots[0].additionalTeachers=[{teacherId:'coach',role:'support',occupies:true,credit:0.5,absence:'continue'}];
  const counts=lessonHours(plan,slots);
  assert.equal(counts.operations,3);
  assert.equal(counts.teacherOccupancy.size,4);
  assert.equal(counts.teacherCredit.get('coach'),0.5);
  assert.deepEqual([...counts.classHours],[['a',1],['b',1]]);
  assert.equal(counts.classSubjects.get('a').get('sports'),1);
  assert.deepEqual([...counts.groupHours.values()],[1,1,1]);
  assert.equal(resourceConflicts(plan,{roomCapacities:{gym:3}},slots).size,0);
  assert.equal(resourceConflicts(plan,{roomCapacities:{gym:2}},slots).size,3);
  assert.equal(lessonHours(plan,slots.slice(1)).classHours.get('a')??0,0);
  assert.equal(lessonHours(plan,[{...slots[0],subjectId:'other'},...slots.slice(1)]).classSubjects.get('a').size,0);
  const joined=lessonHours({groups:plan.groups},[slots[0]]);
  assert.deepEqual([...joined.classHours],[['a',1],['b',1]]);
  assert.equal(joined.teacherOccupancy.get('t0'),1);
});

test('transfers and exchanges allocation owners without losing detailed conditions',async()=>{
  const {transferAllocations}=await import('../lib/allocation-rules.js');
  const a={id:'a',subjectId:'math',scopeId:'class1',teacherId:'t1',hours:5,block:2,room:'lab',syncKey:'sync'};
  const b={...a,id:'b',scopeId:'class2',teacherId:'t2',hours:2};
  assert.deepEqual(transferAllocations([a,b],'a','t2','b'),[{...a,teacherId:'t2'},{...b,teacherId:'t1'}]);
  assert.throws(()=>transferAllocations([{...a,additionalTeachers:[{teacherId:'t2'}]}],'a','t2'),/참여/);
  assert.equal(a.teacherId,'t1');
});

test('unplaced hours respect explicit origins and only resolve unambiguous old placements',async()=>{
  const {unplacedAllocations}=await import('../lib/timetable-replanning.js');
  const {lessons}=setup();
  const a={...lessons[0],id:'a',hours:3},b={...a,id:'b'};
  const legacy={...a,id:'old-slot'};
  assert.deepEqual(unplacedAllocations([a],[legacy]).map(x=>x.remaining),[2]);
  assert.deepEqual(unplacedAllocations([a,b],[{...legacy,allocationId:'b'},legacy]).map(x=>x.remaining),[3,2]);
});
