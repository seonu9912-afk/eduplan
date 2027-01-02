"use client";
import {SheetMark} from "./ribbon-parts";
import {useMemo,useRef,useState} from "react";
import {ToolbarIconButton} from "@/components/ui/page-toolbar";
import {CalendarX,DoorOpen,SquarePen,ListPlus,Settings2,Table2,SlidersHorizontal,CalendarDays,CalendarCheck,Users} from "lucide-react";
import {WorkSidebarLayout} from "@/components/ui/work-sidebar";
import {Button} from "@/components/ui/button";
import {Drawer} from "@/components/ui/drawer";
import {RecordWorkbook,type WorkbookControls} from "@/components/ui/record-workbook";
import {toast} from "@/lib/toast-store";
import type {Book} from "@/lib/lab/timetable";
import {groups,model,seed,type Semester,type Model} from "@/lib/lab/planner.js";
import {allocationRows,managementPlan,numeric,sections,sheets,workbook} from "@/lib/lab/planner-sheet";
import {ReaderViewSegment} from "../reader-controls";
import {LabRibbon,extraStyle} from "./lab-ribbon";
import {PlannerReview} from "./planner-review";
import {Conditions} from "./planner-conditions";

type Draft=Book&{semester?:Semester};
const steps=sections.map((label,id)=>({label,id,icon:[Settings2,Table2,SlidersHorizontal,CalendarDays,CalendarCheck,Users][id]}));
steps.splice(3,0,{id:6,label:"교사별 조건",icon:Users});
const gradeTabs=["전체","1학년","2학년","3학년"];
export type Edit=(fn:(s:Semester,m:Model)=>void)=>void;
export function Planner({header,book,save,userId,wide,expand}:{header:(label:string)=>React.ReactNode;book:Draft;save:(v:Draft)=>void;userId:string;wide:boolean;expand:(v:boolean)=>void}){

 const [page,step]=useState(0),[tab,switchTab]=useState(0),[zoom,resize]=useState(100);
 const [dialog,open]=useState(""),[revision,reload]=useState(0),[filter,search]=useState("");
 const [selectedMenu,selectMenu]=useState("홈");
 const [pos,select]=useState<WorkbookControls["pos"]>();
 const past=useRef<Semester[]>([]),future=useRef<Semester[]>([]);
 const s=useMemo(()=>structuredClone(book.semester??seed()),[book.semester]);
 const m=useMemo(()=>model(structuredClone(s)),[s]);
 const view=useMemo(()=>workbook(s,m,page>=4?0:page,tab),[s,m,page,tab]);
 function navigate(p:number,t=0){if(page!==p||p===2&&t===2)selectMenu("홈");step(p);switchTab(t);select(undefined);open("");}
 const edit:Edit=fn=>{
  try{
   const next=structuredClone(s);
   fn(next,model(next));model(next,s);
   past.current=[...past.current.slice(-29),s];future.current=[];
   save({...book,semester:next});
  }catch(e){toast.error(e instanceof Error?e.message:"값을 확인하세요.");reload(x=>x+1);}
 };
 function history(undo:boolean){
  const target=undo?past:future,next=target.current.pop();if(!next)return;
  (undo?future:past).current.push(s);save({...book,semester:next});
 }
 const sheet=page>0&&page<4;
 const lockKey=page===1?"allocation":page===3?"board":view.key;
 const locked=!!s.closed[lockKey];
 const room=Math.floor((pos?.col??0)/2),row=pos?.row??0;
 const choices=Object.entries(m.options).filter(([,v])=>v.includes(filter));
 function move(a:{row:number;col:number},b:{row:number;col:number}){
  if(locked||a.row!==b.row||!a.col||!b.col||!m.slots.includes(m.slots[b.col-1]))return;
  const u=view.bucket(a.row,a.col)[0],v=view.bucket(b.row,b.col)[0];
  if(!u||s.pins[u.id]||v&&s.pins[v.id])return;
  edit((d,engine)=>{
   if(v)delete d.plan[v.id];
   engine.place(u.id,m.slots[b.col-1]);
   if(v)engine.place(v.id,m.slots[a.col-1]);
  });
 }
 const end=pos?.end??row;
 function rows(op:number){
  edit((d,engine)=>{
   const count=Math.max(1,end-row+1),at=Math.max(0,row+(op===1?count:0));
   if(count>500)throw Error("선택한 행 수를 줄여 주세요.");
   if(page===1)return allocationRows(d,at,count,op<0);
   if(tab===2){
    while(d.similar.length<at)d.similar.push([]);
    d.similar.splice(at,op<0?count:0,...Array.from({length:op<0?0:count},()=>[]));return;
   }
   if(op<0)d.rules.splice(at,count);
   else for(let i=0;i<count;i++){engine.nextRule();const last=d.rules.pop()!;d.rules.splice(at+i,0,last);}
  });
 }
 function columns(op:number){
  edit(d=>{
   const from=pos?.col??0,count=(pos?.right??from)-from+1;
   const index=Math.min(d.cols,Math.max(0,from-(tab===0?1:0)+(op===1?count:0)));
   if(count>100||op<0&&index+count>d.cols||op<0&&d.cols-count<2)throw Error("수업 열을 두 개 이상 유지하세요.");
   const target=tab===0?d.rules.map(r=>r.a):d.similar;
   for(const a of target){while(a.length<index)a.push("");a.splice(index,op<0?count:0,...Array(op<0?0:count).fill(""));}
   if(op<0&&(tab===0?d.similar:d.rules.map(r=>r.a)).some(a=>a.slice(d.cols-count).some(Boolean)))throw Error("다른 시트에서 사용 중인 열입니다.");
   d.cols+=op<0?-count:count;
  });
 }
 const actions=page===1||page===2&&tab!==1?[{label:"위에 행 삽입",run:()=>rows(0)},{label:"아래에 행 삽입",run:()=>rows(1)},{label:"행 삭제",run:()=>rows(-1)},
  ...page===2?[{label:"왼쪽에 열 삽입",run:()=>columns(0)},{label:"오른쪽에 열 삽입",run:()=>columns(1)},{label:"열 삭제",run:()=>columns(-1)}]:[]]:[];
 const unit=page===3?view.bucket(row,pos?.col??0)[0]:undefined;
 const symbol=<SheetMark kind="N+1"/>;
 const grouping=dialog==="합반"||dialog==="복수 교사";
 const tools=<fieldset disabled={locked} className="lab-edit-tools">
  {page===1&&(["일반 배당","합반","복수 교사"] as const).map(label=><ToolbarIconButton key={label} aria-label={label}
   disabled={label==="일반 배당"?!s.rows[row]?.t||!s.rows[row].s:!!s.closed["2-0"]}
   onClick={()=>{search("");open(label);}}><SheetMark kind={label}/></ToolbarIconButton>)}
  {page===2&&tab===0&&<ToolbarIconButton aria-label="N+1 연결" onClick={()=>{search("");open("분반 연결");}}>{symbol}</ToolbarIconButton>}
  {page===2&&tab===1&&[DoorOpen,SquarePen,ListPlus].map((Icon,i)=>{
   const label=["특별실 추가","특별실 수정","일괄 입력"][i];
   return <ToolbarIconButton key={label} aria-label={label} onClick={()=>{search("");open(label);}}><Icon/></ToolbarIconButton>;
  })}
  {page===3&&<>
   <ToolbarIconButton aria-label="자동 배정" onClick={()=>open("자동 배정")}><SheetMark kind="자동 조정"/></ToolbarIconButton>
   <ToolbarIconButton aria-label="미배치 수업" onClick={()=>open("미배치 수업")}><SheetMark kind="미배치"/>{m.pending.length}</ToolbarIconButton>
   <ToolbarIconButton aria-label="고정 전환" disabled={!unit} aria-pressed={!!unit&&!!s.pins[unit.id]} onClick={()=>unit&&edit(d=>{d.pins[unit.id]=!d.pins[unit.id];})}><SheetMark kind="고정"/></ToolbarIconButton>
   <ToolbarIconButton aria-label="배정 해제" disabled={!unit||!!s.pins[unit.id]} onClick={()=>unit&&edit((_,engine)=>engine.release(unit.id))}><CalendarX/></ToolbarIconButton>
  </>}
 </fieldset>;
 const incomplete=s.rules.some(r=>r.a.filter(Boolean).length===1);
 const blocked=!!(incomplete||m.pending.length||m.gaps.length||m.warnings.some(w=>!s.ok[JSON.stringify(w)])||!m.units.length);
 const current=dialog==="특별실 수정"?s.rooms[room]:undefined;
 return <WorkSidebarLayout title="시간표 편성" navLabel="시간표 편성 단계" className={wide?"lab-shell lab-wide":"lab-shell"} items={steps} value={page} onChange={p=>navigate(p)}>
  <section className="lab-sheet tt-sheet" aria-label="시간표 편성">
  {header(steps.find(item=>item.id===page)!.label)}
  {!page||page===6?<Conditions key={page+"-"+s.start+"-"+s.duration+"-"+s.periods+"-"+s.noon.join("-")+"-"+s.rest+"-"+s.lunch} {...{s,m,edit}} teacher={page===6}/>:null}
  {sheet&&<>
   <RecordWorkbook key={view.key+":"+revision+":"+JSON.stringify(view.grid.spans)+":"+(page===2?s.rules.map(r=>m.results["@"+r.id]?r.id:"").join(","):"")} userId={userId} tableLabel={view.title} table={view.table} grid={view.grid}
    mode={locked?"read":"write"} allowRows={false} allowArchive={false} allowColumnSettings={false}
    editActions={actions} zoomPercent={zoom} onSelection={select} onHistory={history} extraStyle={extraStyle}
    plainCell={(i,c)=>view.outside(i,+c.id.slice(1))}
    cellLocked={(r,c)=>view.locked(+r.id,+c.id.slice(1))}
    moveCells={page===3&&!locked?move:undefined}
    onChange={next=>edit((d,engine)=>view.update(d,engine,next))}
    renderRibbon={controls=><LabRibbon controls={controls} table={view.table} zoom={zoom} resize={resize}
      plan={{selectedMenu,selectMenu,grid:view.grid,title:view.title,menu:sections[page],tools,hideMenu:page===2&&tab===2,viewTools:page===1&&<ToolbarIconButton aria-label={s.extra?"N+1 숨기기":"N+1 표시하기"} disabled={locked} aria-pressed={s.extra} onClick={()=>edit(d=>{d.extra=!d.extra;})}>{symbol}</ToolbarIconButton>}} wide={wide} expand={()=>expand(!wide)}
      locked={locked} toggleClose={()=>{edit(d=>{d.closed[lockKey]=!locked;});}}
      saving={false} save={()=>save({...book,semester:s})}/>}/>
   <ReaderViewSegment label="시트" variant="page" value={String(tab)} onChange={v=>navigate(page,+v)}
    options={(page===1?gradeTabs:sheets[page]).map((label,i)=>({label,value:String(i)}))}/>
  </>}
  {page===4&&<PlannerReview {...{s,m,edit,blocked,incomplete}} apply={()=>open("기본 시간표 적용")} go={p=>navigate(p)}/>}
  <footer className="lab-bottom no-print"><div className="lab-status text-xs text-muted-foreground">
   <span>가상 6학급 · 기기 저장{page===3&&<> · {m.pending.length}교시 미배치 · 위반 {m.warnings.length}건</>}{page===2&&tab===2&&" · 같은 행에 입력한 과목은 같은 날 배정을 피합니다."}</span>
   <div>
    <Button size="sm" variant="ghost" onClick={()=>history(true)}>실행 취소</Button>
    <Button size="sm" variant="ghost" onClick={()=>history(false)}>다시 실행</Button>
    <Button size="sm" variant="ghost" onClick={()=>expand(!wide)}>{wide?"전체 화면 종료":"전체 화면"}</Button>
   </div></div></footer>
  <Drawer open={!!dialog} title={dialog||"편성"} onOpenChange={v=>{if(!v)open("");}} className="lab-drawer" trackFormChanges={false}>
   <form key={dialog} className="lab-options" onSubmit={e=>{
    e.preventDefault();const form=new FormData(e.currentTarget),val=(k:string)=>String(form.get(k)??"").trim();
    const keys=form.getAll("lesson").map(String);
    if(dialog==="기본 시간표 적용"){
     if(blocked)return;
     try{const plan=managementPlan(s,m);save({...book,semester:s,published:plan});open("");}catch(e){toast.error(String(e));}
     return;
    }
    edit((d,engine)=>{
     if(dialog==="일반 배당"){
      groups.forEach((_,i)=>{if(form.has("h"+i))d.rows[row].h[i]=numeric(val("h"+i),99);});
     }
     if(grouping){
      const pairs=keys.map(k=>k.split(":").map(Number));
      const teachers=new Set(pairs.map(([r])=>d.rows[r].t));
      const classes=new Set(pairs.map(([,g])=>g));
      if(keys.length<2)throw Error("배당된 수업을 두 개 이상 선택하세요.");
      if(dialog==="합반"&&(teachers.size!==1||classes.size!==keys.length))throw Error("같은 교사가 담당하는 서로 다른 학급을 선택하세요.");
      if(dialog==="복수 교사"&&(classes.size!==1||teachers.size!==keys.length))throw Error("같은 학급을 담당하는 서로 다른 교사를 선택하세요.");
      engine.nextRule(keys);d.cols=Math.max(d.cols,keys.length);
     }
     if(dialog==="자동 배정")engine.auto(val("full")==="on",val("keep")==="on");
     if(dialog==="특별실 추가"||dialog==="특별실 수정"){
      const name=val("room"),c=numeric(val("capacity"),30,1);
      if(!name||d.rooms.some(([n],i)=>n===name&&(!current||i!==room)))throw Error("특별실 이름을 확인하세요.");
      if(current){d.rooms[room]=[name,c];d.roomRules.forEach(x=>{if(x.room===current[0])x.room=name;});}
      else d.rooms.push([name,c]);
     }
     if(dialog==="일괄 입력"&&!d.rooms[room])throw Error("특별실 열을 먼저 선택하세요.");
     if(dialog==="일괄 입력")for(const key of keys){
      const name=d.rooms[room][0],n=model(d).roomUnits(key).filter(u=>!u.rooms.includes(name)).length;
      if(n)d.roomRules.push({key,n,room:name});
     }
     if(dialog==="분반 연결"){
      const k=val("extra");if(!k||!keys.length||keys.includes(k))throw Error("N+1과 학급 수업을 선택하세요.");
      const grade=Number(k.split(":")[1])-6;
      if(!keys.some(key=>engine.roomUnits(key).some(u=>u.gs.some(g=>g>>1===grade))))throw Error("같은 학년의 학급을 선택하세요.");
      engine.nextRule([k,...keys]);d.cols=Math.max(d.cols,keys.length+1);
     }
     open("");
    });
   }}>
    {dialog==="일반 배당"&&<><p>{s.rows[row].t} · {s.rows[row].s}</p>{groups.map((name,i)=>!tab||tab===1+(i>>1)?<label key={name}>{name}<input type="number" required min={0} max={99} name={"h"+i} defaultValue={s.rows[row].h[i]}/></label>:null)}</>}
    {grouping&&<><p>{dialog==="합반"?"한 교사가 함께 수업할 학급":"한 학급을 함께 지도할 교사"} 선택 · 편성 조건에서 1차시를 연결합니다.</p>
     {choices.filter(([k])=>!k.startsWith("@")&&Number(k.split(":")[1])<6&&(!tab||tab===1+(Number(k.split(":")[1])>>1))).map(([k,v])=><label key={k}><input name="lesson" type="checkbox" value={k}/>{v}</label>)}</>}
    {dialog==="기본 시간표 적용"&&<p>시간표 관리의 학기 기본본을 교체합니다. 변경 이력이 있는 주와 학교 운영 시간표는 유지됩니다.</p>}
    {dialog==="자동 배정"&&<>
     <p>기존 고정 수업을 보존합니다. 재배치 후 기피, 교과 분산, 첫 교시, 일일 최대, 최대 연속, 연속 지정, 특별실, 불가 순으로 완화합니다.</p>
     <label><input type="checkbox" name="full" defaultChecked/> 전체 다시 배정</label>
     <label><input type="checkbox" name="keep" defaultChecked/> 수동 배정 유지</label>
    </>}
    {dialog.startsWith("특별실")&&<><label>이름<input required name="room" defaultValue={current?.[0]}/></label>
     <label>동시 수업 수<input type="number" min={1} max={30} defaultValue={current?.[1]??1} name="capacity"/></label></>}
    {dialog==="미배치 수업"?m.pending.filter(u=>view.related(u,row)).map(u=><Button key={u.id} type="button" onClick={()=>edit((_,engine)=>{engine.place(u.id,m.slots[(pos?.col??0)-1]);open("");})}>{u.title} {m.desc(u)}</Button>):<>
     {["일괄 입력","분반 연결"].includes(dialog)&&<>
      {dialog==="분반 연결"&&<select name="extra" aria-label="미연결 분반">{Array.from(new Set(m.pending.filter(u=>u.unlinked).flatMap(u=>u.raw))).map(k=><option key={k} value={k}>{m.options[k]}</option>)}</select>}
      <input aria-label="수업 검색" placeholder="과목, 학급 또는 교사" value={filter} onChange={e=>search(e.target.value)}/>
      <Button type="button" onClick={e=>e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name=lesson]').forEach(el=>el.checked=true)}>검색 결과 전체 선택</Button>
      {choices.filter(([k])=>dialog!=="분반 연결"||k.startsWith("@")||Number(k.split(":")[1])<6).map(([k,v])=><label key={k}><input type="checkbox" name="lesson" value={k}/>{v}</label>)}
     </>}
     <Button type="submit">적용</Button></>}
   </form>
  </Drawer>
 </section></WorkSidebarLayout>;
}
