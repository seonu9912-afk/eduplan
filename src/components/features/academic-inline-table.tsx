"use client";
import {useRef,useState,useEffect,useId,useMemo,type ReactNode,type KeyboardEvent,type ClipboardEvent} from "react";
import {MoreHorizontal,AlertTriangle,X} from "lucide-react";
import {calendarDates,eventDraft,formatEventAudience,type CalendarEvent,type EventDraft} from "@/lib/academic-calendar";
import {eventDepartments,formatInlineAllocation,inlineAllocations,inlineDateLabel,inlinePeriodLabel,moveInlinePeriod,parseInlineAllocation,parseInlineDepartments,parseInlinePeriod,patchInlineAllocation,type InlineAllocation} from "@/lib/academic-inline";
import {departmentBadgeInfo} from "@/lib/department-badge";
import type {Context} from "@/lib/models";
import {academicDays,operatingPeriodRange,type AnnualPlan} from "@/lib/academic";
import {sameAnnualValue} from "@/lib/academic-revisions";
import "./academic-inline-table.css";

export type InlineDrafts=Record<string,{draft:EventDraft;base:AnnualPlan}>;
type Field={id:string;kind:"period"|"title"|"department"|"allocation";key:string;value:string;date?:string;previous?:InlineAllocation};
type Active={field:Field;text:string;select:boolean;error:string};
const keyFor=(id:string,kind:Field["kind"],date="",i="")=>[id,kind,date,i].join(":");
const colors:Record<string,string>={"교과":"subject","자율":"autonomy","자율·자치":"autonomy","동아리":"club","진로":"career","봉사":"service","학교자율시간":"school"};
const newEvent=(c:Context,date:string):EventDraft=>({event:{id:crypto.randomUUID(),workspace_id:c.workspace.id,school_id:null,academic_year_id:c.year!.id,title:"",start_date:date,end_date:date,event_type:"school",target_grades:[...c.grades],department:"",description:"",activity_area:"없음",version:0,created_by:c.userId,updated_at:"",target_class_ids:[],resources:[]},slots:{}});

