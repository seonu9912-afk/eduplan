"use client";
import {bellOptions,clock,intervals,minutes,type Option} from "@/lib/lab/bell-options";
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
 const [auto,change]=useState(false);
 const [options,preview]=useState<Option[]>();
 const basic=(g:number,p:number)=>s.times[g+"-"+p]??times(s,g,p);
 const periods=Array.from({length:s.periods},(_,i)=>i);
 const operating=(d:string,g:number)=>periods.filter(p=>s.off[g][20*dates.indexOf(d)+p]!=="–");
 const targets=selected.flatMap(d=>(grade<0?[0,1,2]:[grade]).map(g=>({d,g,active:operating(d,g)})));
 const count=Math.max(0,...targets.map(t=>t.active.length));
 function write(option?:Option){
  const bells={...book.bells},noons={...book.noons};
  for(const {d,g,active} of targets){
   const key=bellKey(d,g,-1);
   for(const p of periods)delete bells[bellKey(d,g,p)];
   delete noons[key];
   if(!option||!active.length)continue;
   noons[key]=auto?(active[option.noon-1]+1||0):option.noon;
   const values=intervals(auto?option:{...option,noon:active.filter(p=>p<option.noon).length},active.length);
   if(!values.every(validTime))return toast.error("종료 시각이 다음 날로 넘어갑니다.");
   active.forEach((p,i)=>{bells[bellKey(d,g,p)]=values[i];});
  }
  save({...book,bells,noons});preview(undefined);
 }
 const numberField=(key:string,label:string,value:number,min:number,flag:string,caption="단축 허용")=><div className="bell-minutes">
  <label>{label}<input name={key} type="number" min={min} max={180} required step={5} defaultValue={value}/>분</label>
  <label hidden={!auto}><input type="checkbox" name={flag}/>{caption}</label>
 </div>;
 const timeInput=(name:string,label:string,value:string)=><input type="text" aria-label={label} name={name} required
  maxLength={5} pattern="([01][0-9]|2[0-3]):[0-5][05]" title="24시간제 5분 단위 (예 08:45)" defaultValue={value}
  onBlur={e=>{const v=e.currentTarget.value;if(/^[0-9]{4}$/.test(v))e.currentTarget.value=v.slice(0,2)+":"+v.slice(2);}}
  onKeyDown={e=>{
   if(!["ArrowUp","ArrowDown"].includes(e.key))return;
   e.preventDefault();const el=e.currentTarget;
   el.value=clock(Math.max(0,Math.min(1435,Math.round((minutes(el.value)||0)/5)*5+(e.key==="ArrowUp"?5:-5))));
  }}/>;
 const timeField=(name:string,label:string,value:string)=><label>{label}{timeInput(name,label,value)}</label>;
 const rangeField=(id:string,label:string,lo:string,hi:string)=><div className="bell-range">
  <span>{label}</span>{timeInput(id+"Min",label+" 시작",lo)}~{timeInput(id+"Max",label+" 끝",hi)}
 </div>;
 return <div className="lab-week bell-editor">
  <aside className="lab-options">
   <MiniCalendar compact month={month} onMonthChange={show} today={today} minDate={first} maxDate={last} selectedDate={selected[0]} inWeekDates={dates}
    onSelectDate={date=>{pick(date);set(available.includes(date)?[date]:[]);show(date.slice(0,7));}}/>
   <div className="day-choices"><button type="button" aria-pressed={selected.length===available.length} onClick={()=>set(selected.length===available.length?[]:available)}>전체</button>
    {available.map(d=><button key={d} type="button" aria-pressed={selected.includes(d)} onClick={()=>set(selected.includes(d)?selected.filter(v=>v!==d):[...selected,d])}>{days[dates.indexOf(d)]}<small>{d.slice(5).replace("-","/")}</small></button>)}</div>
   <label>적용 학년<select value={grade} onChange={e=>target(+e.target.value)}>{[-1,0,1,2].map(g=><option value={g} key={g}>{g<0?"전체 공통":g+1+"학년"}</option>)}</select></label>
   <div className="day-choices">{["수동 변경","자동 변경"].map((v,i)=><button key={v} aria-pressed={auto===!!i} onClick={()=>change(!!i)}>{v}</button>)}</div>
   <form className="lab-options" onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget),v=(key:string)=>String(f.get(key));
    const duration=+v("duration"),rest=+v("rest"),lunch=+v("lunch");
    if(!auto)return write({start:minutes(v("start")),noon:+v("noon"),am:duration,pm:duration,rest,lunch,end:0});
    if(v("startMin")>v("startMax")||v("lunchMin")>v("lunchMax"))return toast.error("시작 범위의 앞뒤 시각을 확인하세요.");
    preview(bellOptions({startMin:v("startMin"),startMax:v("startMax"),end:v("end"),lunchMin:v("lunchMin"),lunchMax:v("lunchMax"),
     duration,rest,lunch,split:f.has("split"),shortRest:f.has("shortRest"),shortLunch:f.has("shortLunch")},count,s.start));
   }}>
    <fieldset hidden={auto} disabled={auto}>{timeField("start","1교시 시작",s.start)}
     <label>점심 직전 교시<input name="noon" type="number" min={0} max={s.periods} required defaultValue={s.noon[Math.max(grade,0)]}/></label></fieldset>
    <fieldset hidden={!auto} disabled={!auto}>
     {timeField("end","목표 종료 시각","14:00")}<h3>기본 운영 조건</h3>
     {rangeField("start","1교시 시작 범위",s.start,s.start)}
    </fieldset>
    {numberField("duration","수업 시간",s.duration,auto?20:5,"split","차등 허용")}
    {numberField("rest","쉬는 시간",s.rest,auto?5:0,"shortRest")}
    {numberField("lunch","점심시간",s.lunch,auto?30:0,"shortLunch")}
    <fieldset hidden={!auto} disabled={!auto}>{rangeField("lunch","점심 시작 범위","11:30","12:30")}</fieldset>
    <Button type="submit" disabled={!count}>{auto?"변경안 보기":"선택일 적용"}</Button>
    <Button type="button" disabled={!selected.length} variant="outline" onClick={()=>write()}>선택일 기본 시정표 복원</Button>
   </form>
  </aside>
  <Drawer open={!!options} title="자동 변경안" onOpenChange={v=>{if(!v)preview(undefined);}} trackFormChanges={false}>
   <div className="lab-options">{options?.length===0&&<p>현재 조건을 만족하는 변경안이 없습니다. 종료 시각과 점심 시작 범위를 확인하세요.</p>}
   {options?.map((o,i)=><fieldset key={i}><legend>{i+1}안 · {clock(o.end)} 종료</legend>
    <p>오전 {o.am}분 · 오후 {o.pm}분 · 쉬는 시간 {o.rest}분</p>
    {intervals(o,count).map((time,p)=><div key={p}>{p+1}교시 {time}{p+1===o.noon&&<p>점심 {time.slice(-5)}부터 {o.lunch}분</p>}</div>)}
    <p>선택한 날짜와 학년의 운영 교시만 순서대로 적용합니다.</p>
    <Button onClick={()=>write(o)}>{i+1}안 적용</Button></fieldset>)}</div>
  </Drawer>
  <div className="lab-grades">{[-1,0,1,2].map(g=><section key={g} data-active={grade===g}><h2>{g<0?"전체 공통":g+1+"학년"}</h2>
   <WeeklyGrid time noon={()=>false} s={s} title={g<0?"전체 공통":g+1+"학년"} heading={i=>days[i]+" "+dates[i].slice(5)}>{(p,activeDays)=><><td className="lab-clock" data-lunch={(g<0?s.noon.every(v=>v===p+1):s.noon[g]===p+1)}>{g<0&&new Set([0,1,2].map(a=>basic(a,p))).size>1?"학년별":basic(Math.max(0,g),p)}</td>{activeDays.map(i=>{
     const d=dates[i];
     const grades=g<0?[0,1,2]:[g],active=grades.filter(a=>s.off[a][20*i+p]!=="–");
     const values=new Set(active.map(a=>bellAt(book,s,d,a,p)));
     const v=values.size===1?[...values][0]:"";
     const changed=active.some(a=>bellAt(book,s,d,a,p)!==(s.times[a+"-"+p]??times(s,a,p)));
     return <td key={d} data-lunch={!!active.length&&active.every(a=>(book.noons?.[bellKey(d,a,-1)]??s.noon[a])===p+1)} data-status={!active.length?"–":undefined} className={changed?"text-primary font-bold":""}>{!available.includes(d)?"–":!active.length?"수업없음":
      <input aria-label={d+" "+(g<0?"공통":g+1+"학년")+" "+(p+1)+"교시"} key={v+changed} defaultValue={changed?v:""} placeholder={changed&&!v?"학년별":""} title={v} onFocus={e=>{if(!changed)e.target.value=v;}} onBlur={e=>{
       const el=e.target;if(el.value===v){if(!changed)el.value="";return;}
       apply(g,[d],[p],()=>el.value);if(!validTime(el.value))el.value=changed&&el.value?v:"";
      }}/>}</td>;
    })}</>}</WeeklyGrid></section>)}</div>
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
