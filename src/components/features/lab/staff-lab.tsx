"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import {Modal} from "@/components/common";
import {custom,editColumn,insertRow,removeRows} from "@/lib/lab/structure";
import {dept} from "@/lib/lab/changes";
import { Drawer } from "@/components/ui/drawer";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import {TimetableLab} from "./timetable-lab";
import {PlanEditor} from "./plan-editor";
import {labels,type Kind} from "@/lib/lab/plan";
import { CalendarDays,BookOpen,UsersRound, Network, School, Minus, Plus, Maximize, Minimize } from "lucide-react";
import { ToolbarIconButton } from "@/components/ui/page-toolbar";
import { StaffClose } from "./staff-close";
import { applyDue, personId, linkRooms, projectHomes, today, schoolYear } from "@/lib/lab/changes";
import { LabRibbon, displayStyle } from "./lab-ribbon";
import "./lab-sheet.css";
import { RecordWorkbook, type WorkbookControls } from "@/components/ui/record-workbook";
import { readDraft, writeDraft, DraftConflict, type LocalDraft } from "@/lib/draft-storage";
import { toast } from "@/lib/toast-store";
import { assignmentTable, directory, example, registry, states, tabs, upgrade, emptyRow, effectiveRights, selectionSummary,
  type LabBook, type Tab } from "@/lib/lab/staff";
import {applyWrites,type Write} from "@/lib/sheet-engine/records-model";
import type { DynamicTable } from "@/lib/dynamic-table";

const icons = {staff:UsersRound,work:Network,rooms:School};
type Page=Tab|Kind|"supply"|"timetable";
const links = [...tabs.map(({value,label})=>({
  id:value,label,icon:icons[value],
})),{id:"annual" as const,label:labels.annual,icon:CalendarDays,},{id:"cohort" as const,label:labels.cohort,icon:BookOpen},{id:"supply" as const,label:"교사 수급안",icon:UsersRound},{id:"timetable" as const,label:"시간표 샘플",icon:CalendarDays}];
type Props = {
  school:string; year?:number;curriculum:boolean;counts:number[];
  userId:string; workspaceId:string; yearId:string; onDirtyChange:(dirty:boolean)=>void;
};

