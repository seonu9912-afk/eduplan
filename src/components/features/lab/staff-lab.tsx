"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { Drawer } from "@/components/ui/drawer";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import { UsersRound, Network, School, Minus, Plus } from "lucide-react";
import { ToolbarIconButton } from "@/components/ui/page-toolbar";
import { LabRibbon, extraStyle } from "./lab-ribbon";
import "./lab-sheet.css";
import { RecordWorkbook, type WorkbookControls } from "@/components/ui/record-workbook";
import { readDraft, writeDraft, DraftConflict, type LocalDraft } from "@/lib/draft-storage";
import { toast } from "@/lib/toast-store";
import { assignmentTable, directory, example, registry, review, states, tabs, upgrade, emptyRow, effectiveRights, selectionSummary,
  type LabBook, type Tab } from "@/lib/lab/staff";
import {applyWrites,type Write} from "@/lib/sheet-engine/records-model";
import type { DynamicTable } from "@/lib/dynamic-table";

const icons = {staff:UsersRound,work:Network,rooms:School};
const links = tabs.map(({value,label})=>({
  id:value,label,icon:icons[value],group:"교직원 관리",
}));
type Props = {
  school:string; year?:number;
  userId:string; workspaceId:string; yearId:string; onDirtyChange:(dirty:boolean)=>void;
};

