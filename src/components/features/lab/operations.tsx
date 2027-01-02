"use client";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {MiniCalendar} from "@/components/ui/mini-calendar";
import {WeeklyGrid} from "./weekly-grid";
import {days,schoolDays,seed,type Semester} from "@/lib/lab/planner.js";
import {bellAt,bellKey,times,totals,validTime} from "@/lib/lab/operations";
import {currentPlan,shift,type Book} from "@/lib/lab/timetable";
import {toast} from "@/lib/toast-store";

type Props={book:Book&{semester?:Semester};save:(b:Book)=>void;first:string;last:string};
export function Special({book,save,first,last,week,today,pick,anchor}:Props&{week:string;anchor:string;today:string;pick:(d:string)=>void}){
 const s=currentPlan(book,week)?.bell??book.semester??seed();
 const dates=days.slice(0,s.nd).map((_,i)=>shift(week,i));
 const available=schoolDays(s).map(i=>dates[i]).filter(d=>d>=first&&d<=last);
 const [selected,set]=useState<string[]>(available.includes(anchor)?[anchor]:available.slice(0,1));
 const [month,show]=useState((selected[0]??anchor).slice(0,7));
 const [grade,target]=useState(-1);
 function apply(g:number,ds:string[],ps:number[],value:(a:number,p:number)=>string){
  const bells={...book.bells};
  for(const date of ds.filter(d=>available.includes(d)))for(const a of g<0?[0,1,2]:[g])for(const p of ps){
   const key=bellKey(date,a,p),v=value(a,p);
   if(!v)delete bells[key];
   else if(s.off[a][dates.indexOf(date)*20+p]==="–")continue;
   else if(!validTime(v))return toast.error("시작과 종료 시간을 확인하세요. 예) 08:50~09:35");
   else bells[key]=v;
  }
  save({...book,bells});
 }
 const periods=Array.from({length:s.periods},(_,i)=>i);
 return <div className="lab-week">
  <aside className="lab-options">
   <MiniCalendar compact month={month} onMonthChange={show} today={today} minDate={first} maxDate={last} selectedDate={selected[0]} inWeekDates={dates}
    onSelectDate={date=>{pick(date);set(available.includes(date)?[date]:[]);show(date.slice(0,7));}}/>
   <form className="lab-options" onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    const preset={...s,start:String(f.get("start")),duration:Number(f.get("duration")),rest:Number(f.get("rest")),lunch:Number(f.get("lunch")),noon:s.noon.map(()=>Number(f.get("noon")))};
    apply(grade,selected,periods,(a,p)=>times(preset,a,p));
   }}>
    <h2>일괄 설정</h2>
    <div className="flex flex-wrap gap-2">{available.map(d=><label key={d}><input type="checkbox" checked={selected.includes(d)} onChange={e=>set(e.target.checked?[...selected,d]:selected.filter(v=>v!==d))}/>{d.slice(5)}</label>)}</div>
    <label>적용 학년<select value={grade} onChange={e=>target(+e.target.value)}>{[-1,0,1,2].map(g=><option value={g} key={g}>{g<0?"전체 공통":g+1+"학년"}</option>)}</select></label>
    <label>시작 시간<input required type="time" name="start" defaultValue={s.start}/></label>
    {(["duration","rest","lunch","noon"] as const).map((k,i)=><label key={k}>{["수업(분)","쉬는 시간(분)","점심(분)","점심 직전 교시"][i]}<input type="number" required min={i?0:1} max={i===3?s.periods:180} name={k} defaultValue={k==="noon"?s.noon[0]:s[k]}/></label>)}
    <Button type="submit" disabled={!selected.length}>선택일 적용</Button>
    <Button type="button" disabled={!selected.length} variant="outline" onClick={()=>apply(grade,selected,periods,()=>"")}>선택일 기본 시정표 복원</Button>
   </form>
  </aside>
  <div className="lab-grades">{[-1,0,1,2].map(g=><section key={g}><h2>{g<0?"전체 공통":g+1+"학년"}</h2>
   <WeeklyGrid s={s} title={g<0?"전체 공통":g+1+"학년"} heading={i=>days[i]+" "+dates[i].slice(5)}>{(p,activeDays)=>activeDays.map(i=>{
     const d=dates[i];
     const grades=g<0?[0,1,2]:[g],active=grades.filter(a=>s.off[a][20*i+p]!=="–");
     const values=new Set(active.map(a=>bellAt(book,s,d,a,p)));
     const v=values.size===1?[...values][0]:"";
     return <td key={d} data-status={!active.length?"–":undefined} className={active.some(a=>book.bells?.[bellKey(d,a,p)])?"text-primary font-bold":""}>{!available.includes(d)?"–":!active.length?"수업없음":
      <input aria-label={d+" "+(g<0?"공통":g+1+"학년")+" "+(p+1)+"교시"} key={v} defaultValue={v} placeholder="학년별" onBlur={e=>{
       const el=e.target;if(el.value===v)return;
       apply(g,[d],[p],()=>el.value);if(!validTime(el.value))el.value=v;
      }}/>}</td>;
    })}</WeeklyGrid></section>)}</div>
 </div>;
}

