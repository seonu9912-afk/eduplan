"use client";
import {useMemo,useEffect,useImperativeHandle,useRef,useState,type RefObject} from "react";
import {Maximize,Minimize,Minus,Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {ContentSkeleton} from "@/components/ui/content-skeleton";
import {confirmDialog} from "@/components/ui/feedback-dialog";
import {ToolbarIconButton} from "@/components/ui/page-toolbar";
import {RecordWorkbook,type WorkbookControls} from "@/components/ui/record-workbook";
import {planLayout} from "@/lib/lab/layout";
import {ReaderViewSegment,ReaderYearPicker} from "../reader-controls";
import {readDraft,writeDraft,DraftConflict,type LocalDraft} from "@/lib/draft-storage";
import {toast} from "@/lib/toast-store";
import {selectionSummary} from "@/lib/lab/staff";
import {editColumn,custom,insertRow,removeRows} from "@/lib/lab/structure";
import {withSheetSpace,calculate,editPlan,labels,lockedCell,terms,autonomous,owner,moveTerm,summary,sections,excluded,type FilePlan,type Plan,type Kind} from "@/lib/lab/plan";
import {commitView,loadCurriculum,linkedView,type Curriculum} from "@/lib/lab/linked-plans";
import {resizeSupport,emptySupply,supplyView} from "@/lib/lab/supply";
import type {DynamicTable} from "@/lib/dynamic-table";
import {LabRibbon,extraStyle} from "./lab-ribbon";

type Props={
  school:string;workspaceId:string;userId:string;kind:Kind|"supply"; counts:number[];year:number;setYear:(year:number)=>void;
  onDirtyChange:(dirty:boolean)=>void;wide:boolean;expand:(v:boolean)=>void;
  leave:RefObject<(()=>Promise<boolean>)|null>;
};
export function PlanEditor({counts,school,workspaceId,userId,kind,year,setYear,onDirtyChange,wide,expand,leave}:Props){
  const [semester,setSemester]=useState("0");
  const supply=kind==="supply";
  const prefix=["lab-saved-v2",userId,workspaceId,"curriculum"].join(":")+":";
  const key=prefix+kind+":"+year;
  const [file,setFile]=useState<FilePlan>();
  const linked=useRef<Awaited<ReturnType<typeof loadCurriculum>>|null>(null);
  const baseline=useRef<Plan|null>(null);
  const channel=useRef<BroadcastChannel|null>(null);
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
  const viewport=useRef<{sheetViewStartColumn:number;sheetViewStartRow:number;offsetX:number;offsetY:number}|null>(null);
  const dirty=useRef(false);
  useEffect(()=>{
    let active=true;
    const type=kind==="cohort"?"cohort":"annual";
    const bus=typeof BroadcastChannel==="undefined"?null:new BroadcastChannel(prefix);
    channel.current=bus;
    if(bus)bus.onmessage=()=>{
      if(!active||pending.current||dirty.current)return;
      reload(n=>n+1);
    };
    Promise.all([loadCurriculum(prefix,userId,type,year),kind==="supply"?readDraft<FilePlan>(key,userId):null]).then(([data,saved])=>{
      if(!active||dirty.current)return;
      linked.current=data;stored.current=saved;
      const source=data.book.views[type+":"+year];
      const original=kind==="supply"?saved?.document:source;
      const draft=source?.closed?structuredClone(source.draft):linkedView(data.book,type,year,source?.draft);
      baseline.current=draft;
      timeline.current={past:[],future:[]};
      if(kind==="supply"){
        draft.supply=original?.draft.supply??emptySupply();
        draft.printView=original?.draft.printView;
        draft.schoolCounts=counts;
      }
      current.current=original?.closed?original:{...original,draft:kind==="supply"?draft:withSheetSpace(draft),closed:false};
      setFile(current.current);
      if(original)report(original.closed?"마감 완료":"저장 완료");
      else if(Object.keys(data.book.grades).length)report("편성표 연동");
    }).catch(()=>{if(active)fail(true);});
    return ()=>{active=false;bus?.close();};
  },[key,kind,userId,year,retry,prefix,counts]);
  async function save(toggle=false,onlyDirty=false,quiet=false){
    if(pending.current)return false;
    pending.current=true;busy(true);
    try{
      if(!quiet)await finish.current?.();
      const latest=current.current;
      if(!latest||onlyDirty&&!dirty.current)return true;
      if(!toggle&&latest.closed)return true;
      const document=toggle?{...latest,closed:!latest.closed,published:latest.closed?latest.published:latest.draft}:latest;
      if(kind==="supply"){
        stored.current=await writeDraft({key,userId,workspaceId,document,baseVersion:1},stored.current);
      }else{
        const data=linked.current!;
        if(toggle&&latest.closed)document.draft=linkedView(data.book,kind,year,latest.draft);
        const book=commitView(data.book,kind,year,toggle&&latest.closed?document.draft:baseline.current!,document);
        const saved=await writeDraft<Curriculum>({key:prefix+"linked",userId,workspaceId,document:book,baseVersion:1},data.saved);
        linked.current={saved,book};baseline.current=document.draft;
        channel.current?.postMessage(saved.revision);
      }
      if(current.current!==latest){
        if(!quiet)toast.info("저장 중 수정한 내용이 있어요. 다시 저장해 주세요.");return false;
      }
      current.current=document;setFile(document);
      dirty.current=false;onDirtyChange(false);
      if(toggle)timeline.current={past:[],future:[]};
      report(document.closed?"마감 완료":"저장 완료");
      if(!quiet)toast.success(toggle?document.closed?"이 기기에 마감본을 저장했어요.":"마감을 해제했어요. 직전 마감본은 유지돼요.":"이 기기에 저장했어요.");
      return true;
    }catch(error){
      toast.error(error instanceof DraftConflict?"다른 탭에서 저장본이 바뀌었어요. 입력은 유지됩니다.":"입력과 기기 저장소를 확인하세요. 저장하지 못했어요.");
      return false;
    }finally{pending.current=false;busy(false);}
  }
  useEffect(()=>{
    if(!dirty.current||kind==="supply"||file?.closed)return;
    const timer=setTimeout(()=>void save(false,true,true),500);
    return ()=>clearTimeout(timer);
  },[file,kind]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const draft=file?.draft;
  const view=useMemo(()=>draft?.supply?supplyView(draft,draft.schoolCounts??counts,draft.supply,Number(semester),draft.printView):undefined,[draft,counts,semester]);
  const layout=useMemo(()=>draft&&!view?planLayout(draft):undefined,[draft,view]);
  if(failed)return <Button onClick={()=>{fail(false);reload(n=>n+1);}}>기기 저장소 다시 열기</Button>;
  if(!file)return <ContentSkeleton label="편성표 여는 중…" rows={5}/>;
  const {draft:p,closed}=file;
  const title=supply?"교사 수급안":labels[kind];
  const display=view?.table??p;
  const grid=view?.grid??layout!;
  function edit(next:DynamicTable){
    const latest=current.current!.draft;
    if(view){
      update({...latest,supply:view.apply(next),printView:{...next,columns:[],rows:[]}});
    }else update(editPlan(latest,next));
  }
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
  const bottom=p.rows.findIndex(r=>r.id==="sum-count");
  async function column(direction:number,count=1){
    try{
      await finish.current?.();
      const latest=current.current!.draft;
      const start=pos?.col??0,right=pos?.right??start;
      const at=direction===1?right+1:start;
      let next:DynamicTable=latest;
      if(!direction){
        if(latest.columns.slice(start,right+1).some(c=>!custom(c.id)))return toast.info("기본 열은 삭제할 수 없어요.");
        if(!await confirmDialog("선택한 열과 입력 내용을 삭제할까요?"))return;
        for(let j=right;j>=start;j--)next=editColumn(next,j,"remove");
      }else{
        for(let j=0;j<count;j++)next=editColumn(next,at,"insert","",true);
      }
      update(editPlan(latest,next));
    }catch(error){toast.error(error instanceof Error?error.message:"열을 확인하세요.");}
  }
  async function structural(direction:number,count=1){
    try{
      await finish.current?.();
      const latest=current.current!.draft;
      if(view&&latest.supply){
        const id=view.table.rows[row]?.id??"";
        if(!direction&&!await confirmDialog("선택한 지원 행과 연결된 지원 내역을 삭제할까요?"))return;
        update({...latest,supply:resizeSupport(latest.supply,Number(semester),id,direction,count)});
        return;
      }
      const at=direction===1?end+1:row;
      const outside=at>latest.rows.findIndex(r=>r.id==="sum-count");
      if(at<1||!outside&&at>latest.rows.findIndex(r=>r.id==="sum-free"))return toast.info("과목 또는 활동 행을 선택하세요.");
      if(!direction){
        if(latest.rows.slice(row,end+1).some(r=>summary(r.id)))return toast.info("소계와 합계 행은 유지됩니다.");
        if(!await confirmDialog(outside?"선택한 행과 입력 내용을 삭제할까요?":"선택한 과목과 시수를 삭제할까요?"))return;
      }
      let next:DynamicTable=direction?latest:removeRows(latest,row,end);
      if(direction)for(let i=0;i<count;i++)next=insertRow(next,at);
      if(!direction){
        const remaining=new Set(next.rows.map(r=>r.id));
        const parts=sections(latest);
        next.rows=next.rows.map(r=>{
          if(!parts.has(r.id))return r;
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
  const parts=sections(p);
  const targets=p.rows.slice(Math.max(0,row),end+1).filter(r=>parts.get(r.id)==="subjects"&&String(r.cells.name??"").trim());
  const marked=targets.length>0&&targets.every(r=>autonomous(p,r));
  async function mark(){
    await finish.current?.();
    const latest=current.current!.draft;
    const flags={...latest.autonomous};
    for(const r of targets)flags[r.id]=!marked;
    update(calculate({...latest,autonomous:flags}));
  }
  const balance=Number(p.rows.find(r=>r.id==="sum-total")?.cells.delta);
  const tools=view?<span>교과 수업시수를 지우면 자동값으로 돌아갑니다. ◥ 직접 수정</span>:<>
    <Button variant="ghost" size="sm" disabled={closed} onClick={()=>{update({...p,sizes:{rows:p.sizes?.rows??{},cols:{}}});reset(n=>n+1);}}>기본 열 너비</Button>
    <label>자유학기 <select aria-label="자유학기" disabled={closed} value={p.term} onChange={async e=>{
      const t=Number(e.target.value);
      await finish.current?.();
      const latest=current.current!.draft;
      if(Object.values(latest.basis).some(b=>b.f)&&!await confirmDialog("입력한 자유학기 시수를 "+terms[t]+"로 옮길까요?"))return;
      update(moveTerm(latest,kind==="cohort"?"cohort":"annual",year,t));
    }}>{terms.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
    <Button variant="ghost" size="sm" disabled={closed||!subject} onClick={()=>update(calculate({...p,excluded:{...p.excluded,[selected.id]:!skip}}))}>{skip?"과목 수에 포함":"과목 수에서 제외"}</Button>
    <Button variant="ghost" size="sm" disabled={closed||!targets.length} onClick={mark}>{marked?"학교자율시간 지정 해제":"학교자율시간 지정"}</Button>
  </>;
  return <section className="lab-sheet" aria-label="실험실 교육과정 편성">
    <header className="lab-title">
      <h1 className="font-bold text-xl">{title}</h1>
      <p className="text-xs text-muted-foreground">{school}{closed?" · 마감":""}</p>
      <ReaderYearPicker label={kind==="cohort"?"입학년도":"학년도"} cohort={kind==="cohort"} years={Array.from({length:9},(_,i)=>year-5+i)} value={year} disabled={saving} onChange={async y=>{if(await save(false,true))setYear(y);}}/>
    </header>
    {view&&p.supply&&<div className="lab-counts no-print">
      <ReaderViewSegment variant="page" label="수급 학기" options={["1학기","2학기"].map((label,i)=>({label,value:String(i)}))} value={semester}
        onChange={async v=>{await finish.current?.();setSemester(v);select(undefined);}}/>
      <strong>편성 학급 수</strong>
      {view.classes.map((n,i)=><label key={i}>{i+1}학년
        <input type="number" min={0} step={1} disabled={closed} value={n} onChange={e=>{
          const value=e.target.valueAsNumber;
          const latest=current.current!.draft,s=latest.supply!,classes={...s.classes};
          if(!e.target.value)delete classes[i];
          else if(Number.isInteger(value)&&value>=0)classes[i]=value;
          else return;
          update({...latest,supply:{...s,classes}});
        }}/>
        {p.supply!.classes[i]!=null&&<button type="button" disabled={closed} title={"학교 정보 "+counts[i]+"학급으로 복원"} onClick={()=>{
          const classes={...p.supply!.classes};delete classes[i];update({...p,supply:{...p.supply!,classes}});
        }}>◥</button>}
      </label>)}
      합계 {view.classes.reduce((a,b)=>a+b,0)}학급
    </div>}
    <RecordWorkbook viewport={viewport} grid={grid} key={revision+":"+semester+":"+JSON.stringify(grid.spans)} userId={userId} tableLabel={title} table={display} mode={closed?"read":"write"} allowRows={!view} maxRows={view?display.rows.length:500}
      plainCell={view?undefined:(i,c)=>i>bottom||custom(c.id)}
      cellLocked={view?.locked??lockedCell(p)} protectedColumns={display.columns.map(c=>c.id)} allowColumnSettings={false}
      onSelection={select} finishRef={finish} zoomPercent={zoom} extraStyle={extraStyle} initialCell={{row:Math.max(0,pos?.row??1),col:pos?.col??2}}
      onChange={edit} onHistory={history}
      editActions={[
        {label:"위에 행 삽입",run:n=>void structural(-1,n)},
        {label:"행 삭제",run:()=>void structural(0)},
        {label:"아래에 행 삽입",run:n=>void structural(1,n)},
        ...view?[]:[{label:"왼쪽에 열 삽입",run:(n?:number)=>void column(-1,n)},
        {label:"오른쪽에 열 삽입",run:(n?:number)=>void column(1,n)},
        {label:"열 삭제",run:()=>void column(0)}]
      ]}
      renderRibbon={controls=><LabRibbon controls={controls} table={display} plan={{grid,title:year+" "+title+(view?" "+(Number(semester)+1)+"학기":""),tools,classes:view?.classes}} zoom={zoom} resize={resize}
        locked={closed} toggleClose={()=>void save(true)} wide={wide} expand={()=>expand(!wide)} save={()=>void save()} saving={saving}/>}/>
    <footer className="lab-bottom no-print"><div className="lab-status text-xs text-muted-foreground">
      <span role="status">{saving?"저장 중":status}</span><span>이 기기에 저장</span>
      {view?<span>{pos&&display.rows[pos.row]?.id==="lesson"?"자동 산출 "+(view.base[view.ids[Math.floor((pos.col-2)/2)]]??"—")+"시간 · 지우면 복원":"◥ 직접 수정"}</span>:<span title="일반학기 대비 자유학기 총시수 차이">자유학기 차이 {balance>0?"+":""}{balance}시간</span>}
      {pos&&<span className="lab-summary">{selectionSummary(display,pos)}</span>}
      <div>
        <ToolbarIconButton aria-label={wide?"전체화면 종료":"전체화면"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
        <ToolbarIconButton aria-label="축소" disabled={zoom<=60} onClick={()=>resize(zoom-10)}><Minus/></ToolbarIconButton>
        <button type="button" onClick={()=>resize(100)}>{zoom}%</button>
        <ToolbarIconButton aria-label="확대" disabled={zoom>=160} onClick={()=>resize(zoom+10)}><Plus/></ToolbarIconButton>
      </div>
    </div></footer>
  </section>;
}