export function StaffLab({curriculum,counts,school,year,userId,workspaceId,yearId,onDirtyChange}:Props) {
  const legacy=["lab-staff-v1",userId,workspaceId,yearId].join(":");
  const key=["lab-staff-v1",userId,workspaceId,"continuous"].join(":");
  const [plan,showPlan]=useState<Kind|"supply"|"timetable"|undefined>(curriculum?"annual":undefined);
  const [period,setPeriod]=useState(year??schoolYear(today()));
  const leave=useRef<(()=>Promise<boolean>)|null>(null);
  const [wide,expand]=useState(false);
  const [bands,highlight]=useState(true);
  const [closing,setClosing]=useState(false);
  const style=useMemo(()=>displayStyle(bands),[bands]);
  useEffect(()=>{
    const exit=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!document.querySelector('[role="dialog"]'))expand(false);};
    window.addEventListener("keydown",exit);
    return ()=>window.removeEventListener("keydown",exit);
  },[]);
  const [book,setBook] = useState<LabBook>();
  const current = useRef<LabBook | undefined>(undefined);
  const saved = useRef<LocalDraft<LabBook> | null>(null);
  const permanent=key.replace("lab-staff-v1:","lab-saved-v2:");
  const manual=useRef<LocalDraft<LabBook>|null>(null);
  const finish=useRef<(()=>Promise<void>)|null>(null);
  const [status,report]=useState("예시");
  const [account,manage]=useState<{mode:string;row:number}|null>(null);
  const [newCol,setNewCol]=useState<number>();
  type Snapshot={book:LabBook;tab:Tab};
  const timeline=useRef<{past:Snapshot[];future:Snapshot[]}>({past:[],future:[]});
  const [pending,ask]=useState<Write>();
  const [anchors,locate]=useState<Partial<Record<Tab,{row:number;col:number}>>>({});
  const [selection,setSelection]=useState<WorkbookControls["pos"]>();
  const [zoom,resize]=useState(100);
  const [tab,select] = useState<Tab>("staff");
  const [panel,open] = useState<"add"|"history"|null>(null);
  const [revision,reset] = useState(0);
  const [saving,setSaving] = useState(false);
  const [dirty,mark] = useState(false);
  const [failed,setFailed] = useState(false);
  const [retry,reload] = useState(0);
  useEffect(()=>{
    let active=true;
    Promise.all([readDraft<LabBook>(key,userId),readDraft<LabBook>(permanent,userId)]).then(async ([draft,stored])=>{
      if(!active)return;
      saved.current=draft;manual.current=stored;
      const previous=!draft&&!stored?await Promise.all([readDraft<LabBook>(legacy,userId),readDraft<LabBook>(legacy.replace("lab-staff-v1:","lab-saved-v2:"),userId)]):[];
      const restore=draft&&(!stored||draft.savedAt>stored.savedAt)&&
        (!stored||await confirmDialog("저장 후 변경된 내용을 복구할까요?"));
      if(!active)return;
      const old=previous.slice().sort((a,b)=>(b?.savedAt??0)-(a?.savedAt??0))[0];
      const source=(restore?draft?.document:stored?.document)??old?.document??example();
      const migrated=upgrade(source);
      current.current=applyDue(source.work.columns.some(c=>c.id==="home")?migrated:projectHomes(migrated),today());
      report(restore?"복구됨":stored||old?"저장 완료":"예시");
      if(restore){mark(true);onDirtyChange(true);}
      try{
        const last=JSON.parse(sessionStorage.getItem(key+":view")??"null");
        if(tabs.some(t=>t.value===last?.tab)){
          select(last.tab);locate(last.anchors??{});
        }
      }catch{/* Browser storage may be unavailable. */}
      setBook(current.current);
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;onDirtyChange(false);};
  },[key,permanent,userId,onDirtyChange,retry,legacy]);
  useEffect(()=>{
    if(!book?.scheduled)return;
    const timer=setInterval(()=>{
      if(!current.current)return;
      const next=applyDue(current.current,today());
      if(next!==current.current){timeline.current={past:[],future:[]};current.current=next;setBook(next);report("마감 완료");}
    },30000);
    return ()=>clearInterval(timer);
  },[book?.scheduled]);
  const staff = book?.staff;
  const rosterView=tab!=="staff"&&book?.scheduled?book.history?.at(-1)?.staff:staff;
  const people = useMemo(()=>rosterView ? directory(rosterView) : [],[rosterView]);
  const references = useMemo(()=>({"lab-person":people}),[people]);
  const source = book?.[tab];
  const table = useMemo(()=>source && tab!=="staff" ? assignmentTable(source,people) : source,[source,tab,people]);

  function history(undo:boolean){
    const {past,future}=timeline.current;
    const from=undo?past:future,to=undo?future:past;
    const prior=from.pop(),now=current.current;
    if(!prior||!now)return;
    to.push({book:now,tab:prior.tab});
    if(tab!==prior.tab){select(prior.tab);setSelection(undefined);}
    else if(now[tab].sizes!==prior.book[tab].sizes){
      if(selection)locate(prev=>({...prev,[tab]:selection}));
      reset(n=>n+1);
    }
    change(prior.book,false);
  }
  function change(next:LabBook,record=true){
    if(current.current&&record){
      const {past,future}=timeline.current;
      if(past.length>=100)past.shift();
      past.push({book:current.current,tab});
      future.length=0;
    }
    current.current=next;
    setBook(next);
    report("저장 전");mark(true);
    onDirtyChange(true);
  }
  const locked=!!(tab==="staff"?book?.closedStaff||book?.scheduled:book?.closedWork);
  function update(sheet:Tab,next:DynamicTable){
    if(locked)return;
    if(!current.current)return;
    // The dropdown is a projection of the roster, not a second source of names.
    const tableToStore = sheet === "staff" ? next : {...next, columns:next.columns.map(col=>
      col.type==="lab-person" ? {...col,options:{...col.options,choices:undefined}} : col)};
    const updated={...current.current,[sheet]:tableToStore};
    change(sheet==="work"?linkRooms(current.current,tableToStore):sheet==="rooms"?projectHomes(updated):updated);
  }
  async function save(full=true,auto=false){
    if(!auto)await finish.current?.();
    const document=current.current;
    if(!document||saving)return;
    setSaving(true);
    try{
      const ref=full?manual:saved;
      ref.current=await writeDraft({key:full?permanent:key,userId,workspaceId,document,baseVersion:1},ref.current);
      if(current.current===document){
        if(full){mark(false);onDirtyChange(false);}
        report(full?"저장 완료":"저장 전");
        if(!auto)toast.success("이 기기에 저장했어요.");
      }else if(!auto)toast.info("저장 도중 편집한 내용은 다시 저장하세요.");
    }catch(error){
      report("저장 실패");
      toast.error(error instanceof DraftConflict ? "다른 탭의 저장본이 변경됐어요. 현재 입력은 유지됩니다." : "기기에 저장하지 못했어요. 입력은 유지됩니다.");
    }finally{setSaving(false);}
  }
  useEffect(()=>{
    if(!dirty||!book||!current.current||closing)return;
    const timer=setTimeout(()=>void save(false,true),3000);
    return ()=>clearTimeout(timer);
  },[book,dirty,closing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(plan)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&!document.querySelector('[role="dialog"]')){
        e.preventDefault();void save();
      }
    }
    window.addEventListener("keydown",shortcut,true);
    return ()=>window.removeEventListener("keydown",shortcut,true);
  });
  useEffect(()=>{
    if(!selection||!book)return;
    try{
      const last=JSON.parse(sessionStorage.getItem(key+":view")??"null");
      sessionStorage.setItem(key+":view",JSON.stringify({tab,anchors:{...last?.anchors,[tab]:{row:selection.row,col:selection.col}}}));
    }catch{/* The workbook remains editable without session storage. */}
  },[book,selection,key,tab]);
  const switching=useRef(false);
  const resolving=useRef(false);
  async function switchMenu(target:Page){
    if(target===(plan??tab)||switching.current||pending)return;
    switching.current=true;
    resolving.current=false;
    try{
      if(plan){
        if(leave.current&&!await leave.current())return;
      }else{
        await finish.current?.();
        if(resolving.current)return;
      }
      if(target==="annual"||target==="cohort"||target==="supply"||target==="timetable"){
        if(!plan&&current.current!==manual.current?.document&&(dirty||current.current!==book)){
          await save();
          if(current.current!==manual.current?.document)return;
        }
        showPlan(target);return;
      }
      showPlan(undefined);
    }catch{
      toast.error("현재 셀 입력을 확인한 후 메뉴를 이동해 주세요.");
      return;
    }finally{switching.current=false;}
    if(selection)locate(prev=>({...prev,[tab]:{row:selection.row,col:selection.col}}));
    setSelection(undefined);select(target);
  }
  const selected=account&&staff?.rows[account.row];
  const email=(row:NonNullable<typeof selected>)=>String(row.cells.email??"").trim().toLowerCase();
  function connection(row:NonNullable<typeof selected>){
    const found=book?.accounts?.[row.id];
    return found?.email===email(row)?found.linked?"연결됨":"초대됨":"미연결";
  }
  if(failed)return <Button onClick={()=>{setFailed(false);reload(n=>n+1);}}>기기 저장소 다시 열기</Button>;
  if(!book||!table)return <ContentSkeleton label="실험실 자료 여는 중…" rows={5}/>;
  const candidates=pending?people.filter(p=>p.label.includes(pending.text.trim())):[];
  function assign(label:string,roster=book!.staff){
    if(!pending||!book||!table)return;
    try{
      const next=applyWrites({table,allowRows:true,registry,references:{"lab-person":directory(roster)}},[{...pending,text:label}]);
      const updated={...book,staff:roster,[tab]:{...next,columns:book[tab].columns}};
      change(tab==="work"?linkRooms(book,updated.work):projectHomes(updated));
      ask(undefined);open(null);
    }catch(error){toast.error(error instanceof Error?error.message:"성명을 확인하세요.");}
  }
  async function commit(next:LabBook,reopen=false){
    if(saving)return;
    setSaving(true);
    try{
      manual.current=await writeDraft({key:permanent,userId,workspaceId,document:next,baseVersion:1},manual.current);
      current.current=next;setBook(next);mark(false);onDirtyChange(false);timeline.current={past:[],future:[]};
      setClosing(false);report("저장 완료");reset(n=>n+1);
      toast.success(reopen?"마감을 해제했어요. 기존 마감 자료는 유지됩니다.":next.scheduled?next.scheduled+" 적용 예정":"이 기기에 저장했어요.");
    }catch{toast.error("마감 상태를 저장하지 못했어요. 다른 탭의 변경과 저장 공간을 확인하세요.");}
    finally{setSaving(false);}
  }
  async function toggleClose(){
    resolving.current=false;
    await finish.current?.();
    const data=current.current;
    if(!data||resolving.current)return;
    if(!locked)return setClosing(true);
    if(tab==="staff"&&data.scheduled)return toast.info("먼저 업무분장 적용 예약을 해제하세요.");
    if(data.scheduled&&!await confirmDialog("적용 예약을 취소하고 다시 편집할까요?"))return;
    await commit(tab==="staff"?{...data,closedStaff:false}:{...data,closedWork:false,scheduled:undefined,history:data.scheduled?data.history?.slice(0,-1):data.history},true);
  }
  const applied=book.history?.at(-1)?.date;
  const {row=0,end=0,col=0,right=0}=selection??{};
  function structure(run:()=>DynamicTable){
    try{
      const next=run();
      if(next===table)return;
      locate(prev=>({...prev,[tab]:{row:Math.max(0,row),col:Math.min(col,next.columns.length-1)}}));
      update(tab,next);
    }catch(error){toast.error(error instanceof Error?error.message:"선택 범위를 확인하세요.");}
  }
  const commands=[
    {label:"위에 행 삽입",run:()=>structure(()=>insertRow(table,Math.max(0,row)))},
    {label:"아래에 행 삽입",run:()=>structure(()=>insertRow(table,end+1))},
    {label:"왼쪽에 열 삽입",run:()=>setNewCol(col)},
    {label:"오른쪽에 열 삽입",run:()=>setNewCol(right+1)},
    {label:"왼쪽으로 이동",run:()=>structure(()=>editColumn(table,col,"left"))},
    {label:"오른쪽으로 이동",run:()=>structure(()=>editColumn(table,col,"right"))},
    {label:"열 삭제",run:async()=>{
      if(!custom(table.columns[col]?.id??""))return toast.info("기본 열은 삭제할 수 없어요.");
      if(await confirmDialog("선택한 열을 보관함으로 옮길까요?"))structure(()=>editColumn(table,col,"remove"));
    }},
    {label:"행 삭제",run:async()=>{
      if(row<0||row>=table.rows.length)return toast.info("삭제할 자료 행을 선택하세요.");
      if(await confirmDialog("선택한 행을 보관함으로 옮길까요? 기존 마감 기록은 유지돼요."))structure(()=>removeRows(table,row,end));
    }},
  ];
  const title=links.find(item=>item.id===tab)!.label;
  return <WorkSidebarLayout<Page> title="실험실" navLabel="실험실 메뉴" initiallyCollapsed
    className={wide?"lab-shell lab-wide":"lab-shell"} items={curriculum?links.slice(3):links.slice(0,3)} value={plan??tab} onChange={switchMenu}>
    {plan==="timetable"?<TimetableLab {...{userId,workspaceId,wide,expand}}/>:plan?<PlanEditor key={plan+period} {...{counts,school,userId,workspaceId,onDirtyChange,wide,expand,leave}} kind={plan} year={period} setYear={setPeriod}/>:
    <section className="lab-sheet" aria-label="실험실 교직원 관리">
    <header className="lab-title">
      <h1 className="font-bold text-xl">{title}</h1>
      <p className="text-xs text-muted-foreground">{school}{tab!=="staff"&&" · "+schoolYear(applied??today())+"학년도"+(applied?" · "+applied+(book.scheduled?" 적용 예정":locked?" 적용":" 직전 마감"):"")}{locked?" · 마감":""}</p>
    </header>
    <RecordWorkbook editActions={commands} onHistory={history} initialCell={anchors[tab]} resolveInput={write=>{
        if(table.columns[write.column]?.type!=="lab-person"||!write.text.trim()||write.text.includes("\n"))return false;
        const input=write.text.trim();
        if(tab==="work"&&!people.some(p=>p.name===input||p.label===input))return false;
        if(people.filter(p=>(p.active||tab==="work"&&p.leave)&&(p.name===input||p.label.replace(/\s/g,"")===input.replace(/\s/g,""))).length===1)return false;
        resolving.current=true;ask(write);return true;
      }} onSelection={setSelection} finishRef={finish} zoomPercent={zoom} extraStyle={style}
      renderRibbon={controls=><LabRibbon book={book} tab={tab} accounts={(mode,row)=>manage({mode,row})} controls={controls} table={table} zoom={zoom} resize={resize}
        add={()=>open("add")} locked={locked} toggleClose={toggleClose} historyView={()=>open("history")} wide={wide} expand={()=>expand(!wide)} bands={bands} highlight={()=>highlight(!bands)} save={()=>void save()} saving={saving}/>}
      key={tab+revision} table={table} mode={locked?"read":"write"} allowRows
      userId={userId} registry={registry} references={references}
      protectedColumns={table.columns.map(c=>c.id)} allowColumnSettings={false}
      tableLabel={title}
      onChange={next=>update(tab,next)}
    />
    <footer className="lab-bottom no-print">
      <div className="lab-status text-xs text-muted-foreground">
        <span role="status">{saving?"저장 중":status}</span>
        <span>가상 자료 전용 · 이 기기에 저장</span>
        {selection&&<span className="lab-summary">{selectionSummary(table,selection)}</span>}
        <div>
          <ToolbarIconButton aria-label={wide?"전체화면 종료":"전체화면"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</ToolbarIconButton>
          <ToolbarIconButton aria-label="축소" disabled={zoom<=60} onClick={()=>resize(zoom-10)}><Minus/></ToolbarIconButton>
          <button type="button" title="기본 크기로" onClick={()=>resize(100)}>{zoom}%</button>
          <ToolbarIconButton aria-label="확대" disabled={zoom>=160} onClick={()=>resize(zoom+10)}><Plus/></ToolbarIconButton>
        </div>
      </div>
    </footer>
    {newCol!==undefined&&<Modal open title="열 삽입" onOpenChange={v=>{if(!v)setNewCol(undefined);}}>
      <form className="workbook-cell" onSubmit={e=>{
        e.preventDefault();
        const name=String(new FormData(e.currentTarget).get("name")??"");
        structure(()=>editColumn(table,newCol,"insert",name));setNewCol(undefined);
      }}><label>열 이름<input required name="name" maxLength={60} placeholder="예) 연번"/></label>
        <Button type="submit">삽입</Button></form></Modal>}
    <Drawer className="lab-drawer" open={!!pending&&panel!=="add"} title="교직원 확인" onOpenChange={v=>{if(!v)ask(undefined);}}>
      <p>‘{pending?.text}’ {candidates.length?"명부에서 교직원을 선택하세요.":"일치하는 교직원이 없어요."}</p>
      {candidates.map(p=><Button key={p.id} disabled={!p.active&&!(tab==="work"&&p.leave)} variant="ghost" onClick={()=>assign(p.label)}>{p.label}{p.leave?" · 휴직":!p.active?" · 재직 아님":""}</Button>)}
      {!book.closedStaff&&!book.scheduled&&!candidates.some(p=>p.name===pending?.text.trim())&&<Button onClick={()=>open("add")}>새 교직원 등록</Button>}
    </Drawer>
    <Drawer className="lab-drawer" open={panel==="add"} footer={<Button form="staff-add" type="submit">명부에 추가</Button>} title="교직원 추가" onOpenChange={v=>{if(!v){open(null);ask(undefined);}}}>
      <form id="staff-add" className="lab-options" onSubmit={event=>{
        event.preventDefault();
        const form=new FormData(event.currentTarget);
        const field=(name:string)=>String(form.get(name)??"").trim();
        const name=field("name");
        if(!name)return toast.error("성명을 입력하세요.");
        const roster=current.current!.staff;
        if(roster.rows.length>=500)return toast.error("명부는 최대 500행까지 편집할 수 있어요.");
        const cells={name,subject:field("subject"),position:field("position"),email:field("email"),
          state:[field("state")],note:field("note")};
        const added={...roster,rows:[...roster.rows,{id:crypto.randomUUID(),cells}]};
        if(pending){
          if(cells.state[0]!=="재직")return toast.info("재직 중인 교직원만 배정할 수 있어요.");
          assign(directory(added).at(-1)!.label,added);return;
        }
        update("staff",added);
        select("staff");open(null);toast.success("명부에 추가했어요.");
      }}>
        {book.staff.columns.filter(c=>c.name&&!custom(c.id)).map(col=><label key={col.id}>{col.name}
          {col.id==="state"?<select name="state">{states.map(s=><option key={s}>{s}</option>)}</select>
           :<input type={col.id==="email"?"email":"text"} name={col.id} required={col.id==="name"} defaultValue={col.id==="position"?"교사":col.id==="name"?pending?.text.trim()??"":""}/>}
        </label>)}

      </form>
    </Drawer>
    <Drawer className="lab-drawer" open={!!account} title={account?.mode??"가입 현황"} onOpenChange={v=>{if(!v)manage(null);}}>
      <p>실험실 모의 계정입니다. 실제 이메일 발송이나 학교 계정 변경은 없어요.</p>
      {account?.mode==="가입 현황"?book.staff.rows.filter(r=>!emptyRow(book.staff,r)).map(r=>
        <p key={r.id}>{String(r.cells.name??"")} · {email(r)||"이메일 없음"} · {connection(r)} {effectiveRights(book,r.id).join(" · ")}</p>)
        :selected&&email(selected)&&selected.cells.name?<>
          <p>{String(selected.cells.name)} · {email(selected)} · {connection(selected)}</p>
          <Button onClick={()=>{
            if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email(selected))||
              book.staff.rows.some(r=>r!==selected&&email(r)===email(selected)))return toast.error("이메일 형식과 중복을 확인하세요.");
            if(connection(selected)==="연결됨")return toast.info("이미 연결됐어요.");
            const linked=account?.mode==="계정 연결";
            if(linked&&connection(selected)!=="초대됨")return toast.info("먼저 가입 초대를 진행하세요.");
            change({...book,accounts:{...book.accounts,[selected.id]:{email:email(selected),linked}}});
            manage(null);
          }}>{account?.mode==="계정 연결"?"모의 가입 승인 및 연결":"모의 초대"}</Button>
        </>:<p>성명과 이메일이 있는 명부 행을 선택하세요.</p>}
    </Drawer>
    {closing&&<StaffClose book={book} staffOnly={tab==="staff"} busy={saving} close={()=>setClosing(false)} save={commit}/>}
    <Drawer className="lab-drawer" open={panel==="history"} title="업무분장 마감 기록" onOpenChange={v=>{if(!v)open(null);}}>
      {!book.history?.length&&<p>마감 기록이 없습니다.</p>}
      {book.history?.map((entry,i)=>{
        const name=(id:string)=>String(entry.staff.rows.find(r=>r.id===id)?.cells.name??"");
        return <details key={i}><summary>{schoolYear(entry.date)}학년도 · {entry.date} {i===book.history!.length-1&&book.scheduled?"적용 예정":""}</summary>
          <p>{entry.departments.join(" · ")}</p>
          {Object.entries(entry.transfers).map(([from,to])=><p key={from}>인수인계 · {name(from)} → {name(to)}</p>)}
          {entry.work.rows.filter(r=>!emptyRow(entry.work,r)).map(r=><p key={r.id}>{dept(entry.work,r)} {String(r.cells.task??"")} {name(personId(r))} · {String(r.cells.detail??"")}</p>)}
        </details>;
      })}
    </Drawer>
  </section>}</WorkSidebarLayout>;
}
