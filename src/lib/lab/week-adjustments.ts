import {adjustments,exclusion,ledger,off,weekSlots,type Action} from "./daily";
import {conflicts,currentPlan,differences,shift,type Book,type Lesson,type Plan} from "./timetable";

export type Proposal=Action&{weeks?:Record<string,Lesson[]>};
export const relatedWeeks=(book:Book,date:string)=>book.linkedWeeks?.[date]??[date];
const qualified=(date:string,id:string)=>/^\d{4}-\d\d-\d\d\//.test(id)?id:date+"/"+id;
function offsetLesson(l:Lesson,date:string,offset:number){
 return {...l,id:qualified(date,l.id),slot:l.slot+offset};
}
// Search in a temporary timeline. Keep per-week IDs and constraints in the saved plan.
export function automatic(book:Book,date:string,first:string,last:string,ids:string[],cells:string[]):Proposal[]{
 const base=currentPlan(book,date);
 if(!base||!ids.length)return [];
 const n=base.roster.periods??7,stride=n*7;
 const dates:string[]=[],plans:Plan[]=[],items:Lesson[]=[],slots:number[]=[],excluded=[...cells];
 let best:Proposal[]=[],resolved=0;
 for(let w=0;w<3;w++){
  const d=shift(date,w*7),p=currentPlan(book,d);
  if(d>last||!p||(p.roster.periods??7)!==n)break;
  dates.push(d);plans.push(p);
  const active=weekSlots(p,d,first,last);
  slots.push(...active.map(k=>k+w*stride));
  items.push(...p.items.map(l=>offsetLesson(l,d,w*stride)));
  excluded.push(...(book.excluded?.[d]??[]).map(key=>{
   const [t,k]=JSON.parse(key);return exclusion(t,k+w*stride);
  }));
  if(!active.length)continue;
  const engine=adjustments({...base,items},slots,excluded,ids.map(id=>qualified(date,id)),l=>{
   const target=plans[Math.floor(l.slot/stride)],k=l.slot%stride;
   return !!target&&!off(target,l.group,k)&&condition(target,l.teacher,k)!==1&&
    (["teacher","group","room","club"] as const).every(axis=>!l[axis]||target.roster[axis].includes(l[axis]));
  },l=>condition(plans[Math.floor(l.slot/stride)],l.teacher,l.slot%stride)===2);
  const choices:Proposal[]=[];
  for(const a of engine.alternatives("preserve","자동")){
   const weeks:Record<string,Lesson[]>={};
   let valid=true;
   dates.forEach((key,i)=>{
    const local=a.next.filter(l=>Math.floor(l.slot/stride)===i).map(l=>({...l,slot:l.slot%stride,id:l.id.startsWith(key+"/")?l.id.slice(11):l.id}));
    if(i===0||differences(plans[i].items,local).length){
     if(conflicts(local,plans[i].roster.capacity).size)valid=false;
     weeks[key]=local;
    }
   });
   if(valid)choices.push({...a,next:weeks[date],weeks,unresolved:a.unresolved?.map(l=>base.items.find(v=>qualified(date,v.id)===l.id)!)});
  }
  const solved=choices.length?ids.length-(choices[0].unresolved?.length??0):0;
  if(solved>resolved){best=choices;resolved=solved;}
  if(resolved===ids.length)break;
 }
 return best;
}
export function condition(plan:Plan,t:string,k:number){
 const n=plan.roster.periods??7;
 return plan.ban?.[t]?.[Math.floor(k/n)*20+k%n]??0;
}
export function saveWeeks(book:Book,date:string,updates:Record<string,Lesson[]>,blocked:string[]):Book{
 const weeks={...book.weeks},linkedWeeks={...book.linkedWeeks},confirmed={...book.confirmed};
 const dates=[...new Set(Object.keys(updates).flatMap(d=>relatedWeeks(book,d)))].sort();
 for(const d of dates){
  const original=weeks[d]?.original??book.published;
  if(!original)throw Error("기본 시간표가 없습니다.");
  if(updates[d])weeks[d]={original,items:updates[d]};
  if(dates.length>1)linkedWeeks[d]=dates;
  confirmed[d]=false;
 }
 return {...book,weeks,linkedWeeks,confirmed,excluded:{...book.excluded,[date]:blocked}};
}
export function canConfirm(book:Book,date:string){
 return relatedWeeks(book,date).every(d=>{
  const p=currentPlan(book,d);
  return p&&!conflicts(p.items,p.roster.capacity).size&&!p.items.some(l=>book.excluded?.[d]?.includes(exclusion(l.teacher,l.slot)));
 });
}
export function confirmWeeks(book:Book,date:string):Book{
 if(!canConfirm(book,date))return book;
 const weeks={...book.weeks},confirmed={...book.confirmed},batches=[...book.batches??[]],at=new Date().toISOString();
 for(const d of relatedWeeks(book,date)){
  const p=currentPlan(book,d)!;
  weeks[d]??={original:p,items:p.items};
  const original=weeks[d].original;
  const prior=book.batches?.filter(b=>b.date===d).at(-1);
  batches.push({date:d,at,original:prior?{...original,items:prior.items}:original,items:p.items,excluded:book.excluded?.[d]});
  confirmed[d]=true;
 }
 return {...book,weeks,confirmed,batches};
}
export function weekLedger(book:Book,date:string,preview?:Proposal){
 const dates=[...new Set([date,...Object.keys(preview?.weeks??{})].flatMap(d=>relatedWeeks(book,d)))].sort();
 const n=currentPlan(book,date)?.roster.periods??7;
 const before:Lesson[]=[],after:Lesson[]=[];
 for(const d of dates){
  const p=currentPlan(book,d)!;
  const offset=(Date.parse(d)-Date.parse(date))/86400000*n;
  const pack=(l:Lesson)=>offsetLesson(l,d,offset);
  before.push(...(book.weeks[d]?.original??p).items.map(pack));
  after.push(...(preview?.weeks?.[d]??(d===date?preview?.next:undefined)??p.items).map(pack));
 }
 return ledger(before,after).map(c=>({...c,id:c.id.startsWith(date+"/")?c.id.slice(11):c.id}));
}
