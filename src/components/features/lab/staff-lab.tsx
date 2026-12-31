"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { Drawer } from "@/components/ui/drawer";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { WorkSidebarLayout } from "@/components/ui/work-sidebar";
import { UsersRound, ClipboardList, GraduationCap, Minus, Plus } from "lucide-react";
import { ToolbarIconButton } from "@/components/ui/page-toolbar";
import { LabRibbon, extraStyle } from "./lab-ribbon";
import "./lab-sheet.css";
import { RecordWorkbook } from "@/components/ui/record-workbook";
import { ReaderViewSegment } from "@/components/features/reader-controls";
import { readDraft, writeDraft, DraftConflict, type LocalDraft } from "@/lib/draft-storage";
import { toast } from "@/lib/toast-store";
import { assignmentTable, directory, example, registry, review, states, tabs,
  type LabBook, type Tab } from "@/lib/lab/staff";
import type { DynamicTable } from "@/lib/dynamic-table";

const links = tabs.map(({value,label},i)=>({id:value,label,icon:[UsersRound,ClipboardList,GraduationCap][i]}));
type Props = {
  school:string; year?:number;
  userId:string; workspaceId:string; yearId:string; onDirtyChange:(dirty:boolean)=>void;
};

export function StaffLab({school,year,userId,workspaceId,yearId,onDirtyChange}:Props) {
  const key = ["lab-staff-v1",userId,workspaceId,yearId].join(":");
  const [book,setBook] = useState<LabBook>();
  const current = useRef<LabBook | undefined>(undefined);
  const saved = useRef<LocalDraft<LabBook> | null>(null);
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
    readDraft<LabBook>(key,userId).then(draft=>{
      if(!active)return;
      saved.current=draft;
      current.current=draft?.document ?? example();
      setBook(current.current);
    }).catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;onDirtyChange(false);};
  },[key,userId,onDirtyChange,retry]);
  const staff = book?.staff;
  const people = useMemo(()=>staff ? directory(staff) : [],[staff]);
  const references = useMemo(()=>({"lab-person":people}),[people]);
  const source = book?.[tab];
  const table = useMemo(()=>source && tab!=="staff" ? assignmentTable(source,people) : source,[source,tab,people]);

  function change(next:LabBook){
    current.current=next;
    setBook(next);
    mark(true);
    onDirtyChange(true);
  }
  function update(sheet:Tab,next:DynamicTable){
    if(!current.current)return;
    // The dropdown is a projection of the roster, not a second source of names.
    const tableToStore = sheet === "staff" ? next : {...next, columns:next.columns.map(col=>
      col.type==="lab-person" ? {...col,options:{...col.options,choices:undefined}} : col)};
    change({...current.current,[sheet]:tableToStore});
  }
  async function save(){
    const document=current.current;
    if(!document||saving)return;
    setSaving(true);
    try{
      saved.current=await writeDraft({key,userId,workspaceId,document,baseVersion:1},saved.current);
      if(current.current===document){
        mark(false);onDirtyChange(false);
        toast.success("이 기기에 4시간 동안 임시 저장했어요.");
      }else toast.info("저장 도중 편집한 내용은 다시 저장하세요.");
    }catch(error){
      toast.error(error instanceof DraftConflict ? "다른 탭의 저장본이 변경됐어요. 현재 입력은 유지됩니다." : "기기에 저장하지 못했어요. 입력은 유지됩니다.");
    }finally{setSaving(false);}
  }
  if(failed)return <Button onClick={()=>{setFailed(false);reload(n=>n+1);}}>기기 저장소 다시 열기</Button>;
  if(!book||!table)return <ContentSkeleton label="실험실 자료 여는 중…" rows={5}/>;
  const issues = panel==="review" ? review(book) : [];
  return <WorkSidebarLayout<Tab> title="교직원 관리" navLabel="실험실 시트 바로가기"
    className="lab-shell" items={links} value={tab} onChange={select}>
    <section className="lab-sheet" aria-label="실험실 교직원 관리">
    <header className="lab-title">
      <h1 className="font-bold text-xl">교직원 관리</h1>
      <p className="text-xs text-muted-foreground">실험실 · {school}{year?" · "+year+"학년도":""}</p>
    </header>
    <RecordWorkbook zoomPercent={zoom} extraStyle={extraStyle}
      renderRibbon={controls=><LabRibbon controls={controls} table={table} zoom={zoom} resize={resize}
        add={()=>open("add")} review={()=>open("review")} save={save} saving={saving}/>}
      key={tab+revision} table={table} mode="write" allowRows
      userId={userId} registry={registry} references={references}
      protectedColumns={table.columns.map(c=>c.id)} allowColumnSettings={false}
      tableLabel={tabs.find(item=>item.value===tab)?.label ?? "교직원 관리"}
      onChange={next=>update(tab,next)}
      fileActions={[{label:"임시 저장",run:()=>void save(),disabled:saving},
        {label:"예시 복원",disabled:saving,run:async()=>{
          if(await confirmDialog("세 시트를 가상 예시로 바꿀까요? 임시 저장 전까지 저장본은 유지됩니다.")){
            change(example());select("staff");reset(n=>n+1);
          }
        }}]}/>
    <footer className="lab-bottom no-print">
      <ReaderViewSegment<Tab> variant="page" options={tabs} value={tab} onChange={select} label="교직원 관리 시트"/>
      <div className="lab-status text-xs text-muted-foreground">
        <span role="status">{dirty?"저장 전 · ":""}전체 {people.length}명 · 재직 {people.filter(p=>p.active).length}명</span>
        <span>가상 자료 전용 · 기기 임시 저장 4시간</span>
        <div>
          <ToolbarIconButton aria-label="축소" disabled={zoom<=60} onClick={()=>resize(zoom-10)}><Minus/></ToolbarIconButton>
          <button type="button" title="기본 크기로" onClick={()=>resize(100)}>{zoom}%</button>
          <ToolbarIconButton aria-label="확대" disabled={zoom>=160} onClick={()=>resize(zoom+10)}><Plus/></ToolbarIconButton>
        </div>
      </div>
    </footer>
    <Drawer open={panel==="add"} title="교직원 추가" onOpenChange={v=>{if(!v)open(null);}}>
      <form className="workbook-cell" onSubmit={event=>{
        event.preventDefault();
        const form=new FormData(event.currentTarget);
        const field=(name:string)=>String(form.get(name)??"").trim();
        const name=field("name");
        if(!name)return toast.error("성명을 입력하세요.");
        const roster=current.current!.staff;
        if(roster.rows.length>=500)return toast.error("명부는 최대 500행까지 편집할 수 있어요.");
        const cells={name,subject:field("subject"),position:field("position"),dept:field("dept"),
          role:field("role"),state:[field("state")],note:field("note")};
        update("staff",{...roster,rows:[...roster.rows,{id:crypto.randomUUID(),cells}]});
        select("staff");open(null);toast.success("명부에 추가했어요.");
      }}>
        {book.staff.columns.map(col=><label key={col.id}>{col.name}
          {col.id==="state"?<select name="state">{states.map(s=><option key={s}>{s}</option>)}</select>
           :<input name={col.id} required={col.id==="name"} defaultValue={col.id==="position"?"교사":""}/>}
        </label>)}
        <Button type="submit">명부에 추가</Button>
      </form>
    </Drawer>
    <Drawer open={panel==="review"} title="배정 검토" onOpenChange={v=>{if(!v)open(null);}}>
      <p>명부 {people.length}명 · 재직 {people.filter(p=>p.active).length}명</p>
      <p>{issues.length ? "확인할 항목 "+issues.length+"건" : "확인할 항목이 없어요."}</p>
      {issues.map(({tab:target,message})=><Button key={message} variant="ghost"
        onClick={()=>{select(target);open(null);}}>{message}</Button>)}
      <p>같은 업무나 학급에 두 명 이상 배정할 때는 행을 추가하고 공동담당 또는 공동담임을 선택하세요.</p>
    </Drawer>
  </section></WorkSidebarLayout>;
}