export function AcademicInlineTable({context,plan,events,drafts,selectedDate,month,editable,pending,query,department,onUpdate,onBatchUpdate,onUndo,onDiscardRow,onRawDirty,onSelect,onDetail}:{
 context:Context;plan:AnnualPlan;events:readonly CalendarEvent[];drafts:InlineDrafts;selectedDate:string;month:string;editable:boolean;pending:boolean;query:string;department:string;
 onUpdate:(draft:EventDraft)=>void;onBatchUpdate:(drafts:EventDraft[])=>void;onUndo:()=>void;onDiscardRow:(id:string)=>void;onRawDirty:(v:boolean)=>void;onSelect:(date:string)=>void;onDetail:(event:CalendarEvent)=>void;
}){
 const root=useRef<HTMLElement>(null),activeRef=useRef<Active|null>(null);
 const [active,setActive]=useState<Active|null>(null),[notice,setNotice]=useState("");
 const [expanded,setExpanded]=useState<string[]>([]);
 const listId=useId(),year=context.year!.year,known=plan.departments,disabled=!editable||pending;
 const q=query.trim().toLocaleLowerCase("ko");
 const dayMap=useMemo(()=>new Map(academicDays(year,plan,context.semesters).map(d=>[d.date,d])),[year,plan,context.semesters]);
 const rows=events.filter(e=>drafts[e.id]||active?.field.id===e.id||((!department||eventDepartments(e.department,known).includes(department))&&(!q||[e.title,e.department,inlinePeriodLabel(e.start_date,e.end_date)].join(" ").toLocaleLowerCase("ko").includes(q))));
 function current(next:Active|null){activeRef.current=next;setActive(next);onRawDirty(!!next&&next.text!==next.field.value);}
 function buttons(){return Array.from(root.current?.querySelectorAll<HTMLButtonElement>("button[data-inline-key]")??[]);}
 function focus(key:string,open=false){requestAnimationFrame(()=>{const el=buttons().find(x=>x.dataset.inlineKey===key);el?.focus();if(open)el?.click();});}
 useEffect(()=>{
  const row=Array.from(root.current?.querySelectorAll<HTMLElement>("[data-event-start]")??[]).find(e=>e.dataset.eventStart!<=selectedDate&&e.dataset.eventEnd!>=selectedDate)??root.current?.querySelector<HTMLElement>(".ar-inline-new-row");
  const pane=root.current?.querySelector<HTMLElement>(".ar-inline-scroll");
  if(row&&pane){const top=row.offsetTop;if(top<pane.scrollTop||top+row.offsetHeight>pane.scrollTop+pane.clientHeight)pane.scrollTop=Math.max(0,top-40);}
 },[selectedDate]);
 function getDraft(id:string){if(id==="new")return newEvent(context,selectedDate);if(drafts[id])return drafts[id].draft;const e=context.events.find(x=>x.id===id);if(!e)throw Error("행사를 다시 선택하세요.");return eventDraft(e,plan);}
 function apply(field:Field,raw:string){
  const value=raw.trim();
  if((field.id==="new"&&!value)||(field.kind==="allocation"&&!value&&!field.previous)||value===field.value.trim())return field.id;
  const draft=getDraft(field.id);let next=structuredClone(draft);
  if(field.kind==="period"){const p=parseInlinePeriod(value,year);next=moveInlinePeriod(draft,p.start,p.end,year);}
  else if(field.kind==="title"){if(!value||value.length>120)throw Error("행사명은 1~120자로 입력하세요.");next.event.title=value;}
  else if(field.kind==="department")next.event.department=parseInlineDepartments(value,known,draft.event.department);
  else next=patchInlineAllocation(draft,field.date!,value?parseInlineAllocation(value,context.grades,draft.event.target_grades):null,field.previous);
  if(field.id==="new"||!sameAnnualValue(draft,next))onUpdate(next);
  return next.event.id;
 }
 function finish(mode:"blur"|"enter"|"tab"|"back"="blur"){
  const now=activeRef.current;if(!now)return true;
  const {field,text}=now;
  try{
   const id=apply(field,text);current(null);setNotice("");
   if(mode==="blur")return true;
   if(field.id==="new"&&id!=="new")focus(keyFor(id,field.kind==="period"?"title":"period"),true);
   else if(field.kind==="allocation"&&text.trim()&&mode==="enter")focus(keyFor(id,"allocation",field.date,"new"),true);
   else requestAnimationFrame(()=>{const all=buttons();const key=field.kind==="allocation"?keyFor(id,"allocation",field.date,"new"):field.key;const i=all.findIndex(x=>x.dataset.inlineKey===key);const n=all[i+(mode==="back"?-1:1)];n?.focus();n?.click();});
   return true;
  }catch(e){const error=(e as Error).message;current({...now,error});setNotice(error);return false;}
 }
 function begin(field:Field,typed?:string){
  if(disabled)return;const now=activeRef.current;
  if(now&&now.field.key!==field.key&&!finish())return;
  if(now?.field.key===field.key)return;
  current({field,text:typed??field.value,select:typed===undefined,error:""});setNotice("");
 }
 function keyDown(e:KeyboardEvent<HTMLButtonElement>,f:Field){
  if(disabled||e.nativeEvent.isComposing)return;
  if(e.key==="Enter"||e.key==="F2"){e.preventDefault();begin(f);return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();onUndo();return;}
  if(e.key==="Delete"&&f.previous){e.preventDefault();try{apply(f,"");focus(keyFor(f.id,"allocation",f.date,"new"));}catch(err){setNotice((err as Error).message);}return;}
  if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){
   e.preventDefault();const all=buttons(),i=all.indexOf(e.currentTarget);
   if(e.key==="ArrowLeft"||e.key==="ArrowRight")all[i+(e.key==="ArrowLeft"?-1:1)]?.focus();
   else{const tr=e.currentTarget.closest("tr"),row=e.key==="ArrowUp"?tr?.previousElementSibling:tr?.nextElementSibling;const cells=Array.from(row?.querySelectorAll<HTMLButtonElement>("button[data-inline-key]")??[]);(cells.find(b=>b.dataset.inlineCol===f.kind)||cells[0])?.focus();}
   return;
  }
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.length===1){e.preventDefault();begin(f,e.key);}
 }
 function paste(e:ClipboardEvent<HTMLButtonElement>,field:Field){
  if(disabled)return;const text=e.clipboardData.getData("text/plain");if(!text)return;e.preventDefault();
  try{
   if(text.includes("\t")||text.trim().includes("\n")){
    if(field.id!=="new")throw Error("여러 행은 맨 아래 새 행사 행에 붙여넣으세요.");
    const batch=text.trim().split(/\r?\n/).filter(Boolean).map(line=>{
     const cols=line.split("\t");if(cols.length<2||cols.length>4)throw Error("기간, 행사명, 담당 부서, 교시 편성 순서로 입력하세요.");
     const [date,title,dept="",allocation=""]=cols;const p=parseInlinePeriod(date,year);
     if(!title.trim()||title.trim().length>120)throw Error("행사명을 확인하세요.");
     let draft=newEvent(context,p.start);draft.event={...draft.event,title:title.trim(),end_date:p.end,department:parseInlineDepartments(dept,known)};
     if(allocation.trim()){if(p.start!==p.end)throw Error("여러 날의 교시는 날짜별로 입력하세요.");for(const item of allocation.split(";").filter(s=>s.trim()))draft=patchInlineAllocation(draft,p.start,parseInlineAllocation(item,context.grades));}
     return draft;
    });
    if(batch.length>366)throw Error("한 번에 366개 이하의 행사를 붙여넣으세요.");
    onBatchUpdate(batch);setNotice(batch.length+"개 행사를 편성표에 추가했습니다.");
   }else{apply(field,text);setNotice("");}
  }catch(err){setNotice((err as Error).message);}
 }
 function cell(f:Field,content:ReactNode,placeholder=""){
  if(active?.field.key===f.key){
   const suggestions=f.kind==="department"?known.filter(name=>name.includes(active.text.split(",").at(-1)?.trim()??"")).map(name=>[...active.text.split(",").slice(0,-1).map(s=>s.trim()).filter(Boolean),name].join(", ")):[];
   return <div className="ar-inline-input-wrap"><input autoFocus aria-label={f.kind==="period"?"기간 입력":f.kind==="title"?"행사명 입력":f.kind==="department"?"담당 부서 입력":"교시 편성 입력"}
    className="ar-inline-input" value={active.text} disabled={disabled} aria-invalid={!!active.error}
    placeholder={f.kind==="period"?"3.31~4.2":f.kind==="title"?"행사명":f.kind==="department"?"교무, 학생":"1~2교시 1학년 자율"}
    list={f.kind==="department"?listId:undefined} onFocus={e=>{if(active.select)e.currentTarget.select();}}
    onChange={e=>current({...active,text:e.target.value,error:"",select:false})} onBlur={()=>{finish();}}
    onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;if(e.key==="Escape"){e.preventDefault();current(null);setNotice("");focus(f.key);}else if(e.key==="Enter"||e.key==="Tab"){e.preventDefault();finish(e.key==="Enter"?"enter":e.shiftKey?"back":"tab");}}}/>
    {f.kind==="department"&&<datalist id={listId}>{suggestions.map(d=><option key={d} value={d}/>)}</datalist>}
    {!!active.error&&<small role="alert" className="ar-inline-error">{active.error}</small>}</div>;
  }
  return <button type="button" className="ar-inline-cell" disabled={disabled} data-inline-key={f.key} data-inline-col={f.kind} aria-label={(f.kind==="title"?"행사명":f.kind==="period"?"기간":f.kind==="department"?"담당 부서":"교시 편성")+(f.value?" "+f.value:" 입력")} onClick={()=>begin(f)} onKeyDown={e=>keyDown(e,f)} onCopy={e=>{e.preventDefault();e.clipboardData.setData("text/plain",f.value);}} onPaste={e=>paste(e,f)}>{content||<span className="ar-inline-placeholder">{placeholder}</span>}</button>;
 }
 function allocations(d:EventDraft){
  const id=d.event.id,dates=calendarDates(year,d.event.start_date,d.event.end_date);
  const visible=dates.length<=7||expanded.includes(id)?dates:dates.filter((date,i)=>i<3||date===selectedDate||inlineAllocations(d,date).length>0);
  if(d.event.target_class_ids?.length||Object.keys(d.slots).some(k=>k.startsWith("c:")))return <small className="ar-inline-audience">학급별 예외 편성 · 상세 편집</small>;
  return <div className="ar-inline-allocations">{visible.map(date=><div key={date} className="ar-inline-day">
   {dates.length>1&&<time dateTime={date}>{inlineDateLabel(date,false)}</time>}
   <div className="ar-inline-chips">{inlineAllocations(d,date).map((a,i)=>{
    const label=formatInlineAllocation(a,context.grades),warning=a.grades.some(g=>{const day=dayMap.get(date);const r=day?operatingPeriodRange(day,plan,g):undefined;return !r||a.periods.some(p=>p<r.start||p>r.end);});
    return <div key={i} className="ar-inline-chip-wrap">{cell({key:keyFor(id,"allocation",date,String(i)),id,kind:"allocation",date,previous:a,value:formatInlineAllocation(a,context.grades,true)},<span title={warning?"일부 운영 교시 범위 밖":label} className={"ar-area-chip ar-area-"+colors[a.area]}>{label}{warning&&<AlertTriangle size={12} aria-label="운영 교시 범위 확인"/>}</span>)}</div>;
   })}{editable&&<div className="ar-inline-add">{cell({key:keyFor(id,"allocation",date,"new"),id,kind:"allocation",date,value:""},null,"입력")}</div>}</div>
  </div>)}{dates.length>7&&<button type="button" className="ar-inline-cell ar-inline-expand" onClick={()=>setExpanded(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id])}>{expanded.includes(id)?"빈 날짜 접기":"전체 "+dates.length+"일 보기"}</button>}</div>;
 }
 return <section ref={root} className="ar-inline-table-panel" aria-label="행사 편성표">
  <div className="ar-inline-table-meta"><span>월 전체 행사 · {rows.length}건</span><span>{Object.keys(drafts).length?Object.keys(drafts).length+"건 저장 전":"직접 입력 · Enter 확정"}</span></div>
  {!!notice&&<p role="status" className="ar-inline-notice">{notice}</p>}
  <div className="ar-inline-scroll"><table className="ar-inline-table">
   <colgroup><col className="ar-inline-period-col"/><col className="ar-inline-title-col"/><col className="ar-inline-dept-col"/><col/><col className="ar-inline-more-col"/></colgroup>
   <thead><tr><th>기간</th><th>행사명</th><th>담당 부서</th><th>교시 편성</th><th><span className="sr-only">상세</span></th></tr></thead>
   <tbody>{rows.map(event=>{
    let d:EventDraft;try{d=drafts[event.id]?.draft??eventDraft(event,plan);}catch(error){return <tr key={event.id}><td>{inlinePeriodLabel(event.start_date,event.end_date)}</td><td>{event.title}</td><td>{event.department}</td><td colSpan={2}><span role="alert">{(error as Error).message}</span></td></tr>;}
    const e=d.event,id=e.id,selected=e.start_date<=selectedDate&&e.end_date>=selectedDate,existing=context.events.find(x=>x.id===id),audience=formatEventAudience(e,context.grades,context.classes);
    return <tr key={id} data-event-start={e.start_date} data-event-end={e.end_date} data-selected={selected?"":undefined} data-draft={drafts[id]?"":undefined} onFocus={()=>{if(!selected&&e.start_date.startsWith(month))onSelect(e.start_date);}}>
     <td>{cell({key:keyFor(id,"period"),id,kind:"period",value:inlinePeriodLabel(e.start_date,e.end_date,false)},<span className="ar-inline-period-token">{inlinePeriodLabel(e.start_date,e.end_date)}</span>)}</td>
     <td>{cell({key:keyFor(id,"title"),id,kind:"title",value:e.title},e.title||<span className="ar-inline-placeholder">행사명</span>)}{audience&&<small className="ar-inline-audience">{audience}</small>}</td>
     <td>{cell({key:keyFor(id,"department"),id,kind:"department",value:e.department},e.department?<span className="ar-inline-chips">{eventDepartments(e.department,known).map(dep=>{const b=departmentBadgeInfo(dep);return <span key={dep} title={b.name} className="schedule-department-badge" data-color={b.color}>{b.short}</span>;})}</span>:null,"입력")}</td>
     <td>{allocations(d)}</td><td>{drafts[id]?<button type="button" className="ar-inline-detail" title="이 행 변경 취소" aria-label={(e.title||"새 행사")+" 변경 취소"} disabled={pending} onClick={()=>{if(active?.field.id===id)current(null);onDiscardRow(id);}}><X size={15}/></button>:existing&&<button type="button" className="ar-event-line ar-inline-detail" title={Object.keys(drafts).length?"변경 저장 후 상세 편집":e.title+" 상세 편집"} aria-label={e.title+" 상세 편집"} onClick={()=>onDetail(existing)} disabled={pending||!!Object.keys(drafts).length||!!(active&&active.text!==active.field.value)}><MoreHorizontal size={16}/><span className="sr-only">{e.title}</span></button>}</td>
    </tr>;
   })}
   {editable&&<tr className="ar-inline-new-row" key="new"><td>{cell({key:keyFor("new","period"),id:"new",kind:"period",value:""},null,inlineDateLabel(selectedDate,false))}</td><td>{cell({key:keyFor("new","title"),id:"new",kind:"title",value:""},null,"새 행사명")}</td><td/><td/><td/></tr>}
   </tbody></table></div>
  <p className="ar-inline-help">{editable?"Enter로 확정 · Tab으로 이동 · Ctrl+Z 실행 취소 · 새 행에 여러 열 붙여넣기 · 상세 설정은 저장 후 더보기":"조회 전용"}</p>
 </section>;
}
