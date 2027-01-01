"use client";
import {WorkSidebarLayout} from "@/components/ui/work-sidebar";
import {operationStages as stages} from "../operation-stages";
import {Hours,Special} from "./operations";
import {bellAt,termRange} from "@/lib/lab/operations";
import {SearchField} from "@/components/ui/search-field";
import {Planner} from "./planner";
import type {Semester} from "@/lib/lab/planner.js";
import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowLeftRight,Maximize,Minimize,Pin,PinOff,Redo2,Scissors,Trash2,Undo2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {ToolbarGroup,ToolbarIconButton} from "@/components/ui/page-toolbar";
import {RecordWorkbook,type WorkbookControls} from "@/components/ui/record-workbook";
import {ReaderPeriodDialog,ReaderPeriodNavigator,ReaderViewSegment} from "../reader-controls";
import {toast} from "@/lib/toast-store";
import {at,lessonAt,move,resources,schedule,valid,views,when,type View,type Lesson,type Cell} from "@/lib/lab/timetable";

import {readDraft,writeDraft,type LocalDraft} from "@/lib/draft-storage";
import {currentPlan,revise,differences,shift,monday,type Plan,type Book} from "@/lib/lab/timetable";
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
  const [date,pick]=useState(()=>monday(today()>=first&&today()<=last?today():first));
  const selectDate=(d:string)=>pick(monday(d));
  const [wide,expand]=useState(false);
  const [width,setWidth]=useState(40),[height,setHeight]=useState(42);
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
          onTitleClick={()=>displayCalendar(true)}/>
        <ReaderPeriodDialog open={calendar} onOpenChange={displayCalendar} period="week" weekStyle="timetable"
          date={date<first?first:date} start={first} end={last} onSelect={v=>{pick(monday(v));displayCalendar(false);}}/>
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
   if(next)confirmed[date]=next;else delete confirmed[date];
   const weeks={...book.weeks};
   if(next&&!weeks[date])weeks[date]={original:next,items:next.items};
   save({...book,weeks,confirmed});
  };
  return <WorkSidebarLayout title="시간표 관리" navLabel="시간표 관리 단계" className={wide?"lab-shell lab-wide":"lab-shell"} items={stages} value={stage} onChange={navigate}>
   <section className="lab-sheet tt-sheet" aria-label="시간표 관리">
    {header(stages.find(v=>v.id===stage)!.label)}
    {stage==="special"?<Special key={date} {...{book,save,first,last,week}} today={today()} pick={selectDate}/>:
     stage==="summary"&&book.published?<Hours {...{book,save,first,last}}/>:
     plan?<Editor key={week+String(!!confirmed)} {...{book,plan,week,wide,expand,width,height,setWidth,setHeight}}
      closed={!!confirmed} toggle={()=>snapshot(confirmed?undefined:plan)}
      original={record?.original??book.published} changePlan={next=>save(revise(book,next,week))}/>:
      <div className="p-6">시간표 편성의 편성 점검에서 이번 학기의 기본 시간표를 적용하세요.</div>}
    <Drawer open={confirm} onOpenChange={ask} title="이 주 초기화" className="lab-drawer" trackFormChanges={false}>
      <div className="lab-options">
        <p>{date} 주의 변경과 실험실 확정을 지우고 최신 기본 시간표를 불러옵니다. 특별 시정표는 유지됩니다.</p>
        <Button onClick={()=>{
          const weeks={...book.weeks},confirmed={...book.confirmed};
          delete weeks[date];delete confirmed[date];
          save({...book,weeks,confirmed});ask(false);
        }}>확인</Button>
      </div>
    </Drawer>
   </section>
  </WorkSidebarLayout>;
}
function Editor({book,closed,toggle,plan,week,original,changePlan,wide,expand,width,height,setWidth,setHeight}:{
  book:Book;closed:boolean;toggle:()=>void;plan:Plan;week:string;original?:Plan;changePlan:(plan:Plan)=>void;wide:boolean;expand:(v:boolean)=>void;
  width:number;height:number;setWidth:(v:number)=>void;setHeight:(v:number)=>void;
}){
  const {items,roster}=plan,n=roster.periods??7;
  const [query,search]=useState("");
  const [subject,filter]=useState("");
  const [axis,switchTo]=useState<View>("teacher");
  const visible=useMemo(()=>({...roster,[axis]:roster[axis].filter(name=>name.includes(query)&&(!subject||items.some(l=>l[axis]===name&&l.subject===subject)))}),[roster,axis,query,subject,items]);
  const changes=week&&original?differences(original.items,items):[];
  const [pos,select]=useState<WorkbookControls["pos"]>();

  const view=useMemo(()=>schedule(items,axis,width,height,visible,week),[items,axis,width,height,visible,week]);
  const past=useRef<Lesson[][]>([]),future=useRef<Lesson[][]>([]);
  const [cut,setCut]=useState<Cell>();
  const [dialog,show]=useState<"edit"|"format"|"check"|"changes">();
  const [draft,edit]=useState<Lesson>();
  const cell=pos??{row:0,col:1};
  const list=at(items,axis,cell,visible);
  const selected=list[0],ok=valid(axis,cell,visible);
  function change(next:Lesson[],remember=true){
    if(closed||next===items)return;
    if(remember&&plan.bell&&next.some(l=>{
      const g=Number(l.group.split("-")[0])-1;
      return plan.bell?.off[g]?.[Math.floor(l.slot/n)*20+l.slot%n]==="–"&&!items.some(old=>old.id===l.id&&old.slot===l.slot&&old.group===l.group);
    })){toast.error("수업 없음으로 지정된 교시입니다.");return;}
    if(remember){
      past.current.push(items);future.current=[];
      if(past.current.length>60)past.current.shift();
    }
    changePlan({...plan,items:next});setCut(undefined);
  }
  function history(undo:boolean){
    if(closed)return;
    const next=(undo?past:future).current.pop();
    if(next){(undo?future:past).current.push(items);change(next,false);}
  }
  function transfer(a:Cell,b:Cell){
    try{change(move(items,axis,a,b,visible));}catch(error){toast.info((error as Error).message);}
  }
  function open(l:Lesson){edit(l);show("edit");}
  function replace(l:Lesson){change([...items.filter(x=>x.id!==l.id),l]);}
  function remove(l:Lesson){if(!l.fixed)change(items.filter(x=>x.id!==l.id));}
  const collision=items.filter(l=>view.issues.has(l.id));
  const group=axis==="group"?visible.group[cell.row]:selected?.group;
  const grade=Number(group?.split("-")[0])-1;
  const period=cell.col-1;
  const time=ok&&plan.bell&&grade>=0&&grade<3?bellAt(book,plan.bell,shift(week,Math.floor(period/n)),grade,period%n):"";
  return <>
    <RecordWorkbook key={visible[axis].join(",")+axis+width+":"+height} tableLabel="주간 시간표" table={view.table} grid={view.grid}
      mode={closed?"read":"write"} allowRows={false} allowArchive={false} allowColumnSettings={false}
      initialCell={{row:0,col:1}} cellLocked={(_,c)=>c.id==="label"} onSelection={select}
      onChange={table=>change(view.apply(table))} onHistory={history} moveCells={transfer}
      clipboardKey={k=>{
        if(k==="x"&&selected){setCut(cell);return true;}
        if(k==="v"&&cut){transfer(cut,cell);return true;}
        return false;
      }}
      renderRibbon={()=><div className="lab-ribbon no-print">
        <ReaderViewSegment label="시간표 보기" variant="page" value={axis} onChange={v=>{switchTo(v);search("");filter("");setCut(undefined);select(undefined);}}
          options={axes.filter(k=>roster[k].length).map(value=>({value,label:views[value]}))}/>
        <div className="lab-strip"><span className="lab-address">{pos?.address.split("!").pop()}</span>
          <div className="lab-tools" role="group" aria-label="시간표 도구">
            <SearchField compact aria-label={views[axis]+" 검색"} placeholder={views[axis]+" 검색"} value={query} onValueChange={v=>{search(v);select(undefined);setCut(undefined);}}/>
            <select aria-label="과목별 조회" value={subject} onChange={e=>{filter(e.target.value);select(undefined);setCut(undefined);}}>
             <option value="">전체 과목</option>{Array.from(new Set(items.map(l=>l.subject))).map(v=><option key={v}>{v}</option>)}
            </select>
            <Button size="sm" disabled={!closed&&!!collision.length} onClick={toggle}>{closed?"확정 해제":"이 주 확정"}</Button>
            <Button size="sm" variant="ghost" onClick={()=>show("changes")}>변경 내역 {changes.length}건</Button>
            {(["xlsx","print"] as const).map(kind=><Button key={kind} variant="ghost" size="sm" disabled={!pos} onClick={async()=>{
             if(!pos)return;
             try{const {output}=await import("./lab-output");
             await output({table:view.table,grid:view.grid,label:week+" 일과 작업표"},pos,{scope:"sheet",includeHead:true,email:false,rights:false,widthOnly:false,landscape:true,fit:true,repeat:true,paper:"A3",margin:8},kind);
             }catch{toast.error("출력에 실패했습니다.");}
            }}>{kind==="xlsx"?"엑셀":"인쇄"}</Button>)}
            <fieldset disabled={closed} className="lab-edit-tools">
            <ToolbarGroup>
              <ToolbarIconButton aria-label="실행 취소" disabled={!past.current.length} onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
              <ToolbarIconButton aria-label="다시 실행" disabled={!future.current.length} onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
            </ToolbarGroup>
            <Button size="sm" disabled={!ok} onClick={()=>open(selected??lessonAt(axis,cell,visible))}>{selected?(week?"수업 변경":"수업 편집"):(week?"보강 추가":"수업 추가")}</Button>
            <Button size="sm" variant="ghost" disabled={cut?!ok:!selected||selected.fixed} onClick={()=>cut?transfer(cut,cell):setCut(cell)}>
              {cut?<ArrowLeftRight/>:<Scissors/>}{cut?selected?"교환":"붙여넣기":"잘라내기"}</Button>
            {cut&&<Button size="sm" variant="ghost" onClick={()=>setCut(undefined)}>취소</Button>}
            <Button size="sm" variant="ghost" disabled={!selected||!!selected.link} onClick={()=>replace({...selected,fixed:!selected.fixed})}>
              {selected?.fixed?<PinOff/>:<Pin/>}{selected?.fixed?"고정 해제":"수업 고정"}</Button>
            <ToolbarIconButton aria-label={week?"결강 처리":"수업 삭제"} disabled={!selected||selected.fixed} onClick={()=>remove(selected)}><Trash2/></ToolbarIconButton>
            <Button variant="ghost" size="sm" onClick={()=>show("format")}>서식</Button>
            </fieldset><Button variant="ghost" size="sm" onClick={()=>show("check")}>중복 검토 {collision.length}건</Button>
          </div>
        </div>
      </div>}/>
    <footer className="lab-bottom no-print"><div className="lab-status text-xs text-muted-foreground">
      <span>{ok?when(period,n)+" "+time+" · "+visible[axis][cell.row]:"시간표"}</span>
      <span className="lab-summary">{cut?"대상 칸 선택 후 붙여넣기 또는 교환":selected?[selected.subject,selected.teacher,selected.group,selected.room,selected.club].filter(Boolean).join(" · "):"빈 칸으로 끌면 이동, 수업 위로 끌면 교환"}</span>
      <ToolbarIconButton aria-label={wide?"전체화면 종료":"전체화면"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
    </div></footer>
    <Drawer open={!!dialog} onOpenChange={v=>{if(!v)show(undefined);}} trackFormChanges={false} className="lab-drawer"
      title={dialog==="changes"?"주간 변경 내역":dialog==="check"?"중복 수업":dialog==="format"?"시간표 서식":"수업 편집"}>
      {dialog==="changes"&&week&&<div className="lab-options">
        {!changes.length&&<p>기본 시간표와 같아요.</p>}
        {changes.map(({id,type,a,b})=><fieldset key={id}><legend>{type}</legend>
          {a&&<p>기존 · {describe(a,week,n)}</p>}
          {b&&<p>변경 · {describe(b,week,n)}</p>}
          <Button size="sm" variant="ghost" disabled={closed} onClick={()=>change([...items.filter(l=>l.id!==id),...a?[a]:[]])}>이 수업 복원</Button>
        </fieldset>)}
      </div>}
      {dialog==="edit"&&draft&&<form className="lab-options" onSubmit={e=>{
        e.preventDefault();if(!draft.subject.trim())return;
        replace({...draft,subject:draft.subject.trim()});show(undefined);
      }}>
        <strong>{when(draft.slot,n)}</strong>
        {list.length>1&&list.map(l=><Button key={l.id} type="button" variant="ghost" onClick={()=>edit(l)}>{l.subject} · {l.teacher} · {l.group}</Button>)}
        <label>과목<input required disabled={draft.fixed} value={draft.subject} onChange={e=>edit({...draft,subject:e.target.value})}/></label>
        {(Object.keys(roster) as View[]).map(k=><label key={k}>{views[k].slice(0,-1)}
          <select disabled={draft.fixed} value={draft[k]} onChange={e=>edit({...draft,[k]:e.target.value})}>
            {(k==="room"||k==="club")&&<option value="">없음</option>}
            {roster[k].map(v=><option key={v}>{v}</option>)}
          </select></label>)}
        <label>수업 고정<input type="checkbox" disabled={!!draft.link} checked={draft.fixed} onChange={e=>edit({...draft,fixed:e.target.checked})}/></label>
        <Button type="submit">적용</Button>
        {items.some(l=>l.id===draft.id)&&<Button type="button" variant="ghost" disabled={items.find(l=>l.id===draft.id)?.fixed} onClick={()=>{remove(draft);show(undefined);}}>{week?"결강 처리":"수업 삭제"}</Button>}
      </form>}
      {dialog==="format"&&<div className="lab-options">
        <label>열 너비 {width}px<input type="range" min={34} max={105} value={width} onChange={e=>setWidth(+e.target.value)}/></label>
        <label>행 높이 {height}px<input type="range" min={36} max={80} value={height} onChange={e=>setHeight(+e.target.value)}/></label>
        {selected&&<label>수업 색상<input type="color" value={selected.color??"#ffffff"} onChange={e=>replace({...selected,color:e.target.value})}/></label>}
      </div>}
      {dialog==="check"&&<div className="lab-options">
        {!collision.length&&<p>중복된 수업이 없어요.</p>}
        {collision.map(l=><Button variant="ghost" key={l.id} disabled={closed} onClick={()=>open(l)}>{when(l.slot,n)} · {l.teacher} · {l.group} · {view.issues.get(l.id)?.join(", ")} 중복</Button>)}
      </div>}
    </Drawer>
  </>;
}
