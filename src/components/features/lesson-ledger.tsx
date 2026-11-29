"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { createLessonResolver, publishedTimetable, seoulClock, clockMinutes } from "@/lib/school-operations";
import { operationVersionAt } from "@/lib/timetable-operations";
import { publicationAt, publishedSchoolContext } from "@/lib/school-publications";
import { annualSchema, academicDays, isTeachingDay } from "@/lib/academic";
import { addDays } from "@/lib/domain";
import type { Context } from "@/lib/models";
type Group={label:string;elapsed:number;future:number;changed:number;minutes:number};
export function LessonLedger({context:c,today,standalone=false}:{context:Context;today:string;standalone?:boolean}){
 const year=c.year?.year??Number(today.slice(0,4)),min=year+"-03-01",max=addDays((year+1)+"-03-01",-1);
 const day=today>=min&&today<=max?today:min;
 const [from,setFrom]=useState(min),[to,setTo]=useState(max),[classId,setClassId]=useState(""),[subjectId,setSubjectId]=useState(""),[teacherId,setTeacherId]=useState(""),[group,setGroup]=useState<"class"|"subject"|"teacher">("subject");
 const valid=from>=min&&to<=max&&from<=to;
 const clock=seoulClock(new Date());
 const data=useMemo(()=>{
   const doc=publishedTimetable(c),versions=c.operations?.effectiveTimetables??[];
   if(!doc||!valid)return {rows:[],missing:0,blocked:0,hasPublication:!!doc};
   const resolve=createLessonResolver(c,doc);
   let missing=0,blocked=0;
   const days=Array.from({length:367},(_,i)=>addDays(from,i)).filter(d=>d<=to);
   const officialDays=new Map<string,Map<string,boolean>>();
   const rows=days.flatMap(date=>{
     const cal=c.schoolPublications?publicationAt(c.schoolPublications,"calendar",date):undefined;
     if(c.schoolPublications&&!cal){missing++;return [];}
     const key=cal?.id??"base";
     if(!officialDays.has(key)){
       const context=cal?publishedSchoolContext(c,date):c;
       const parsed=annualSchema.safeParse(context.annual?.document);
       officialDays.set(key,new Map(parsed.success?academicDays(year,parsed.data,context.semesters).map(d=>[d.date,isTeachingDay(d)]):[]));
     }
     if(!officialDays.get(key)?.has(date)){missing++;return [];}
     if(versions.length&&!operationVersionAt(versions,date)){if(officialDays.get(key)?.get(date))missing++;return [];}
     const lessons=resolve(date);
     blocked+=lessons.filter(l=>l.blockedBy.length&&!l.blockedBy.includes("수업 취소·교환 또는 보결 변경")&&officialDays.get(key)?.get(date)).length;
     return lessons.filter(l=>!l.blockedBy.length);
   });
   return {rows,missing,blocked,hasPublication:true};
 },[c,from,to,valid,year]);
 const className=(id:string)=>{const x=c.classes.find(x=>x.id===id);return x?x.grade+"학년 "+x.class_number+"반":id;};
 const teacherName=(id:string)=>c.operations?.directory.find(t=>t.id===id)?.display_name??c.members.find(x=>x.user_id===id)?.display_name??"이전 교원";
 const totals:Group={label:"합계",elapsed:0,future:0,changed:0,minutes:0};
 const groups=new Map<string,Group>();
 for(const row of data.rows){
   if(classId&&!row.classIds.includes(classId)||subjectId&&row.subjectId!==subjectId||teacherId&&row.teacherId!==teacherId)continue;
   const classes=classId?[classId]:row.classIds;
   const keys=group==="teacher"?[row.teacherId]:group==="subject"?classes.map(()=>row.subjectId):classes;
   const ended=row.date<clock.date||row.date===clock.date&&(clockMinutes(row.end)??1440)<=clock.minutes;
   for(const key of keys){
     const g=groups.get(key)??{label:group==="class"?className(key):group==="subject"?row.subject:teacherName(key),elapsed:0,future:0,changed:0,minutes:0};
     for(const target of [g,totals]){if(ended){target.elapsed++;target.minutes+=Math.max(0,(clockMinutes(row.end)??0)-(clockMinutes(row.start)??0));}else target.future++;if(row.changed)target.changed++;}
     groups.set(key,g);
   }
 }
 const content=<div className="tt-ledger-workbench tt-auto-hours">
   <div className="tt-ledger-toolbar">
     <div className="tt-auto-hours-presets">{[["학년도 전체",min,max],["누적",min,day],["최근 7일",addDays(day,-6)<min?min:addDays(day,-6),day]].map(([label,a,b])=><Button key={label} size="sm" variant="outline" aria-pressed={from===a&&to===b} onClick={()=>{setFrom(a);setTo(b);}}>{label}</Button>)}</div>
     <Disclosure compact label="조회 기간 직접 지정"><div className="tt-auto-hours-dates"><label>시작일<input type="date" min={min} max={max} value={from} onChange={e=>setFrom(e.target.value)}/></label><label>종료일<input type="date" min={min} max={max} value={to} onChange={e=>setTo(e.target.value)}/></label></div></Disclosure>
     <Disclosure compact label="상세 조회 조건"><div className="tt-ledger-filters"><select aria-label="학급" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">전체 학급</option>{c.classes.map(x=><option key={x.id} value={x.id}>{className(x.id)}</option>)}</select><select aria-label="교과" value={subjectId} onChange={e=>setSubjectId(e.target.value)}><option value="">전체 교과</option>{c.subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="교원" value={teacherId} onChange={e=>setTeacherId(e.target.value)}><option value="">전체 교원</option>{c.operations?.directory.map(x=><option key={x.id} value={x.id}>{x.display_name}</option>)}</select></div></Disclosure>
   </div>
   {!valid?<p role="alert">조회 기간을 확인하세요.</p>:!data.hasPublication?<p>확정 시간표가 없어 운영 시수를 산출할 수 없습니다.</p>:<>
   {(data.missing>0||data.blocked>0)&&<p className="tt-ledger-warning" role="alert">부분 집계 · 확정 자료 확인 필요 {data.missing}일 · 충돌 또는 미운영 수업 {data.blocked}건 제외</p>}
   <div className="tt-ledger-stats">{[["누적 운영",totals.elapsed],["향후 예정",totals.future],["예상 합계",totals.elapsed+totals.future]].map(([label,n])=><div key={label}><span>{label}</span><strong>{n}차시</strong></div>)}</div>
   <section className="tt-ledger-section"><div className="tt-ledger-heading"><h3>운영 시수</h3><div className="tt-compose-tabs" role="group" aria-label="집계 기준">{([["class","학급별"],["subject","교과별"],["teacher","교사별"]] as const).map(([id,label])=><button type="button" key={id} aria-pressed={group===id} onClick={()=>setGroup(id)}>{label}</button>)}</div></div>
   <div className="tt-table-scroll"><table className="tt-table tt-ledger-summary"><thead><tr>{["대상","누적","향후","예상 합계","변경"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label,"ko",{numeric:true})).map(g=><tr key={g.label}><th>{g.label}</th><td>{g.elapsed}</td><td>{g.future}</td><td>{g.elapsed+g.future}</td><td>{g.changed}</td></tr>)}</tbody></table></div>
   {!groups.size&&<p className="tt-caption">집계할 수업이 없습니다.</p>}
   <p className="tt-caption">확정 시간표와 날짜별 변경·시정표로 자동 산출합니다. 종료 시각을 지난 유효 수업을 누적 운영으로 계산하며, 실제 실시 또는 법정 인정 시수 증빙은 아닙니다. 학급·교과별은 참여 학급별, 교사별은 수업 건별로 합산합니다. 이전 실시 확인 기록은 삭제하지 않습니다.</p></section></>}
 </div>;
 return standalone?<section className="tt-ledger-standalone no-print">{content}</section>:content;
}