export function StaffLab({school,year,userId,workspaceId,yearId,onDirtyChange}:Props) {
  const key = ["lab-staff-v1",userId,workspaceId,yearId].join(":");
  const [book,setBook] = useState<LabBook>();
  const current = useRef<LabBook | undefined>(undefined);
  const saved = useRef<LocalDraft<LabBook> | null>(null);
  const permanent=key.replace("lab-staff-v1:","lab-saved-v2:");
  const manual=useRef<LocalDraft<LabBook>|null>(null);
  const finish=useRef<(()=>Promise<void>)|null>(null);
  const [status,report]=useState("예시");
  const [account,manage]=useState<{mode:string;row:number}|null>(null);
  const [externalEdit,remember]=useState<{before:DynamicTable}>();
  const [pending,ask]=useState<Write>();
  const [anchors,locate]=useState<Partial<Record<Tab,{row:number;col:number}>>>({});
  const [selection,setSelection]=useState<WorkbookControls["pos"]>();
  const [zoom,resize]=useState(100);
  const [tab,select] = useState<Tab>("staff");
  const [panel,open] = useState<"add"|"review"|null>(null);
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
      const restore=draft&&(!stored||draft.savedAt>stored.savedAt)&&
        (!stored||await confirmDialog("저장본보다 최근에 편집한 임시 저장본을 복구할까요?"));
      if(!active)return;
      current.current=upgrade((restore?draft?.document:stored?.document)??example());
      report(restore?"임시본 복구":stored?"저장 완료":"예시");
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
  },[key,permanent,userId,onDirtyChange,retry]);
  const staff = book?.staff;
  const people = useMemo(()=>staff ? directory(staff) : [],[staff]);
  const references = useMemo(()=>({"lab-person":people}),[people]);
  const source = book?.[tab];
  const table = useMemo(()=>source && tab!=="staff" ? assignmentTable(source,people) : source,[source,tab,people]);

  useEffect(()=>{
    if(!dirty||!book||!current.current)return;
    const timer=setTimeout(()=>void save(false,true),3000);
    return ()=>clearTimeout(timer);
  },[book,dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&!document.querySelector('[role="dialog"]')){
        e.preventDefault();void save();
      }
    }
    window.addEventListener("keydown",shortcut,true);
    return ()=>window.removeEventListener("keydown",shortcut,true);
  });
  function change(next:LabBook){
    current.current=next;
    setBook(next);
    report("저장 전");mark(true);
    onDirtyChange(true);
  }
  function update(sheet:Tab,next:DynamicTable){
    if(!current.current)return;
    // The dropdown is a projection of the roster, not a second source of names.
    const tableToStore = sheet === "staff" ? next : {...next, columns:next.columns.map(col=>
      col.type==="lab-person" ? {...col,options:{...col.options,choices:undefined}} : col)};
    change({...current.current,[sheet]:tableToStore});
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
        report(full?"저장 완료":"임시 저장됨");
        if(!auto)toast.success(full?"이 기기에 저장했어요.":"4시간 동안 임시 저장했어요.");
      }else if(!auto)toast.info("저장 도중 편집한 내용은 다시 저장하세요.");
    }catch(error){
      report("저장 실패");
      toast.error(error instanceof DraftConflict ? "다른 탭의 저장본이 변경됐어요. 현재 입력은 유지됩니다." : "기기에 저장하지 못했어요. 입력은 유지됩니다.");
    }finally{setSaving(false);}
  }
  useEffect(()=>{
    if(!selection||!book)return;
    try{
      const last=JSON.parse(sessionStorage.getItem(key+":view")??"null");
      sessionStorage.setItem(key+":view",JSON.stringify({tab,anchors:{...last?.anchors,[tab]:{row:selection.row,col:selection.col}}}));
    }catch{/* The workbook remains editable without session storage. */}
  },[book,selection,key,tab]);
  const switching=useRef(false);
  const resolving=useRef(false);
  async function switchMenu(target:Tab){
    if(target===tab||switching.current||pending)return;
    switching.current=true;
    resolving.current=false;
    try{
      await finish.current?.();
      if(resolving.current)return;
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
      remember({before:table});
      change({...book,staff:roster,[tab]:{...next,columns:book[tab].columns}});
      ask(undefined);open(null);
    }catch(error){toast.error(error instanceof Error?error.message:"성명을 확인하세요.");}
  }
  const issues = panel==="review" ? review(book) : [];
  const title=links.find(item=>item.id===tab)!.label;
  return <WorkSidebarLayout<Tab> title="실험실" navLabel="실험실 메뉴" initiallyCollapsed
    className="lab-shell" items={links} value={tab} onChange={switchMenu}>
    <section className="lab-sheet" aria-label="실험실 교직원 관리">
    <header className="lab-title">
      <h1 className="font-bold text-xl">{title}</h1>
      <p className="text-xs text-muted-foreground">{school}{year?" · "+year+"학년도":""}</p>
    </header>
    <RecordWorkbook externalEdit={externalEdit} initialCell={anchors[tab]} resolveInput={write=>{
        if(table.columns[write.column]?.type!=="lab-person"||!write.text.trim()||write.text.includes("\n"))return false;
        const input=write.text.trim();
        if(people.filter(p=>p.active&&(p.name===input||p.label.replace(/\s/g,"")===input.replace(/\s/g,""))).length===1)return false;
        resolving.current=true;ask(write);return true;
      }} onSelection={setSelection} finishRef={finish} zoomPercent={zoom} extraStyle={extraStyle}
      renderRibbon={controls=><LabRibbon book={book} tab={tab} accounts={(mode,row)=>manage({mode,row})} controls={controls} table={table} zoom={zoom} resize={resize}
        add={()=>open("add")} review={()=>open("review")} save={save} saving={saving}/>}
      key={tab+revision} table={table} mode="write" allowRows
      userId={userId} registry={registry} references={references}
      protectedColumns={table.columns.map(c=>c.id)} allowColumnSettings={false}
      tableLabel={title}
      onChange={next=>update(tab,next)}
      fileActions={[{label:"임시 저장",run:()=>void save(false),disabled:saving},
        {label:"예시 복원",disabled:saving,run:async()=>{
          if(await confirmDialog("세 메뉴의 자료를 가상 예시로 바꿀까요? 직접 저장하기 전까지 저장본은 유지됩니다.")){
            change(example());select("staff");reset(n=>n+1);
          }
        }}]}/>
    <footer className="lab-bottom no-print">
      <div className="lab-status text-xs text-muted-foreground">
        <span role="status">{saving?"저장 중":status}{dirty?" · 미저장":""}</span>
        <span>가상 자료 전용 · 이 기기에 저장</span>
        {selection&&<span className="lab-summary">{selectionSummary(table,selection)}</span>}
        <div>
          <ToolbarIconButton aria-label="축소" disabled={zoom<=60} onClick={()=>resize(zoom-10)}><Minus/></ToolbarIconButton>
          <button type="button" title="기본 크기로" onClick={()=>resize(100)}>{zoom}%</button>
          <ToolbarIconButton aria-label="확대" disabled={zoom>=160} onClick={()=>resize(zoom+10)}><Plus/></ToolbarIconButton>
        </div>
      </div>
    </footer>
    <Drawer open={!!pending&&panel!=="add"} title="교직원 확인" onOpenChange={v=>{if(!v)ask(undefined);}}>
      <p>‘{pending?.text}’ {candidates.length?"명부에서 교직원을 선택하세요.":"일치하는 교직원이 없어요."}</p>
      {candidates.map(p=><Button key={p.id} disabled={!p.active} variant="ghost" onClick={()=>assign(p.label)}>{p.label}{!p.active?" · 재직 아님":""}</Button>)}
      {!candidates.some(p=>p.name===pending?.text.trim())&&<Button onClick={()=>open("add")}>새 교직원 등록</Button>}
    </Drawer>
    <Drawer open={panel==="add"} title="교직원 추가" onOpenChange={v=>{if(!v){open(null);ask(undefined);}}}>
      <form className="workbook-cell" onSubmit={event=>{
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
        remember({before:roster});
        update("staff",added);
        select("staff");open(null);toast.success("명부에 추가했어요.");
      }}>
        {book.staff.columns.filter(c=>c.name).map(col=><label key={col.id}>{col.name}
          {col.id==="state"?<select name="state">{states.map(s=><option key={s}>{s}</option>)}</select>
           :<input type={col.id==="email"?"email":"text"} name={col.id} required={col.id==="name"} defaultValue={col.id==="position"?"교사":col.id==="name"?pending?.text.trim()??"":""}/>}
        </label>)}
        <Button type="submit">명부에 추가</Button>
      </form>
    </Drawer>
    <Drawer open={!!account} title={account?.mode??"가입 현황"} onOpenChange={v=>{if(!v)manage(null);}}>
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
    <Drawer open={panel==="review"} title="배정 검토" onOpenChange={v=>{if(!v)open(null);}}>
      <p>명부 {people.length}명 · 재직 {people.filter(p=>p.active).length}명</p>
      <p>{issues.length ? "확인할 항목 "+issues.length+"건" : "확인할 항목이 없어요."}</p>
      {issues.map(({tab:target,message})=><Button key={message} variant="ghost"
        onClick={()=>{void switchMenu(target);open(null);}}>{message}</Button>)}
      <p>같은 업무나 학급에 두 명 이상 배정할 때는 행을 추가하세요. 복수 담임은 공동담임을 선택하세요.</p>
    </Drawer>
  </section></WorkSidebarLayout>;
}
