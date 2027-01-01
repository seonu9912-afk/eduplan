"use client";
import {useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {days,type Model,type Semester} from "@/lib/lab/planner.js";
import type {Edit} from "./planner";
import {numeric} from "@/lib/lab/planner-sheet";
import {toast} from "@/lib/toast-store";
function clock(v:number){return String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0");}
function times(s:Semester,g:number,p:number){
 const [h,min]=s.start.split(":").map(Number);
 const v=h*60+min+p*(s.duration+s.rest)+(s.noon[g]&&p>=s.noon[g]?s.lunch-s.rest:0);
 return clock(v)+"~"+clock(v+s.duration);
}
export function Conditions({s,m,edit,teacher}:{s:Semester;m:Model;edit:Edit;teacher:boolean}){
 const [selected,pick]=useState<string[]>([]),[mode,setMode]=useState(1),[chosen,choose]=useState("");
 const [dialog,open]=useState(""),[target,setTarget]=useState([0,0]);
 const drag=useRef<[number,number]|null>(null);
 const active=selected.filter(t=>m.teachers.includes(t)),teachers=active.length?active:m.teachers.slice(0,1);
 const t=teachers[0];
 const pool=new Map<string,string[]>();
 for(const u of m.pending)if(u.ts.includes(t)&&!u.unlinked){
  const title=u.title+" · "+m.desc(u);pool.set(title,[...pool.get(title)??[],u.id]);
 }
 function pin(name:string,k:number){return m.units.find(u=>u.ts.includes(name)&&s.plan[u.id]===k&&s.pins[u.id]);}
 function mark(g:number,slots:number[],clear=false){
  if(!clear&&slots.length===1&&teacher&&chosen){
   edit((_,engine)=>engine.place(chosen,slots[0],true));choose("");return;
  }
  if(!clear&&slots.length===1&&(teacher?teachers.every(n=>pin(n,slots[0])||s.ban[n]?.[slots[0]]):s.off[g][slots[0]]))return;
  edit((d,engine)=>{
   for(const k of slots){
    if(!teacher){d.off[g][k]=clear?"":"–";continue;}
    for(const n of teachers){
     const u=pin(n,k);
     if(clear){if(u)engine.release(u.id);if(d.ban[n])delete d.ban[n][k];}
     else if(!u)(d.ban[n]??={})[k]=mode;
    }
   }
  });
 }
 function grid(g:number){
  return <table className="w-full text-center text-xs select-none [&_th]:p-0! [&_td]:p-0!" key={g}>
   <thead><tr><th>교시</th>{!teacher&&<th>수업 시간</th>}{days.slice(0,s.nd).map((name,i)=>
    <th key={name}><Button variant="ghost" size="sm" onClick={()=>mark(g,m.slots.filter(k=>Math.floor(k/20)===i))}>{name}</Button></th>)}</tr></thead>
   <tbody>{Array.from({length:s.periods},(_,p)=><tr key={p} className={s.noon[g]===p+1?"border-b-2 border-primary":"border-b"}>
    <th><Button size="sm" variant="ghost" onClick={()=>mark(g,m.slots.filter(k=>k%20===p))}>{p+1}</Button></th>
    {!teacher&&<td><input aria-label={g+1+"학년 "+(p+1)+"교시 수업 시간"} className="w-24 text-center px-0! text-xs!" key={s.times[g+"-"+p]??times(s,g,p)} defaultValue={s.times[g+"-"+p]??times(s,g,p)} onBlur={e=>{
     const value=e.target.value;
     if(!/^([01]\d|2[0-3]):[0-5]\d~([01]\d|2[0-3]):[0-5]\d$/.test(value)||value.slice(0,5)>=value.slice(-5)){toast.error("08:50~09:35 형식으로 입력하세요.");e.target.value=e.target.defaultValue;return;}
     if(value!==e.target.defaultValue)edit(d=>{d.times[g+"-"+p]=value;});
    }}/></td>}
    {days.slice(0,s.nd).map((name,i)=>{
     const k=i*20+p,u=teacher?pin(t,k):undefined,b=s.ban[t]?.[k];
     const value=teacher?(u?u.title+" "+u.gs.map(m.gg).join(","):b===1?"불가":b===2?"기피":""):s.off[g][k];
     return <td key={name} className="border-x"><button type="button" aria-label={name+(p+1)+"교시 "+(value||"수업 가능")}
      className={"w-full min-w-8 h-11 "+(value==="–"?"bg-muted":value==="불가"?"text-destructive bg-muted":value?"bg-accent text-primary":"hover:bg-muted")}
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
       if(teacher&&id)edit((_,engine)=>engine.place(id,k,true));
      }}>{value}</button></td>;
    })}</tr>)}</tbody>
  </table>;
 }
 return <div className="flex-1 overflow-auto p-4">
  {teacher?<div className="grid gap-4 lg:grid-cols-[10rem_minmax(28rem,1fr)_18rem]">
   <aside className="flex flex-col gap-1"><Button size="sm" onClick={()=>open("공통 조건")}>공통 조건</Button>
    {m.teachers.map(n=><div key={n} className="flex gap-2"><input type="checkbox" checked={teachers.includes(n)} aria-label={n+" 복수 선택"} onChange={e=>{pick(e.target.checked?[...teachers,n]:teachers.filter(x=>x!==n));choose("");}}/>
     <Button size="sm" variant="ghost" aria-pressed={t===n} onClick={()=>{pick([n]);choose("");}}>{n}</Button></div>)}</aside>
   <div><div className="flex gap-2 items-center flex-wrap"><strong>{teachers.join(", ")}</strong>
    {["불가","기피"].map((v,i)=><Button key={v} size="sm" variant="ghost" aria-pressed={!chosen&&mode===i+1} onClick={()=>{choose("");setMode(i+1);}}>{v}</Button>)}
    <Button size="sm" variant="ghost" onClick={()=>open("선택 교사 초기화")}>초기화</Button></div>
    {grid(0)}<p>클릭·드래그로 지정하고 더블클릭으로 해제하세요.</p></div>
   <aside className="flex flex-col gap-2"><h2>미배치 수업</h2>
    {Array.from(pool,([title,ids])=><Button variant="outline" size="sm" key={title} draggable aria-pressed={chosen===ids[0]}
     onDragStart={e=>e.dataTransfer.setData("application/x-eduplan",ids[0])} onClick={()=>choose(ids[0])}>{title} · {ids.length}시간</Button>)}</aside>
  </div>:<>
   <div className="flex items-center gap-3 flex-wrap mb-4"><Button size="sm" onClick={()=>open("일괄 설정")}>일괄 설정</Button>
    <select aria-label="수업 요일" value={s.nd} onChange={e=>edit(d=>{d.nd=+e.target.value;})}><option value={5}>월~금</option><option value={6}>월~토</option><option value={7}>월~일</option></select>
    <p className="text-sm">클릭·드래그로 수업 없음 지정 · 더블클릭으로 해제 · 우클릭으로 공통수업 배정</p></div>
   <div className="grid gap-4 xl:grid-cols-3">{s.off.map((o,g)=><section className="overflow-x-auto" key={g}><h2>{g+1}학년 · 주 {m.slots.filter(k=>o[k]!=="–").length}교시</h2>{grid(g)}</section>)}</div>
  </>}
  <Drawer title={dialog||"설정"} open={!!dialog} onOpenChange={v=>{if(!v)open("");}} className="lab-drawer" trackFormChanges={false}>
   <form key={dialog} className="lab-options" onSubmit={e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),v=(k:string)=>String(form.get(k)??"").trim();
    edit((d,engine)=>{
     if(dialog==="공통 조건")d.limits=d.limits.map((_,i)=>numeric(v(String(i)),15,i===2?0:1));
     if(dialog==="선택 교사 초기화")for(const n of teachers){delete d.ban[n];for(const u of m.units)if(d.pins[u.id]&&u.ts.includes(n))engine.release(u.id);}
     if(dialog==="공통수업 배정")d.off[target[0]][target[1]]=v("name");
     if(dialog==="일괄 설정"){
      d.start=v("start");d.periods=numeric(v("0"),15,1);d.duration=numeric(v("1"),180,1);
      d.rest=numeric(v("2"),120);d.lunch=numeric(v("3"),180);d.noon=d.noon.map(()=>numeric(v("4"),d.periods));d.times={};
      if(+times(d,0,d.periods-1).split("~")[1].split(":")[0]>=24)throw Error("하루 일과 시간을 초과합니다.");
     }
     open("");
    });
   }}>
    {dialog==="공통 조건"&&["일일 최대","최대 연속","주간 첫 교시 최대"].map((v,i)=><label key={v}>{v}<input type="number" name={String(i)} defaultValue={s.limits[i]}/></label>)}
    {dialog==="선택 교사 초기화"&&<p>선택한 교사의 시간 조건과 연결된 고정 수업을 해제합니다.</p>}
    {dialog==="공통수업 배정"&&<label>공통 과목<input required name="name" list="shared-lessons"/><datalist id="shared-lessons">{["자율활동","동아리활동","진로활동","스포츠클럽"].map(n=><option key={n}>{n}</option>)}</datalist></label>}
    {dialog==="일괄 설정"&&<><label>시작 시간<input type="time" required name="start" defaultValue={s.start}/></label>
     {["교시 수","수업 시간(분)","쉬는 시간(분)","점심시간(분)","점심 직전 교시"].map((n,i)=><label key={n}>{n}<input type="number" required name={String(i)} defaultValue={[s.periods,s.duration,s.rest,s.lunch,s.noon[0]][i]}/></label>)}</>}
    <Button type="submit">적용</Button>
   </form>
  </Drawer>
 </div>;
}
