"use client";
import {useEffect,useImperativeHandle,useRef,useState,type RefObject} from "react";
import {Maximize,Minimize,Minus,Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {ContentSkeleton} from "@/components/ui/content-skeleton";
import {confirmDialog} from "@/components/ui/feedback-dialog";
import {ToolbarIconButton} from "@/components/ui/page-toolbar";
import {RecordWorkbook,type WorkbookControls} from "@/components/ui/record-workbook";
import {ReaderYearPicker} from "../reader-controls";
import {readDraft,writeDraft,DraftConflict,type LocalDraft} from "@/lib/draft-storage";
import {toast} from "@/lib/toast-store";
import {selectionSummary} from "@/lib/lab/staff";
import {insertRow,removeRows} from "@/lib/lab/structure";
import {calculate,editPlan,labels,lockedCell,terms,template,owner,moveTerm,summary,sections,excluded,importGrade,type FilePlan,type Plan,type Kind} from "@/lib/lab/plan";
import type {DynamicTable} from "@/lib/dynamic-table";
import {LabRibbon,extraStyle} from "./lab-ribbon";

type Props={
  school:string;workspaceId:string;userId:string;kind:Kind;year:number;setYear:(year:number)=>void;
  onDirtyChange:(dirty:boolean)=>void;wide:boolean;expand:(v:boolean)=>void;
  leave:RefObject<(()=>Promise<boolean>)|null>;
};
function style(table:DynamicTable,row:string,col:string){
  return {...(summary(row)?{bl:1 as const}:{}),...extraStyle(table,row,col)};
}
export function PlanEditor({school,workspaceId,userId,kind,year,setYear,onDirtyChange,wide,expand,leave}:Props){
  const prefix=["lab-saved-v2",userId,workspaceId,"curriculum"].join(":")+":";
  const key=prefix+kind+":"+year;
  const [file,setFile]=useState<FilePlan>();
  const current=useRef<FilePlan|null>(null);
  const stored=useRef<LocalDraft<FilePlan>|null>(null);
  const finish=useRef<(()=>Promise<void>)|null>(null);
  const timeline=useRef<{past:Plan[];future:Plan[]}>({past:[],future:[]});
  const [saving,busy]=useState(false),pending=useRef(false);
  const [status,report]=useState("새 편성표");
  const [failed,fail]=useState(false),[retry,reload]=useState(0);
  const [revision,reset]=useState(0);
  const [zoom,resize]=useState(100);
  const [pos,select]=useState<WorkbookControls["pos"]>();
  const dirty=useRef(false);
  useEffect(()=>{
    let active=true;
    readDraft<FilePlan>(key,userId).then(saved=>{
      if(!active)return;
      stored.current=saved;
      current.current=saved?.document??{draft:template(kind,year),closed:false};
      setFile(current.current);
      if(saved)report(saved.document.closed?"마감 완료":"저장 완료");
    }).catch(()=>{if(active)fail(true);});
    return ()=>{active=false;};
  },[key,kind,userId,year,retry]);
  async function save(toggle=false,onlyDirty=false){
    if(pending.current)return false;
    pending.current=true;busy(true);
    try{
      await finish.current?.();
      const latest=current.current;
      if(!latest||onlyDirty&&!dirty.current)return true;
      if(!toggle&&latest.closed)return true;
      const document=toggle?{...latest,closed:!latest.closed,published:latest.closed?latest.published:latest.draft}:latest;
      stored.current=await writeDraft({key,userId,workspaceId,document,baseVersion:1},stored.current);
      if(current.current!==latest){
        toast.info("저장 중 수정한 내용이 있어요. 다시 저장해 주세요.");return false;
      }
      current.current=document;setFile(document);
      dirty.current=false;onDirtyChange(false);
      if(toggle)timeline.current={past:[],future:[]};
      report(document.closed?"마감 완료":"저장 완료");
      toast.success(toggle?document.closed?"이 기기에 마감본을 저장했어요.":"마감을 해제했어요. 직전 마감본은 유지돼요.":"이 기기에 저장했어요.");
      return true;
    }catch(error){
      toast.error(error instanceof DraftConflict?"다른 탭에서 저장본이 바뀌었어요. 입력은 유지됩니다.":"입력과 기기 저장소를 확인하세요. 저장하지 못했어요.");
      return false;
    }finally{pending.current=false;busy(false);}
  }
  useImperativeHandle(leave,()=>()=>save(false,true));
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&!document.querySelector('[role="dialog"]')){
        e.preventDefault();void save();
      }
    }
    window.addEventListener("keydown",shortcut,true);
    return ()=>{window.removeEventListener("keydown",shortcut,true);};
  });
  if(failed)return <Button onClick={()=>{fail(false);reload(n=>n+1);}}>기기 저장소 다시 열기</Button>;
  if(!file)return <ContentSkeleton label="편성표 여는 중…" rows={5}/>;
  const {draft:p,closed}=file;
  const title=labels[kind];
  function update(next:Plan,remember=true){
    const latest=current.current;
    if(!latest||latest.closed)return;
    const {past,future}=timeline.current;
    if(remember){
      if(past.length>=100)past.shift();
      past.push(latest.draft);future.length=0;
    }
    current.current={...latest,draft:next};setFile(current.current);
    dirty.current=true;onDirtyChange(true);report("저장 전");
  }
  function history(undo:boolean){
    const {past,future}=timeline.current;
    const next=(undo?past:future).pop();
    if(next){
      if(next.sizes!==p.sizes)reset(n=>n+1);
      (undo?future:past).push(p);update(next,false);}
  }
  const row=pos?.row??1,end=pos?.end??row;
  const selected=p.rows[row];
  const subject=selected&&sections(p).get(selected.id)==="subjects";
  const skip=subject&&excluded(p,selected);
  async function structural(direction:number){
    try{
      await finish.current?.();
      const latest=current.current!.draft;
      const at=direction===1?end+1:row;
      if(at<1||at>latest.rows.findIndex(r=>r.id==="sum-free"))return toast.info("과목 또는 활동 행을 선택하세요.");
      if(!direction){
        if(latest.rows.slice(row,end+1).some(r=>summary(r.id)))return toast.info("소계와 합계 행은 유지됩니다.");
        if(!await confirmDialog("선택한 과목과 시수를 삭제할까요?"))return;
      }
      const next=direction?insertRow(latest,at):removeRows(latest,row,end);
      if(!direction){
        const remaining=new Set(next.rows.map(r=>r.id));
        const parts=sections(latest);
        next.rows=next.rows.map(r=>{
          const original=latest.rows.find(o=>o.id===r.id)!;
          const cells={...r.cells};
          for(const key of ["area","group"]){
            const first=owner(latest,original,key);
            if(remaining.has(first.id)||owner(next,r,key)!==r)continue;
            cells[key]=first.cells[key];
            if(key===(parts.get(r.id)==="subjects"?"group":"area"))cells.base=first.cells.base;
          }
          return {...r,cells};
        });
      }
      update(editPlan(latest,next));
    }catch(error){toast.error(error instanceof Error?error.message:"행을 확인하세요.");}
  }
  async function pull(){
    try{
      await finish.current?.();
      const latest=current.current!.draft;
      const sources=await Promise.all([0,1,2].map(async g=>(await readDraft<FilePlan>(prefix+"cohort:"+(year-g),userId))?.document.published));
      const grades=sources.flatMap((s,i)=>s?[i]:[]);
      if(!grades.length)return toast.info("해당 입학년도의 3개년 마감본이 없어요.");
      const free=grades.filter(i=>Math.floor(sources[i]!.term/2)===i);
      if(free.length>1)return toast.info("여러 학년의 자유학기가 겹쳐요. 학년별 마감본을 확인하세요.");
      if(!await confirmDialog(grades.map(g=>(year-g)+"학년도 입학생 → "+(g+1)+"학년").join("\n")+"\n일치하는 과목의 두 학기 시수와 주 수를 바꿉니다. 자유학기가 포함되면 해당 학기로 변경합니다. 불러올까요?"))return;
      let next=latest;
      for(const g of grades)next=importGrade(next,sources[g]!,g);
      update(moveTerm(next,kind,year,next.term));
      toast.success("마감본을 불러왔어요. 실행 취소로 되돌릴 수 있어요.");
    }catch(error){toast.error(error instanceof Error?error.message:"마감본을 확인하세요.");}
  }
  const balance=Number(p.rows.find(r=>r.id==="sum-total")?.cells.delta);
  const tools=<>
    <label>자유학기 <select aria-label="자유학기" disabled={closed} value={p.term} onChange={async e=>{
      const t=Number(e.target.value);
      await finish.current?.();
      const latest=current.current!.draft;
      if(Object.values(latest.basis).some(b=>b.f)&&!await confirmDialog("입력한 자유학기 시수를 "+terms[t]+"로 옮길까요?"))return;
      update(moveTerm(latest,kind,year,t));
    }}>{terms.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
    <Button variant="ghost" size="sm" disabled={closed||!subject} onClick={()=>update(calculate({...p,excluded:{...p.excluded,[selected.id]:!skip}}))}>{skip?"과목 수에 포함":"과목 수에서 제외"}</Button>
    {kind==="annual"&&<Button variant="ghost" size="sm" disabled={closed} onClick={pull}>3개년 마감본 불러오기</Button>}
  </>;
  return <section className="lab-sheet" aria-label="실험실 교육과정 편성">
    <header className="lab-title">
      <h1 className="font-bold text-xl">{title}</h1>
      <p className="text-xs text-muted-foreground">{school}{closed?" · 마감":""}</p>
      <ReaderYearPicker label={kind==="cohort"?"입학년도":"학년도"} cohort={kind==="cohort"} years={Array.from({length:9},(_,i)=>year-5+i)} value={year} disabled={saving} onChange={async y=>{if(await save(false,true))setYear(y);}}/>
    </header>
    <RecordWorkbook key={revision} userId={userId} tableLabel={title} table={p} mode={closed?"read":"write"} allowRows maxRows={p.rows.length}
      cellLocked={lockedCell(p)} protectedColumns={p.columns.map(c=>c.id)} allowColumnSettings={false}
      onSelection={select} finishRef={finish} zoomPercent={zoom} extraStyle={style} initialCell={{row:Math.max(0,pos?.row??1),col:pos?.col??2}}
      onChange={next=>update(editPlan(current.current!.draft,next))} onHistory={history}
      editActions={[
        {label:"위에 행 삽입",run:()=>void structural(-1)},
        {label:"행 삭제",run:()=>void structural(0)},
        {label:"아래에 행 삽입",run:()=>void structural(1)}
      ]}
      renderRibbon={controls=><LabRibbon controls={controls} table={p} plan={{title:year+" "+title,tools}} zoom={zoom} resize={resize}
        locked={closed} toggleClose={()=>void save(true)} wide={wide} expand={()=>expand(!wide)} save={()=>void save()} saving={saving}/>}/>
    <footer className="lab-bottom no-print"><div className="lab-status text-xs text-muted-foreground">
      <span role="status">{saving?"저장 중":status}</span><span>이 기기에 저장</span>
      <span title="일반학기 대비 자유학기 총시수 차이">자유학기 차이 {balance>0?"+":""}{balance}시간</span>
      {pos&&<span className="lab-summary">{selectionSummary(p,pos)}</span>}
      <div>
        <ToolbarIconButton aria-label={wide?"전체화면 종료":"전체화면"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
        <ToolbarIconButton aria-label="축소" disabled={zoom<=60} onClick={()=>resize(zoom-10)}><Minus/></ToolbarIconButton>
        <button type="button" onClick={()=>resize(100)}>{zoom}%</button>
        <ToolbarIconButton aria-label="확대" disabled={zoom>=160} onClick={()=>resize(zoom+10)}><Plus/></ToolbarIconButton>
      </div>
    </div></footer>
  </section>;
}
