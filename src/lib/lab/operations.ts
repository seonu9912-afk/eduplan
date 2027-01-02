import {lessonHours} from "../../../legacy/workspace/lib/lesson-domain.js";
import {currentPlan,monday,shift,type Bell,type Book,type Plan} from "./timetable";

export function termRange(year:number,term:string):[string,string]{
 return term==="1"?[year+"-03-01",year+"-07-31"]:[year+"-08-01",shift((year+1)+"-03-01",-1)];
}
export function times(s:Bell,g:number,p:number){
 const [h,min]=s.start.split(":").map(Number);
 const v=h*60+min+p*(s.duration+s.rest)+(s.noon[g]&&p>=s.noon[g]?s.lunch-s.rest:0);
 const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 return clock(v)+"~"+clock(v+s.duration);
}
export function validTime(v:string){
 return /^([01]\d|2[0-3]):[0-5]\d~([01]\d|2[0-3]):[0-5]\d$/.test(v)&&v.slice(0,5)<v.slice(-5);
}
export const bellKey=(date:string,g:number,p:number)=>[date,g,p].join("/");
export function bellAt(book:Book,s:Bell,date:string,g:number,p:number){
 return book.bells?.[bellKey(date,g,p)]??s.times[g+"-"+p]??times(s,g,p);
}
export const hourKey=(group:string,subject:string)=>JSON.stringify([group,subject]);
export function totals(book:Book,from:string,to:string){
 const subjects=new Set<string>(),groups=new Set(book.published?.roster.group);
 const rows=new Map<string,{base:number;actual:number;changes:string[]}>();
 function row(key:string){
  if(!rows.has(key))rows.set(key,{base:0,actual:0,changes:[]});
  return rows.get(key)!;
 }
 for(const key of Object.keys(book.targets??{})){
  const [group,subject]=JSON.parse(key);groups.add(group);subjects.add(subject);
 }
 function lessons(plan:Plan|undefined,week:string){
  const set=new Map<string,{date:string;p:number;key:string;scopeId:string;subjectId:string}>();
  if(plan)for(const l of plan.items){
   const n=plan.roster.periods??7,date=shift(week,Math.floor(l.slot/n)),p=l.slot%n+1;
   if(date<from||date>to||(l.extra??(!!l.link&&l.subject.endsWith(" (N+1)"))))continue;
   groups.add(l.group);subjects.add(l.subject);
   const key=hourKey(l.group,l.subject);
   set.set(JSON.stringify([date,p,key]),{date,p,key,scopeId:l.group,subjectId:l.subject});
  }
  return set;
 }
 for(let week=monday(from);week<=to;week=shift(week,7)){
  const a=lessons(book.weeks[week]?.original??book.published,week),b=lessons(currentPlan(book,week),week);
  // Use the same class/subject accounting as 수업 운영 after collapsing co-teaching rows.
  for(const [field,set] of [["base",a],["actual",b]] as const){
   const {classSubjects}=lessonHours({groups:[]},Array.from(set.values(),l=>({...l,scope:"class" as const,period:l.p})));
   for(const [g,counts] of classSubjects)for(const [subject,hours] of counts)row(hourKey(g,subject))[field]+=hours;
  }
  for(const [id,l] of a){
   if(!b.has(id))row(l.key).changes.push(l.date+" "+l.p+"교시 −1");
  }
  for(const [id,l] of b){

   if(!a.has(id))row(l.key).changes.push(l.date+" "+l.p+"교시 +1");
  }
 }
 return {subjects:[...subjects],groups:[...groups],cell:(g:string,s:string)=>{
  const key=hourKey(g,s),r=row(key),target=book.targets?.[key]??(r.base||undefined);
  return {...r,key,target,diff:target===undefined?undefined:r.actual-target};
 }};
}
