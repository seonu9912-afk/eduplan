"use client";
import {RibbonTabs,SheetMark} from "./ribbon-parts";
import {Modal} from "@/components/common";
import {useSlotMenu} from "./slot-menu";
import "../daily-number.css";
import {bellAt} from "@/lib/lab/operations";
import {SearchField} from "@/components/ui/search-field";
import {useMemo,useRef,useState} from "react";
import {CalendarPlus,CalendarX,ChevronLeft,ChevronRight,Copy,Download,History,Maximize,Minimize,Printer,Redo2,Settings2,Undo2} from "lucide-react";
import {compactDailySubject,dailyGoals,type DailyGoal} from "@/lib/daily-search";
import {adjustments,exclusion,ledger,off,weekSlots,type Action} from "@/lib/lab/daily";
import {days} from "@/lib/lab/planner.js";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {ToolbarGroup,ToolbarIconButton} from "@/components/ui/page-toolbar";
import {ReaderViewSegment} from "../reader-controls";
import {toast} from "@/lib/toast-store";
import {conflicts,schedule,views,when,type View,type Lesson} from "@/lib/lab/timetable";
import {currentPlan,revise,shift,type Plan,type Book} from "@/lib/lab/timetable";

function columnName(n:number):string{
 return (n>26?columnName(Math.floor((n-1)/26)):"")+String.fromCharCode(65+(n-1)%26);
}
const axes=Object.keys(views) as View[];
function describe(l:Lesson,week:string,n=7){
  return [shift(week,Math.floor(l.slot/n)).slice(5),when(l.slot,n),l.subject,l.teacher,l.group,l.room,l.club].filter(Boolean).join(" · ");
}
const modes=["교환","자동 조정","보결"] as const;
type Mode=typeof modes[number];
type Snapshot={items:Lesson[];excluded:string[]};
export function DailyEditor({book,applied,toggle,plan,week,original,wide,expand,width,height,setWidth,setHeight,first,last,save,pick:jump}:{
 book:Book;applied:boolean;toggle:()=>void;plan:Plan;week:string;original?:Plan;wide:boolean;expand:(v:boolean)=>void;
 width:number;height:number;setWidth:(v:number)=>void;setHeight:(v:number)=>void;first:string;last:string;save:(b:Book)=>void;pick:(date:string)=>void;
}){
 const {items,roster}=plan,n=roster.periods??7;
 const [query,search]=useState(""),[axis,switchTo]=useState<View>("teacher");
 const [ids,select]=useState<string[]>([]),[mode,setMode]=useState<Mode>();
 const [goal,prefer]=useState<DailyGoal>("preserve"),[index,choose]=useState(0);
 const [folded,fold]=useState(false),[tab,setTab]=useState("일과 작업");
 const [warning,warn]=useState(false);
 const [live,paint]=useState<string[]>([]);
 const [who,filter]=useState("");
 const [dialog,open]=useState(""),[mark,highlight]=useState<number>();
 const [cell,point]=useState<{name:string;slot:number}>();
 const [range,limit]=useState(0);
 const [collapsed,collapse]=useState(false);
 const [past,back]=useState<Snapshot[]>([]),[future,forward]=useState<Snapshot[]>([]);
 const menu=useSlotMenu();
 const [cells,setCells]=useState<string[]>([]);
 const drag=useRef<{name:string;slot:number}|null>(null);
 const panel=useRef<HTMLDivElement>(null),workspace=useRef<HTMLDivElement>(null);
 const excluded=useMemo(()=>book.excluded?.[week]??[],[book,week]);
 const slots=useMemo(()=>weekSlots(plan,week,first,last),[plan,week,first,last]);
 const visible=slots.filter(k=>range<=0||Math.floor(k/n)+1===range);
 const following=useMemo(()=>Array.from({length:Math.max(0,-range)},(_,i)=>shift(week,7*(i+1))).flatMap(date=>{
  const next=currentPlan(book,date);
  if(!next||date>last)return [];
  const period=next.roster.periods??7;
  const active=weekSlots(next,date,first,last);
  const cells=new Map<string,string[]>();
  for(const l of next.items){
   const key=exclusion(l[axis],l.slot);
   cells.set(key,[...cells.get(key)??[],compactDailySubject(l.subject)+" "+(axis==="group"?l.teacher:l.group)]);
  }
  return [{date,next,period,active,cells}];
 }),[book,range,axis,week,first,last]);
 const engine=useMemo(()=>adjustments(plan,slots,mode?[...excluded,...cells]:excluded,ids),[plan,slots,excluded,ids,cells,mode]);
 const selected=items.find(l=>l.id===ids[0]);
 const batch=ids.length>1||mode==="자동 조정";
 const candidates=useMemo(()=>!selected||!mode?[]:batch?engine.alternatives(goal,mode==="자동 조정"?"자동":mode):engine.direct(selected,mode==="보결"),[engine,mode,goal,selected,batch]);
 const preview=batch?candidates[index]:undefined;
 const displayed=preview?.next??items;
 const changes=useMemo(()=>ledger(original?.items??items,displayed),[original,items,displayed]);
 const nums=new Map(changes.map(c=>[c.id,c.number]));
 const rows=Array.from(new Set([...roster[axis],...following.flatMap(f=>f.next.roster[axis])])).filter(name=>!query||name.includes(query)||[...items,...displayed,...following.flatMap(f=>f.next.items)].some(l=>l[axis]===name&&[l.teacher,l.group,l.subject,l.room,l.club].some(v=>v.includes(query))));
 const collision=useMemo(()=>conflicts(items,roster.capacity),[items,roster.capacity]);
 function reset(){setCells([]);drag.current=null;select([]);setMode(undefined);point(undefined);choose(0);highlight(undefined);paint([]);warn(false);}
 function commit(state:Snapshot,remember=true){

  if(remember){back([...past.slice(-59),{items,excluded}]);forward([]);}
  const next=state.items===items?book:revise(book,{...plan,items:state.items},week);
  save({...next,confirmed:{...book.confirmed,[week]:false},excluded:{...book.excluded,[week]:state.excluded}});
  reset();open("");collapse(false);filter("");workspace.current?.focus({preventScroll:true});
 }
 function history(undo:boolean){
  const source=undo?past:future,next=source.at(-1);
  if(next){(undo?back:forward)(source.slice(0,-1));(undo?forward:back)([...(undo?future:past),{items,excluded}]);commit(next,false);}
 }
 function apply(a:Action){
  commit({items:a.next,excluded:mode==="교환"?excluded:[...new Set([...excluded,...cells,...items.filter(l=>ids.includes(l.id)).map(l=>exclusion(l.teacher,l.slot))])]});
 }
 function act(m:Mode){
  collapse(false);filter("");
  warn(true);setMode(m);choose(0);highlight(undefined);limit(0);search("");
  if(m==="보결"||axis==="room"||axis==="club")switchTo("teacher");
 }
 const slotText=(l?:Lesson)=>l?shift(week,Math.floor(l.slot/n)).slice(5)+" "+when(l.slot,n)+" "+l.teacher:"—";
 const report=changes.filter(c=>!who||[c.a?.teacher,c.b?.teacher].includes(who)).map(c=>[String(c.number),c.kind.replace("연쇄 조정","자동 조정"),(c.a??c.b)!.subject+" "+(c.a??c.b)!.group,slotText(c.a),slotText(c.b)]);
 const head=["번호","구분","수업","변경 전","변경 후"];
 function csv(){
  const text=[head,...report].map(r=>r.map(v=>'"'+v.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",text],{type:"text/csv;charset=utf-8"}));a.download=week+" 조정 대장.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);
 }
 async function outputTable(kind:"xlsx"|"print",log=false){
  try{
   const {output}=await import("./lab-output");
   const {fixedSheet}=await import("@/lib/dynamic-table");
   function project(current:Plan,date:string,visible:number[]){
   const n=current.roster.periods??7;
   const sheet=schedule(current.items,axis,width,height,{...current.roster,[axis]:rows},date);
   const columns=[0,...visible.map(v=>v+1)];
   const table={...sheet.table,columns:columns.map(i=>sheet.table.columns[i])};
   const grid={...sheet.grid,heads:sheet.grid.heads.map(h=>columns.map(i=>h[i])),spans:[sheet.grid.spans[0],...n>1?visible.filter(k=>k%n===0).map((_,i)=>({startRow:0,endRow:0,startColumn:i*n+1,endColumn:i*n+n})):[]],style:(i:number,j:number)=>sheet.grid.style(i,columns[j])};
   return {table,grid,label:date+" 일과 작업표"};
   }
   const current=project({...plan,items:displayed},week,visible);
   const source=log?{label:week+" 조정 대장",table:fixedSheet(head.map((name,i)=>({id:String(i),name,width:i<2?80:210})),report.map((r,i)=>({id:String(i),cells:Object.fromEntries(r.map((v,j)=>[String(j),v]))})))}:following.length?[current,...following.map(f=>project(f.next,f.date,f.active))]:current;
   await output(source,{row:0,col:0,end:0,right:0,address:"A1"},{scope:"sheet",includeHead:true,email:false,rights:false,widthOnly:false,landscape:true,fit:true,repeat:true,paper:"A4",margin:10},kind);
  }catch{toast.error("출력에 실패했습니다.");}
 }
 function number(num:number,before=false,detail?:Lesson){
  return <button className="daily-sheet-group-number daily-no" data-group-color={(num-1)%8+1} data-before={before}
   title={detail?describe(detail,week,n):undefined} aria-label={num+"번 조정 강조"+(detail?before?" 출발":" 도착":"")} aria-pressed={mark===num}
   onClick={()=>{open("변경 내역");highlight(mark===num?undefined:num);filter("");collapse(false);requestAnimationFrame(()=>panel.current?.querySelector('[data-number="'+num+'"]')?.scrollIntoView({block:"nearest"}));}}>{num}</button>;
 }
 function pick(name:string,k:number,l?:Lesson,multi=false,target?:Action){
  if(preview)return;
  if(target){apply(target);return;}
  if(mode){toast.info("강조된 후보를 선택하거나 조정을 취소하세요.");return;}
  if(axis==="teacher"){
   const key=exclusion(name,k);
   chooseCells(multi?cells.includes(key)?cells.filter(v=>v!==key):[...cells,key]:[key]);
   return;
  }
  point({name,slot:k});highlight(undefined);
  if(!l||!engine.editable(l)){select([]);if(l)toast.info("고정·구성 수업은 개별 조정할 수 없습니다.");return;}
  select(multi?ids.includes(l.id)?ids.filter(v=>v!==l.id):[...ids,l.id]:[l.id]);
 }
 function chooseCells(keys:string[]){
  setCells(keys);highlight(undefined);
  const [name,slot]=keys.length===1?JSON.parse(keys[0]):[];
  point(name?{name,slot}:undefined);
  select(items.filter(l=>keys.includes(exclusion(l.teacher,l.slot))&&engine.editable(l)).map(l=>l.id));
 }
 function block(keys:string[],remove=false){
  const next=new Set(excluded);
  for(const key of keys)if(remove)next.delete(key);else next.add(key);
  commit({items,excluded:[...next]});

 }
 function rectangle(name:string,slot:number){
  const start=drag.current;
  if(!start)return [];
  const a=rows.indexOf(name),b=rows.indexOf(start.name);
  return rows.slice(Math.min(a,b),Math.max(a,b)+1).filter(t=>roster.teacher.includes(t))
   .flatMap(t=>visible.filter(v=>(v-slot)*(v-start.slot)<=0).map(v=>exclusion(t,v)));
 }
 function finish(name:string,slot:number,multi:boolean){
  const keys=rectangle(name,slot);
  drag.current=null;paint([]);
  if(keys.length>1)chooseCells([...new Set([...multi?cells:[],...keys])]);
 }
 const pendingLessons=items.filter(l=>excluded.includes(exclusion(l.teacher,l.slot)));
 function solve(){
  reset();select(pendingLessons.map(l=>l.id));act("자동 조정");
 }
 const byCell=new Map<string,Lesson[]>();
 for(const l of displayed){const key=exclusion(l[axis],l.slot);byCell.set(key,[...byCell.get(key)??[],l]);}
 const daysShown=visible.filter(k=>k%n===0).map(k=>k/n);
 const available=cell&&!(axis==="teacher"&&excluded.includes(exclusion(cell.name,cell.slot)))&&roster[axis].includes(cell.name)&&!byCell.has(exclusion(cell.name,cell.slot));
 const pending=pendingLessons.length>0;
 const unavailable=new Set([...excluded,...cells]);
 const shortages=[...new Set(items.filter(l=>ids.includes(l.id)).map(l=>l.slot))].flatMap(slot=>{
  const required=new Set(items.filter(l=>l.slot===slot).map(l=>l.teacher)).size;
  const available=roster.teacher.filter(t=>!unavailable.has(exclusion(t,slot))).length;
  return required>available?[when(slot,n)+" · 현재 수업에 필요한 교사 "+required+"명, 배정 가능 "+available+"명"]:[];
 });
 const painted=new Set(live.length?live:cells);
 function outline(r:number,k:number){
  const edge=(row:number,col:number)=>painted.has(exclusion(rows[row],col))?"0":"2px";
  return {"--selection":[edge(r-1,k),edge(r,k+1),edge(r+1,k),edge(r,k-1)].join(" ")} as React.CSSProperties;
 }
 return <div className="lab-day" ref={workspace} tabIndex={-1} onKeyDown={e=>{
  if((e.target as HTMLElement).closest("input,select,textarea,[role=dialog]"))return;
  if(e.key==="Escape")reset();
  if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())){e.preventDefault();history(e.key.toLowerCase()==="z"&&!e.shiftKey);}
 }}>
  {menu.popup}
  <div className="lab-ribbon">
  <RibbonTabs folded={folded} toggle={()=>fold(!folded)}><ReaderViewSegment variant="page" label="편집 메뉴" value={tab}
   options={["홈","서식","보기","파일","일과 작업"].map(value=>({value,label:value,disabled:value==="서식"}))}
   onChange={v=>{setTab(v);fold(false);}}/></RibbonTabs>
  {!folded&&<div className="lab-tools day-ribbon">
  {(tab==="일과 작업"||tab==="홈")&&<>
   <SearchField compact aria-label="교원·학급·과목 검색" placeholder="교원·학급·과목" value={query} onValueChange={v=>{search(v);point(undefined);}}/>
   <select aria-label="조회 범위" value={range} onChange={e=>{limit(+e.target.value);point(undefined);}}><option value={0}>1주</option>
    {[1,2].filter(i=>shift(week,i*7)<=last).map(i=><option key={i} value={-i}>{i+1}주</option>)}
    {slots.filter(k=>k%n===0).map(k=><option key={k} value={k/n+1}>{days[k/n]}요일</option>)}</select>
   <ToolbarGroup>
    <ToolbarIconButton aria-label="실행 취소" disabled={!past.length} onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
    <ToolbarIconButton aria-label="다시 실행" disabled={!future.length} onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
   </ToolbarGroup></>}
   {tab==="일과 작업"&&<><ToolbarGroup>
    {modes.map(m=><ToolbarIconButton key={m} aria-label={m} disabled={!selected} aria-pressed={m===mode} onClick={()=>act(m)}><SheetMark kind={m}/></ToolbarIconButton>)}
    <ToolbarIconButton aria-label="수업 추가" disabled={!available||!!mode} onClick={()=>open("수업 추가")}><CalendarPlus/></ToolbarIconButton>
    <ToolbarIconButton aria-label="수업 취소" disabled={ids.length!==1||!!mode} onClick={()=>open("수업 취소")}><CalendarX/></ToolbarIconButton>
   </ToolbarGroup>
   <ToolbarGroup>
    <ToolbarIconButton aria-label="변경 내역" onClick={()=>open("변경 내역")}><History/></ToolbarIconButton>
    <ToolbarIconButton aria-label="변경 이력" onClick={()=>open("변경 이력")}><History/></ToolbarIconButton>
   </ToolbarGroup>
   <Button size="sm" disabled={applied||!!collision.size||pending||!!mode} onClick={toggle}>{applied?"반영 완료":"변경 확정"}</Button></>}
   {tab==="보기"&&<>
    <ToolbarIconButton aria-label="행 높이·열 너비" onClick={()=>open("표 크기")}><Settings2/></ToolbarIconButton>
    <ToolbarIconButton aria-label="전체 화면" onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
   </>}
   {tab==="파일"&&<>
    <ToolbarIconButton aria-label="주간표 엑셀 다운로드" onClick={()=>outputTable("xlsx")}><Download/></ToolbarIconButton>
    <ToolbarIconButton aria-label="주간표 인쇄" onClick={()=>outputTable("print")}><Printer/></ToolbarIconButton>
   </>}
  </div>}</div>
  <div className="lab-day-tools text-xs">
   <span>{applied?"반영":"미반영"}</span>
   {selected?<><b>{selected.subject} {selected.group} · {slotText(selected)} {ids.length>1&&"외 "+(ids.length-1)+"건"}</b>

    {mode&&batch?<>
     <select aria-label="조정 우선순위" value={goal} onChange={e=>{prefer(e.target.value as DailyGoal);choose(0);}}>{Object.entries(dailyGoals).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select>
     {preview&&<><ToolbarIconButton aria-label="이전 조정안" disabled={!index} onClick={()=>choose(index-1)}><ChevronLeft/></ToolbarIconButton>
      {index+1} / {candidates.length}안 · {ids.length-(preview.unresolved?.length??0)}/{ids.length} 해결 · {preview.kind.replaceAll("연쇄 조정","자동 조정")}
      {preview.limited&&<span>탐색 한도 도달</span>}
      {!!preview.unresolved?.length&&<span role="status">미해결 {preview.unresolved.map(l=>slotText(l)+" "+l.group).join(", ")}</span>}
      <ToolbarIconButton aria-label="다음 조정안" disabled={index+1===candidates.length} onClick={()=>choose(index+1)}><ChevronRight/></ToolbarIconButton>
      <Button size="sm" onClick={()=>apply(preview)}>{preview.unresolved?.length?"해결분 적용":"적용"}</Button></>}
    </>:mode&&<span>가능 {candidates.length}건</span>}
    {mode&&!candidates.length&&<span>이번 주 탐색 범위에서 조정안을 찾지 못했습니다. {mode==="교환"&&"자동 조정을 시도하세요."}</span>}</>:<span>{collision.size?"중복 수업 "+collision.size+"건 · 취소 또는 이전 초안을 확인하세요.":pending?"배정 불가 교시의 수업을 먼저 조정하세요.":"교시 선택 · Ctrl 또는 드래그로 여러 칸 선택 · 우클릭으로 배정 불가"}</span>}
   {!mode&&pending&&<Button size="sm" onClick={solve}>대체 수업 찾기</Button>}
   {(selected||cells.length>0)&&<Button size="sm" variant="ghost" onClick={reset}>취소</Button>}
  </div>
  <div className="lab-day-scroll" onPointerLeave={()=>{drag.current=null;paint([]);}}><table aria-label="일과 작업표" style={{minWidth:120+(visible.length+following.reduce((sum,f)=>sum+f.active.length,0))*width}}>
   <thead><tr><th>A</th>{Array.from({length:visible.length+following.reduce((sum,f)=>sum+f.active.length,0)},(_,i)=><th key={i}>{columnName(i+2)}</th>)}</tr><tr><th rowSpan={2}>{views[axis]}</th>{daysShown.map(d=><th className={axis==="group"?"":"day-end"} colSpan={n} key={d}>{days[d]} · {shift(week,d).slice(5)}</th>)}
    {following.flatMap(f=>f.active.filter(k=>k%f.period===0).map(k=><th key={f.date+k} colSpan={f.period}>
     <button title="이 주로 이동하여 조정" onClick={()=>jump(f.date)}>{days[k/f.period]} · {shift(f.date,k/f.period).slice(5)} ↗</button></th>))}</tr>
   <tr>{visible.map(k=><th className={axis!=="group"&&k%n===n-1?"day-end":""} key={k}>{k%n+1}</th>)}{following.flatMap(f=>f.active.map(k=><th key={f.date+k}>{k%f.period+1}</th>))}</tr></thead>
   <tbody>{rows.map((name,r)=><tr key={name} style={{height}}>
    <th><small>{r+1}</small> {name} · {displayed.filter(l=>l[axis]===name&&visible.includes(l.slot)).length}</th>
    {visible.map(k=>{
     if(!roster[axis].includes(name))return <td key={k} data-state="off"/>;
     const key=exclusion(name,k),list=byCell.get(key)??[];
     const before=axis==="group"?undefined:changes.find(({a})=>a?.[axis]===name&&a.slot===k)?.a;
     const blocked=axis==="teacher"&&excluded.includes(key);
     const group=axis==="group"?name:list[0]?.group;
     const g=Number(group?.split("-")[0])-1;
     const time=plan.bell&&g>=0?bellAt(book,plan.bell,shift(week,Math.floor(k/n)),g,k%n):"";
     const target=candidates.find(c=>c.target?.[axis]===name&&c.target.slot===k);
     const active=live.length?live.includes(key):!preview&&(cells.includes(key)||cell?.slot===k&&cell.name===name||list.some(l=>ids.includes(l.id)));
     const unused=axis==="group"?off(plan,name,k)==="–":roster.group.every(t=>off(plan,t,k)==="–");
     const unresolved=(preview?.unresolved??pendingLessons).some(l=>list.includes(l))||!!mode&&!candidates.length&&list.some(l=>ids.includes(l.id));
     const status=unresolved?"error":active?"active":target?mode:unused?"off":list.some(l=>collision.has(l.id))?"error":"";
     const selection=cells.includes(key)?cells:[key];
     const old=before&&!list.length;
     return <td key={k} className={axis!=="group"&&k%n===n-1?"day-end":""} title={time}
      onPointerEnter={e=>{if(drag.current&&e.buttons===1)paint(rectangle(name,k));}} data-state={status} data-picked={active} style={active?outline(r,k):undefined} tabIndex={-1}
      onContextMenu={e=>{
       if(mode||axis!=="teacher")return;
       chooseCells(selection);
       menu.show(e,[
        {label:"배정 불가",disabled:selection.every(v=>excluded.includes(v)),run:()=>block(selection)},
        {label:"배정 불가 해제",disabled:!selection.some(v=>excluded.includes(v)),run:()=>block(selection,true)}
       ]);
      }}
      onPointerDown={e=>{drag.current=null;if(!mode&&axis==="teacher"&&!e.button&&!(e.target as HTMLElement).closest(".daily-no"))drag.current={name,slot:k};}}
      onPointerCancel={()=>{drag.current=null;paint([]);}}
      onPointerUp={e=>{if(!e.button)finish(name,k,e.ctrlKey||e.metaKey);}}>
      {(blocked||unresolved)&&<span className="lab-ban">{unresolved?"미해결":"불가"}</span>}
      {(before||list.length>0)?(old?[before]:list).map((l,i)=>{
       const from=i===0&&before?nums.get(before.id):undefined,to=old?undefined:nums.get(l.id);
       const label=<><strong>{compactDailySubject(l.subject)}</strong><span>{axis==="group"?l.teacher:l.group}</span></>;
       return <div key={l.id} className="daily-entry" data-cover={!old&&changes.some(c=>c.id===l.id&&c.a&&c.a.teacher!==l.teacher)} data-selected={!!mark&&(mark===from||mark===to)}>
        <button className="daily-label" title={describe(l,week,n)+(l.fixed?" · 고정":"")+" "+time}
         onClick={e=>pick(name,k,old?undefined:l,e.ctrlKey||e.metaKey,target)}>
         {old?<del>{label}</del>:label}
        </button>
        <div className="daily-numbers">{from&&number(from,true,before)}{to&&number(to,false,l)}</div>
       </div>;
      }):<button disabled={unused} className="daily-empty" aria-label={name+" "+when(k,n)+(target?" "+target.kind+" 가능":" 빈칸")} onClick={e=>pick(name,k,undefined,e.ctrlKey||e.metaKey,target)}>{unused?"수업없음":target?.kind}</button>}
     </td>;
    })}
    {following.flatMap(f=>f.active.map(k=><td key={f.date+k} className="lab-following">
     <button className="daily-empty" title="이 주로 이동하여 조정" onClick={()=>jump(f.date)}>{f.cells.get(exclusion(name,k))?.join(" · ")??((axis==="group"?off(f.next,name,k)==="–":f.next.roster.group.every(g=>off(f.next,g,k)==="–"))?"수업없음":"")}</button>
    </td>))}
   </tr>)}</tbody>
  </table>{!rows.length&&<p>조회 결과가 없습니다.</p>}</div>
  <ReaderViewSegment label="시간표 보기" variant="page" value={axis} onChange={v=>{reset();switchTo(v);search("");}}
   options={axes.filter(k=>roster[k].length).map(value=>({value,label:views[value]}))}/>
  <Modal description="미해결 수업을 확인하고 교사나 교시 조건을 조정하세요." open={warning&&!!mode&&(!candidates.length||!!preview?.unresolved?.length)} onOpenChange={warn} title={preview?.limited?"탐색 한도에 도달했습니다":shortages.length?"현재 인원으로 동시 배정이 불가능합니다":"현재 조건에서 전체 조정안을 찾지 못했습니다"}>
   {shortages.map(v=><p key={v}>{v}</p>)}
   <p>선택 {ids.length}건 · 미해결 {preview?.unresolved?.length??ids.length}건</p>
   {(preview?.unresolved??items.filter(l=>ids.includes(l.id))).map(l=><p key={l.id}>{describe(l,week,n)}</p>)}
   {!candidates.length&&mode!=="교환"&&cells.some(k=>!excluded.includes(k))&&<Button onClick={()=>block(cells)}>배정 불가로 남기기</Button>}
   <Button onClick={()=>warn(false)}>확인</Button>
  </Modal>
  <Drawer open={dialog==="변경 내역"} title="변경 내역" onOpenChange={v=>{if(!v)open("");}} trackFormChanges={false} className="lab-drawer">
  <div className="lab-log" ref={panel}>
   <div className="lab-day-tools">
    <Button variant="ghost" size="sm" aria-expanded={!collapsed} onClick={()=>collapse(!collapsed)}>변경 내역 · {new Set(nums.values()).size}건 ({preview?"미리보기":applied?"확정":"미확정"})</Button>
    <select aria-label="안내 대상 교원" value={who} onChange={e=>filter(e.target.value)}><option value="">전체 교원</option>{roster.teacher.map(t=><option key={t}>{t}</option>)}</select>
    <ToolbarIconButton aria-label="안내문 복사" disabled={!applied||!report.length} onClick={async()=>{
     try{await navigator.clipboard.writeText("[수업 변경 안내]\n"+report.map(r=>r.slice(0,3).join(" · ")+" "+r[3]+" → "+r[4]).join("\n"));toast.success("안내문을 복사했습니다.");}catch{toast.error("클립보드 권한을 확인하세요.");}
    }}><Copy/></ToolbarIconButton>
    <ToolbarIconButton aria-label="대장 CSV 저장" disabled={!report.length} onClick={csv}><Download/></ToolbarIconButton>
    <ToolbarIconButton aria-label="대장 인쇄" disabled={!report.length} onClick={()=>outputTable("print",true)}><Printer/></ToolbarIconButton>
   </div>
   {!collapsed&&<table><thead><tr>{head.map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>
   {report.map(([id,...values],i)=><tr key={i} data-number={id} data-selected={mark===+id}><td>{number(+id)}</td>{values.map((v,j)=><td key={j}>{v}</td>)}</tr>)}
   </tbody></table>}
  </div></Drawer>
  <Drawer open={!!dialog&&dialog!=="변경 내역"} title={dialog||"시간표"} onOpenChange={v=>{if(!v)open("");}} trackFormChanges={false} className="lab-drawer">
   {dialog==="수업 추가"&&cell&&<form className="lab-options" onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget),v=(k:string)=>String(f.get(k)??"").trim();
    const lesson={id:crypto.randomUUID(),subject:v("subject"),group:v("group"),teacher:v("teacher"),club:v("club"),room:v("room"),fixed:false,slot:cell.slot};
    if(lesson[axis]!==cell.name)return toast.error("선택한 행의 정보를 확인하세요.");
    if(!lesson.subject)return toast.error("과목을 입력하세요.");
    try{apply(engine.apply(items,[lesson],"보강"));}catch(e){toast.error((e as Error).message);}
   }}>
    <b>{when(cell.slot,n)}</b>
    <label>과목<input name="subject" required/></label>
    {axes.map(k=><label key={k}>{views[k].slice(0,-1)}
     <select name={k} defaultValue={k===axis?cell.name:undefined} required={k==="group"||k==="teacher"}>
      {(k==="room"||k==="club")&&<option value="">없음</option>}
      {roster[k].filter(v=>k!==axis||v===cell.name).map(v=><option key={v}>{v}</option>)}
     </select></label>)}
    <Button type="submit">수업 추가</Button>
   </form>}
   {dialog==="수업 취소"&&selected&&<div className="lab-options"><p>{describe(selected,week,n)}</p><Button onClick={()=>commit({items:items.filter(l=>l.id!==selected.id),excluded})}>결강 처리</Button></div>}
   {dialog==="변경 이력"&&<div className="lab-options">
    {!book.batches?.length&&<p>저장된 확정 이력이 없습니다.</p>}
    {book.batches?.slice().reverse().map(b=><fieldset key={b.at}><legend>{b.date} 주 · {new Date(b.at).toLocaleString("ko-KR")} 확정</legend>
     {ledger(b.original.items,b.items).map(c=><p key={c.id}>{c.number}. {c.kind.replace("연쇄 조정","자동 조정")} {(c.a??c.b)?.subject} · {slotTextFor(c.a,b.date,b.original)} → {slotTextFor(c.b,b.date,b.original)}</p>)}
     {b.date===week&&JSON.stringify(b.original.roster)===JSON.stringify(original?.roster)&&<Button onClick={()=>commit({items:b.items,excluded:b.excluded??[]})}>초안으로 복원</Button>}
    </fieldset>)}
   </div>}
   {dialog==="표 크기"&&<div className="lab-options">
    <label>열 너비 {width}px<input type="range" min="36" max="130" value={width} onChange={e=>setWidth(+e.target.value)}/></label>
    <label>행 높이 {height}px<input type="range" min="36" max="100" value={height} onChange={e=>setHeight(+e.target.value)}/></label>
   </div>}
  </Drawer>
 </div>;
}
function slotTextFor(l:Lesson|undefined,date:string,plan:Plan){return l?describe(l,date,plan.roster.periods):"—";}
