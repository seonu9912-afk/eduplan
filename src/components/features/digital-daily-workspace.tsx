"use client";

import {useEffect,useMemo,useRef,useState,useSyncExternalStore} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@/components/ui/button";
import {confirmDialog} from "@/components/ui/feedback-dialog";
import {useToast} from "@/components/ui/work-toast";
import {Undo2,Redo2,Maximize2} from "lucide-react";
import {DailyOperationsGrid} from "./daily-operations-grid";
import {type DailyGridLesson} from "@/lib/daily-operations-grid";
import {dailyCaseRegistry,saveDailyOperationDraft} from "@/app/daily-operations-draft-actions";
import {commitDailyOperationBatch,listDailyOperationBatches,restoreDailyOperationBatch} from "@/app/daily-operations-publication-actions";
import {dailyDraftBase,appendDraftStep,moveDraftCursor,projectDailyDraft,startDailyDraft,type DailyDraft,type DraftStep,type SavedDailyDraft} from "@/lib/daily-operations-drafts";
import {dailyPublicationReview,dailyPublicationCanRestore,type DailyBatchHistory} from "@/lib/daily-operations-publication";
import {dailyCandidates} from "@/lib/daily-operations-candidates";
import {addDays} from "@/lib/domain";
import {excludedSlotKey,exclusionCases,excludedAssignments,assertNoNewExcludedAssignments,type ExcludedSlot} from "@/lib/daily-sheet-exclusions";
import {planSelectedDailyAlternatives} from "@/lib/daily-operations-batch";
import {createLessonResolver,seoulClock,type DatedLesson} from "@/lib/school-operations";
import {timetableAt} from "@/lib/timetable-view";
import {type DailyCaseInput} from "@/lib/daily-operations-cases";
import {type Context} from "@/lib/models";
import {type TimetableDocument} from "@/lib/timetable-bridge";
import {type OperationDay} from "@/lib/timetable-operations";
import {LessonOperations} from "./lesson-operations";

type Props={context:Context;initialDate:string;fixture:boolean;onFixtureApply?:(c:Context)=>void;
  direct?:{document:TimetableDocument;editable:boolean;onBusyChange:(busy:boolean)=>void}};
type Working={id:string;version:number;payload:DailyDraft};
type Pointer={id:string;date:string;period:number};
type LocalHistory=DailyBatchHistory&{before:OperationDay[];after:OperationDay[];publicationId:string|null};
type StoredDailySession={working?:Working;excluded:ExcludedSlot[]};
const pointer=(l:Pointer):Pointer=>({id:l.id,date:l.date,period:l.period});
const key=(l:Pointer)=>JSON.stringify([l.date,l.id]);
const errorText=(e:unknown)=>e instanceof Error?e.message:"수업 배치를 확인하세요.";
const noopSubscribe=()=>()=>{};