const signed=(n?:number)=>n==null?"—":n>0?"+"+n:String(n);
const tone=(n?:number)=>!n?"text-muted-foreground":n>0?"text-primary":"text-destructive";
export function Hours({book,save,first,last}:Props){
 const [from,to]=book.range??[first,last];
 const {groups,subjects,cell}=useMemo(()=>totals(book,from,to),[book,from,to]);
 const [focus,select]=useState<[string,string]>();
 const detail=focus&&cell(...focus);
 return <div className="flex-1 overflow-auto p-4">
  <div className="flex gap-3 items-center flex-wrap mb-4">
   <strong>학기 예상 시수</strong>
   <input aria-label="집계 시작일" type="date" min={first} max={to} value={from} onChange={e=>{if(e.target.value&&e.target.validity.valid)save({...book,range:[e.target.value,to]});}}/> ~
   <input aria-label="집계 종료일" type="date" min={from} max={last} value={to} onChange={e=>{if(e.target.value&&e.target.validity.valid)save({...book,range:[from,e.target.value]});}}/>
   <span className="text-sm">기본 시간표 반복 기준 · 휴일 미반영 · 셀을 눌러 계획 시수 수정</span>
   <span className="text-destructive">− 부족</span><span className="text-primary">+ 초과</span> — 미설정
  </div>
  <table className="lab-hours"><thead><tr><th>과목</th>{groups.map(g=><th key={g}>{g}</th>)}</tr></thead>
   <tbody>{subjects.map(s=><tr key={s}><th>{s}</th>{groups.map(g=>{
    const n=cell(g,s).diff;
    return <td key={g}><button className={tone(n)} aria-label={g+" "+s+" "+signed(n)} onClick={()=>select([g,s])}>{signed(n)}</button></td>;
   })}</tr>)}</tbody>
   <tfoot><tr><th>합계 차이</th>{groups.map(g=>{
    const vals=subjects.map(s=>cell(g,s).diff).filter(n=>n!==undefined);
    const n=vals.length?vals.reduce((a,b)=>a+b,0):undefined;
    return <th className={tone(n)} key={g}>{signed(n)}</th>;
   })}</tr></tfoot>
  </table>
  <Drawer title={focus?.join(" · ")??"시수 상세"} open={!!focus} onOpenChange={v=>{if(!v)select(undefined);}} className="lab-drawer" trackFormChanges={false}>
   {detail&&<form className="lab-options" onSubmit={e=>{
    e.preventDefault();const v=new FormData(e.currentTarget).get("target"),targets={...book.targets};
    if(v==="")delete targets[detail.key];else targets[detail.key]=Number(v);
    save({...book,targets});select(undefined);
   }}>
    <p>기본 {detail.base} · 운영 예상 {detail.actual} · 차이 {signed(detail.diff)}</p>
    <label>계획 시수<input name="target" type="number" min="0" placeholder={String(detail.base||"미설정")} defaultValue={book.targets?.[detail.key]}/></label>
    <Button type="submit">저장</Button>
    <h3>주간 변경 내역</h3>{detail.changes.length?detail.changes.map(v=><p key={v}>{v}</p>):"변경 없음"}
   </form>}
  </Drawer>
 </div>;
}
