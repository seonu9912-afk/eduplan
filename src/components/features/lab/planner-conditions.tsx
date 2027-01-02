"use client";
import {useRef,useState} from "react";
import {ReaderPeriodNavigator} from "../reader-controls";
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
 const [selected,pick]=useState(m.teachers[0]),[mode,setMode]=useState(1),[chosen,choose]=useState("");
 const [dialog,open]=useState(""),[target,setTarget]=useState([0,0]);
 const drag=useRef<[number,number]|null>(null);
 const t=m.teachers.includes(selected)?selected:m.teachers[0];
 const [common,showCommon]=useState(false),[query,filter]=useState("");
 const names=m.teachers.filter(n=>n.includes(query)||s.rows.some(r=>r.t===n&&r.s.includes(query)));
 function one(n:string){showCommon(false);pick(n);choose("");}
 const closed=(k:number)=>s.off.every(o=>!!o[k]);
 const pool=new Map<string,string[]>();
 for(const u of m.units)if(u.ts.includes(t)&&!u.unlinked){
  const title=u.title+" · "+u.gs.map(m.gg).join(", ");pool.set(title,[...pool.get(title)??[],u.id]);
 }
 function pin(name:string,k:number){return m.units.find(u=>u.ts.includes(name)&&s.plan[u.id]===k&&s.pins[u.id]);}
 function fix(id:string,k:number){
  const ids=Array.from(pool.values()).find(ids=>ids.includes(id));
  const choice=ids?.find(key=>s.plan[key]===k&&!s.pins[key])??id;
  if(ids)edit((_,engine)=>engine.place(choice,k,true));
  choose("");
 }
 function mark(g:number,slots:number[],clear=false){
  if(teacher&&!t)return;
  if(!clear&&slots.length===1&&teacher&&chosen){
   fix(chosen,slots[0]);return;
  }
  if(!clear&&slots.length===1&&(teacher?pin(t,slots[0])||s.ban[t]?.[slots[0]]:grades(g).every(a=>s.off[a][slots[0]])))return;
  edit((d,engine)=>{
   for(const k of slots){
    if(!teacher){for(const a of grades(g))if(clear||!d.off[a][k])d.off[a][k]=clear?"":"–";continue;}
    if(!clear&&closed(k))continue;
    {
     const u=pin(t,k);
     if(clear){if(u)engine.release(u.id);if(d.ban[t])delete d.ban[t][k];}
     else if(!u)(d.ban[t]??={})[k]=mode;
    }
   }
  });
 }
 function grid(g:number){
  const time=(p:number)=>shared(grades(g).map(a=>s.times[a+"-"+p]??times(s,a,p)));
  return <table className="lab-slot-grid" key={g}>
   <thead><tr><th>교시</th>{!teacher&&<th>수업 시간</th>}{days.slice(0,s.nd).map((name,i)=>
    <th key={name}><button onClick={()=>mark(g,m.slots.filter(k=>Math.floor(k/20)===i))}>{name}</button></th>)}</tr></thead>
   <tbody>{Array.from({length:s.periods},(_,p)=><tr key={p} className={grades(g).every(a=>s.noon[a]===p+1)?"lab-noon":""}>
    <th><button onClick={()=>mark(g,m.slots.filter(k=>k%20===p))}>{p+1}</button></th>
    {!teacher&&<td><input aria-label={(g<0?"전체 공통 ":g+1+"학년 ")+(p+1)+"교시 수업 시간"} className="w-24 text-center px-0! text-xs!" key={time(p)} defaultValue={time(p)} onBlur={e=>{
     const value=e.target.value;if(value===e.target.defaultValue)return;
     if(!/^([01]\d|2[0-3]):[0-5]\d~([01]\d|2[0-3]):[0-5]\d$/.test(value)||value.slice(0,5)>=value.slice(-5)){toast.error("08:50~09:35 형식으로 입력하세요.");e.target.value=e.target.defaultValue;return;}
     if(value!==e.target.defaultValue)edit(d=>{for(const a of grades(g))d.times[a+"-"+p]=value;});
    }}/></td>}
    {days.slice(0,s.nd).map((name,i)=>{
     const k=i*20+p;
     const fixed=teacher?pin(t,k):undefined;
     const value=teacher?(closed(k)?"–":fixed?fixed.title+" "+fixed.gs.map(m.gg).join(","):s.ban[t]?.[k]===1?"불가":s.ban[t]?.[k]===2?"기피":""):shared(grades(g).map(a=>s.off[a][k]||""));
     return <td key={name}><button type="button" aria-label={name+(p+1)+"교시 "+(value||"수업 가능")}
      disabled={teacher&&(!t||closed(k))} data-status={["–","불가","기피"].includes(value)?value:value?"assigned":undefined}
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
       if(teacher&&id)fix(id,k);
      }}>{value}</button></td>;
    })}</tr>)}</tbody>
  </table>;
 }
 function settings(dialog:string){return (
   <form key={dialog} className="lab-options" onSubmit={e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),v=(k:string)=>String(form.get(k)??"").trim();
    edit((d,engine)=>{
     if(dialog==="공통 조건")d.limits=d.limits.map((_,i)=>numeric(v(String(i)),15,i===2?0:1));
     if(dialog==="선택 교사 초기화"){const n=t;delete d.ban[n];for(const u of m.units)if(d.pins[u.id]&&u.ts.includes(n))engine.release(u.id);}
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
    {dialog==="일괄 설정"&&<><label>수업 요일<select name="nd" defaultValue={s.nd}><option value={5}>월~금</option><option value={6}>월~토</option><option value={7}>월~일</option></select></label><label>교시 수<input type="number" required name="0" defaultValue={s.periods}/></label><label>시작 시간<input type="time" required name="start" defaultValue={s.start}/></label>
     {["교시 수","수업 시간(분)","쉬는 시간(분)","점심시간(분)","점심 직전 교시"].map((n,i)=>i>0&&<label key={n}>{n}<input type="number" required name={String(i)} defaultValue={[s.periods,s.duration,s.rest,s.lunch,s.noon[0]][i]}/></label>)}</>}
    <Button type="submit">적용</Button>
   </form>
 );}
 return <div className="flex-1 overflow-auto p-4">
  {teacher?<div className="lab-teachers">
   <aside><Button size="sm" variant="ghost" aria-pressed={common} onClick={()=>showCommon(true)}>공통 조건</Button>
    <SearchField compact aria-label="교사명 또는 과목 검색" placeholder="교사명 또는 과목" value={query} onValueChange={filter}/>
    <div className="lab-person"><span>교사명</span><span>담당 과목</span><span>시수</span></div>
    {names.map(n=><button key={n} className="lab-person" aria-pressed={!common&&t===n} onClick={()=>one(n)}>
     <span>{n}</span><span>{s.rows.filter(r=>r.t===n).map(r=>r.s).join(", ")}</span><span>{m.units.filter(u=>u.ts.includes(n)).length}</span></button>)}</aside>
   {common?<div className="lab-options self-start"><h2>교사 공통 조건</h2>{settings("공통 조건")}</div>:<>
   <div className="overflow-auto"><div className="flex gap-2 items-center flex-wrap mb-2">
    <ReaderPeriodNavigator title={t} previousLabel="이전 교사" nextLabel="다음 교사"
     previous={names.indexOf(t)>0?()=>one(names[names.indexOf(t)-1]):undefined}
     next={names.indexOf(t)>=0&&names.indexOf(t)<names.length-1?()=>one(names[names.indexOf(t)+1]):undefined}/>
    <span className="grow"/>
    {["불가","기피"].map((v,i)=><Button key={v} size="sm" variant="ghost" aria-pressed={!chosen&&mode===i+1} onClick={()=>{choose("");setMode(i+1);}}>{v}</Button>)}
    <Button size="sm" variant="ghost" onClick={()=>open("선택 교사 초기화")}>초기화</Button></div>
    {grid(0)}<p className="text-sm mt-2">클릭·드래그로 지정하고 더블클릭으로 해제하세요.</p></div>
   <aside><h2>담당 수업</h2>
    <div className="lab-load"><span>과목 · 학급</span><span>고정</span><span>전체</span></div>
    {Array.from(pool,([title,ids])=>{
     const id=ids.find(key=>!s.pins[key]&&s.plan[key]==null)??ids.find(key=>!s.pins[key]);
     return <button key={title} className="lab-load" disabled={!id} draggable={!!id} aria-pressed={!!id&&chosen===id}
      onDragStart={e=>e.dataTransfer.setData("application/x-eduplan",id??"")} onClick={()=>choose(id&&chosen!==id?id:"")}>
      <span>{title}</span><span>{ids.filter(key=>s.pins[key]).length}</span><span>{ids.length}</span></button>;
    })}</aside>
   </>}
  </div>:<div className="lab-week">
   <aside className="lab-options lab-bulk"><h2>일괄 설정</h2>{settings("일괄 설정")}
    <details className="text-sm"><summary>ⓘ 입력 방법</summary>클릭·드래그로 수업 없음 지정<br/>더블클릭으로 해제<br/>우클릭으로 공통수업 배정</details></aside>
   <div className="lab-grades">{[-1,0,1,2].map(g=><section key={g}><h2>{g<0?"전체 공통":g+1+"학년"} · 주 {shared(grades(g).map(a=>String(m.slots.filter(k=>s.off[a][k]!=="–").length)))}교시</h2>{grid(g)}</section>)}</div>
  </div>}
  <Drawer title={dialog||"설정"} open={!!dialog} onOpenChange={v=>{if(!v)open("");}} className="lab-drawer" trackFormChanges={false}>
   {dialog&&settings(dialog)}
  </Drawer>
 </div>;
}
