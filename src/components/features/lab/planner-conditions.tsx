"use client";
import {useRef,useState} from "react";
import {WeeklyGrid,Tags} from "./weekly-grid";
import {RotateCcw,X} from "lucide-react";
import {ToolbarIconButton} from "@/components/ui/page-toolbar";
import {confirmDialog} from "@/components/ui/feedback-dialog";
import {Button} from "@/components/ui/button";
import {Modal} from "@/components/common";
import {useSlotMenu} from "./slot-menu";
import {Drawer} from "@/components/ui/drawer";
import {days,schoolDays,type Model,type Semester} from "@/lib/lab/planner.js";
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
 const menu=useSlotMenu();
 const modal=dialog==="선택 교사 초기화"||dialog==="공통 조건"||dialog==="공통수업 배정";
 const drag=useRef<[string,number]|null>(null);
 const [pendingDays,setActive]=useState<number[]>();
 const active=pendingDays??schoolDays(s);
 const [query,filter]=useState("");
 const names=m.teachers.filter(n=>n.includes(query)||s.rows.some(r=>r.t===n&&r.s.includes(query)));
 const closed=(k:number)=>s.off.every(o=>!!o[k]);
 function pin(name:string,k:number){return m.units.find(u=>u.ts.includes(name)&&s.plan[u.id]===k&&s.pins[u.id]);}
 function panel(g:number,t:string){
 const title=teacher?t:g<0?"전체 공통":g+1+"학년";
 const pool=new Map<string,string[]>();
 for(const u of m.units)if(u.ts.includes(t)&&!u.unlinked){
  const title=u.title+" · "+u.gs.map(m.gg).join(", ");pool.set(title,[...pool.get(title)??[],u.id]);
 }
 const poolHas=(id:string)=>Array.from(pool.values()).some(ids=>ids.includes(id));
 function fix(id:string,k:number){
  const ids=Array.from(pool.values()).find(ids=>ids.includes(id));
  const choice=ids?.find(key=>s.plan[key]===k&&!s.pins[key])??id;
  if(!ids)return;edit((_,engine)=>engine.place(choice,k,true));
  choose("");
 }
 function mark(g:number,slots:number[],clear=false){
  if(teacher&&!t)return;
  if(!clear&&slots.length===1&&teacher&&chosen){
   if(!poolHas(chosen))return toast.info("선택한 담당 교사의 시간표를 이용하세요.");fix(chosen,slots[0]);return;
  }
  if(!clear&&slots.length===1&&(teacher?pin(t,slots[0])||s.ban[t]?.[slots[0]]:grades(g).every(a=>s.off[a][slots[0]])))return;
  edit((d,engine)=>{
   for(const k of slots){
    if(!teacher){for(const a of grades(g))if(clear||!d.off[a][k])d.off[a][k]=clear?"":"–";continue;}
    if(closed(k))continue;
    {
     const u=pin(t,k);
     if(clear){if(u)engine.release(u.id);else if(d.ban[t])delete d.ban[t][k];}
     else if(!u)(d.ban[t]??={})[k]=mode;
    }
   }
  });
 }

  const time=(p:number)=>shared(grades(g).map(a=>s.times[a+"-"+p]??times(s,a,p)));
  return <section key={title}>
   <div className="flex items-center mb-2"><h2 className="mr-auto">{title} · {teacher?[...new Set(s.rows.filter(r=>r.t===t).map(r=>r.s))].join(", ")+" · 주 "+m.units.filter(u=>u.ts.includes(t)).length+"시수":"주 "+shared(grades(g).map(a=>String(m.slots.filter(k=>s.off[a][k]!=="–").length)))+"교시"}</h2>
   {teacher&&<ToolbarIconButton aria-label={t+" 초기화"} onClick={()=>{pick(t);open("선택 교사 초기화");}}><RotateCcw/></ToolbarIconButton>}</div>
   <WeeklyGrid title={title} s={s} time={!teacher} noon={p=>teacher?s.noon.every(n=>n===p+1):grades(g).every(a=>s.noon[a]===p+1)}
    heading={i=><button onClick={()=>mark(g,m.slots.filter(k=>Math.floor(k/20)===i))}>{days[i]}</button>}
    period={p=><button onClick={()=>mark(g,m.slots.filter(k=>k%20===p))}>{p+1}</button>}>
    {(p,activeDays)=><>
    {!teacher&&<td><input aria-label={(g<0?"전체 공통 ":g+1+"학년 ")+(p+1)+"교시 수업 시간"} className="w-24 text-center px-0! text-xs!" key={time(p)} defaultValue={time(p)} onBlur={e=>{
     const value=e.target.value;if(value===e.target.defaultValue)return;
     if(!/^([01]\d|2[0-3]):[0-5]\d~([01]\d|2[0-3]):[0-5]\d$/.test(value)||value.slice(0,5)>=value.slice(-5)){toast.error("08:50~09:35 형식으로 입력하세요.");e.target.value=e.target.defaultValue;return;}
     if(value!==e.target.defaultValue)edit(d=>{for(const a of grades(g))d.times[a+"-"+p]=value;});
    }}/></td>}
    {activeDays.map(i=>{const name=days[i];
     const k=i*20+p;
     const fixed=teacher?pin(t,k):undefined;
     const value=teacher?(closed(k)?shared(s.off.map(o=>o[k])):fixed?fixed.title+" "+fixed.gs.map(m.gg).join(","):s.ban[t]?.[k]===1?"불가":s.ban[t]?.[k]===2?"기피":""):shared(grades(g).map(a=>s.off[a][k]||""));
     const text=value==="–"?"수업없음":value;
     const canClear=value&&(!teacher||!closed(k));
     return <td key={name} data-status={["–","불가","기피"].includes(value)?value:value?"assigned":undefined}
      className={teacher?"teacher-slot":undefined}>
      {teacher&&!fixed&&s.ban[t]?.[k]===1&&<span className="lab-ban">불가</span>}
      {fixed&&<Tags s={s} m={m} u={fixed} show={u=>open("구성 · "+u.id)}/>}
      <button type="button" className="lab-cell" aria-label={name+(p+1)+"교시 "+(text||"수업 가능")}
      disabled={teacher&&(!t||closed(k))}
      onMouseDown={e=>{if(!e.button)drag.current=[title,k];}}
      onMouseUp={e=>{
       const start=drag.current;drag.current=null;
       if(e.button||!start||start[0]!==title)return;
       const a=start[1];
       mark(g,m.slots.filter(j=>(j%20-p)*(j%20-a%20)<=0&&(Math.floor(j/20)-i)*(Math.floor(j/20)-Math.floor(a/20))<=0));
      }}
      onClick={e=>{if(!e.detail)mark(g,[k]);}}

      onContextMenu={e=>{if(!teacher)menu.show(e,[
       {label:"공통수업 배정",run:()=>{setTarget([g,k]);open("공통수업 배정");}},
       {label:"수업 없음 설정",disabled:value==="–",run:()=>edit(d=>{for(const a of grades(g))d.off[a][k]="–";})},
       {label:"설정 해제",disabled:!canClear,run:()=>mark(g,[k],true)}
      ]);}}
      onDragOver={e=>{if(teacher)e.preventDefault();}} onDrop={e=>{
       e.preventDefault();const id=e.dataTransfer.getData("application/x-eduplan");
       if(teacher&&id)fix(id,k);
      }}>{text==="불가"?"":text}</button>
      {canClear&&<button className="lab-clear" aria-label={name+(p+1)+"교시 "+text+" 해제"} onClick={()=>mark(g,[k],true)}><X size={12}/></button>}</td>;
    })}</>}
  </WeeklyGrid>
  {teacher&&<div className="lab-blocks" aria-label={t+" 담당 수업"}>
    {Array.from(pool,([label,ids])=>{
     const id=ids.find(key=>!s.pins[key]&&s.plan[key]==null)??ids.find(key=>!s.pins[key]);
     const u=m.units.find(x=>x.id===(id??ids[0]))!;
     return <button key={label} disabled={!id} draggable={!!id} aria-pressed={!!id&&chosen===id}
      title={label+" · 남은 시수 / 전체 시수"}
      onDragStart={e=>e.dataTransfer.setData("application/x-eduplan",id??"")} onClick={()=>choose(id&&chosen!==id?id:"")}>
      <Tags {...{s,m,u}}/>{label} <b>{ids.filter(key=>!s.pins[key]).length}/{ids.length}</b></button>;
    })}</div>}
  </section>;
 }
 function settings(dialog:string){return (
   <form key={dialog} className="lab-options" onSubmit={async e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),v=(k:string)=>String(form.get(k)??"").trim();
    const removed=schoolDays(s).filter(i=>!active.includes(i));
    const lost=Object.entries(s.plan).filter(([,k])=>removed.includes(Math.floor(k/20)));
    if(dialog==="일괄 설정"&&(lost.length||removed.some(i=>s.off.some(o=>Object.entries(o).some(([k,value])=>Math.floor(+k/20)===i&&value&&value!=="–"))))&&
     !await confirmDialog("제외한 요일의 수업과 고정을 해제할까요?"))return;
    edit((d,engine)=>{
     if(dialog==="공통 조건")d.limits=d.limits.map((_,i)=>numeric(v(String(i)),15,i===2?0:1));
     if(dialog==="선택 교사 초기화"){const n=selected;delete d.ban[n];for(const u of m.units)if(d.pins[u.id]&&u.ts.includes(n))engine.release(u.id);}
     if(dialog==="공통수업 배정")for(const a of grades(target[0]))d.off[a][target[1]]=v("name");
     if(dialog==="일괄 설정"){
      if(!active.length)throw Error("수업 요일을 선택하세요.");
      for(const [id] of lost)engine.release(id);
      for(const i of removed)for(const o of d.off)for(let p=0;p<20;p++)if(o[i*20+p]!=="–")delete o[i*20+p];
      setActive(undefined);d.weekdays=active;d.nd=Math.max(...active)+1;d.start=v("start");d.periods=numeric(v("0"),15,1);d.duration=numeric(v("1"),180,1);
      d.rest=numeric(v("2"),120);d.lunch=numeric(v("3"),180);d.noon=d.noon.map(()=>numeric(v("4"),d.periods));d.times={};
      if(+times(d,0,d.periods-1).split("~")[1].split(":")[0]>=24)throw Error("하루 일과 시간을 초과합니다.");
     }
     open("");
    });
   }}>
    {dialog==="공통 조건"&&["일일 최대","최대 연속","주간 첫 교시 최대"].map((v,i)=><label key={v}>{v}<input type="number" name={String(i)} defaultValue={s.limits[i]}/></label>)}
    {dialog==="선택 교사 초기화"&&<p>선택한 교사의 시간 조건과 연결된 고정 수업을 해제합니다.</p>}
    {dialog==="공통수업 배정"&&<label>공통 과목<input required name="name" pattern=".*\S.*" list="shared-lessons"/><datalist id="shared-lessons">{["자율활동","동아리활동","진로활동","스포츠클럽"].map(n=><option key={n}>{n}</option>)}</datalist></label>}
    {dialog==="일괄 설정"&&<><div className="text-sm">수업 요일<div className="lab-days" role="group" aria-label="수업 요일">{days.map((name,i)=><button key={name} type="button" aria-pressed={active.includes(i)} onClick={()=>setActive(active.includes(i)?active.filter(v=>v!==i):[...active,i].sort())}>{name}</button>)}</div></div><label>최대 교시 수<input type="number" required name="0" defaultValue={s.periods}/></label><label>시작 시간<input type="time" required name="start" defaultValue={s.start}/></label>
     {["최대 교시 수","수업 시간(분)","쉬는 시간(분)","점심시간(분)","점심 직전 교시"].map((n,i)=>i>0&&<label key={n}>{n}<input type="number" required name={String(i)} defaultValue={[s.periods,s.duration,s.rest,s.lunch,s.noon[0]][i]}/></label>)}</>}
    <div className="flex justify-end gap-2">
     {dialog!=="일괄 설정"&&<Button variant="outline" type="button" onClick={()=>open("")}>취소</Button>}
     <Button type="submit" className={dialog==="일괄 설정"?"w-full":undefined}>적용</Button>
    </div>
   </form>
 );}
 return <div className="flex-1 overflow-auto p-4">
  {teacher?<div className="lab-teachers">
   <aside><Button size="sm" variant="ghost" onClick={()=>open("공통 조건")}>공통 조건</Button>
    <SearchField compact aria-label="교사명 또는 과목 검색" placeholder="교사명 또는 과목" value={query} onValueChange={filter}/>
    <div className="lab-person">{["교사명","과목","시수","불가","기피","고정"].map(h=><span key={h}>{h}</span>)}</div>
    {names.map(n=><button key={n} className="lab-person" aria-pressed={selected===n} onClick={()=>{pick(n);document.getElementById("teacher-"+n)?.scrollIntoView({block:"start"});}}>
     <span>{n}</span><span>{s.rows.filter(r=>r.t===n).map(r=>r.s).join(", ")}</span><span>{m.units.filter(u=>u.ts.includes(n)).length}</span>
     {[1,2].map(v=><span key={v}>{m.slots.filter(k=>s.ban[n]?.[k]===v).length||"–"}</span>)}<span>{m.slots.filter(k=>pin(n,k)).length||"–"}</span></button>)}</aside>
   <div className="lab-review-main">
    <div className="flex items-center gap-2">
    {["불가","기피"].map((v,i)=><Button key={v} size="sm" variant="ghost" aria-pressed={!chosen&&mode===i+1} onClick={()=>{choose("");setMode(i+1);}}>{v}</Button>)}
    <span className="text-xs">담당 수업을 선택하거나 끌어서 고정 · ×로 해제</span></div>
    <div className="lab-review-scroll"><div className="lab-grades">{names.map(n=><div key={n} id={"teacher-"+n}>{panel(-1,n)}</div>)}</div></div>
   </div>
  </div>:<div className="lab-week">
   <aside className="lab-options lab-bulk"><h2>일괄 설정</h2>{settings("일괄 설정")}
   </aside>
   <div className="lab-grades">{[-1,0,1,2].map(g=>panel(g,""))}</div>
  </div>}
  {menu.popup}
  {modal?<Modal description={dialog==="선택 교사 초기화"?"초기화할 조건을 확인하세요.":undefined} title={dialog} open onOpenChange={v=>{if(!v)open("");}} trackFormChanges={false}>
   {settings(dialog)}
  </Modal>:<Drawer title={dialog.startsWith("구성 · ")?"연결된 수업":dialog||"설정"} open={!!dialog} onOpenChange={v=>{if(!v)open("");}} className="lab-drawer" trackFormChanges={false}>
   {dialog.startsWith("구성 · ")?m.units.find(u=>u.id===dialog.slice(5))?.raw.map(key=><p key={key}>{m.options[key]}</p>):dialog&&settings(dialog)}
  </Drawer>}
 </div>;
}
