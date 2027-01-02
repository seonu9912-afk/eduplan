"use client";
import {WorkSidebarLayout} from "@/components/ui/work-sidebar";
import {operationStages as stages} from "../operation-stages";
import {Hours,Special} from "./operations";
import {bellAt,termRange} from "@/lib/lab/operations";
import {SearchField} from "@/components/ui/search-field";
import {Planner} from "./planner";
import type {Semester} from "@/lib/lab/planner.js";
import {useEffect,useMemo,useRef,useState} from "react";
import {CalendarPlus,CalendarX,ChevronLeft,ChevronRight,Copy,Download,History,Maximize,Minimize,Printer,Redo2,Settings2,Trash2,Undo2,UserRoundX} from "lucide-react";
import {compactDailySubject,dailyGoals,type DailyGoal} from "@/lib/daily-search";
import {adjustments,exclusion,ledger,off,weekSlots,type Action} from "@/lib/lab/daily";
import {days} from "@/lib/lab/planner.js";
import "../reader-controls.css";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {ToolbarGroup,ToolbarIconButton} from "@/components/ui/page-toolbar";

import {ReaderPeriodDialog,ReaderPeriodNavigator,ReaderViewSegment} from "../reader-controls";
import {toast} from "@/lib/toast-store";
import {conflicts,resources,schedule,views,when,type View,type Lesson} from "@/lib/lab/timetable";

import {readDraft,writeDraft,type LocalDraft} from "@/lib/draft-storage";
import {currentPlan,revise,shift,monday,type Plan,type Book} from "@/lib/lab/timetable";
import "./lab-sheet.css";

