import {conflicts,differences,shift,type Lesson,type Plan} from "./timetable";
import {less,rankDaily,rotationCandidates,type DailyGoal} from "../daily-search";
import {schoolDays} from "./planner.js";

export type Action={kind:string;next:Lesson[];target?:Lesson};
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
export function adjustments(plan:Plan,slots:number[],excluded:string[],sourceIds:string[]){
 const {items,roster}=plan,n=roster.periods??7;
 const sources=items.filter(l=>sourceIds.includes(l.id));
 const forbidden=new Set([...excluded,...sources.map(l=>exclusion(l.teacher,l.slot))]);
 const allowed=(l:Lesson)=>slots.includes(l.slot)&&!off(plan,l.group,l.slot)&&!forbidden.has(exclusion(l.teacher,l.slot));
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
 function alternatives(goal:DailyGoal){
  if(!sources.length||sources.some(l=>!editable(l)))return [];
  const results:{action:Action;score:number[]}[]=[];
  const seen=new Set<string>();
  const day=(l:Lesson)=>Math.floor(l.slot/n);
  let budget=110;
  function visit(i:number,base:Lesson[],touched:Set<string>,kinds:string[]){
   if(i===sources.length){
    const delta=differences(items,base);
    const key=JSON.stringify(delta.map(({b})=>[b?.id,b?.slot,b?.teacher]));
    if(seen.has(key))return;
    seen.add(key);
    const changed=delta.map(d=>d.b!);
    const covers=delta.filter(d=>d.a?.teacher!==d.b?.teacher);
    const peak=(keys:string[])=>Math.max(0,...keys.map(k=>keys.filter(v=>k===v).length));
    const score=rankDaily(goal,{dates:[...new Set(changed.map(l=>String(day(l))))],changes:changed.length,
     teachers:new Set(delta.flatMap(d=>[d.a!.teacher,d.b!.teacher])).size,classes:new Set(changed.map(l=>l.group)).size,
     crossDate:delta.filter(d=>day(d.a!)!==day(d.b!)).length,peakCover:peak(covers.map(d=>d.b!.teacher)),
     peakDay:peak(base.map(l=>exclusion(l.teacher,day(l)))),plannedSubjectDifference:0},covers.length,i,"0","6");
    results.push({action:{next:base,kind:kinds.join(" · ")},score});return;
   }
   const source=sources[i];
   const pool=base.filter(l=>eligible(l)&&l.group===source.group&&!touched.has(l.id));
   const options:Action[]=[];
   rotationCandidates(source,pool,l=>l.teacher,(a,b)=>allowed({...a,slot:b.slot}),(b,c)=>{
    options.push(rotate(base,[source,b,c],"연쇄 교환"));
   });
   if(sources.length>1||!options.length){
    options.push(...direct(source,false,base).filter(a=>!touched.has(a.target!.id)).slice(0,6),...direct(source,true,base).slice(0,6));
   }
   for(const a of options){
    if(--budget<0)return;
    visit(i+1,a.next,new Set([...touched,...differences(base,a.next).map(d=>d.id)]),[...kinds,a.kind]);
   }
  }
  visit(0,items,new Set(),[]);
  return results.sort((a,b)=>less(a.score,b.score)?-1:less(b.score,a.score)?1:0).slice(0,12).map(r=>r.action);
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
  const kind=c.type==="대강"?"보결":c.type==="이동"&&size>1?size>2?"연쇄 교환":"교환":c.type;
  return {...c,number,kind};
 });
}
