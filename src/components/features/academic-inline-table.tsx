"use client";
import {useRef,useState,useEffect,useLayoutEffect,useId,useMemo,type KeyboardEvent,type ClipboardEvent,type PointerEvent} from "react";
import {MoreHorizontal,AlertTriangle,X,Undo2,Redo2,Plus,Trash2} from "lucide-react";
import {calendarDates,eventDraft,formatEventAudience,type CalendarEvent,type EventDraft} from "@/lib/academic-calendar";
import {eventDepartments,formatInlineAllocation,inlineAllocations,inlineDateLabel,inlinePeriodLabel,moveInlinePeriod,parseInlineAllocation,parseInlineDepartments,parseInlinePeriod,patchInlineAllocation} from "@/lib/academic-inline";
import {rectangle,parseTSV,pasteTarget,quoteTSV as quote,type Position} from "@/lib/dynamic-table-clipboard";
import {toast} from "@/lib/toast-store";
import {departmentBadgeInfo} from "@/lib/department-badge";
import type {Context} from "@/lib/models";
import {academicDays,operatingPeriodRange,type AnnualPlan} from "@/lib/academic";
import {sameAnnualValue} from "@/lib/academic-revisions";
import "./academic-inline-table.css";

export type InlineDrafts=Record<string,{draft:EventDraft;base:AnnualPlan}>;
type Kind="period"|"title"|"department"|"allocation"|"description";
type Field={id:string;kind:Kind;key:string;value:string;date:string;row:number;end:number;col:number;locked?:boolean};
type Editing={field:Field;text:string;append:boolean;error:string};
type Selection={anchor:Position;cursor:Position};
const kinds:Kind[]=["period","title","department","allocation","description"];
const labels:Record<Kind,string>={period:"기간",title:"활동명",department:"담당 부서",allocation:"교시 편성",description:"비고"};
const colors:Record<string,string>={"교과":"subject","자율":"autonomy","자율·자치":"autonomy","동아리":"club","진로":"career","봉사":"service","학교자율시간":"school"};
const newEvent=(c:Context,date:string):EventDraft=>({event:{id:crypto.randomUUID(),workspace_id:c.workspace.id,school_id:null,academic_year_id:c.year!.id,title:"",start_date:date,end_date:date,event_type:"school",target_grades:[...c.grades],department:"",description:"",activity_area:"없음",version:0,created_by:c.userId,updated_at:"",target_class_ids:[],resources:[]},slots:{}});
const inside=(f:Field,p:Position)=>f.col===p.column&&f.row<=p.row&&p.row<=f.end;
const isChip=(f:Field)=>f.kind==="allocation"||f.kind==="department";
const widthDefault=[96,144,82,224,176];

