"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {days,type Model,type Semester} from "@/lib/lab/planner.js";
import type {Edit} from "./planner";
import {numeric} from "@/lib/lab/planner-sheet";
import {toast} from "@/lib/toast-store";
import {SearchField} from "@/components/ui/search-field";
import {times} from "@/lib/lab/operations";
const grades=(g:number)=>g<0?[0,1,2]:[g];
const shared=(values:string[])=>new Set(values).size>1?"혼합":values[0];
export function Conditions({s,m,edit,teacher}:{s:Semester;m:Model;edit:Edit;teacher:boolean}){
 const [selected,pick]=useState<string[]>(()=>m.teachers.slice(0,1)),[mode,setMode]=useState(1),[chosen,choose]=useState("");
 const [dialog,open]=useState(""),[target,setTarget]=useState([0,0]);
 const drag=useRef<[number,number]|null>(null);
 const active=selected.filter(t=>m.teachers.includes(t)),teachers=active.length||!selected.length?active:m.teachers.slice(0,1);
 const t=teachers[0];
 const [common,showCommon]=useState(false),[query,filter]=useState("");
 const names=m.teachers.filter(n=>n.includes(query)||s.rows.some(r=>r.t===n&&r.s.includes(query)));
 function one(n:string){showCommon(false);pick([n]);choose("");}
 const closed=(k:number)=>s.off.every(o=>!!o[k]);
 const pool=new Map<string,string[]>();
 for(const u of m.pending)if(u.ts.includes(t)&&!u.unlinked){
  const title=u.title+" · "+m.desc(u);pool.set(title,[...pool.get(title)??[],u.id]);
 }
 function pin(name:string,k:number){return m.units.find(u=>u.ts.includes(name)&&s.plan[u.id]===k&&s.pins[u.id]);}
 function mark(g:number,slots:number[],clear=false){
  if(teacher&&!teachers.length)return;
  if(!clear&&slots.length===1&&teacher&&chosen){
   edit((_,engine)=>engine.place(chosen,slots[0],true));choose("");return;
  }
  if(!clear&&slots.length===1&&(teacher?teachers.every(n=>pin(n,slots[0])||s.ban[n]?.[slots[0]]):grades(g).every(a=>s.off[a][slots[0]])))return;
  edit((d,engine)=>{
   for(const k of slots){
    if(!teacher){for(const a of grades(g))if(clear||!d.off[a][k])d.off[a][k]=clear?"":"–";continue;}
    if(!clear&&closed(k))continue;
    for(const n of teachers){
     const u=pin(n,k);
     if(clear){if(u)engine.release(u.id);if(d.ban[n])delete d.ban[n][k];}
     else if(!u)(d.ban[n]??={})[k]=mode;
    }
   }
  });
 }
 function grid(g:number){
  const time=(p:number)=>shared(grades(g).map(a=>s.times[a+"-"+p]??times(s,a,p)));
  return <table className="w-full text-center text-xs select-none [&_th]:p-0! [&_td]:p-0!" key={g}>
   <thead><tr><th>교시</th>{!teacher&&<th>수업 시간</th>}{days.slice(0,s.nd).map((name,i)=>
    <th key={name}><Button variant="ghost" size="sm" onClick={()=>mark(g,m.slots.filter(k=>Math.floor(k/20)===i))}>{name}</Button></th>)}</tr></thead>
   <tbody>{Array.from({length:s.periods},(_,p)=><tr key={p} className={grades(g).every(a=>s.noon[a]===p+1)?"border-b-2 border-primary":"border-b"}>
    <th><Button size="sm" variant="ghost" onClick={()=>mark(g,m.slots.filter(k=>k%20===p))}>{p+1}</Button></th>
    {!teacher&&<td><input aria-label={(g<0?"전체 공통 ":g+1+"학년 ")+(p+1)+"교시 수업 시간"} className="w-24 text-center px-0! text-xs!" key={time(p)} defaultValue={time(p)} onBlur={e=>{
     const value=e.target.value;if(value===e.target.defaultValue)return;
     if(!/^([01]\d|2[0-3]):[0-5]\d~([01]\d|2[0-3]):[0-5]\d$/.test(value)||value.slice(0,5)>=value.slice(-5)){toast.error("08:50~09:35 형식으로 입력하세요.");e.target.value=e.target.defaultValue;return;}
     if(value!==e.target.defaultValue)edit(d=>{for(const a of grades(g))d.times[a+"-"+p]=value;});
    }}/></td>}
    {days.slice(0,s.nd).map((name,i)=>{
     const k=i*20+p;
     const value=teacher?(closed(k)?"–":shared(teachers.map(n=>{
      const u=pin(n,k),b=s.ban[n]?.[k];
      return u?u.title+" "+u.gs.map(m.gg).join(","):b===1?"불가":b===2?"기피":"";
     }))):shared(grades(g).map(a=>s.off[a][k]||""));
     return <td key={name} className="border-x"><button type="button" aria-label={name+(p+1)+"교시 "+(value||"수업 가능")}
      disabled={teacher&&(!teachers.length||closed(k))} className={"w-full min-w-8 "+(teacher?"h-14 ":"h-8 ")+(value==="–"?"bg-muted":value==="불가"?"text-destructive bg-muted":value?"bg-accent text-primary":"hover:bg-muted")}
      onMouseDown={e=>{if(!e.button)drag.current=[g,k];}}
      onMouseUp={e=>{
       const start=drag.current;drag.current=null;
       if(e.button||!start||start[0]!==g||e.detail>1)return;
       const a=start[1];
       mark(g,m.slots.filter(j=>(j%20-p)*(j%20-a%20)<=0&&(Math.floor(j/20)-i)*(Math.floor(j/20)-Math.floor(a/20))<=0));
      }}
      onClick={e=>{if(!e.detail)mark(g,[k]);}}
      onDoubleClick={()=>mark(g,[k],true)}
      onContextMenu={e=>{if(!teacher){e.preventDefault();setTarget([g,k]);open("공통수업 배정");}}}
      onDragOver={e=>{if(teacher)e.preventDefault();}} onDrop={e=>{
       e.preventDefault();const id=e.dataTransfer.getData("application/x-eduplan");
       if(teacher&&teachers.length===1&&id)edit((_,engine)=>engine.place(id,k,true));
      }}>{value}</button></td>;
    })}</tr>)}</tbody>
  </table>;
 }
 function settings(dialog:string){return (
   <form key={dialog} className="lab-options" onSubmit={e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),v=(k:string)=>String(form.get(k)??"").trim();
    edit((d,engine)=>{
     if(dialog==="공통 조건")d.limits=d.limits.map((_,i)=>numeric(v(String(i)),15,i===2?0:1));
     if(dialog==="선택 교사 초기화")for(const n of teachers){delete d.ban[n];for(const u of m.units)if(d.pins[u.id]&&u.ts.includes(n))engine.release(u.id);}
     if(dialog==="공통수업 배정")for(const a of grades(target[0]))d.off[a][target[1]]=v("name");
     if(dialog==="일괄 설정"){
      d.nd=Number(v("nd"));d.start=v("start");d.periods=numeric(v("0"),15,1);d.duration=numeric(v("1"),180,1);
      d.rest=numeric(v("2"),120);d.lunch=numeric(v("3"),180);d.noon=d.noon.map(()=>numeric(v("4"),d.periods));d.times={};
      if(+times(d,0,d.periods-1).split("~")[1].split(":")[0]>=24)throw Error("하루 일과 시간을 초과합니다.");
     }
     open("");
    });
   }}>
    {dialog==="공통 조건"&&["일일 최대","최대 연속","주간 첫 교시 최대"].map((v,i)=><label key={v}>{v}<input type="number" name={String(i)} defaultValue={s.limits[i]}/></label>)}
    {dialog==="선택 교사 초기화"&&<p>선택한 교사의 시간 조건과 연결된 고정 수업을 해제합니다.</p>}
    {dialog==="공통수업 배정"&&<label>공통 과목<input required name="name" list="shared-lessons"/><datalist id="shared-lessons">{["자율활동","동아리활동","진로활동","스포츠클럽"].map(n=><option key={n}>{n}</option>)}</datalist></label>}
    {dialog==="일괄 설정"&&<><label>수업 요일<select name="nd" defaultValue={s.nd}><option value={5}>월~금</option><option value={6}>월~토</option><option value={7}>월~일</option></select></label><label>시작 시간<input type="time" required name="start" defaultValue={s.start}/></label>
     {["교시 수","수업 시간(분)","쉬는 시간(분)","점심시간(분)","점심 직전 교시"].map((n,i)=><label key={n}>{n}<input type="number" required name={String(i)} defaultValue={[s.periods,s.duration,s.rest,s.lunch,s.noon[0]][i]}/></label>)}</>}
    <Button type="submit">적용</Button>
   </form>
 );}
 return <div className="flex-1 overflow-auto p-4">
  {teacher?<div className="grid gap-4 lg:grid-cols-[14rem_minmax(28rem,1fr)_18rem]">
   <aside className="flex flex-col gap-1"><Button size="sm" aria-pressed={common} onClick={()=>showCommon(true)}>공통 조건</Button>
    <SearchField compact aria-label="교사명 또는 과목 검색" placeholder="교사명 또는 과목" value={query} onValueChange={filter}/>
    <label><input type="checkbox" checked={!common&&!!names.length&&names.every(n=>teachers.includes(n))} onChange={e=>{pick(e.target.checked?names:[]);showCommon(false);choose("");}}/> 검색 결과 전체</label>
    {names.map(n=><div key={n} className="flex gap-2"><input type="checkbox" checked={!common&&teachers.includes(n)} aria-label={n+" 복수 선택"} onChange={e=>{showCommon(false);pick(e.target.checked?[...new Set([...teachers,n])]:teachers.filter(x=>x!==n));choose("");}}/>
     <Button size="sm" variant="ghost" aria-pressed={!common&&teachers.includes(n)} onClick={()=>one(n)}>{n} · {m.units.filter(u=>u.ts.includes(n)).length}시수</Button></div>)}</aside>
   {common?<div className="lab-options self-start"><h2>교사 공통 조건</h2>{settings("공통 조건")}</div>:<>
   <div><div className="flex gap-2 items-center flex-wrap">
    <Button size="sm" variant="ghost" disabled={names.indexOf(t)<1} onClick={()=>one(names[names.indexOf(t)-1])}>이전</Button>
    <strong>{teachers.length===1?t:teachers.length+"명 선택"}</strong>
    <Button size="sm" variant="ghost" disabled={names.indexOf(t)<0||names.indexOf(t)>=names.length-1} onClick={()=>one(names[names.indexOf(t)+1])}>다음</Button>
    {["불가","기피"].map((v,i)=><Button key={v} size="sm" variant="ghost" aria-pressed={!chosen&&mode===i+1} onClick={()=>{choose("");setMode(i+1);}}>{v}</Button>)}
    <Button size="sm" variant="ghost" onClick={()=>open("선택 교사 초기화")}>초기화</Button></div>
    {grid(0)}<p>클릭·드래그로 지정하고 더블클릭으로 해제하세요.</p></div>
   <aside className="flex flex-col gap-2"><h2>미배치 수업</h2>
    {teachers.length!==1?<p>고정 수업은 교사 한 명을 선택하세요.</p>:Array.from(pool,([title,ids])=><Button variant="outline" size="sm" key={title} draggable aria-pressed={chosen===ids[0]}
     onDragStart={e=>e.dataTransfer.setData("application/x-eduplan",ids[0])} onClick={()=>choose(ids[0])}>{title} · {ids.length}시간</Button>)}</aside>
   </>}
  </div>:<div className="lab-week">
   <aside className="lab-options"><h2>일괄 설정</h2>{settings("일괄 설정")}
    <p className="text-sm">클릭·드래그로 수업 없음 지정<br/>더블클릭으로 해제<br/>우클릭으로 공통수업 배정</p></aside>
   <div className="lab-grades">{[-1,0,1,2].map(g=><section key={g}><h2>{g<0?"전체 공통":g+1+"학년"} · 주 {shared(grades(g).map(a=>String(m.slots.filter(k=>s.off[a][k]!=="–").length)))}교시</h2>{grid(g)}</section>)}</div>
  </div>}
  <Drawer title={dialog||"설정"} open={!!dialog} onOpenChange={v=>{if(!v)open("");}} className="lab-drawer" trackFormChanges={false}>
   {dialog&&settings(dialog)}
  </Drawer>
 </div>;
}
