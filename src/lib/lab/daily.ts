import {conflicts,differences,shift,type Lesson,type Plan} from "./timetable";
import {less,rankDaily,rotationCandidates,type DailyGoal} from "../daily-search";
import {schoolDays} from "./planner.js";

export type Action={kind:string;next:Lesson[];target?:Lesson;unresolved?:Lesson[];limited?:boolean};
export const exclusion=(teacher:string,slot:number)=>JSON.stringify([teacher,slot]);
export function weekSlots(plan:Plan,week:string,first:string,last:string){
 const n=plan.roster.periods??7;
 return schoolDays(plan.bell??{nd:plan.roster.dayCount??5}).filter(d=>shift(week,d)>=first&&shift(week,d)<=last)
  .flatMap(d=>Array.from({length:n},(_,p)=>d*n+p));
}
export function off(plan:Plan,group:string,slot:number){
 const n=plan.roster.periods??7;
 return plan.bell?.off[Number(group.split("-")[0])-1]?.[Math.floor(slot/n)*20+slot%n];
}
export function adjustments(plan:Plan,slots:number[],excluded:string[],sourceIds:string[],operates?:(l:Lesson)=>boolean,avoided?:(l:Lesson)=>boolean){
 const {items,roster}=plan,n=roster.periods??7;
 const sources=items.filter(l=>sourceIds.includes(l.id));
 const forbidden=new Set([...excluded,...sources.map(l=>exclusion(l.teacher,l.slot))]);
 const dayKey=(k:number)=>Math.floor(k/n)*20+k%n;
 const allowed=(l:Lesson)=>slots.includes(l.slot)&&(operates?operates(l):!off(plan,l.group,l.slot)&&plan.ban?.[l.teacher]?.[dayKey(l.slot)]!==1)&&!forbidden.has(exclusion(l.teacher,l.slot));
 const editable=(l:Lesson)=>!l.fixed&&!l.link&&slots.includes(l.slot);
 const eligible=(l:Lesson)=>editable(l)&&!sourceIds.includes(l.id);
 function check(next:Lesson[]){
  if(conflicts(next,roster.capacity).size)throw Error("교사·학급·특별실 또는 활동반이 중복됩니다.");
 }
 function apply(base:Lesson[],changed:Lesson[],kind:string,target?:Lesson):Action{
  const ids=new Set(changed.map(l=>l.id));
  if(!changed.every(allowed))throw Error("수업없음 또는 배정 제외 교시입니다.");
  const next=[...base.filter(l=>!ids.has(l.id)),...changed];
  check(next);
  return {kind,next,target};
 }
 function rotate(base:Lesson[],a:Lesson[],kind:string){
  return apply(base,a.map((l,i)=>({...l,slot:a[(i+1)%a.length].slot})),kind,a[1]);
 }
 function direct(source:Lesson,cover:boolean,base=items){
  const actions:Action[]=[];
  if(!editable(source))return actions;
  function add(make:()=>Action){try{actions.push(make());}catch{/* occupied or excluded */}}
  if(cover){
   for(const teacher of roster.teacher)if(teacher!==source.teacher){
    const target={...source,teacher};add(()=>apply(base,[target],"보결",target));
   }
  }else{
   for(const l of base)if(l.group===source.group&&eligible(l)&&l.teacher!==source.teacher)
    add(()=>rotate(base,[source,l],"교환"));
   for(const slot of slots)if(!base.some(l=>l.group===source.group&&l.slot===slot)){
    const target={...source,slot};add(()=>apply(base,[target],"이동",target));
   }
  }
  return actions;
 }
 function alternatives(goal:DailyGoal,mode:"교환"|"연쇄 조정"|"보결"|"자동"="연쇄 조정"){
  if(!sources.length)return [];
  const day=(l:Lesson)=>Math.floor(l.slot/n);
  const signature=(l:Lesson)=>JSON.stringify([l.teacher,l.group,l.subject,l.room,l.club,!!l.extra]);
  const peak=(keys:string[])=>{
   const counts=new Map<string,number>();
   for(const key of keys)counts.set(key,(counts.get(key)??0)+1);
   return Math.max(0,...counts.values());
  };
  type Step={kind:string;changed:Lesson[]};
  const results=new Map<string,{action:Action;score:number[]}>();
  let best=0,limited=sources.length>20;
  const records=sources.filter(editable).slice(0,20).map(source=>({source,steps:[] as Step[]}));
  // Screen single moves locally. Recheck all affected periods after combining them.
  function valid(base:Lesson[],changed:Lesson[]){
   const destination=new Set(changed.map(l=>l.slot));
   const ids=new Set(changed.map(l=>l.id));
   return !conflicts([...base.filter(l=>destination.has(l.slot)&&!ids.has(l.id)),...changed],roster.capacity).size;
  }
  const pool=items.filter(eligible);
  for(const {source,steps} of records){
   if(mode!=="보결"){
    for(const other of pool)if(other.group===source.group&&source.teacher!==other.teacher){
     const changed=[{...source,slot:other.slot},{...other,slot:source.slot}];
     if(changed.every(allowed)&&valid(items,changed))steps.push({kind:"교환",changed});
    }
    for(const slot of slots){
     const moved={...source,slot};
     if(allowed(moved)&&!items.some(l=>l.slot===slot&&l.group===source.group)&&valid(items,[moved]))
      steps.push({kind:"이동",changed:[moved]});
    }
   }
  }
  // The same teacher, subject and resources may have several interchangeable IDs.
  // Compare the net change to the occupancy of each slot, including multiplicity.
  function placementKey(delta:ReturnType<typeof differences>){
   const counts=new Map<string,number>();
   function add(l:Lesson,amount:number){
    const key=l.slot+":"+signature(l);
    counts.set(key,(counts.get(key)??0)+amount);
   }
   for(const d of delta){add(d.a!,-1);add(d.b!,1);}
   return JSON.stringify([...counts].filter(([,v])=>v).sort(([a],[b])=>a<b?-1:a>b?1:0));
  }
  function remember(base:Lesson[],steps:Step[]){
   if(!steps.length||steps.length<best)return;
   if(steps.length>best){best=steps.length;results.clear();}
   const delta=differences(items,base);
   const key=placementKey(delta);
   if(results.has(key))return;
   const changed=delta.map(d=>d.b!);
   const covers=delta.filter(d=>d.a!.teacher!==d.b!.teacher);
   const score=rankDaily(goal,{dates:[...new Set(changed.map(l=>String(day(l))))],changes:changed.length,
    teachers:new Set(delta.flatMap(d=>[d.a!.teacher,d.b!.teacher])).size,classes:new Set(changed.map(l=>l.group)).size,
    crossDate:delta.filter(d=>day(d.a!)!==day(d.b!)).length,peakCover:peak(covers.map(d=>d.b!.teacher)),
    peakDay:peak(base.map(l=>exclusion(l.teacher,day(l)))),plannedSubjectDifference:0},covers.length,best,"0","6");
   if(operates){
    score.push(changed.filter(l=>avoided?.(l)).length,delta.reduce((sum,d)=>sum+Math.abs(day(d.a!)-day(d.b!)),0),peak(base.map(l=>exclusion(l.teacher,day(l)))));
   }
   const unresolved=sources.filter(l=>!steps.some(s=>s.changed[0].id===l.id));
   const kind=[...new Set(steps.map(s=>s.kind))].map(k=>k+" "+steps.filter(s=>s.kind===k).length+"건").join(" · ");
   results.set(key,{score,action:{next:base,kind,unresolved}});
  }
  function search(){
   if(operates)for(const {steps,source} of records){
    const cost=(s:Step)=>s.changed.length*1000+s.changed.filter(l=>avoided?.(l)).length*100+Math.abs(day(s.changed[0])-day(source));
    steps.sort((a,b)=>cost(a)-cost(b));
   }
   // Escalate only if the next stage can resolve more of the requested lessons.
   const previousBest=best;
   let budget=220;
   const order=[...records].sort((a,b)=>a.steps.length-b.steps.length);
   function visit(i:number,base:Lesson[],touched:Set<string>,steps:Step[]){
    if(--budget<0){limited=true;return;}
    if(steps.length+order.length-i<best)return;
    if(i===order.length){if(steps.length>previousBest)remember(base,steps);return;}
    for(const step of order[i].steps){
     if(budget<=0){limited=true;return;}
     if(step.changed.some(l=>touched.has(l.id))||!valid(base,step.changed))continue;
     const ids=step.changed.map(l=>l.id);
     visit(i+1,[...base.filter(l=>!ids.includes(l.id)),...step.changed],new Set([...touched,...ids]),[...steps,step]);
    }
    if(steps.length+order.length-i>best)visit(i+1,base,touched,steps);
   }
   visit(0,items,new Set(),[]);
  }
  if(mode!=="보결")search();
  if((mode==="연쇄 조정"||mode==="자동")&&best<records.length){
   for(const {source,steps} of records){
    const cycle=rotationCandidates(source,pool.filter(l=>l.group===source.group),l=>l.teacher,
     (a,b)=>signature(a)!==signature(b)&&allowed({...a,slot:b.slot}),(b,c)=>{
      const changed=[{...source,slot:b.slot},{...b,slot:c.slot},{...c,slot:source.slot}];
      if(!valid(items,changed))throw Error("중복");
      steps.push({kind:"연쇄 조정",changed});
     });
    limited ||= cycle.limited;
   }
   search();
  }
  if(mode==="보결"||mode==="자동"&&best<records.length){
   for(const {source,steps} of records)for(const teacher of roster.teacher){
    const cover={...source,teacher};
    if(allowed(cover)&&valid(items,[cover]))steps.push({kind:"보결",changed:[cover]});
   }
   search();
  }
  return [...results.values()].sort((a,b)=>less(a.score,b.score)?-1:less(b.score,a.score)?1:0)
   .slice(0,12).filter(r=>!conflicts(r.action.next,roster.capacity).size).map(r=>({...r.action,limited}));
 }
 return {direct,alternatives,editable,apply,check};
}

// Keep a common number for movements touching the same class and period.
export function ledger(original:Lesson[],items:Lesson[]){
 const changes=differences(original,items);
 const buckets=new Map<string,Set<string>>();
 for(const {id,a,b} of changes){
  const keys=[a,b].flatMap(l=>l?[exclusion(l.group,l.slot)]:[]);
  const merged=new Set([id,...keys.flatMap(k=>[...buckets.get(k)??[]])]);
  const old=keys.map(k=>buckets.get(k));
  for(const [k,v] of buckets)if(old.includes(v))buckets.set(k,merged);
  for(const k of keys)buckets.set(k,merged);
 }
 const numbers=new Map<string,number>();
 let serial=0;
 for(const set of new Set(buckets.values())){
  serial++;for(const id of set)numbers.set(id,serial);
 }
 return changes.map(c=>{
  const number=numbers.get(c.id)!;
  const size=changes.filter(v=>numbers.get(v.id)===number).length;
  const kind=c.type==="대강"?"보결":c.type==="이동"&&size>1?size>2?"연쇄 조정":"교환":c.type;
  return {...c,number,kind};
 });
}
