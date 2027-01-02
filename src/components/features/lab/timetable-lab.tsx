"use client";
import {WorkSidebarLayout} from "@/components/ui/work-sidebar";
import {operationStages as stages} from "../operation-stages";
import {Hours,Special} from "./operations";
import {termRange} from "@/lib/lab/operations";
import {DailyEditor} from "./daily-editor";
import {Planner} from "./planner";
import type {Semester} from "@/lib/lab/planner.js";
import {useEffect,useRef,useState} from "react";
import "../reader-controls.css";
import {Button} from "@/components/ui/button";
import {Modal} from "@/components/common";

import {ReaderPeriodDialog,ReaderPeriodNavigator} from "../reader-controls";
import {toast} from "@/lib/toast-store";

import {readDraft,writeDraft,type LocalDraft} from "@/lib/draft-storage";
import {resources,currentPlan,shift,monday,type Plan,type Book} from "@/lib/lab/timetable";
import "./lab-sheet.css";

type Props={userId:string;workspaceId:string;year?:number|null;manage:boolean};
function today(){
  return new Date(Date.now()+9*3600000).toISOString().slice(0,10);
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
  const [width,setWidth]=useState(36),[height,setHeight]=useState(52);
  const saved=useRef<LocalDraft<Book>|null>(null),queue=useRef(Promise.resolve());
  const [calendar,displayCalendar]=useState(false);

  const [resetVersion,resetEditor]=useState(0);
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
      {book&&manage&&stage==="overview"&&(record||book.confirmed?.[date]||!!book.excluded?.[date]?.length)&&<Button size="sm"  onClick={()=>ask(true)}>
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
   save({...book,weeks,confirmed,batches:next?[...book.batches??[],{date,at:new Date().toISOString(),original:{...weeks[date].original,items:book.batches?.filter(b=>b.date===date).at(-1)?.items??weeks[date].original.items},items:next.items,excluded:book.excluded?.[date]}]:book.batches});
  };
  return <WorkSidebarLayout title="시간표 관리" navLabel="시간표 관리 단계" className={wide?"lab-shell lab-wide":"lab-shell"} items={stages} value={stage} onChange={navigate}>
   <section className="lab-sheet tt-sheet" aria-label="시간표 관리">
    {header(stages.find(v=>v.id===stage)!.label)}
    {stage==="special"?<Special key={date} {...{book,save,first,last,week}} today={today()} anchor={anchor} pick={pick}/>:
     stage==="summary"&&book.published?<Hours {...{book,save,first,last}}/>:
     plan?<DailyEditor key={week+resetVersion} {...{book,plan,week,wide,expand,width,height,setWidth,setHeight,first,last,save,pick}}
      applied={!!confirmed} toggle={()=>snapshot(plan)}
      original={record?.original??book.published}/>:
      <div className="p-6">시간표 편성의 시간표 확인에서 이번 학기의 기본 시간표를 적용하세요.</div>}
    <Modal description="선택한 주의 변경 사항을 초기화합니다." open={confirm} onOpenChange={ask} title="이 주 초기화" trackFormChanges={false}>
      <div className="lab-options">
        <p>{date} 주의 변경과 실험실 확정을 지우고 최신 기본 시간표를 불러옵니다. 특별 시정표는 유지됩니다.</p>
        <Button onClick={()=>{
          const weeks={...book.weeks},confirmed={...book.confirmed};
          delete weeks[date];delete confirmed[date];
          save({...book,weeks,confirmed,excluded:{...book.excluded,[date]:[]}});resetEditor(v=>v+1);ask(false);
        }}>확인</Button>
      </div>
    </Modal>
   </section>
  </WorkSidebarLayout>;
}
