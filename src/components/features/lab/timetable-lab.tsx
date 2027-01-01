"use client";
import {useMemo,useRef,useState} from "react";
import {ArrowLeftRight,Maximize,Minimize,Pin,PinOff,Redo2,Scissors,Trash2,Undo2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {ToolbarGroup,ToolbarIconButton} from "@/components/ui/page-toolbar";
import {RecordWorkbook,type WorkbookControls} from "@/components/ui/record-workbook";
import {ReaderViewSegment} from "../reader-controls";
import {toast} from "@/lib/toast-store";
import {at,lessonAt,move,resources,sample,schedule,subjects,valid,views,when,type View,type Lesson,type Cell} from "@/lib/lab/timetable";

export function TimetableLab({userId,workspaceId,wide,expand}:{
  userId:string;workspaceId:string;wide:boolean;expand:(v:boolean)=>void;
}){
  const key="lab-sample-v1:"+userId+":"+workspaceId;
  const [items,setItems]=useState<Lesson[]>(()=>{
    try{return JSON.parse(sessionStorage.getItem(key)??"null")??sample();}catch{return sample();}
  });
  const [axis,switchTo]=useState<View>("teacher");
  const [pos,select]=useState<WorkbookControls["pos"]>();
  const [width,setWidth]=useState(56),[height,setHeight]=useState(42);
  const view=useMemo(()=>schedule(items,axis,width,height),[items,axis,width,height]);
  const past=useRef<Lesson[][]>([]),future=useRef<Lesson[][]>([]);
  const [cut,setCut]=useState<Cell>();
  const [dialog,show]=useState<"edit"|"format"|"check">();
  const [draft,edit]=useState<Lesson>();
  const cell=pos??{row:0,col:1};
  const list=at(items,axis,cell);
  const selected=list[0],ok=valid(axis,cell);
  function change(next:Lesson[],remember=true){
    if(next===items)return;
    if(remember){
      past.current.push(items);future.current=[];
      if(past.current.length>60)past.current.shift();
    }
    setItems(next);setCut(undefined);
    try{sessionStorage.setItem(key,JSON.stringify(next));}catch{toast.info("이 탭을 새로고침하면 샘플이 초기화돼요.");}
  }
  function history(undo:boolean){
    const next=(undo?past:future).current.pop();
    if(next){(undo?future:past).current.push(items);change(next,false);}
  }
  function transfer(a:Cell,b:Cell){
    try{change(move(items,axis,a,b));}catch(error){toast.info((error as Error).message);}
  }
  function open(l:Lesson){edit(l);show("edit");}
  function replace(l:Lesson){change([...items.filter(x=>x.id!==l.id),l]);}
  function remove(l:Lesson){if(!l.fixed)change(items.filter(x=>x.id!==l.id));}
  const collision=items.filter(l=>view.issues.has(l.id));
  return <section className="lab-sheet" aria-label="시간표 샘플">
    <header className="lab-title">
      <h1 className="font-bold text-xl">시간표 샘플</h1>
      <p className="text-xs text-muted-foreground">가상 교사 13명 · 6학급 · 이 탭에서만 저장</p>
      <Button variant="ghost" size="sm" onClick={()=>change(sample())}>샘플 초기화</Button>
    </header>
    <RecordWorkbook key={axis+width+":"+height} tableLabel="주간 시간표" table={view.table} grid={view.grid}
      mode="write" allowRows={false} allowArchive={false} allowColumnSettings={false}
      initialCell={{row:0,col:1}} cellLocked={(_,c)=>c.id==="label"} onSelection={select}
      onChange={table=>change(view.apply(table))} onHistory={history} moveCells={transfer}
      clipboardKey={k=>{
        if(k==="x"&&selected){setCut(cell);return true;}
        if(k==="v"&&cut){transfer(cut,cell);return true;}
        return false;
      }}
      renderRibbon={()=><div className="lab-ribbon no-print">
        <ReaderViewSegment label="시간표 보기" variant="page" value={axis} onChange={v=>{switchTo(v);setCut(undefined);select(undefined);}}
          options={(Object.keys(views) as View[]).map(value=>({value,label:views[value]}))}/>
        <div className="lab-strip"><span className="lab-address">{pos?.address.split("!").pop()}</span>
          <div className="lab-tools" role="group" aria-label="시간표 도구">
            <ToolbarGroup>
              <ToolbarIconButton aria-label="실행 취소" disabled={!past.current.length} onClick={()=>history(true)}><Undo2/></ToolbarIconButton>
              <ToolbarIconButton aria-label="다시 실행" disabled={!future.current.length} onClick={()=>history(false)}><Redo2/></ToolbarIconButton>
            </ToolbarGroup>
            <Button size="sm" disabled={!ok} onClick={()=>open(selected??lessonAt(axis,cell))}>{selected?"수업 편집":"수업 추가"}</Button>
            <Button size="sm" variant="ghost" disabled={cut?!ok:!selected||selected.fixed} onClick={()=>cut?transfer(cut,cell):setCut(cell)}>
              {cut?<ArrowLeftRight/>:<Scissors/>}{cut?selected?"교환":"붙여넣기":"잘라내기"}</Button>
            {cut&&<Button size="sm" variant="ghost" onClick={()=>setCut(undefined)}>취소</Button>}
            <Button size="sm" variant="ghost" disabled={!selected} onClick={()=>replace({...selected,fixed:!selected.fixed})}>
              {selected?.fixed?<PinOff/>:<Pin/>}{selected?.fixed?"고정 해제":"수업 고정"}</Button>
            <ToolbarIconButton aria-label="수업 삭제" disabled={!selected||selected.fixed} onClick={()=>remove(selected)}><Trash2/></ToolbarIconButton>
            <Button variant="ghost" size="sm" onClick={()=>show("format")}>서식</Button>
            <Button variant="ghost" size="sm" onClick={()=>show("check")}>중복 검토 {collision.length}건</Button>
          </div>
        </div>
      </div>}/>
    <footer className="lab-bottom no-print"><div className="lab-status text-xs text-muted-foreground">
      <span>{ok?when(cell.col-1)+" · "+resources[axis][cell.row]:"시간표"}</span>
      <span className="lab-summary">{cut?"대상 칸 선택 후 붙여넣기 또는 교환":selected?[selected.subject,selected.teacher,selected.group,selected.room,selected.club].filter(Boolean).join(" · "):"빈 칸으로 끌면 이동, 수업 위로 끌면 교환"}</span>
      <ToolbarIconButton aria-label={wide?"전체화면 종료":"전체화면"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
    </div></footer>
    <Drawer open={!!dialog} onOpenChange={v=>{if(!v)show(undefined);}} trackFormChanges={false} className="lab-drawer"
      title={dialog==="check"?"중복 수업":dialog==="format"?"시간표 서식":"수업 편집"}>
      {dialog==="edit"&&draft&&<form className="lab-options" onSubmit={e=>{
        e.preventDefault();if(!draft.subject.trim())return;
        replace({...draft,subject:draft.subject.trim()});show(undefined);
      }}>
        <strong>{when(draft.slot)}</strong>
        {list.length>1&&list.map(l=><Button key={l.id} type="button" variant="ghost" onClick={()=>edit(l)}>{l.subject} · {l.teacher} · {l.group}</Button>)}
        <label>과목<input required disabled={draft.fixed} value={draft.subject} onChange={e=>edit({...draft,subject:e.target.value})}/></label>
        {(Object.keys(resources) as View[]).map(k=><label key={k}>{views[k].slice(0,-1)}
          <select disabled={draft.fixed} value={draft[k]} onChange={e=>edit({...draft,[k]:e.target.value,...k==="teacher"?{subject:subjects[resources.teacher.indexOf(e.target.value)]}:{}})}>
            {(k==="room"||k==="club")&&<option value="">없음</option>}
            {resources[k].map(v=><option key={v}>{v}</option>)}
          </select></label>)}
        <label>수업 고정<input type="checkbox" checked={draft.fixed} onChange={e=>edit({...draft,fixed:e.target.checked})}/></label>
        <Button type="submit">적용</Button>
        {items.some(l=>l.id===draft.id)&&<Button type="button" variant="ghost" disabled={items.find(l=>l.id===draft.id)?.fixed} onClick={()=>{remove(draft);show(undefined);}}>수업 삭제</Button>}
      </form>}
      {dialog==="format"&&<div className="lab-options">
        <label>열 너비 {width}px<input type="range" min={42} max={105} value={width} onChange={e=>setWidth(+e.target.value)}/></label>
        <label>행 높이 {height}px<input type="range" min={36} max={80} value={height} onChange={e=>setHeight(+e.target.value)}/></label>
        {selected&&<label>수업 색상<input type="color" value={selected.color??"#ffffff"} onChange={e=>replace({...selected,color:e.target.value})}/></label>}
      </div>}
      {dialog==="check"&&<div className="lab-options">
        {!collision.length&&<p>중복된 수업이 없어요.</p>}
        {collision.map(l=><Button variant="ghost" key={l.id} onClick={()=>open(l)}>{when(l.slot)} · {l.teacher} · {l.group} · {view.issues.get(l.id)?.join(", ")} 중복</Button>)}
      </div>}
    </Drawer>
  </section>;
}