export function DigitalDailyWorkspace({context,initialDate,fixture,onFixtureApply,direct}:Props){
  const router=useRouter();
  const toast=useToast();
  const [date,setDate]=useState(initialDate);
  const [weeks,setWeeks]=useState<1|2|3>(1);
  const [selected,setSelected]=useState<Pointer[]>([]);
  const [excluded,setExcluded]=useState<ExcludedSlot[]>([]);
  const [pendingSlots,setPendingSlots]=useState<ExcludedSlot[]>([]);
  const [directAction,setDirectAction]=useState<"swap"|"cover"|null>(null);
  const [activeGroup,setActiveGroup]=useState<number>();
  const [confirmedReview,setConfirmedReview]=useState<AdjustmentSummary>();
  const [noticeTeacher,setNoticeTeacher]=useState("");
  const [focusTeacher,setFocusTeacher]=useState<string>();
  const [teacherOrder,setTeacherOrder]=useState<string[]>([]);
  const [working,setWorking]=useState<Working>();
  const [recommendation,setRecommendation]=useState<ReturnType<typeof planSelectedDailyAlternatives>>();
  const [alternative,setAlternative]=useState(0);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [registered,setRegistered]=useState<DailyCaseInput[]|null>(fixture?[]:null);
  const [history,setHistory]=useState<DailyBatchHistory[]|null>(null);
  const [detail,setDetail]=useState(false);
  const [dismissedBackup,setDismissedBackup]=useState(false);
  const ref=useRef<HTMLDivElement>(null),lock=useRef(false),hasEditedSession=useRef(false);
  const workspaceId=context.workspace.id,yearId=context.year!.id;
  const scope={workspaceId,yearId};
  const fixtureKey="eduplan-fixture-daily-drafts:"+workspaceId+":"+yearId;
  const sessionKey="eduplan-daily-session:"+workspaceId+":"+yearId;
  const editable=fixture||!!direct?.editable;
  const onBusyChange=direct?.onBusyChange;
  const storedRaw=useSyncExternalStore(
    noopSubscribe,
    ()=>{
      if(fixture||!editable)return null;
      try{return sessionStorage.getItem(sessionKey);}catch{return null;}
    },
    ()=>null,
  );
  const storedBackup=useMemo<StoredDailySession|null>(()=>{
    if(!storedRaw)return null;
    try{
      const parsed=JSON.parse(storedRaw) as StoredDailySession;
      if((parsed.working?.payload?.cursor??0)>0||(parsed.excluded?.length??0)>0)return parsed;
      return null;
    }catch{return null;}
  },[storedRaw]);
  useEffect(()=>{
    if(fixture||!editable)return;
    const hasDraft=!!working?.payload.cursor||!!excluded.length;
    if(hasDraft){
      hasEditedSession.current=true;
      try{sessionStorage.setItem(sessionKey,JSON.stringify({working,excluded}));}catch{}
    }else if(hasEditedSession.current){
      try{sessionStorage.removeItem(sessionKey);}catch{}
    }
  },[fixture,editable,sessionKey,working,excluded]);
  useEffect(()=>{
    if(fixture||!editable)return;
    let active=true;
    dailyCaseRegistry({workspaceId,yearId}).then(result=>{
      if(!active)return;
      if(result.ok)setRegistered(result.data.cases.map(c=>c.input));
      else setNotice(result.error);
    }).catch(()=>{if(active)setNotice("부재 자료를 읽지 못했습니다.");});
    return()=>{active=false;};
  },[fixture,editable,workspaceId,yearId]);
  useEffect(()=>{onBusyChange?.(!!working?.payload.cursor||!!excluded.length||busy);return()=>onBusyChange?.(false);},[onBusyChange,working?.payload.cursor,excluded.length,busy]);
  const projection=useMemo(()=>{
    if(!working)return null;
    try{return projectDailyDraft(context,working.payload,registered??[]);}
    catch{return null;}
  },[context,working,registered]);
  const current=projection?.context??context;
  const exclusions=useMemo(()=>exclusionCases(excluded),[excluded]);
  const exclusionState=useMemo(()=>{try{return excludedAssignments(current,excluded);}catch{return null;}},[current,excluded]);
  const constraintCases=useMemo(()=>[...(registered??[]),...exclusions],[registered,exclusions]);
  const option=recommendation?.options[alternative]?.result;
  // Direct suggestions use the displayed calendar window.
  const firstSelected=selected[0];
  const suggestions=useMemo(()=>{
    if(!firstSelected||registered===null)return null;
    try{
      const base=dailyDraftBase(current,firstSelected.date);
      const source=createLessonResolver(base.official,base.document)(firstSelected.date)
        .find(l=>l.id===firstSelected.id&&l.period===firstSelected.period&&!l.blockedBy.length);
      if(!source)return null;
      const weekday=new Date(date+"T00:00:00Z").getUTCDay();
      const monday=addDays(date,-((weekday+6)%7));
      const dates=Array.from({length:weeks*7},(_,i)=>addDays(monday,i))
        .filter(d=>d>=`${context.year!.year}-03-01`&&d<`${context.year!.year+1}-03-01`);
      const candidates=dailyCandidates(current,source,constraintCases,new Date(),
        {covers:base.document.teachers.length+1,swaps:120},dates);
      const directTeachers=new Set(candidates.swaps.map(x=>x.target.teacherId));
      const sourceClasses=new Set(source.classIds);
      const relatedClasses=new Set(base.document.weekly.filter(l=>l.scope==="class"&&l.teacherId===source.teacherId).map(l=>l.scopeId));
      const scores=new Map<string,number>();
      for(const l of base.document.weekly)if(l.scope==="class"){
        const rank=sourceClasses.has(l.scopeId)?2:relatedClasses.has(l.scopeId)?1:0;
        scores.set(l.teacherId,Math.max(scores.get(l.teacherId)??0,rank));
      }
      const rank=(id:string)=>id===source.teacherId?4:directTeachers.has(id)?3:scores.get(id)??0;
      const order=[...base.document.teachers].sort((a,b)=>rank(b.id)-rank(a.id)).map(t=>t.id);
      return {source,candidates,order};
    }catch{return null;}
  },[current,firstSelected,registered,constraintCases,date,weeks,context.year]);
  const showDirect=selected.length===1&&!option&&!!suggestions;
  const markedSwaps=showDirect&&suggestions?new Set(suggestions.candidates.swaps.map(({target})=>key(target))):undefined;
  const markedCover=showDirect&&suggestions?{date:suggestions.source.date,period:suggestions.source.period,teachers:new Set(suggestions.candidates.covers.map(x=>x.teacherId))}:undefined;
  const preview=useMemo(()=>{
    if(!option?.draft)return null;
    try {
      let next=working?.payload??startDailyDraft(context,option.draft.sourceDate,option.draft.work);
      for(const step of option.draft.steps.slice(0,option.draft.cursor))next=appendDraftStep(next,step);
      const proposed=projectDailyDraft(context,next,registered??[]).context;
      assertNoNewExcludedAssignments(current,proposed,excluded);
      return {payload:next,context:proposed};
    } catch {return null;}
  },[context,working,option,registered,current,excluded]);
  const draftForReview=preview?.payload??working?.payload;
  const displayedContext=preview?.context??current;
  const summary=useMemo(()=>{try{return draftForReview?.cursor?adjustmentSummary(context,draftForReview,registered??[],displayedContext):undefined;}catch{return undefined;}},[context,draftForReview,registered,displayedContext]);
  const displayedSummary=draftForReview?.cursor?summary:confirmedReview;
  const pendingLessons=useMemo(()=>{try{return excludedAssignments(current,pendingSlots).lessons;}catch{return [];}},[current,pendingSlots]);
  const clear=()=>{setSelected([]);setPendingSlots([]);setDirectAction(null);setRecommendation(undefined);setActiveGroup(undefined);};
  function selectExcluded(slots:ExcludedSlot[],mode:"toggle"|"add"){
    if(!editable||busy||registered===null||detail||option)return;
    try{
      for(const d of new Set(slots.map(s=>s.date)))dailyDraftBase(current,d);
      setSelected([]);setDirectAction(null);setRecommendation(undefined);setActiveGroup(undefined);setNotice("");
      setPendingSlots(old=>{
        const next=new Map(old.map(s=>[excludedSlotKey(s),s]));
        for(const slot of slots){const k=excludedSlotKey(slot);if(mode==="toggle"&&next.has(k))next.delete(k);else next.set(k,slot);}
        return [...next.values()];
      });
    }catch(e){setNotice(errorText(e));}
  }
  function resolve(p:Pointer,from=current):DatedLesson{
    const base=dailyDraftBase(from,p.date);
    const lesson=createLessonResolver(base.official,base.document)(p.date).find(l=>l.id===p.id&&l.period===p.period&&!l.blockedBy.length);
    if(!lesson)throw Error("이미 변경되었거나 운영할 수 없는 수업입니다. 변경을 되돌리거나 다른 수업을 선택하세요.");
    return lesson;
  }
  function apply(step:DraftStep,sourceDate:string){
    if(!editable||busy||registered===null)return;
    try{
      const prior=working??{id:crypto.randomUUID(),version:0,payload:startDailyDraft(context,sourceDate,{kind:"schedule",from:sourceDate,to:sourceDate})};
      const payload=appendDraftStep(prior.payload,step);
      dailyPublicationReview(context,payload,new Date(),registered);
      const trial=startDailyDraft(current,sourceDate,{kind:"schedule",from:sourceDate,to:sourceDate});
      projectDailyDraft(current,appendDraftStep(trial,step),constraintCases);
      assertNoNewExcludedAssignments(current,projectDailyDraft(context,payload,registered).context,excluded);
      setWorking({...prior,payload});clear();setNotice("");
    }catch(e){setNotice(errorText(e));}
  }
  function clickLessons(lessons:DailyGridLesson[],mode:"click"|"toggle"|"range"){
    if(!editable||busy||registered===null||detail||option)return;
    const valid=lessons.filter(l=>!l.id.startsWith("original:")).map(pointer);
    if(!valid.length)return;
    setRecommendation(undefined);setNotice("");
    if(mode!=="click"){
      setSelected(old=>{
        const next=new Map(old.map(l=>[key(l),l]));
        for(const l of valid){if(mode==="toggle"&&next.has(key(l)))next.delete(key(l));else next.set(key(l),l);}
        return [...next.values()];
      });return;
    }
    const target=valid[0];
    if(selected.length===1&&key(selected[0])===key(target)){clear();return;}
    if(selected.length===1){
      if(directAction!=="swap"){setNotice("보결할 빈 교시를 선택하세요.");return;}
      try{
        const a=resolve(selected[0]),b=resolve(target);
        if(a.scope!=="class"||b.scope!=="class"||a.scopeId!==b.scopeId)throw Error("같은 학급의 수업을 선택하세요. 새 수업을 선택하려면 Esc를 누르세요.");
        apply({kind:"swap",source:pointer(a),target:pointer(b)},a.date);
      }catch(e){setNotice(errorText(e));}
      return;
    }
    setSelected([target]);
  }
  function clickEmpty(teacherId:string,destDate:string,period:number){
    if(selected.length!==1||!editable||busy||registered===null||option)return;
    try{
      const source=resolve(selected[0]);
      if(source.teacherId!==teacherId){
        if(directAction!=="cover")throw Error("교환할 수업 또는 같은 교원의 이동할 빈 교시를 선택하세요.");
        if(source.date!==destDate||source.period!==period)throw Error("보결은 같은 날짜의 같은 교시에 지정하세요.");
        const candidate=dailyCandidates(current,source,constraintCases).covers.find(c=>c.teacherId===teacherId);
        if(!candidate)throw Error("해당 교원에게 보결을 배정할 수 없습니다.");
        apply({kind:"cover",source:pointer(source),teacherId,replacesTeacherId:candidate.replacesTeacherId},source.date);
        return;
      }
      if(directAction!=="swap")throw Error("같은 날짜·교시의 다른 교원을 선택하세요.");
      if(!source.scope||!source.scopeId)throw Error("수업 대상을 확인하세요.");
      const base=dailyDraftBase(current,source.date),raw=base.document.weekly.find(l=>l.id===source.id);
      if(!raw)throw Error("원본 수업을 찾을 수 없습니다.");
      const common={scope:source.scope,scopeId:source.scopeId};
      apply({kind:"edit",id:crypto.randomUUID(),type:"move",reason:"수업 이동",cells:[
        {...common,date:source.date,period:source.period,beforeId:source.id,replacement:null},
        {...common,date:destDate,period,beforeId:null,inheritFrom:0,replacement:{subjectId:raw.subjectId,teacherId:raw.teacherId,room:raw.room??"",additionalTeachers:raw.additionalTeachers,leadPolicy:raw.leadPolicy}},
      ]},source.date);
    }catch(e){setNotice(errorText(e));}
  }
  function focus(id:string){
    clear();
    if(focusTeacher===id){setFocusTeacher(undefined);setTeacherOrder([]);return;}
    const doc=timetableAt(current,date).document;
    const classes=new Set(doc?.weekly.filter(l=>l.teacherId===id&&l.scope==="class").map(l=>l.scopeId));
    const scores=new Map<string,number>();
    for(const l of doc?.weekly??[])if(l.scope==="class"&&classes.has(l.scopeId))scores.set(l.teacherId,(scores.get(l.teacherId)??0)+1);
    setFocusTeacher(id);
    setTeacherOrder([id,...(doc?.teachers??[]).map(t=>t.id).filter(t=>t!==id).sort((a,b)=>(scores.get(b)??0)-(scores.get(a)??0))]);
  }
  function beginDirect(action:"swap"|"cover"){
    if(pendingLessons.length!==1||busy)return;
    setSelected([pointer(pendingLessons[0])]);setPendingSlots([]);setDirectAction(action);setNotice("");
  }
  function swapPair(){
    if(pendingLessons.length!==2||busy)return;
    const [a,b]=pendingLessons;
    if(a.scope!=="class"||b.scope!=="class"||a.scopeId!==b.scopeId){setNotice("같은 학급의 두 수업을 선택하세요.");return;}
    apply({kind:"swap",source:pointer(a),target:pointer(b)},a.date);
  }
  function recommend(){
    if((!selected.length&&!excluded.length&&!pendingSlots.length)||busy||registered===null)return;
    try{
      const nextExcluded=[...new Map([...excluded,...pendingSlots].map(s=>[excludedSlotKey(s),s])).values()];
      const sources=[...new Map([...excludedAssignments(current,nextExcluded).lessons,...selected.map(p=>resolve(p))].map(l=>[key(l),l])).values()];
      setExcluded(nextExcluded);setPendingSlots([]);setDirectAction(null);setSelected([]);
      if(!sources.length){setNotice("선택한 교시에는 배정된 수업이 없습니다.");return;}
      // The selected original slots must remain free for their original teachers.
      const unavailable:DailyCaseInput[]=sources.map(l=>({kind:"absence",from:l.date,to:l.date,teacherIds:[l.teacherId],periods:[l.period],reason:"기타"}));
      const result=planSelectedDailyAlternatives(current,sources,[...registered,...exclusionCases(nextExcluded),...unavailable]);
      setRecommendation(result.options.length?result:undefined);setAlternative(0);
      setNotice(result.options.length?"":"현재 탐색 범위에서 조정 방법을 찾지 못했습니다.");
    }catch(e){setNotice(errorText(e));}
  }
  function accept(){
    if(!preview||!option||registered===null)return;
    try{
      dailyPublicationReview(context,preview.payload,new Date(),registered);
      setWorking(old=>({id:old?.id??crypto.randomUUID(),version:old?.version??0,payload:preview.payload}));
      const remaining=excluded.length?[]:option.unresolved.map(r=>pointer(r.lesson));
      setSelected(remaining);setRecommendation(undefined);
      setNotice(option.unresolved.length?`${option.solved}/${option.total}개 조정 · ${option.unresolved.length}개 미해결`:"");
    }catch(e){setNotice(errorText(e));}
  }
  function undo(delta:-1|1){
    if(busy)return;
    setWorking(old=>old?{...old,payload:moveDraftCursor(old.payload,delta)}:old);clear();setNotice("");
  }
  function localHistory():LocalHistory[]{return JSON.parse(localStorage.getItem(fixtureKey+":history")??"[]") as LocalHistory[];}
  async function showHistory(){
    if(history){setHistory(null);return;}
    try{
      if(fixture)setHistory(localHistory());
      else{const r=await listDailyOperationBatches(scope);if(!r.ok)throw Error(r.error);setHistory(r.data);}
    }catch(e){setNotice(errorText(e));}
  }
  async function confirm(){
    if(!working?.payload.cursor||registered===null||lock.current||!editable)return;
    lock.current=true;setBusy(true);
    try{
      const review=dailyPublicationReview(context,working.payload,new Date(),registered);
      if(!projection||excludedAssignments(projection.context,excluded).occupied.size)throw Error("배정 제외 교시의 수업을 모두 해결하세요.");
      if(fixture){
        if(!onFixtureApply||!projection)throw Error("테스트 시간표를 확인하세요.");
        const next=projection.context,effective=timetableAt(next,working.payload.sourceDate).document;
        if(!effective||!next.operations?.publication)throw Error("시간표를 확인하세요.");
        const dates=new Set(review.after.map(day=>day.date));
        const confirmedContext:Context={...next,operations:{...next.operations,publication:{...next.operations.publication,document:{...effective,overrides:[...effective.overrides.filter(o=>!dates.has(o.date)),...review.after.flatMap(day=>day.overrides)]}}}};
        const entry:LocalHistory={id:working.id,dates:[...dates],confirmed_at:new Date().toISOString(),restored_at:null,before:review.before,after:review.after,publicationId:review.publicationId};
        const rows=[entry,...localHistory()];localStorage.setItem(fixtureKey+":history",JSON.stringify(rows));onFixtureApply(confirmedContext);if(history)setHistory(rows);
      }else{
        const saved=await saveDailyOperationDraft({...scope,...working});
        if(!saved.ok)throw Error(saved.error);
        setWorking(saved.data as SavedDailyDraft);
        const result=await commitDailyOperationBatch({...scope,id:saved.data.id,version:saved.data.version,year:context.year!.year});
        if(!result.ok)throw Error(result.error);
        if(history){const h=await listDailyOperationBatches(scope);if(h.ok)setHistory(h.data);}
        router.refresh();
      }
      if(!fixture){try{sessionStorage.removeItem(sessionKey);}catch{}}
      setDismissedBackup(true);
      setConfirmedReview(summary);setWorking(undefined);clear();setExcluded([]);toast.success("변경을 확정했습니다.");setNotice("");
    }catch(e){const msg=errorText(e);toast.error(msg);setNotice(msg);}
    finally{lock.current=false;setBusy(false);}
  }
  async function restore(id:string){
    if(lock.current||working?.payload.cursor||!editable)return;
    if(!(await confirmDialog({title:"선택한 변경 내역을 복원할까요?",description:"선택한 변경 내역의 모든 날짜가 이전 시간표로 되돌아갑니다.",confirmLabel:"복원",tone:"destructive"})))return;
    lock.current=true;setBusy(true);
    try{
      if(fixture){
        const row=localHistory().find(h=>h.id===id&&!h.restored_at);
        const doc=row&&timetableAt(context,row.dates[0]).document;
        if(!row||!doc||!onFixtureApply||!context.operations?.publication||row.dates.some(d=>d<=seoulClock(new Date()).date)||
          !dailyPublicationCanRestore(row.dates.map(date=>({date,overrides:doc.overrides.filter(o=>o.date===date)})),row.after))throw Error("현재 시간표를 확인하세요.");
        const rows=localHistory().map(h=>h.id===id?{...h,restored_at:new Date().toISOString()}:h);
        onFixtureApply({...context,operations:{...context.operations,publication:{...context.operations.publication,document:{...doc,overrides:[...doc.overrides.filter(o=>!row.dates.includes(o.date)),...row.before.flatMap(day=>day.overrides)]}}}});
        localStorage.setItem(fixtureKey+":history",JSON.stringify(rows));setHistory(rows);
      }else{const r=await restoreDailyOperationBatch({...scope,id});if(!r.ok)throw Error(r.error);const h=await listDailyOperationBatches(scope);if(h.ok)setHistory(h.data);router.refresh();}
      setConfirmedReview(undefined);toast.success("변경을 복원했습니다.");setNotice("");
    }catch(e){const msg=errorText(e);toast.error(msg);setNotice(msg);}
    finally{lock.current=false;setBusy(false);}
  }
  return <div ref={ref} className="daily-sheet-workspace" onKeyDown={event=>{
    if(event.key==="Escape"){clear();setNotice("");}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="z"&&!["INPUT","TEXTAREA","SELECT"].includes((event.target as HTMLElement).tagName)){
      event.preventDefault();undo(event.shiftKey?1:-1);
    }
  }}>
    <div className="daily-sheet-tools">
      <Button size="sm" variant="ghost" disabled={busy||!working?.payload.cursor} aria-label="되돌리기" title="되돌리기" onClick={()=>undo(-1)}><Undo2 size={17}/></Button>
      <Button size="sm" variant="ghost" disabled={busy||!working||working.payload.cursor===working.payload.steps.length} aria-label="다시 실행" title="다시 실행" onClick={()=>undo(1)}><Redo2 size={17}/></Button>
      <Button size="sm" variant="ghost" onClick={()=>void showHistory()}>변경 이력</Button>
      <Button size="sm" variant="ghost" aria-label="전체 화면" title="전체 화면" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void ref.current?.requestFullscreen?.();}}><Maximize2 size={17}/></Button>
      {direct?.editable&&<Button size="sm" variant="ghost" disabled={!!working?.payload.cursor||!!excluded.length||busy} onClick={()=>{clear();setDetail(v=>!v);}}>{detail?"작업표":"수업 추가·취소 등"}</Button>}
      <span data-push>{working?.payload.cursor??0}건 변경</span>
      {editable&&(!!working?.payload.cursor||!!excluded.length)&&<Button size="sm" variant="ghost" disabled={busy} onClick={async()=>{if(!(await confirmDialog({title:"미확정 조정 작업을 모두 비울까요?",description:"확정 전 임시 조정 내역과 배정 제외 선택이 초기화됩니다.",confirmLabel:"비우기",tone:"destructive"})))return;if(!fixture){try{sessionStorage.removeItem(sessionKey);}catch{}}setWorking(undefined);setExcluded([]);setDismissedBackup(true);clear();setNotice("");toast.info("미확정 조정 작업을 비웠습니다.");}}>초안 비우기</Button>}
      <Button size="sm" loading={busy} disabled={!working?.payload.cursor||!projection||!!recommendation||!exclusionState||!!exclusionState.occupied.size} onClick={()=>void confirm()}>변경 확정</Button>
    </div>
    {!fixture&&editable&&!dismissedBackup&&storedBackup&&!working?.payload.cursor&&!excluded.length&&(
      <div className="ep-coordinator-callout no-print" role="status">
        <span>
          이 브라우저에 미확정 조정 작업({storedBackup.working?.payload.cursor??0}건 변경{storedBackup.excluded.length?` · 배정 제외 ${storedBackup.excluded.length}칸`:""})이 임시 보관되어 있습니다.
        </span>
        <div style={{display:"flex",gap:"0.4rem",flexShrink:0}}>
          <Button size="sm" variant="outline" onClick={()=>{
            hasEditedSession.current=true;
            if(storedBackup.working)setWorking(storedBackup.working);
            if(storedBackup.excluded.length)setExcluded(storedBackup.excluded);
            setDismissedBackup(true);
            toast.success("임시 보관된 조정 작업을 복원했습니다.");
          }}>이전 작업 복원</Button>
          <Button size="sm" variant="ghost" onClick={()=>{
            try{sessionStorage.removeItem(sessionKey);}catch{}
            setDismissedBackup(true);
          }}>지우기</Button>
        </div>
      </div>
    )}
    {history&&<div className="daily-sheet-history" aria-label="변경 이력">{history.length?history.map(h=><div key={h.id}><span>{h.dates.join(", ")} · {h.restored_at?"복원됨":h.confirmed_at.slice(0,10)}</span>{!h.restored_at&&<Button size="sm" variant="outline" disabled={!editable||busy||!!working?.payload.cursor} onClick={()=>void restore(h.id)}>복원</Button>}</div>):<small>변경 이력이 없습니다.</small>}</div>}
    {detail&&direct?<LessonOperations context={context} document={direct.document} editable={direct.editable} initialDate={date} registeredAbsences={registered??[]} onBusyChange={direct.onBusyChange}/>:
    <DailyOperationsGrid context={preview?.context??current} initialDate={date} initialView="teacher" absences={registered??[]} onDayChange={next=>{setDate(next);clear();}} onWeeksChange={setWeeks}
      markedSwaps={directAction==="swap"?markedSwaps:undefined} markedCover={directAction==="cover"?markedCover:undefined}
      printLabel={working?.payload.cursor||preview?"일과 작업표 (변경 전 확정 필요)":"공식 운영 시간표"}
      sheet={{selected:new Set(selected.map(key)),groups:summary?.marks,activeGroup,onGroupSelect:setActiveGroup,excluded:new Set(excluded.map(excludedSlotKey)),pendingSlots:new Set(pendingSlots.map(excludedSlotKey)),excludeMode:!directAction,canExclude:editable&&!busy&&registered!==null&&!option,onExclude:selectExcluded,teacherOrder:suggestions?.order??teacherOrder,focusTeacher:suggestions?.source.teacherId??focusTeacher,onFocusTeacher:focus,onLessons:clickLessons,onEmpty:clickEmpty,
        toolbar:<div className="daily-sheet-context">
          {excluded.length>0&&<><span>{recommendation&&option?`배정 제외 ${excluded.length}칸 (${option.unresolved.length===0?"현재 안 적용 시 모두 해결":`미해결 ${option.unresolved.length}건 남음`})`:`배정 제외 ${excluded.length}칸 · 미해결 ${exclusionState?.lessons.length??"확인 필요"}수업`}</span><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setExcluded([]);clear();setNotice("");}}>제외 해제</Button></>}
          {pendingSlots.length>0&&<><span>{pendingSlots.length}개 교시 선택 · 수업 {pendingLessons.length}건</span><Button size="sm" variant="ghost" onClick={clear}>선택 해제</Button></>}
          {directAction&&<><span role="status">{directAction==="swap"?"교환할 수업 또는 이동할 빈 교시 선택":"보결할 교원의 빈 교시 선택"}</span><Button size="sm" variant="ghost" onClick={clear}>취소</Button></>}
          {showDirect&&suggestions&&directAction&&<span className="daily-sheet-suggestion-count" role="status">{suggestions.candidates.warning??`교환 ${suggestions.candidates.swaps.length} · 보결 ${suggestions.candidates.covers.length}`}</span>}
          {!recommendation&&pendingSlots.length===1&&pendingLessons.length===1&&<><Button size="sm" variant="outline" disabled={busy} onClick={()=>beginDirect("swap")}>수업 교환</Button><Button size="sm" variant="outline" disabled={busy} onClick={()=>beginDirect("cover")}>보결 배정</Button></>}
          {!recommendation&&pendingSlots.length===2&&pendingLessons.length===2&&<Button size="sm" variant="outline" disabled={busy} onClick={swapPair}>두 수업 교환</Button>}
          {!recommendation&&!directAction&&(pendingSlots.length>0||excluded.length>0)&&<Button size="sm" disabled={busy} onClick={recommend}>대체 수업 찾기</Button>}
          {!pendingSlots.length&&!excluded.length&&!directAction&&editable&&<span className="daily-sheet-suggestion-count">조정할 교시를 클릭하거나 드래그하세요.</span>}
          {recommendation&&option&&<><Button size="sm" variant="ghost" disabled={alternative===0} onClick={()=>setAlternative(n=>n-1)}>‹</Button>
            <span>{alternative+1}/{recommendation.options.length}안 · {option.solved}/{option.total}개 해결</span>
            <Button size="sm" variant="ghost" disabled={alternative+1>=recommendation.options.length} onClick={()=>setAlternative(n=>n+1)}>›</Button>
            <Button size="sm" variant="outline" disabled={!preview} onClick={accept}>적용</Button><Button size="sm" variant="ghost" onClick={()=>setRecommendation(undefined)}>취소</Button></>}
          {notice&&<span role="status">{notice}</span>}
        </div>}}/>}
    {!detail&&!!draftForReview?.cursor&&!summary&&<p role="status">조정 내역을 표시하지 못했습니다. 변경 전후 시간표를 확인하세요.</p>}
    {!detail&&displayedSummary&&<details className="daily-sheet-review-panel" open>
      <summary>조정 내역 · {displayedSummary.groups}건{summary?" (미확정)":" (최근 확정)"}</summary>
      <div className="daily-sheet-review-scroll"><table className="daily-sheet-review-table"><thead><tr>{["번호","구분","교원","과목·학급","변경 전","변경 후"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
        {displayedSummary.rows.map((r,i)=><tr key={i} data-active={activeGroup===r.group||undefined}><td><button type="button" className="daily-sheet-group-number" data-group-color={(r.group-1)%8+1} onClick={()=>setActiveGroup(r.group)} aria-label={`${r.group}번 조정 강조`}>{r.group}</button></td><td>{r.kind}</td><td>{r.teacher}</td><td>{r.lesson}</td><td>{r.before}</td><td>{r.after}</td></tr>)}
      </tbody></table></div>
      <div className="daily-sheet-review-actions"><select aria-label="안내 대상 교원" value={noticeTeacher} onChange={e=>setNoticeTeacher(e.target.value)}><option value="">전체 교원</option>{[...new Set(displayedSummary.rows.flatMap(r=>r.people))].sort().map(t=><option key={t} value={t}>{t}</option>)}</select>
        <Button size="sm" variant="outline" disabled={!!draftForReview?.cursor} onClick={async()=>{try{const rows=displayedSummary.rows.filter(r=>!noticeTeacher||r.people.includes(noticeTeacher));if(!rows.length)throw Error("해당 교원의 조정 내역이 없습니다.");await navigator.clipboard.writeText("[수업 변경 안내]\n"+rows.map(r=>`${r.group}. ${r.kind} · ${r.teacher} · ${r.lesson}\n${r.before} → ${r.after}`).join("\n"));toast.success("안내문을 복사했습니다.");}catch(e){toast.error(errorText(e));}}}>안내문 복사</Button>
        <Button size="sm" variant="outline" onClick={()=>{
          const rows=displayedSummary.rows.filter(r=>!noticeTeacher||r.people.includes(noticeTeacher));
          if(!rows.length){toast.warning("저장할 조정 내역이 없습니다.");return;}
          const esc=(v:string)=>`"${v.replace(/"/g,'""')}"`;
          const lines=[["번호","구분","교원","과목·학급","변경 전","변경 후"],...rows.map(r=>[String(r.group),r.kind,r.teacher,r.lesson,r.before,r.after])].map(cols=>cols.map(esc).join(",")).join("\n");
          const blob=new Blob(["\uFEFF"+lines],{type:"text/csv;charset=utf-8"});
          const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`수업조정내역_${date}.csv`;a.click();URL.revokeObjectURL(url);
          toast.success("결·보강 조정 내역을 CSV로 저장했습니다.");
        }}>대장 CSV 저장</Button>
        <Button size="sm" variant="outline" onClick={()=>window.print()}>인쇄</Button>
        {summary&&<small>변경 확정 후 안내문을 복사할 수 있습니다.</small>}</div>
    </details>}
  </div>;
}

type AdjustmentRow={group:number;kind:string;teacher:string;people:string[];lesson:string;before:string;after:string};
type AdjustmentSummary={rows:AdjustmentRow[];marks:Map<string,number>;groups:number};
function adjustmentSummary(context:Context,draft:DailyDraft,registered:DailyCaseInput[],displayedContext:Context):AdjustmentSummary{
  const rows:AdjustmentRow[]=[], marks=new Map<string,number>(), slots=new Map<string,{date:string;period:number;scope:DatedLesson["scope"];scopeId:DatedLesson["scopeId"];group:number}>();
  let previous=context;
  const when=(p:{date:string;period:number})=>p.date.slice(5).replace("-",".")+" "+p.period+"교시";
  const name=(c:Context,id:string,date:string)=>timetableAt(c,date).document?.teachers.find(t=>t.id===id)?.label??id;
  const lessons=(c:Context,date:string)=>{const b=dailyDraftBase(c,date);return createLessonResolver(b.official,b.document)(date).filter(l=>!l.blockedBy.length);};
  const find=(c:Context,p:Pointer)=>lessons(c,p.date).find(l=>l.id===p.id&&l.period===p.period);
  const position=(p:{date:string;period:number;scope:DatedLesson["scope"];scopeId:DatedLesson["scopeId"]})=>JSON.stringify([p.date,p.period,p.scope,p.scopeId]);
  let nextGroup=0;
  draft.steps.slice(0,draft.cursor).forEach((step,i)=>{
    const after=projectDailyDraft(context,{...draft,cursor:i+1},registered).context;
    const pointers=step.kind==="edit"?[]:step.kind==="cover"?[step.source]:step.kind==="swap"?[step.source,step.target]:[step.source,step.target,step.third];
    const sources=pointers.map(p=>find(previous,p));
    const places=step.kind==="edit"?step.cells.map(c=>({date:c.date,period:c.period,scope:c.scope,scopeId:c.scopeId})):sources.filter((l):l is DatedLesson=>!!l).map(l=>({date:l.date,period:l.period,scope:l.scope,scopeId:l.scopeId}));
    const existing=[...new Set(places.map(p=>slots.get(position(p))?.group).filter((g):g is number=>g!==undefined))];
    const group=existing.length?Math.min(...existing):++nextGroup;
    for(const old of existing)if(old!==group){for(const r of rows)if(r.group===old)r.group=group;for(const p of slots.values())if(p.group===old)p.group=group;}
    for(const p of places)slots.set(position(p),{...p,group});
    const add=(before:DatedLesson|undefined,following:DatedLesson|undefined,kind:string,from:string,to:string)=>{
      const a=before?name(previous,before.teacherId,before.date):"",b=following?name(after,following.teacherId,following.date):"";
      const people=[...new Set([a,b].filter(Boolean))];
      rows.push({group,kind,teacher:a&&b&&a!==b?a+" → "+b:a||b||"—",people,lesson:[(before??following)?.subject,(before??following)?.classes].filter(Boolean).join(" · ")||"—",before:from,after:to});
    };
    if(step.kind==="edit"){
      for(const p of places){const old=lessons(previous,p.date).find(l=>l.period===p.period&&l.scope===p.scope&&l.scopeId===p.scopeId),next=lessons(after,p.date).find(l=>l.period===p.period&&l.scope===p.scope&&l.scopeId===p.scopeId);if(old||next)add(old,next,"수업 변경",old?when(old):"미배정",next?when(next):"미배정");}
    }else{
      sources.forEach((source,j)=>{if(!source)return;const destination=pointers[(j+1)%pointers.length];const next=lessons(after,destination.date).find(l=>l.period===destination.period&&l.scope===source.scope&&l.scopeId===source.scopeId);add(source,next,step.kind==="cover"?"보결":step.kind==="cycle"?"연쇄 교환":"교환",when(source),when(destination));});
    }
    previous=after;
  });
  const groupNumbers=new Map([...new Set(rows.map(r=>r.group))].sort((a,b)=>a-b).map((g,i)=>[g,i+1]));
  for(const r of rows)r.group=groupNumbers.get(r.group)!;
  // Replaying a draft creates fresh override IDs. Resolve marks against the exact
  // projected context rendered by the grid, using stable date/scope/period positions.
  for(const p of slots.values()){const g=groupNumbers.get(p.group);if(g===undefined)continue;for(const l of lessons(displayedContext,p.date))if(l.period===p.period&&l.scope===p.scope&&l.scopeId===p.scopeId)marks.set(key(l),g);}
  return {rows,marks,groups:groupNumbers.size};
}