type Props={userId:string;workspaceId:string;year?:number|null;manage:boolean};
const axes=Object.keys(views) as View[];
function today(){
  return new Date(Date.now()+9*3600000).toISOString().slice(0,10);
}
function describe(l:Lesson,week:string,n=7){
  return [shift(week,Math.floor(l.slot/n)).slice(5),when(l.slot,n),l.subject,l.teacher,l.group,l.room,l.club].filter(Boolean).join(" · ");
}
export function TimetableLab(props:Props){
  const d=today(),year=props.year??Number(d.slice(0,4))-(d.slice(5,7)<"03"?1:0);
  return <Term key={[props.userId,props.workspaceId,year].join(":")} {...props} year={year}/>;
}
function Term(props:Props&{year:number}){
  const [term,setTerm]=useState("1");
  const storageKey=["lab-saved-v2","timetable",props.userId,props.workspaceId,props.year,term].join(":");
  return <Workspace key={storageKey} {...props} {...{term,setTerm,storageKey}}/>;
}
function Workspace({userId,workspaceId,year,manage,term,setTerm,storageKey}:Props&{
  year:number;term:string;setTerm:(t:string)=>void;storageKey:string;
}){
  const [book,setBook]=useState<Book&{semester?:Semester}>();
  const [state,status]=useState("불러오는 중");
  const [first,last]=termRange(year,term);
  const [stage,navigate]=useState("overview");
  const [anchor,pick]=useState(()=>today()>=first&&today()<=last?today():first);
  const date=monday(anchor);
  const [wide,expand]=useState(false);
  const [width,setWidth]=useState(66),[height,setHeight]=useState(52);
  const saved=useRef<LocalDraft<Book>|null>(null),queue=useRef(Promise.resolve());
  const [calendar,displayCalendar]=useState(false);

  const [confirm,ask]=useState(false);
  useEffect(()=>{
    let active=true;
    readDraft<Book>(storageKey,userId).then(record=>{
      if(!active)return;
      saved.current=record;
      setBook(record?.document??{plan:{items:[],roster:resources},weeks:{}});
      status(record?"기기에 저장됨":"이 기기에 자동 저장");
    }).catch(()=>{if(active)status("저장소를 열지 못했습니다. 브라우저 설정을 확인하세요.");});
    return ()=>{active=false;};
  },[storageKey,userId]);
  useEffect(()=>{
    function escape(e:KeyboardEvent){if(e.key==="Escape"&&!document.querySelector('[role="dialog"]'))expand(false);}
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[]);
  function save(document:Book&{semester?:Semester}){
    setBook(document);
    status("저장 중");
    const task=queue.current.then(async()=>{
      saved.current=await writeDraft({key:storageKey,userId,workspaceId,baseVersion:1,document},saved.current);
    }).catch(e=>{
      toast.error(e.message||"저장에 실패했습니다.");
      if(queue.current===task)status("저장 실패");
    });
    queue.current=task;
    void task.then(()=>{if(queue.current===task&&saved.current?.document===document)status("기기에 저장됨");});
  }
  const week=date;
  const plan=book&&currentPlan(book,week);
  const record=book?.weeks[date];
  const header=(title:string)=>
    <header className="lab-title">
      <h1 className="font-bold text-xl">{title}</h1>
      <select aria-label="학기" value={term} onChange={e=>setTerm(e.target.value)}>
        {["1","2"].map(t=><option key={t} value={t}>{year}학년도 {t}학기</option>)}
      </select>
      {manage&&stage!=="summary"&&<>
        <ReaderPeriodNavigator title={date+" ~ "+shift(date,(plan?.roster.dayCount??book?.semester?.nd??5)-1).slice(5)} previousLabel="이전 주" nextLabel="다음 주"
          previous={date>first?()=>pick(shift(date,-7)):undefined} next={shift(date,7)<=last?()=>pick(shift(date,7)):undefined}
          today={()=>pick(today())} todayDisabled={today()<first||today()>last} onTitleClick={()=>displayCalendar(true)}/>
        <ReaderPeriodDialog open={calendar} onOpenChange={displayCalendar} period="week" weekStyle="timetable"
          date={date<first?first:date} start={first} end={last} onSelect={v=>{pick(v);displayCalendar(false);}}/>
      </>}
      <span className="text-xs text-muted-foreground">{state}</span>
      {book&&state==="저장 실패"&&<Button size="sm" onClick={()=>save(book)}>다시 저장</Button>}
      {book&&manage&&stage==="overview"&&(record||book.confirmed?.[date])&&<Button size="sm"  onClick={()=>ask(true)}>
        이 주 초기화
      </Button>}
    </header>;
  if(!manage&&book)return <Planner {...{header,book,save,userId,wide,expand}}/>;
  if(!book)return <div className="lab-shell p-4">{state}</div>;
  const confirmed=book.confirmed?.[date];
  const snapshot=(next?:Plan)=>{
   const confirmed={...book.confirmed};
   if(next)confirmed[date]=true;else delete confirmed[date];
   const weeks={...book.weeks};
   if(next&&!weeks[date])weeks[date]={original:next,items:next.items};
   save({...book,weeks,confirmed,batches:next?[...book.batches??[],{date,at:new Date().toISOString(),original:weeks[date].original,items:next.items}]:book.batches});
  };
  return <WorkSidebarLayout title="시간표 관리" navLabel="시간표 관리 단계" className={wide?"lab-shell lab-wide":"lab-shell"} items={stages} value={stage} onChange={navigate}>
   <section className="lab-sheet tt-sheet" aria-label="시간표 관리">
    {header(stages.find(v=>v.id===stage)!.label)}
    {stage==="special"?<Special key={date} {...{book,save,first,last,week}} today={today()} anchor={anchor} pick={pick}/>:
     stage==="summary"&&book.published?<Hours {...{book,save,first,last}}/>:
     plan?<Editor key={week+String(!!confirmed)} {...{book,plan,week,wide,expand,width,height,setWidth,setHeight,first,last,save}}
      closed={!!confirmed} toggle={()=>snapshot(confirmed?undefined:plan)}
      original={record?.original??book.published}/>:
      <div className="p-6">시간표 편성의 시간표 확인에서 이번 학기의 기본 시간표를 적용하세요.</div>}
    <Drawer open={confirm} onOpenChange={ask} title="이 주 초기화" className="lab-drawer" trackFormChanges={false}>
      <div className="lab-options">
        <p>{date} 주의 변경과 실험실 확정을 지우고 최신 기본 시간표를 불러옵니다. 특별 시정표는 유지됩니다.</p>
        <Button onClick={()=>{
          const weeks={...book.weeks},confirmed={...book.confirmed};
          delete weeks[date];delete confirmed[date];
          save({...book,weeks,confirmed,excluded:{...book.excluded,[date]:[]}});ask(false);
        }}>확인</Button>
      </div>
    </Drawer>
   </section>
  </WorkSidebarLayout>;
}
const modes=["교환","연쇄 조정","보결"] as const;
const colors=["#2563eb","#7c3aed","#047857","#b45309","#0e7490","#be185d","#4338ca","#475569"];
type Mode=typeof modes[number];
type Snapshot={items:Lesson[];excluded:string[]};
function Editor({book,closed,toggle,plan,week,original,wide,expand,width,height,setWidth,setHeight,first,last,save}:{
 book:Book;closed:boolean;toggle:()=>void;plan:Plan;week:string;original?:Plan;wide:boolean;expand:(v:boolean)=>void;
 width:number;height:number;setWidth:(v:number)=>void;setHeight:(v:number)=>void;first:string;last:string;save:(b:Book)=>void;
}){
 const {items,roster}=plan,n=roster.periods??7;
 const [query,search]=useState(""),[axis,switchTo]=useState<View>("teacher");
 const [ids,select]=useState<string[]>([]),[mode,setMode]=useState<Mode>();
 const [goal,prefer]=useState<DailyGoal>("preserve"),[index,choose]=useState(0);
 const [exclude,excluding]=useState(false),[who,filter]=useState("");
 const [dialog,open]=useState(""),[mark,highlight]=useState<number>();
 const [cell,point]=useState<{name:string;slot:number}>();
 const [range,limit]=useState(0);
 const [collapsed,collapse]=useState(false);
 const [past,back]=useState<Snapshot[]>([]),[future,forward]=useState<Snapshot[]>([]);
 const drag=useRef<{name:string;slot:number}|null>(null);
 const panel=useRef<HTMLDivElement>(null);
 const excluded=useMemo(()=>book.excluded?.[week]??[],[book,week]);
 const slots=useMemo(()=>weekSlots(plan,week,first,last),[plan,week,first,last]);
 const visible=slots.filter(k=>!range||Math.floor(k/n)+1===range);
 const engine=useMemo(()=>adjustments(plan,slots,excluded,ids),[plan,slots,excluded,ids]);
 const selected=items.find(l=>l.id===ids[0]);
 const candidates=useMemo(()=>!selected||!mode?[]:mode==="연쇄 조정"?engine.alternatives(goal):engine.direct(selected,mode==="보결"),[engine,mode,goal,selected]);
 const preview=mode==="연쇄 조정"?candidates[index]:undefined;
 const displayed=preview?.next??items;
 const changes=useMemo(()=>ledger(original?.items??items,displayed),[original,items,displayed]);
 const nums=new Map(changes.map(c=>[c.id,c.number]));
 const rows=roster[axis].filter(name=>!query||name.includes(query)||[...items,...displayed].some(l=>l[axis]===name&&[l.teacher,l.group,l.subject,l.room,l.club].some(v=>v.includes(query))));
 const collision=useMemo(()=>conflicts(items,roster.capacity),[items,roster.capacity]);
 function reset(){select([]);setMode(undefined);point(undefined);choose(0);highlight(undefined);excluding(false);}
 function commit(state:Snapshot,remember=true){
  if(closed)return;
  if(remember){back([...past.slice(-59),{items,excluded}]);forward([]);}
  const next=state.items===items?book:revise(book,{...plan,items:state.items},week);
  save({...next,excluded:{...book.excluded,[week]:state.excluded}});
  reset();open("");collapse(false);filter("");
 }
 function history(undo:boolean){
  const source=undo?past:future,next=source.at(-1);
  if(next){(undo?back:forward)(source.slice(0,-1));(undo?forward:back)([...(undo?future:past),{items,excluded}]);commit(next,false);}
 }
 function apply(a:Action){commit({items:a.next,excluded});}
 function act(m:Mode){
  collapse(false);filter("");
  setMode(m);choose(0);highlight(undefined);limit(0);search("");
  if(m==="보결"||axis==="room"||axis==="club")switchTo("teacher");
 }
 const slotText=(l?:Lesson)=>l?shift(week,Math.floor(l.slot/n)).slice(5)+" "+when(l.slot,n)+" "+l.teacher:"—";
 const report=changes.filter(c=>!who||[c.a?.teacher,c.b?.teacher].includes(who)).map(c=>[String(c.number),c.kind,(c.a??c.b)!.subject+" "+(c.a??c.b)!.group,slotText(c.a),slotText(c.b)]);
 const head=["번호","구분","수업","변경 전","변경 후"];
 function csv(){
  const text=[head,...report].map(r=>r.map(v=>'"'+v.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",text],{type:"text/csv;charset=utf-8"}));a.download=week+" 조정 대장.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);
 }
 async function outputTable(kind:"xlsx"|"print",log=false){
  try{
   const {output}=await import("./lab-output");
   const {fixedSheet}=await import("@/lib/dynamic-table");
   const sheet=schedule(displayed,axis,width,height,{...roster,[axis]:rows},week);
   const columns=[0,...visible.map(v=>v+1)];
   const table={...sheet.table,columns:columns.map(i=>sheet.table.columns[i])};
   const grid={...sheet.grid,heads:sheet.grid.heads.map(h=>columns.map(i=>h[i])),spans:[sheet.grid.spans[0],...n>1?visible.filter(k=>k%n===0).map((_,i)=>({startRow:0,endRow:0,startColumn:i*n+1,endColumn:i*n+n})):[]],style:(i:number,j:number)=>sheet.grid.style(i,columns[j])};
   const source=log?{label:week+" 조정 대장",table:fixedSheet(head.map((name,i)=>({id:String(i),name,width:i<2?80:210})),report.map((r,i)=>({id:String(i),cells:Object.fromEntries(r.map((v,j)=>[String(j),v]))})))}:{table,grid,label:week+" 일과 작업표"};
   await output(source,{row:0,col:0,end:0,right:0,address:"A1"},{scope:"sheet",includeHead:true,email:false,rights:false,widthOnly:false,landscape:true,fit:true,repeat:true,paper:"A4",margin:10},kind);
  }catch{toast.error("출력에 실패했습니다.");}
 }
 function number(num:number,before=false){
  return <button className="daily-no" data-before={before} aria-label={num+"번 조정 강조"} aria-pressed={mark===num}
   style={{color:before?colors[(num-1)%8]:"#fff",borderColor:colors[(num-1)%8],backgroundColor:before?"transparent":colors[(num-1)%8]}}
   onClick={()=>{highlight(mark===num?undefined:num);collapse(false);requestAnimationFrame(()=>panel.current?.querySelector('[data-number="'+num+'"]')?.scrollIntoView({block:"nearest"}));}}>{num}</button>;
 }
 function pick(name:string,k:number,l?:Lesson,multi=false,target?:Action){
  if(closed||exclude||preview)return;
  if(target){apply(target);return;}
  if(mode){toast.info("강조된 후보를 선택하거나 조정을 취소하세요.");return;}
  point({name,slot:k});highlight(undefined);
  if(!l||!engine.editable(l)){select([]);if(l)toast.info("고정·구성 수업은 개별 조정할 수 없습니다.");return;}
  select(multi?ids.includes(l.id)?ids.filter(v=>v!==l.id):[...ids,l.id]:[l.id]);
 }
 function block(name:string,slot:number){
  const start=drag.current??{name,slot};drag.current=null;
  const next=new Set(excluded);
  for(const t of rows.filter((_,i)=>(i-rows.indexOf(name))*(i-rows.indexOf(start.name))<=0))for(const k of visible.filter(v=>(v-slot)*(v-start.slot)<=0)){
   const key=exclusion(t,k);
   if(start.name===name&&start.slot===slot&&next.has(key))next.delete(key);else next.add(key);
  }
  commit({items,excluded:[...next]});excluding(true);
 }
 const byCell=new Map<string,Lesson[]>();
 for(const l of displayed){const key=exclusion(l[axis],l.slot);byCell.set(key,[...byCell.get(key)??[],l]);}
 const daysShown=visible.filter(k=>k%n===0).map(k=>k/n);
 const available=!exclude&&cell&&!byCell.has(exclusion(cell.name,cell.slot));
 const pending=items.some(l=>excluded.includes(exclusion(l.teacher,l.slot)));
 return <div className="lab-day" onKeyDown={e=>{
  if((e.target as HTMLElement).matches("input,select,textarea"))return;
  if(e.key==="Escape")reset();
  if(!closed&&(e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())){e.preventDefault();history(e.key.toLowerCase()==="z"&&!e.shiftKey);}
 }}>
  <div className="lab-day-tools">
   <SearchField compact aria-label="교원·학급·과목 검색" placeholder="교원·학급·과목" value={query} onValueChange={v=>{search(v);point(undefined);}}/>
   <select aria-label="조회 범위" value={range} onChange={e=>{limit(+e.target.value);point(undefined);}}><option value={0}>주 전체</option>
    {slots.filter(k=>k%n===0).map(k=><option key={k} value={k/n+1}>{days[k/n]}요일</option>)}</select>
   <ToolbarGroup>
    <ToolbarIconButton aria-label="실행 취소" disabled={closed||!past.length} onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
    <ToolbarIconButton aria-label="다시 실행" disabled={closed||!future.length} onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
    <ToolbarIconButton aria-label="배정 제외" disabled={closed} aria-pressed={exclude} onClick={()=>{reset();switchTo("teacher");search("");excluding(!exclude);}}><UserRoundX/></ToolbarIconButton>
    <ToolbarIconButton aria-label="수업 추가" disabled={closed||!available||!!mode} onClick={()=>open("수업 추가")}><CalendarPlus/></ToolbarIconButton>
    <ToolbarIconButton aria-label="수업 취소" disabled={closed||ids.length!==1||!!mode} onClick={()=>open("수업 취소")}><CalendarX/></ToolbarIconButton>
    <ToolbarIconButton aria-label="초안 비우기" disabled={closed||!original||!changes.length&&!excluded.length} onClick={()=>open("초안 비우기")}><Trash2/></ToolbarIconButton>
   </ToolbarGroup>
   <ToolbarGroup>
    <ToolbarIconButton aria-label="변경 이력" onClick={()=>open("변경 이력")}><History/></ToolbarIconButton>
    <ToolbarIconButton aria-label="행 높이·열 너비" onClick={()=>open("표 크기")}><Settings2/></ToolbarIconButton>
    <ToolbarIconButton aria-label="주간표 엑셀 다운로드" onClick={()=>outputTable("xlsx")}><Download/></ToolbarIconButton>
    <ToolbarIconButton aria-label="주간표 인쇄" onClick={()=>outputTable("print")}><Printer/></ToolbarIconButton>
    <ToolbarIconButton aria-label="전체 화면" onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
   </ToolbarGroup>
   <Button size="sm" className="ml-auto" disabled={!closed&&(!!collision.size||pending||!!preview)} onClick={toggle}>{closed?"확정 해제":"변경 확정"}</Button>
  </div>
  <div className="lab-day-tools text-xs">
   {exclude?<><span>교사별로 클릭·드래그해 배정 제외 · 다시 클릭해 해제</span>
    <Button size="sm" disabled={!pending} onClick={()=>{select(items.filter(l=>excluded.includes(exclusion(l.teacher,l.slot))).map(l=>l.id));excluding(false);act("연쇄 조정");}}>대체 수업 찾기</Button></>:
   selected?<><b>{selected.subject} {selected.group} · {slotText(selected)} {ids.length>1&&"외 "+(ids.length-1)+"건"}</b>
    {modes.map(m=><Button key={m} variant="ghost" size="sm" aria-pressed={m===mode} disabled={m!=="연쇄 조정"&&ids.length>1} onClick={()=>act(m)}>{m}</Button>)}
    {mode==="연쇄 조정"?<>
     <select aria-label="조정 우선순위" value={goal} onChange={e=>{prefer(e.target.value as DailyGoal);choose(0);}}>{Object.entries(dailyGoals).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select>
     {preview&&<><ToolbarIconButton aria-label="이전 조정안" disabled={!index} onClick={()=>choose(index-1)}><ChevronLeft/></ToolbarIconButton>
      {index+1} / {candidates.length}안 · {preview.kind}
      <ToolbarIconButton aria-label="다음 조정안" disabled={index+1===candidates.length} onClick={()=>choose(index+1)}><ChevronRight/></ToolbarIconButton>
      <Button size="sm" onClick={()=>apply(preview)}>적용</Button></>}
    </>:mode&&<span>가능 {candidates.length}건</span>}
    {mode&&!candidates.length&&<span>이번 주에 가능한 조정안이 없습니다.</span>}</>:<span>{closed?"확정됨":pending?"배정 제외 교시의 수업을 먼저 조정하세요.":"수업 선택 · Ctrl로 여러 수업 선택 · 빈칸 선택 후 수업 추가"}</span>}
   {(exclude||selected)&&<Button size="sm" variant="ghost" onClick={reset}>취소</Button>}
  </div>
  <div className="lab-day-scroll"><table aria-label="일과 작업표" style={{width:120+visible.length*width}}>
   <thead><tr><th rowSpan={2}>{views[axis]}</th>{daysShown.map(d=><th colSpan={n} key={d}>{days[d]} · {shift(week,d).slice(5)}</th>)}</tr>
   <tr>{visible.map(k=><th key={k}>{k%n+1}</th>)}</tr></thead>
   <tbody>{rows.map(name=><tr key={name} style={{height}}>
    <th>{name} · {displayed.filter(l=>l[axis]===name&&visible.includes(l.slot)).length}</th>
    {visible.map(k=>{
     const key=exclusion(name,k),list=byCell.get(key)??[];
     const before=changes.flatMap(({a})=>a?.[axis]===name&&a.slot===k?[a]:[]);
     const blocked=axis==="teacher"&&excluded.includes(key);
     const group=axis==="group"?name:list[0]?.group;
     const g=Number(group?.split("-")[0])-1;
     const time=plan.bell&&g>=0?bellAt(book,plan.bell,shift(week,Math.floor(k/n)),g,k%n):"";
     const target=candidates.find(c=>c.target?.[axis]===name&&c.target.slot===k);
     const active=cell?.slot===k&&cell.name===name||list.some(l=>ids.includes(l.id));
     const unused=axis==="group"?off(plan,name,k)==="–":roster.group.every(t=>off(plan,t,k)==="–");
     const status=blocked?"exclude":active?"active":target?mode:unused?"off":list.some(l=>collision.has(l.id))?"error":"";
     function lesson(l:Lesson,old=false){
      const num=nums.get(l.id);
      const label=compactDailySubject(l.subject)+" "+(axis==="group"?l.teacher:l.group);
      return <div className="daily-entry" key={l.id+String(old)} data-old={old} data-selected={!!num&&mark===num}>
       {old?<del title={describe(l,week,n)}>{label}</del>:<button disabled={closed||exclude} title={describe(l,week,n)+(l.fixed?" · 고정":"")+" "+time}
        onClick={e=>pick(name,k,l,e.ctrlKey||e.metaKey,target)}>{label}</button>}
       {num&&number(num,old)}
      </div>;
     }
     return <td key={k} title={time} data-state={status}
      onPointerDown={e=>{if(exclude&&!e.button)drag.current={name,slot:k};}}
      onPointerUp={e=>{if(exclude&&!e.button&&drag.current)block(name,k);}}>
      {before.map(l=>lesson(l,true))}{list.map(l=>lesson(l))}
      {!list.length&&!exclude&&<button disabled={closed||unused} className="daily-empty" aria-label={name+" "+when(k,n)+(target?" "+target.kind+" 가능":" 빈칸")} onClick={()=>pick(name,k,undefined,false,target)}>{unused?"수업없음":blocked?"제외":target?.kind}</button>}
      {blocked&&exclude&&"제외"}
     </td>;
    })}</tr>)}</tbody>
  </table>{!rows.length&&<p>조회 결과가 없습니다.</p>}</div>
  <ReaderViewSegment label="시간표 보기" variant="page" value={axis} onChange={v=>{reset();switchTo(v);search("");}}
   options={axes.filter(k=>roster[k].length).map(value=>({value,label:views[value]}))}/>
  {changes.length>0&&<div className="lab-log" ref={panel}>
   <div className="lab-day-tools">
    <Button variant="ghost" size="sm" aria-expanded={!collapsed} onClick={()=>collapse(!collapsed)}>조정 내역 · {new Set(nums.values()).size}건 ({preview?"미리보기":closed?"확정":"미확정"})</Button>
    <select aria-label="안내 대상 교원" value={who} onChange={e=>filter(e.target.value)}><option value="">전체 교원</option>{roster.teacher.map(t=><option key={t}>{t}</option>)}</select>
    <ToolbarIconButton aria-label="안내문 복사" disabled={!closed||!report.length} onClick={async()=>{
     try{await navigator.clipboard.writeText("[수업 변경 안내]\n"+report.map(r=>r.slice(0,3).join(" · ")+" "+r[3]+" → "+r[4]).join("\n"));toast.success("안내문을 복사했습니다.");}catch{toast.error("클립보드 권한을 확인하세요.");}
    }}><Copy/></ToolbarIconButton>
    <ToolbarIconButton aria-label="대장 CSV 저장" disabled={!report.length} onClick={csv}><Download/></ToolbarIconButton>
    <ToolbarIconButton aria-label="대장 인쇄" disabled={!report.length} onClick={()=>outputTable("print",true)}><Printer/></ToolbarIconButton>
   </div>
   {!collapsed&&<table><thead><tr>{head.map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>
   {report.map(([id,...values],i)=><tr key={i} data-number={id} data-selected={mark===+id}><td>{number(+id)}</td>{values.map((v,j)=><td key={j}>{v}</td>)}</tr>)}
   </tbody></table>}
  </div>}
  <Drawer open={!!dialog} title={dialog||"시간표"} onOpenChange={v=>{if(!v)open("");}} trackFormChanges={false} className="lab-drawer">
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
   {dialog==="초안 비우기"&&original&&<div className="lab-options"><p>이번 주의 조정과 배정 제외를 비웁니다.</p><Button onClick={()=>commit({items:original.items,excluded:[]})}>초안 비우기</Button></div>}
   {dialog==="변경 이력"&&<div className="lab-options">
    {!book.batches?.length&&<p>저장된 확정 이력이 없습니다.</p>}
    {book.batches?.slice().reverse().map(b=><fieldset key={b.at}><legend>{b.date} 주 · {new Date(b.at).toLocaleString("ko-KR")} 확정</legend>
     {ledger(b.original.items,b.items).map(c=><p key={c.id}>{c.number}. {c.kind} {(c.a??c.b)?.subject} · {slotTextFor(c.a,b.date,b.original)} → {slotTextFor(c.b,b.date,b.original)}</p>)}
     {!closed&&b.date===week&&JSON.stringify(b.original)===JSON.stringify(original)&&<Button onClick={()=>commit({items:b.items,excluded:[]})}>초안으로 복원</Button>}
    </fieldset>)}
   </div>}
   {dialog==="표 크기"&&<div className="lab-options">
    <label>열 너비 {width}px<input type="range" min="48" max="130" value={width} onChange={e=>setWidth(+e.target.value)}/></label>
    <label>행 높이 {height}px<input type="range" min="36" max="100" value={height} onChange={e=>setHeight(+e.target.value)}/></label>
   </div>}
  </Drawer>
 </div>;
}
function slotTextFor(l:Lesson|undefined,date:string,plan:Plan){return l?describe(l,date,plan.roster.periods):"—";}