export function AcademicInlineTable({context,plan,events,recurringDrafts={},onRecurringDetail,drafts,selectedDate,month,editable,pending,query,department,onUpdate,onBatchUpdate,onUndo,onRedo,canUndo,canRedo,onDiscardRow,onRawDirty,onSelect,onDetail,onDelete}:{
 context:Context;plan:AnnualPlan;events:readonly CalendarEvent[];recurringDrafts?:Record<string,{draft:EventDraft;group:string}>;onRecurringDetail?:(key:string)=>void;drafts:InlineDrafts;selectedDate:string;month:string;editable:boolean;pending:boolean;query:string;department:string;
 onUpdate:(draft:EventDraft)=>void;onBatchUpdate:(drafts:EventDraft[])=>void;onUndo:()=>void;onRedo:()=>void;canUndo:boolean;canRedo:boolean;onDiscardRow:(id:string)=>void;onRawDirty:(v:boolean)=>void;onSelect:(date:string)=>void;onDetail:(event:CalendarEvent)=>void;onDelete:(event:CalendarEvent)=>void;
}){
 const root=useRef<HTMLElement>(null),editingRef=useRef<Editing|null>(null),selectionRef=useRef<Selection|null>(null),composing=useRef(false);
 const pendingFocus=useRef<{id:string;kind:Kind;date:string;fallback:Position}|null>(null);
 const [editing,setEditing]=useState<Editing|null>(null),[selection,setSelection]=useState<Selection|null>(null),[notice,setNotice]=useState(""),[errorTarget,setErrorTarget]=useState<string|null>(null);
 const [order,setOrder]=useState<string[]>([]),[widths,setWidths]=useState(widthDefault);
 const listId=useId(),year=context.year!.year,known=plan.departments,disabled=!editable||pending;
 const q=query.trim().toLocaleLowerCase("ko");
 const dayMap=useMemo(()=>new Map(academicDays(year,plan,context.semesters).map(d=>[d.date,d])),[year,plan,context.semesters]);
 const rows=events.filter(e=>drafts[e.id]||editing?.field.id===e.id||((!department||eventDepartments(e.department,known).includes(department))&&(!q||[e.title,e.department,e.description,inlinePeriodLabel(e.start_date,e.end_date)].join(" ").toLocaleLowerCase("ko").includes(q))));
 // Keep insertion position and the active grid stable while a batch is being edited.
 const rank=new Map(order.map((id,i)=>[id,i]));
 const ordered=Object.keys(drafts).length||editing?rows.slice().sort((a,b)=>(rank.get(a.id)??order.length)-(rank.get(b.id)??order.length)):rows;
 const groups:{event:CalendarEvent;draft:EventDraft|null;dates:string[];start:number;error?:string}[]=[];
 const fields:Field[]=[];
 let rowIndex=0;
 for(const event of ordered){
  let d:EventDraft|null=null,error:string|undefined;
  try{d=recurringDrafts[event.id]?.draft??drafts[event.id]?.draft??eventDraft(event,plan);}catch(e){error=(e as Error).message;}
  const dates=calendarDates(year,event.start_date,event.end_date);
  if(!dates.length)continue;
  const start=rowIndex,end=start+dates.length-1,locked=!d||!!d.event.target_class_ids?.length||Object.keys(d.slots).some(k=>k.startsWith("c:"));
  groups.push({event,draft:d,dates,start,error});
  for(let i=0;i<dates.length;i++){
   const date=dates[i],row=start+i;
   const field=(kind:Kind,value:string,col:number,last=row,lock=false):Field=>({id:event.id,kind,key:event.id+":"+kind+":"+date,date,row,end:last,col,value,locked:lock||!d||!!recurringDrafts[event.id]});
   fields.push(field("period",inlinePeriodLabel(event.start_date,event.end_date,false),0));
   if(!i){fields.push(field("title",event.title,1,end));fields.push(field("department",event.department,2,end));}
   fields.push(field("allocation",d?inlineAllocations(d,date).map(a=>formatInlineAllocation(a,context.grades,true)).join("; "):"",3,row,locked));
   if(!i)fields.push(field("description",event.description??"",4,end));
  }
  rowIndex+=dates.length;
 }
 const rowFields=new Map<number,Field[]>();for(const f of fields){const list=rowFields.get(f.row)??[];list.push(f);rowFields.set(f.row,list);}
 function reportError(message:string,targetKey?:string|null){
  setNotice(message);
  setErrorTarget(targetKey??null);
  toast.error(message,{key:"academic-inline-error"});
 }
 function clearError(){setNotice("");setErrorTarget(null);}
 function current(next:Editing|null){editingRef.current=next;setEditing(next);onRawDirty(!!next&&(next.append?!!next.text.trim():next.text!==next.field.value));}
 function fieldAt(p:Position){return fields.find(f=>inside(f,p));}
 function selectAt(p:Position,extend=false){
  const next={anchor:extend&&selectionRef.current?selectionRef.current.anchor:p,cursor:p};selectionRef.current=next;setSelection(next);
 }
 function inputFor(p:Position){
  return Array.from(root.current?.querySelectorAll<HTMLInputElement>("input[data-inline-key]")??[]).find(el=>Number(el.dataset.inlineColIndex)===p.column&&Number(el.dataset.inlineRow)<=p.row&&p.row<=Number(el.dataset.inlineEnd));
 }
 function focusAt(p:Position,extend=false){
  if(p.row<0||p.column<0||p.column>=kinds.length)return;
  requestAnimationFrame(()=>{const el=inputFor(p);if(!el)return;selectAt(p,extend);el.focus({preventScroll:true});el.closest("td")?.scrollIntoView({block:"nearest",inline:"nearest"});});
 }
 function focusKey(key:string){
  requestAnimationFrame(()=>{const el=Array.from(root.current?.querySelectorAll<HTMLInputElement>("input[data-inline-key]")??[]).find(x=>x.dataset.inlineKey===key);if(el){const p={row:+el.dataset.inlineRow!,column:+el.dataset.inlineColIndex!};selectAt(p);el.focus({preventScroll:true});el.closest("td")?.scrollIntoView({block:"nearest",inline:"nearest"});}});
 }
 useEffect(()=>{
  const pane=root.current?.querySelector<HTMLElement>(".ar-inline-scroll");
  const row=Array.from(root.current?.querySelectorAll<HTMLElement>("tr[data-inline-date]")??[]).find(e=>e.dataset.inlineDate===selectedDate);
  if(row&&pane&&!root.current?.contains(document.activeElement)){const top=row.offsetTop;if(top<pane.scrollTop||top+row.offsetHeight>pane.scrollTop+pane.clientHeight)pane.scrollTop=Math.max(0,top-40);}
 },[selectedDate]);
 // Date changes replace the underlying row nodes. Restore focus only after the new DOM commits.
 useLayoutEffect(()=>{
   const target=pendingFocus.current;if(!target)return;
   const inputs=Array.from(root.current?.querySelectorAll<HTMLInputElement>("input[data-inline-key]")??[]);
   const prefix=target.id+":"+target.kind+":";
   const el=inputs.find(x=>x.dataset.inlineKey===prefix+target.date)??inputs.find(x=>x.dataset.inlineKey?.startsWith(prefix))??inputs.find(x=>Number(x.dataset.inlineColIndex)===target.fallback.column&&Number(x.dataset.inlineRow)<=target.fallback.row&&target.fallback.row<=Number(x.dataset.inlineEnd));
   if(!el)return;
   pendingFocus.current=null;
   // Focus event synchronizes the selection against the new row coordinates.
   el.focus({preventScroll:true});el.closest("td")?.scrollIntoView({block:"nearest",inline:"nearest"});
 });
 function getDraft(id:string){const d=drafts[id]?.draft;if(d)return d;const e=context.events.find(x=>x.id===id);if(!e)throw Error("행사를 다시 선택하세요.");return eventDraft(e,plan);}
 function editValue(draft:EventDraft,field:Field,raw:string,append=false){
  if(field.locked)throw Error("학급별 예외 편성은 상세 편집에서 수정하세요.");
  const value=raw.trim();let next=structuredClone(draft);
  if(field.kind==="period"){const p=parseInlinePeriod(value,year);next=moveInlinePeriod(draft,p.start,p.end,year);}
  else if(field.kind==="title"){if(value.length>120)throw Error("행사명은 120자 이내로 입력하세요.");next.event.title=value;}
  else if(field.kind==="department"){
   next.event.department=parseInlineDepartments(append?[draft.event.department,value].filter(Boolean).join(", "):value,known,draft.event.department);
  }else if(field.kind==="description"){
   if(value.length>2000)throw Error("비고는 2,000자 이내로 입력하세요.");
   next.event.description=value;
  }else{
   if(!append){for(const a of inlineAllocations(next,field.date))next=patchInlineAllocation(next,field.date,null,a);}
   for(const item of value.split(/[;\n]/).filter(t=>t.trim()))next=patchInlineAllocation(next,field.date,parseInlineAllocation(item,context.grades,draft.event.target_grades));
  }
  return next;
 }
 function keepOrder(){setOrder(ordered.map(e=>e.id));}
 function apply(field:Field,raw:string,append=false){
  if(!append&&raw.trim()===field.value.trim())return;
  if(append&&!raw.trim())return;
  const old=getDraft(field.id),next=editValue(old,field,raw,append);
  if(!sameAnnualValue(old,next)){keepOrder();onUpdate(next);}
 }
 function destination(f:Field,key:string,shift=false):Position{
  const p=selectionRef.current?.cursor??{row:f.row,column:f.col};
  if(key==="ArrowUp"||key==="Enter"&&shift)return {row:f.row-1,column:f.col};
  if(key==="ArrowDown"||key==="Enter")return {row:f.end+1,column:f.col};
  if(key==="ArrowLeft")return {row:p.row,column:p.column-1};
  if(key==="ArrowRight")return {row:p.row,column:p.column+1};
  return shift?(p.column===0?{row:p.row-1,column:kinds.length-1}:{row:p.row,column:p.column-1}):(p.column===kinds.length-1?{row:p.row+1,column:0}:{row:p.row,column:p.column+1});
 }
 function finish(key="blur",shift=false){
  const now=editingRef.current;if(!now)return true;
  try{
   const movingPeriod=now.field.kind==="period"&&now.text.trim()!==now.field.value.trim();
   const nextPeriod=movingPeriod?parseInlinePeriod(now.text,year):null;
   const target=key==="Tab"&&!shift&&nextPeriod?{id:now.field.id,kind:"title" as const,date:nextPeriod.start,fallback:{row:now.field.row,column:1}}:null;
   apply(now.field,now.text,now.append);clearError();
   if(target)pendingFocus.current=target;
   if(now.append&&now.text.trim()&&key==="Enter"&&!shift){current({...now,text:"",error:""});return true;}
   current(null);
   if(key!=="blur"&&!target){
    const p=destination(now.field,key,shift);
    // Keep the focus in the grid when there is no adjacent cell.
    if(p.row<0||p.row>=rowIndex||p.column<0||p.column>=kinds.length)focusAt({row:now.field.row,column:now.field.col});else focusAt(p);
   }
   return true;
  }catch(e){const error=(e as Error).message;current({...now,error});reportError(error,now.field.key);return false;}
 }
 function begin(f:Field,text:string,append=false){
  if(disabled||f.locked)return;
  if(editingRef.current&&editingRef.current.field.key!==f.key&&!finish())return;
  keepOrder();current({field:f,text,append,error:""});clearError();
 }
 function insert(after?:string){
  if(disabled||!finish())return;
  const selected=selectionRef.current&&fieldAt(selectionRef.current.cursor);
  const event=ordered.find(e=>e.id===(after??selected?.id));
  const day=selected?.id===event?.id?selected?.date:event?.end_date;
  const draft=newEvent(context,day??selectedDate);
  const ids=ordered.map(e=>e.id);const at=event?ids.indexOf(event.id)+1:ids.length;ids.splice(at,0,draft.event.id);setOrder(ids);
  onUpdate(draft);clearError();focusKey(draft.event.id+":period:"+draft.event.start_date);
 }
 function copy(e:ClipboardEvent<HTMLInputElement>,f:Field){
  if(editingRef.current)return;
  e.preventDefault();
  const s=selectionRef.current??{anchor:{row:f.row,column:f.col},cursor:{row:f.row,column:f.col}},r=rectangle(s.anchor,s.cursor);
  const out:string[][]=[];
  for(let i=r.top;i<=r.bottom;i++){const line:string[]=[];for(let j=r.left;j<=r.right;j++){const v=fieldAt({row:i,column:j});line.push(v&&v.row===i?v.value:"");}out.push(line);}
  e.clipboardData.setData("text/plain",out.map(line=>line.map(quote).join("\t")).join("\r\n"));
 }
 function batchValues(matrix:string[][],start:Position){
  const changes=new Map<string,EventDraft>(),seen=new Set<string>();
  if(!matrix.length||matrix.some(r=>start.column+r.length>kinds.length)||start.row+matrix.length>rowIndex)throw Error("붙여넣기 범위를 확인하세요. 필요한 행사 행을 먼저 삽입하세요.");
  // Resolve every target against the original grid, then validate the whole batch before saving any draft.
  for(let i=0;i<matrix.length;i++)for(let j=0;j<matrix[i].length;j++){
   const field=fieldAt({row:start.row+i,column:start.column+j});if(!field)throw Error("셀을 다시 선택하세요.");
   const raw=matrix[i][j];if(seen.has(field.key)){if(!raw.trim())continue;throw Object.assign(Error("병합된 셀에는 한 번만 입력하세요."),{fieldKey:field.key});}
   seen.add(field.key);
   if(recurringDrafts[field.id])throw Object.assign(Error("정기 활동은 관리 창에서 수정하세요."),{fieldKey:field.key});
   const previous=changes.get(field.id)??getDraft(field.id);
   if(field.kind==="period"&&previous.event.start_date!==previous.event.end_date&&(matrix.length>1||matrix[i].length>1))throw Object.assign(Error("여러 날 행사의 전체 기간은 개별 셀에서 수정하세요."),{fieldKey:field.key});
   const adjusted=field.kind==="allocation"&&previous.event.start_date===previous.event.end_date?{...field,date:previous.event.start_date}:field;
   try{
    if(raw.trim()!==field.value.trim())changes.set(field.id,editValue(previous,adjusted,raw));
   }catch(err){
    throw Object.assign(err instanceof Error?err:Error("입력값을 확인하세요."),{fieldKey:field.key});
   }
  }
  if(changes.size){keepOrder();onBatchUpdate([...changes.values()]);}
 }
 function paste(e:ClipboardEvent<HTMLInputElement>,f:Field){
  if(disabled||editingRef.current)return;
  e.preventDefault();
  try{
   const parsed=parseTSV(e.clipboardData.getData("text/plain"));
   const s=selectionRef.current??{anchor:{row:f.row,column:f.col},cursor:{row:f.row,column:f.col}},r=rectangle(s.anchor,s.cursor);
   const target=pasteTarget(r,parsed,false);
   const matrix=target.values;
   // A newly inserted empty event accepts date/title/department/allocation/note TSV rows.
   const event=ordered.find(x=>x.id===f.id);
   if(f.col===0&&matrix.length>1&&event&&!event.title&&!context.events.some(x=>x.id===f.id)&&matrix.every(line=>line.length>=2&&line.length<=kinds.length)){
    if(matrix.length>366)throw Error("한 번에 366개 행사까지 등록할 수 있습니다.");
    const batch=matrix.map(([date,title,dept="",allocation="",description=""],i)=>{
     const p=parseInlinePeriod(date,year);if(!title.trim()||title.trim().length>120)throw Error("행사명을 확인하세요.");
     let draft=i===0?getDraft(f.id):newEvent(context,p.start);draft=moveInlinePeriod(draft,p.start,p.end,year);
     draft.event.title=title.trim();draft.event.department=parseInlineDepartments(dept,known);if(description.trim().length>2000)throw Error("비고는 2,000자 이내로 입력하세요.");draft.event.description=description.trim();
     if(allocation.trim()){if(p.start!==p.end)throw Error("여러 날 행사의 교시는 날짜별로 입력하세요.");for(const item of allocation.split(/[;\n]/).filter(t=>t.trim()))draft=patchInlineAllocation(draft,p.start,parseInlineAllocation(item,context.grades));}
     return draft;
    });
    const ids=ordered.map(x=>x.id);ids.splice(ids.indexOf(f.id),1,...batch.map(d=>d.event.id));setOrder(ids);onBatchUpdate(batch);
   }else batchValues(matrix,{row:r.top,column:r.left});
   clearError();
  }catch(err){
   const key=(err as {fieldKey?:string})?.fieldKey??f.key;
   reportError((err as Error).message,key);
  }
 }
 function clear(f:Field){
  try{
   const s=selectionRef.current??{anchor:{row:f.row,column:f.col},cursor:{row:f.row,column:f.col}},r=rectangle(s.anchor,s.cursor);
   if(r.left===0)throw Error("기간은 필수입니다. 행사 삭제 또는 기간 수정을 이용하세요.");
   batchValues(Array.from({length:r.bottom-r.top+1},()=>Array.from({length:r.right-r.left+1},()=>"")),{row:r.top,column:r.left});clearError();
  }catch(e){reportError((e as Error).message,(e as {fieldKey?:string})?.fieldKey??f.key);}
 }
 function keyDown(e:KeyboardEvent<HTMLInputElement>,f:Field){
  if(disabled||e.nativeEvent.isComposing||e.keyCode===229||composing.current)return;
  const cmd=e.ctrlKey||e.metaKey,k=e.key,active=editingRef.current;
  if(active){
   if(k==="Escape"){e.preventDefault();current(null);clearError();focusAt({row:f.row,column:f.col});}
   else if(k==="Enter"&&cmd){e.preventDefault();if(finish())insert(f.id);}
   else if(k==="Enter"||k==="Tab"){e.preventDefault();editingRef.current={...active,text:e.currentTarget.value};finish(k,e.shiftKey);}
   return;
  }
  if(cmd&&k.toLowerCase()==="z"){e.preventDefault();if(e.shiftKey)onRedo();else onUndo();return;}
  if(cmd&&k.toLowerCase()==="y"){e.preventDefault();onRedo();return;}
  if(cmd&&k==="Enter"){e.preventDefault();insert(f.id);return;}
  if(k==="F2"){e.preventDefault();begin(f,f.value);requestAnimationFrame(()=>{const el=inputFor({row:f.row,column:f.col});el?.setSelectionRange(el.value.length,el.value.length);});return;}
  if(k==="Delete"||k==="Backspace"){e.preventDefault();clear(f);return;}
  if(k==="Escape"){e.preventDefault();selectAt(selectionRef.current?.cursor??{row:f.row,column:f.col});return;}
  if(k.startsWith("Arrow")||k==="Enter"||k==="Tab"){
   const p=destination(f,k,e.shiftKey);
   if(k==="Tab"&&(p.row<0||p.row>=rowIndex))return;
   e.preventDefault();focusAt(p,k.startsWith("Arrow")&&e.shiftKey);return;
  }
  // The actual focused input stays mounted while Korean IME starts a composition.
  // Native input/change events start editing without intercepting the first character.
 }
 function choose(f:Field,e:PointerEvent<HTMLTableCellElement>){
  if(disabled||e.button!==0||editingRef.current?.field.key===f.key)return;
  if(editingRef.current&&!finish()){e.preventDefault();return;}
  e.preventDefault();const p={row:f.row,column:f.col};selectAt(p,e.shiftKey);inputFor(p)?.focus({preventScroll:true});
 }
 function cell(f:Field,d:EventDraft|null){
  const cellEdit=editing?.field.key===f.key?editing:null;
  const isEditing=!!cellEdit;
  const r=selection?rectangle(selection.anchor,selection.cursor):null,selected=!!r&&r.left<=f.col&&r.right>=f.col&&r.top<=f.end&&r.bottom>=f.row;
  const focused=!!selection&&inside(f,selection.cursor);
  const suggestions=cellEdit&&f.kind==="department"?known.filter(name=>name.includes(cellEdit.text.split(",").at(-1)?.trim()??"")).map(name=>[...cellEdit.text.split(",").slice(0,-1).map(s=>s.trim()).filter(Boolean),name].join(", ")):[];
  let content;
  if(f.kind==="period")content=<span title={"행사 전체 기간: "+f.value}>{inlineDateLabel(f.date)}</span>;
  else if(f.kind==="title")content=<>{recurringDrafts[f.id]&&<span aria-label="정기 활동">↻ </span>}{f.value||<span className="ar-inline-placeholder">활동명 입력</span>}{d&&formatEventAudience(d.event,context.grades,context.classes)&&<small className="ar-inline-audience">{formatEventAudience(d.event,context.grades,context.classes)}</small>}</>;
  else if(f.kind==="department")content=<span className="ar-inline-chips">{eventDepartments(f.value,known).map(dep=>{const b=departmentBadgeInfo(dep);return <span key={dep} title={b.name} className="schedule-department-badge" data-color={b.color}>{b.short}</span>;})}</span>;
  else if(f.kind==="description")content=f.value?<span className="ar-inline-note" title={f.value}>{f.value}</span>:<span className="ar-inline-placeholder">비고 입력</span>;
  else content=f.locked&&!recurringDrafts[f.id]?<small className="ar-inline-audience">학급별 예외 편성 · 상세 편집</small>:<span className="ar-inline-chips">{d&&inlineAllocations(d,f.date).map((a,i)=>{
   const label=formatInlineAllocation(a,context.grades),warning=a.grades.some(g=>{const day=dayMap.get(f.date);const range=day?operatingPeriodRange(day,plan,g):undefined;return !range||a.periods.some(p=>p<range.start||p>range.end);});
   return <span key={i} title={warning?"일부 운영 교시 범위 밖":label} className={"ar-area-chip ar-area-"+colors[a.area]}>{label}{warning&&<AlertTriangle size={12} aria-label="운영 교시 범위 확인"/>}</span>;
  })}</span>;
  return <td key={f.key} rowSpan={f.end-f.row+1} className="ar-sheet-cell" data-selected={selected?"":undefined} data-focused={focused?"":undefined} data-editing={isEditing?"":undefined} 
    onPointerDown={e=>choose(f,e)} onPointerEnter={e=>{if(e.buttons===1&&!editingRef.current&&!disabled)selectAt({row:f.row,column:f.col},true);}}
    onPointerUp={e=>{if(!disabled&&!editingRef.current&&e.button===0&&selectionRef.current)focusAt(selectionRef.current.cursor,true);}}
    onDoubleClick={()=>{if(!disabled&&!f.locked){focusAt({row:f.row,column:f.col});begin(f,f.value);}}}>
    <div className="ar-sheet-value" data-kind={f.kind}>{content}</div>
    {editable&&<input className="ar-sheet-input" data-inline-key={f.key} data-inline-col={f.kind} data-inline-col-index={f.col} data-inline-row={f.row} data-inline-end={f.end}
      aria-label={isEditing?labels[f.kind]+" 입력":labels[f.kind]+" "+(f.kind==="period"?inlineDateLabel(f.date):f.value||"빈 셀")} aria-invalid={!!cellEdit?.error}
      tabIndex={focused||!selection&&f.row===0&&f.col===0?0:-1} disabled={pending} readOnly={f.locked}
      value={cellEdit?.text??""} list={isEditing&&f.kind==="department"?listId:undefined}
      placeholder={isEditing?(f.kind==="allocation"?"1~2 자율자치":f.kind==="department"?"교무, 학생":f.kind==="period"?"3.31~4.2":f.kind==="description"?"비고":"행사명"):""}
      onFocus={()=>{const s=selectionRef.current;if(!s||!inside(f,s.cursor))selectAt({row:f.row,column:f.col});if(f.date.startsWith(month)&&f.date!==selectedDate)onSelect(f.date);}}
      onChange={e=>{const now=editingRef.current;if(now?.field.key===f.key)current({...now,text:e.target.value,error:""});else begin(f,e.target.value,isChip(f));}}
      onCompositionStart={()=>{composing.current=true;if(!editingRef.current)begin(f,"",isChip(f));}}
      onCompositionEnd={e=>{composing.current=false;const now=editingRef.current;if(now?.field.key===f.key)current({...now,text:e.currentTarget.value,error:""});}}
      onBlur={()=>{composing.current=false;if(editingRef.current?.field.key===f.key)finish();}}
      onKeyDown={e=>keyDown(e,f)} onCopy={e=>copy(e,f)} onPaste={e=>paste(e,f)}/>}
    {isEditing&&f.kind==="department"&&<datalist id={listId}>{suggestions.map(d=><option key={d} value={d}/>)}</datalist>}
  </td>;
 }
 function selectedEvent(){const f=selectionRef.current&&fieldAt(selectionRef.current.cursor);return f&&ordered.find(x=>x.id===f.id);}
 function removeSelected(){
  if(disabled||!finish())return;
  const event=selectedEvent();if(!event)return;
  if(recurringDrafts[event.id]){onRecurringDetail?.(recurringDrafts[event.id].group);return;}
  const saved=context.events.find(x=>x.id===event.id);
  if(!saved){onDiscardRow(event.id);selectAt({row:0,column:0});return;}
  if(Object.keys(drafts).length){reportError("저장된 행사 삭제는 다른 변경을 먼저 저장하거나 취소한 뒤 진행하세요.",event.id+":title:"+event.start_date);return;}
  onDelete(saved);
 }
 const chosen=selection?fieldAt(selection.cursor):undefined;
 const selectedId=chosen?.id;
 return <section ref={root} className="ar-inline-table-panel ar-sheet" aria-label="교육활동 편성표">
  <div className="ar-inline-table-meta"><span>월 전체 활동 · {ordered.length}건</span><span>{Object.keys(drafts).length?Object.keys(drafts).length+"건 저장 전":"직접 입력 · Enter 확정"}</span></div>
  {editable&&<div className="ar-sheet-toolbar">
   <button type="button" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={pending||!canUndo} onClick={()=>{if(finish())onUndo();}}><Undo2 size={16}/></button>
   <button type="button" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={pending||!canRedo} onClick={()=>{if(finish())onRedo();}}><Redo2 size={16}/></button>
   <button type="button" data-inline-insert disabled={pending} onClick={()=>insert()}><Plus size={16}/> 행 삽입</button>
   <button type="button" disabled={pending||!selectedId} onClick={removeSelected}><Trash2 size={15}/> 행 삭제</button>
   {errorTarget&&<button type="button" className="ep-link-btn" onClick={()=>focusKey(errorTarget)}>오류 셀 이동</button>}
  </div>}
  {!!notice&&<span role="status" className="sr-only">{notice}</span>}
  <div className="ar-inline-scroll"><table className="ar-inline-table ar-sheet-grid" style={{minWidth:44+widths.reduce((a,b)=>a+b,0)}}>
   <colgroup><col style={{width:44}}/>{widths.map((w,i)=><col key={i} style={{width:w}}/>)}</colgroup>
   <thead><tr><th aria-label="행 번호" className="ar-sheet-index"/>{kinds.map((kind,i)=><th key={kind}>{labels[kind]}<span role="separator" aria-label={labels[kind]+" 열 너비 조절"} aria-orientation="vertical" aria-valuemin={72} aria-valuemax={640} aria-valuenow={widths[i]} tabIndex={0} className="ar-sheet-resize"
    onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setWidths(old=>old.map((w,j)=>j===i?Math.max(72,Math.min(640,w+e.movementX)):w));}}
    onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setWidths(old=>old.map((w,j)=>j===i?Math.max(72,Math.min(640,w+(e.key==="ArrowRight"?8:-8))):w));}}}/></th>)}</tr></thead>
   <tbody>{groups.flatMap(g=>g.dates.map((date,i)=>{
    const row=g.start+i,e=g.event,existing=context.events.find(x=>x.id===e.id),first=i===0,last=i===g.dates.length-1;
    return <tr key={e.id+":"+date} data-inline-date={date} data-event-start={e.start_date} data-event-end={e.end_date} data-selected={date===selectedDate?"":undefined} data-draft={drafts[e.id]?"":undefined} className={!e.title?"ar-inline-new-row":undefined}>
     <th scope="row" className="ar-sheet-index" data-active={selection&&selection.cursor.row===row?"":undefined}>
      <button type="button" className="ar-sheet-row-number" aria-label={(row+1)+"행 선택"} onClick={()=>{if(finish()){selectAt({row,column:0});focusAt({row,column:kinds.length-1},true);}}}>{row+1}</button>
       {first&&editable&&(recurringDrafts[e.id]?<button type="button" className="ar-sheet-row-action" aria-label={e.title+" 정기 활동 관리"} disabled={pending||!!Object.keys(drafts).length} onClick={()=>onRecurringDetail?.(recurringDrafts[e.id].group)}><MoreHorizontal size={13}/></button>:drafts[e.id]?<button type="button" className="ar-sheet-row-action" title="이 행사 변경 취소" aria-label={(e.title||"새 행사")+" 변경 취소"} disabled={pending} onClick={()=>{if(editingRef.current?.field.id===e.id)current(null);onDiscardRow(e.id);}}><X size={12}/></button>:existing&&<button type="button" className="ar-event-line ar-sheet-row-action" title={Object.keys(drafts).length?"변경 저장 후 상세 편집":e.title+" 상세 편집"} aria-label={e.title+" 상세 편집"} disabled={pending||!!Object.keys(drafts).length||!!editing} onClick={()=>onDetail(existing)}><MoreHorizontal size={13}/><span className="sr-only">{e.title}</span></button>)}
      {last&&editable&&!recurringDrafts[e.id]&&<button type="button" className="ar-sheet-insert-boundary" title="이 행사 아래에 행사 삽입" aria-label={e.title+" 아래 행사 삽입"} disabled={pending} onClick={()=>insert(e.id)}><Plus size={12}/></button>}
     </th>
     {(rowFields.get(row)??[]).map(f=>cell(f,g.draft))}
     {g.error&&first&&<span className="sr-only" role="alert">{g.error}</span>}
    </tr>;
   }))}</tbody></table>
   {!groups.length&&<p className="ar-sheet-empty">등록된 활동이 없습니다. {editable?"행 삽입으로 시작하세요.":""}</p>}
  </div>
  <p className="ar-inline-help">{editable?"클릭 선택 · 직접 입력 또는 F2 편집 · 방향키/Enter/Tab 이동 · Shift+방향키 범위 선택 · Ctrl+Enter 행 삽입":"조회 전용"}</p>
 </section>;
}
