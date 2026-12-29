"use client";
import { datedLessonFields } from "@/lib/timetable-bridge";
import { absentRequiredTeachers } from "@/lib/daily-operations-cases";
import { useMemo, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { saveLessonOperation } from "@/app/timetable-actions";
import { operationalTimetableAt, operationDayDiff, type EffectiveVersions } from "@/lib/timetable-operations";
import { ArrowLeftRight, CalendarX, ChevronRight, Plus, RotateCcw, Users, Replace } from "lucide-react";
import { PageToolbar } from "@/components/ui/page-toolbar";
import { ReaderPeriodNavigator, ReaderPeriodDialog, ReaderViewSegment } from "./reader-controls";
import "./reader-controls.css";
import { TeacherWorkspace } from "@/components/ui/teacher-workspace";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { useToast } from "@/components/ui/work-toast";
import { Drawer } from "@/components/ui/drawer";
import { createLessonResolver, seoulClock, timetableIssues, type DatedLesson } from "@/lib/school-operations";
import { swapCandidates } from "@/lib/timetable-swap-candidates";
import { proposeDatedSwap, assertNoLinkedSwap, linkedOverrideEntries } from "@/lib/timetable-touch-editing";
import type { Context } from "@/lib/models";
import type { DailyCaseInput } from "@/lib/daily-operations-cases";
import type { TimetableDocument } from "@/lib/timetable-bridge";

type Override = TimetableDocument["overrides"][number];
type Choice = "swap" | "cover" | "replace" | "cancel" | "makeup";
type Selection = { scope: "class" | "group"; scopeId: string; period: number; lesson?: DatedLesson };
const dateShift=(date:string,delta:number)=>{const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);};
const historical=(l:DatedLesson)=>l.blockedBy.includes("수업 취소·교환 또는 보결 변경");
const errorText=(e:unknown)=>e instanceof Error?e.message:"수업 변경을 확인해 주세요.";

export function LessonOperations({context:source,document:fallback,editable:canEdit,onBusyChange,initialDate,initialCell,registeredAbsences=[]}:{
  context:Context; document:TimetableDocument; editable:boolean; onBusyChange:(busy:boolean)=>void; initialDate?:string;
  initialCell?:{classId:string;period:number;lessonId?:string}; registeredAbsences?:DailyCaseInput[];
}){
  const router=useRouter();
  const min=fallback.year+"-03-01",max=dateShift((fallback.year+1)+"-03-01",-1);
  const today=seoulClock(new Date()).date;
  const clamp=(d:string)=>d>=min&&d<=max&&Number.isFinite(Date.parse(d+"T12:00:00Z"))?d:min;
  const [date,setDate]=useState(()=>clamp(initialDate&&/^\d{4}-\d{2}-\d{2}$/.test(initialDate)?initialDate:today));
  const [periodOpen,setPeriodOpen]=useState(false);
  const incoming=useMemo(()=>source.operations?.effectiveTimetables??[],[source.operations?.effectiveTimetables]);
  const signature=JSON.stringify(incoming.map(v=>[v.id,v.operation_stamp]));
  const [local,setLocal]=useState<{source:string;versions:EffectiveVersions}|null>(null);
  const versions=local?.source===signature?local.versions:incoming;
  const effective=useMemo(()=>operationalTimetableAt(source,versions,date),[source,versions,date]);
  const doc=useMemo(()=>effective?.document??{...fallback,weekly:[],overrides:[]},[effective?.document,fallback]);
  const c=effective?.context??source;
  const toast=useToast();
  const [pending,setPending]=useState(false);
  const inFlight=useRef(false);
  const editable=canEdit&&!!effective?.ready&&!pending;
  const [kind,setKind]=useState<"class"|"teacher">("class");
  const [target,setTarget]=useState(initialCell?.classId??"");
  const [initialPick]=useState(()=>{
    if(!initialCell||!canEdit||!effective?.ready)return null;
    const lesson=initialCell.lessonId?createLessonResolver(c,doc)(date).find(l=>l.id===initialCell.lessonId&&l.period===initialCell.period&&!historical(l)&&l.classIds.includes(initialCell.classId)):undefined;
    if(initialCell.lessonId&&!lesson)return null;
    const raw=lesson?(doc.overrides.find(o=>o.date===date&&o.id===lesson.id)??doc.weekly.find(w=>w.id===lesson.id)):undefined;
    if(lesson&&!raw)return null;
    if(!lesson&&(!doc.classes.some(cls=>cls.id===initialCell.classId)||createLessonResolver(c,doc)(date).some(l=>!historical(l)&&l.period===initialCell.period&&l.classIds.includes(initialCell.classId))))return null;
    return { selection:{scope:raw?.scope??"class",scopeId:raw?.scopeId??initialCell.classId,period:initialCell.period,lesson} satisfies Selection, room:String(raw?.room??"") };
  });
  const [selected,setSelected]=useState<Selection|null>(initialPick?.selection??null);
  const [mode,setMode]=useState<Choice>(initialPick?(initialPick.selection.lesson?"cover":"makeup"):"replace");
  const [subject,setSubject]=useState(initialPick?.selection.lesson?.subjectId??doc.subjects[0]?.id??"");
  const [teacher,setTeacher]=useState(initialPick?.selection.lesson?.teacherId??"");
  const [room,setRoom]=useState(initialPick?.room??"");
  const [note,setNote]=useState("");
  const [swapDate,setSwapDate]=useState(date);
  const [swapPeriod,setSwapPeriod]=useState(0);
  const [swapMode,setSwapMode]=useState<"auto"|"manual">("auto");
  const [absenceEnd,setAbsenceEnd]=useState(date);
  const [absenceKind,setAbsenceKind]=useState<"day"|"period">(()=>registeredAbsences.some(item=>item.kind==="absence"&&item.teacherIds.includes(initialPick?.selection.lesson?.teacherId??"")&&item.from<=date&&date<=item.to&&item.periods.includes(initialPick?.selection.period??0))?"period":"day");
  const [searchDays,setSearchDays]=useState(7);
  const [error,setError]=useState("");
  const absent=(teacherId:string,day:string,period:number)=>registeredAbsences.some(item=>item.kind==="absence"&&item.teacherIds.includes(teacherId)&&item.from<=day&&day<=item.to&&(!item.periods.length||item.periods.includes(period)));
  const resolve=useMemo(()=>createLessonResolver(c,doc),[c,doc]);
  const all=useMemo(()=>effective?.ready?resolve(date):[],[resolve,date,effective?.ready]);
  const names=kind==="class"?doc.classes:doc.teachers.map(t=>({...t,subject:c.subjects.find(s=>s.id===c.operations?.directory.find(d=>d.id===t.id)?.primary_subject_id)?.name??""}));
  const active=names.some(t=>t.id===target)?target:names[0]?.id??"";
  const scoped=all.filter(l=>kind==="class"?l.classIds.includes(active):l.teacherId===active);
  const lessons=scoped.filter(l=>!historical(l));
  const rawFor=(lesson:DatedLesson)=>doc.overrides.find(o=>o.date===date&&o.id===lesson.id)??doc.weekly.find(w=>w.id===lesson.id);
  const scopeName=(o:Pick<Override,"scope"|"scopeId">)=> (o.scope==="group"?doc.groups:doc.classes).find(x=>x.id===o.scopeId)?.label??"미등록 대상";
  const teacherName=(id:string)=>doc.teachers.find(t=>t.id===id)?.label??"미지정";
  const selectedDayChanges=doc.overrides.filter(o=>o.date===date);
  const visibleChanges=selectedDayChanges.filter(o=>kind==="class"?(o.scope==="class"?o.scopeId===active:!!doc.groups.find(g=>g.id===o.scopeId)?.classIds.includes(active)):String(o.teacherId??"")===active||scoped.some(l=>l.period===o.period&&rawFor(l)?.scopeId===o.scopeId&&rawFor(l)?.scope===o.scope));
  const day=new Date(date+"T12:00:00Z").getUTCDay();
  const weekday=doc.dayRules.find(r=>r.date===date)?.weekdayOverride||day;
  const special=c.operations?.resources?.applications.filter(a=>a.starts_on<=date&&a.ends_on>=date)??[];
  const specialRows=special.length===1?c.operations?.resources?.bells.find(b=>b.id===special[0].schedule_id)?.rows:undefined;
  const storedBell=doc.timetableConfig?.bell;
  const bellRows=Array.isArray(specialRows)?specialRows:Array.isArray(storedBell)?storedBell:[];
  const times=new Map<number,{start:string;end:string}>();
  for(const b of bellRows){if(b&&b.type==="lesson"&&typeof b.period==="number"&&typeof b.start==="string"&&typeof b.end==="string")times.set(b.period,{start:b.start,end:b.end});}
  const last=Math.min(12,Math.max(1,doc.timetableConfig?.periods[String(weekday)]??7,...scoped.map(l=>l.period),...visibleChanges.map(o=>o.period)));
  const first=doc.timetableConfig?.starts?.[String(weekday)]??1;
  const setDay=(d:string)=>{if(d>=min&&d<=max&&Number.isFinite(Date.parse(d+"T12:00:00Z"))){setDate(d);setError("");}};
  function openLesson(period:number,lesson?:DatedLesson){
    if(!editable)return;
    const raw=lesson?rawFor(lesson):undefined;
    if(lesson&&!raw){setError("원본 수업 연결을 확인할 수 없습니다.");return;}
    if(!lesson&&kind!=="class")return;
    setSelected({scope:raw?.scope??"class",scopeId:raw?.scopeId??active,period,lesson});
    setMode(lesson?"cover":"makeup");setSubject(lesson?.subjectId??doc.subjects[0]?.id??"");setTeacher(lesson?.teacherId??"");setRoom(String(raw?.room??""));setNote("");setSwapDate(date);setSwapPeriod(0);setSwapMode("auto");setAbsenceEnd(date);setAbsenceKind(registeredAbsences.some(item=>item.kind==="absence"&&item.teacherIds.includes(lesson?.teacherId??"")&&item.from<=date&&date<=item.to&&item.periods.includes(period))?"period":"day");setSearchDays(7);setError("");
  }
  function validate(next:TimetableDocument){
    const before=new Set(timetableIssues(doc));
    const added=timetableIssues(next).filter(m=>!before.has(m));
    if(added.length)throw Error(added.join(" · "));
  }
  const swapEffective=operationalTimetableAt(source,versions,swapDate);
  const sameVersion=!!effective?.ready&&!!swapEffective?.ready&&effective.version.id===swapEffective.version.id&&effective.calendarId===swapEffective.calendarId;
  async function persist(next:TimetableDocument){
    if(inFlight.current||!effective?.version.operation_stamp||!source.year)return false;
    const days=operationDayDiff(doc,next);
    if(!days.length)return true;
    inFlight.current=true;setPending(true);onBusyChange(true);
    try{
      const result=await saveLessonOperation({workspaceId:source.workspace.id,yearId:source.year.id,year:doc.year,publication:effective.version.id,operationStamp:effective.version.operation_stamp,days});
      if(!result.ok)throw Error(result.error);
      setLocal({source:signature,versions:result.data});toast.success("수업 변경을 저장했습니다.");router.refresh();return true;
    }finally{inFlight.current=false;setPending(false);onBusyChange(false);}
  }
  async function commit(){
    if(!selected||!editable)return;
    try{
      assertNoLinkedSwap(doc,selected.scope,selected.scopeId,date,selected.period);
      let next:TimetableDocument;
      if(mode==="swap"){
        if(selected.scope!=="class"||!swapPeriod||!sameVersion)throw Error("같은 기본 시간표와 학사일정이 적용되는 두 수업을 선택하세요.");
        if(swapMode==="auto"&&!recommendations.some(x=>x.date===swapDate&&x.period===swapPeriod))throw Error("교환 후보를 다시 선택하세요.");
        const other=resolve(swapDate).find(l=>!l.blockedBy.length&&l.period===swapPeriod&&l.classIds.includes(selected.scopeId));
        if(!selected.lesson||!other||absentRequiredTeachers(registeredAbsences,other,date,selected.period).length||absentRequiredTeachers(registeredAbsences,selected.lesson,swapDate,swapPeriod).length)throw Error("교환 후 등록된 부재와 겹칩니다.");
        next=proposeDatedSwap(c,doc,selected.scopeId,date,selected.period,swapDate,swapPeriod);
      }else{
        const replacing=mode!=="cancel";
        if(replacing&&(!doc.subjects.some(s=>s.id===subject)||!doc.teachers.some(t=>t.id===teacher)))throw Error("과목과 담당 교사를 선택하세요.");
        if(mode==="cover"&&teacher===selected.lesson?.teacherId)throw Error("다른 보결 담당 교사를 선택하세요.");
        if(replacing&&absent(teacher,date,selected.period))throw Error("등록된 부재 교원에게 수업을 배정할 수 없습니다.");
        const change:Override={id:crypto.randomUUID(),date,scope:selected.scope,scopeId:selected.scopeId,period:selected.period,action:replacing?"replace":"cancel",...(replacing?{...datedLessonFields(selected.lesson?rawFor(selected.lesson):undefined),subjectId:mode==="cover"?selected.lesson?.subjectId:subject,teacherId:teacher,room:mode==="cover"?String(rawFor(selected.lesson!)?.room??""):room}:{}),note:[{swap:"수업 교환",cover:"보결",replace:"대체 수업",cancel:"결강",makeup:"보강"}[mode],note.trim()].filter(Boolean).join(" · ")};
        next={...doc,overrides:[...doc.overrides.filter(o=>!(o.date===date&&o.scope===change.scope&&o.scopeId===change.scopeId&&o.period===change.period)),change]};
        validate(next);
        if(replacing){
          const resolved=createLessonResolver(c,next)(date).find(l=>l.id===change.id);
          if(resolved&&absentRequiredTeachers(registeredAbsences,resolved,date,selected.period).length)throw Error("변경 후 참여 교원의 부재와 겹칩니다.");
          if(!resolved||resolved.blockedBy.length)throw Error(resolved?.blockedBy.join(" · ")||"수업일·시정표·학사일정을 확인하세요.");
        }
      }
      if(selected.scope==="group"&&!(await confirmDialog({title:"활동반 전체 학급의 수업을 변경할까요?",description:"활동반에 속한 모든 학급에 변경이 적용됩니다.",confirmLabel:"변경"})))return;
      if(await persist(next)){setSelected(null);setError("");}
    }catch(e){setError(errorText(e));}
  }
  async function restore(o:Override){
    if(!editable)return;
    const linked=linkedOverrideEntries(doc,o);
    if(!(await confirmDialog({title:linked.length>1?"연결된 모든 수업 교환을 해제할까요?":"이 날짜의 수업 변경을 해제할까요?",description:linked.length>1?"연결된 모든 날짜의 교환이 함께 해제되고 기본 시간표가 적용됩니다.":"기본 시간표로 되돌립니다.",confirmLabel:"해제",tone:"destructive"})))return;
    try{
      const next={...doc,overrides:doc.overrides.filter(x=>!linked.includes(x))};
      validate(next);
      const dates=[...new Set(linked.map(x=>x.date))],nextResolve=createLessonResolver(c,next);
      const oldIssues=new Set(dates.flatMap(d=>resolve(d).flatMap(l=>l.blockedBy.filter(b=>b.includes("충돌")).map(b=>d+":"+l.id+":"+b))));
      const newIssues=dates.flatMap(d=>nextResolve(d).flatMap(l=>l.blockedBy.filter(b=>b.includes("충돌")).map(b=>d+":"+l.id+":"+b))).filter(x=>!oldIssues.has(x));
      if(newIssues.length)throw Error("변경 해제 후 같은 교시의 수업 충돌이 발생합니다.");
      for(const day of dates){
        const previous=new Set(resolve(day).filter(l=>!l.blockedBy.length).map(l=>JSON.stringify([l.id,l.teacherId,l.period])));
        if(nextResolve(day).some(l=>!l.blockedBy.length&&!previous.has(JSON.stringify([l.id,l.teacherId,l.period]))&&absentRequiredTeachers(registeredAbsences,l,day,l.period).length))throw Error("변경을 해제하면 등록된 부재 교원의 수업이 복원됩니다.");
      }
      if(await persist(next))setError("");
    }catch(e){setError(errorText(e));}
  }
  const recommendations=(()=>{
    if(mode!=="swap"||swapMode!=="auto"||!selected?.lesson||selected.scope!=="class"||!effective?.ready||absenceEnd<date||absenceEnd>max)return [];
    const dates=Array.from({length:searchDays+1},(_,i)=>dateShift(date,i)).filter(d=>d<=max&&d>=today).filter(d=>{const e=operationalTimetableAt(source,versions,d);return e?.ready&&e.version.id===effective.version.id&&e.calendarId===effective.calendarId;});
    const absence=[{teacherId:selected.lesson.teacherId,from:date,to:absenceKind==="day"?absenceEnd:date,periods:absenceKind==="day"?Array.from({length:12},(_,i)=>i+1):[selected.period]}];
    const registered=registeredAbsences.flatMap(item=>item.kind==="absence"?item.teacherIds.map(teacherId=>({teacherId,from:item.from,to:item.to,periods:item.periods.length?item.periods:Array.from({length:12},(_,i)=>i+1)})):[]);
    return swapCandidates(c,doc,selected.lesson,selected.scopeId,dates,[...absence,...registered],12);
  })();
  const swapOptions=mode==="swap"&&swapMode==="manual"&&selected?.scope==="class"&&sameVersion&&swapDate>=min&&swapDate<=max?resolve(swapDate).filter(l=>!l.blockedBy.length&&l.classIds.includes(selected.scopeId)&&l.classIds.length===1&&!(swapDate===date&&l.period===selected.period)&&!absent(l.teacherId,date,selected.period)&&!absent(selected.lesson?.teacherId??"",swapDate,l.period)).filter(l=>{try{proposeDatedSwap(c,doc,selected.scopeId,date,selected.period,swapDate,l.period);return true;}catch{return false;}}):[];
  return <section className="tt-daily-workbench">
    <PageToolbar className="tt-daily-toolbar reader-surface" slots={{
      period:<ReaderPeriodNavigator grouped title={date.slice(0,4)+"년 "+Number(date.slice(5,7))+"월 "+Number(date.slice(8))+"일"} subtitle={["일","월","화","수","목","금","토"][day]+"요일"} previousLabel="이전 날짜" nextLabel="다음 날짜" previous={date>min?()=>setDay(dateShift(date,-1)):undefined} next={date<max?()=>setDay(dateShift(date,1)):undefined} today={()=>setDay(today)} todayDisabled={today<min||today>max} onTitleClick={()=>setPeriodOpen(true)}/>,
      menu:<ReaderViewSegment variant="page" className="tt-compose-tabs" options={[{value:"class",label:"학급별"},{value:"teacher",label:"교사별"}] as const} value={kind} label="수업 운영 조회 방식" onChange={k=>{setKind(k);setTarget("");setError("");}}/>,
    }}/>
    <ReaderPeriodDialog open={periodOpen} onOpenChange={setPeriodOpen} period="day" date={date} start={min} end={max} onSelect={d=>{setDay(d);setPeriodOpen(false);}}/>
    {error&&!selected&&<p role="alert" className="tt-server-error">{error}</p>}
    {!effective?.ready&&<p className="tt-caption" role="status">{!effective ? "해당 날짜에 적용되는 기본 시간표가 없습니다. 시간표 편성에서 먼저 확정해 주세요." : source.schoolPublications && !effective.calendarId ? "공개 학사일정이 없어 실제 수업 운영을 확인할 수 없습니다. 기본 시간표 조회는 가능하지만, 교환·보결 등 날짜별 변경은 학사일정을 공개한 뒤 이용해 주세요." : "해당 날짜의 수업 운영 자료가 준비되지 않았습니다. 최신 자료를 확인해 주세요."}</p>}
    {effective?.ready&&<>
    <TeacherWorkspace compactMobile noun={kind==="class"?"학급":"교원"} searchPlaceholder={kind==="class"?"학급 검색":"이름·교과 검색"} teachers={names.map(t=>({...t,summary:all.filter(l=>!l.blockedBy.length&&(kind==="class"?l.classIds.includes(t.id):l.teacherId===t.id)).length+"교시"}))} value={active} onChange={setTarget} detail={lessons.filter(l=>!l.blockedBy.length).length+"교시 운영 예정"}>
      {!lessons.length&&<p className="tt-caption">표시할 예정 수업이 없습니다. 학사일정 또는 변경 기록을 확인하세요.</p>}
      <div className="tt-daily-periods">{Array.from({length:last},(_,i)=>i+1).map(period=>{
        const rows=lessons.filter(l=>l.period===period),past=scoped.filter(l=>l.period===period&&historical(l)),time=times.get(period),closed=period<first||!time||weekday<1||weekday>5;
        const cancelled=visibleChanges.some(o=>o.period===period&&o.action==="cancel");
        return <div className="tt-daily-period" key={period}><div className="tt-daily-period-label"><strong>{period}교시</strong><small>{time?time.start+"~"+time.end:"시각 미등록"}</small></div><div className="tt-daily-cells">
          {rows.length?rows.map(l=><button key={l.id} type="button" className="tt-daily-cell" data-operation-state={l.blockedBy.length?"warning":l.changed?"changed":undefined} disabled={!editable} onClick={()=>openLesson(period,l)}><span><b>{l.subject}</b><small>{kind==="class"?teacherName(l.teacherId):l.classes}{l.room?" · "+l.room:""}</small>{l.blockedBy.length>0&&<small className="tt-daily-warning">{l.blockedBy.join(" · ")}</small>}</span><span className="tt-daily-cell-status">{l.changed?"변경":l.blockedBy.length?"확인 필요":""}<ChevronRight size={16}/></span></button>):<button type="button" className="tt-daily-cell empty" data-operation-state={cancelled?"cancelled":undefined} disabled={!editable||kind!=="class"||closed} onClick={()=>openLesson(period)}>{cancelled?"결강":past.length?"변경된 수업 없음":closed?"미운영":"빈 교시"}{editable&&kind==="class"&&!closed&&<Plus size={15}/>}</button>}
        </div></div>;
      })}</div>
      <section className="tt-daily-history"><h4>선택 대상의 날짜별 변경 기록 ({visibleChanges.length}건)</h4>{visibleChanges.length?visibleChanges.map((o,i)=><div key={String(o.id??i)}><span><b>{scopeName(o)} · {o.period}교시</b><small>{o.action==="cancel"?"결강":doc.subjects.find(s=>s.id===o.subjectId)?.label??"대체 수업"} · {String(o.note??"사유 미기록")}</small></span><Button variant="outline" size="sm" disabled={!editable} onClick={()=>restore(o)}><RotateCcw size={14}/> 변경 해제</Button></div>):<p className="tt-caption">변경 사항이 없습니다.</p>}</section>
    </TeacherWorkspace></>}
    <Drawer open={!!selected} onOpenChange={v=>{if(!v&&!pending){setSelected(null);setError("");}}} size="md" title={selected?scopeName(selected)+" · "+selected.period+"교시 변경":"수업 변경"} description={date+" · 기본 시간표는 유지됩니다."}>
      {selected&&<div className="tt-daily-modal">
        {selected.lesson&&<p>{selected.lesson.subject} · {teacherName(selected.lesson.teacherId)}{selected.scope==="group"?" · 활동반 전체에 적용":""}</p>}
        <div className="tt-daily-modes">{(selected.lesson?[["swap","교환",ArrowLeftRight],["cover","보결",Users],["replace","대체",Replace],["cancel","결강",CalendarX]]:[["makeup","보강",Plus]]).map(([id,label,Icon])=>{const Glyph=Icon as typeof Plus;return <button type="button" key={String(id)} aria-pressed={mode===id} disabled={id==="swap"&&(selected.scope==="group"||!!selected.lesson?.blockedBy.length)} onClick={()=>{setMode(id as Choice);setError("");if(id==="cover"){setSubject(selected.lesson!.subjectId);setTeacher(selected.lesson!.teacherId);}}}><Glyph size={18}/>{String(label)}</button>;})}</div>
        {mode==="swap"?<>
          <ReaderViewSegment variant="page" label="교환 방식"
            options={[{value:"auto",label:"자동 추천"},{value:"manual",label:"직접 선택"}] as const}
            value={swapMode} onChange={m=>{setSwapMode(m);setSwapPeriod(0);setError("");}}/>
          {swapMode==="auto"?<><label>수업 불가 시간<select value={absenceKind} onChange={e=>{setAbsenceKind(e.target.value as "day"|"period");setSwapPeriod(0);}}><option value="day">종일</option><option value="period">해당 교시만</option></select></label>{absenceKind==="day"&&<label>부재 종료일<input type="date" min={date} max={max} value={absenceEnd} onChange={e=>{setAbsenceEnd(e.target.value);setSwapPeriod(0);}}/></label>}<label>교환 탐색 범위<select value={searchDays} onChange={e=>{setSearchDays(Number(e.target.value));setSwapPeriod(0);}}><option value={0}>당일</option><option value={7}>이후 7일</option><option value={14}>이후 14일</option></select></label><div className="tt-swap-candidates"><strong>교환 가능 수업 · {recommendations.length}건{recommendations.length===12?" 이상":""}</strong>{recommendations.length?recommendations.map(x=><button type="button" key={x.date+":"+x.period} aria-pressed={swapDate===x.date&&swapPeriod===x.period} onClick={()=>{setSwapDate(x.date);setSwapPeriod(x.period);setError("");}}><span>{x.date} · {x.period}교시<b>{x.lesson.subject} · {teacherName(x.lesson.teacherId)}</b></span><span>선택</span></button>):<p className="tt-caption">조건에 맞는 수업이 없습니다. 탐색 범위를 늘리거나 보결을 검토하세요.</p>}</div>{swapPeriod>0&&recommendations.some(x=>x.date===swapDate&&x.period===swapPeriod)&&<div className="tt-swap-preview"><strong>교환 결과</strong><span>{date} · {selected.period}교시: {selected.lesson?.subject} → {recommendations.find(x=>x.date===swapDate&&x.period===swapPeriod)?.lesson.subject}</span><span>{swapDate} · {swapPeriod}교시: {recommendations.find(x=>x.date===swapDate&&x.period===swapPeriod)?.lesson.subject} → {selected.lesson?.subject}</span></div>}<p className="tt-caption">교환 후보는 확정 시간표와 입력한 부재 조건으로 검사합니다. 별도로 입력하지 않은 출장·연가 등은 직접 확인하세요.</p></>:<><label>교환할 날짜<input type="date" min={min} max={max} value={swapDate} onChange={e=>{setSwapDate(e.target.value);setSwapPeriod(0);setError("");}}/></label><label>교환할 수업<select value={swapPeriod} onChange={e=>setSwapPeriod(Number(e.target.value))}><option value={0}>수업 선택</option>{swapOptions.map(l=><option key={l.id} value={l.period}>{l.period}교시 · {l.subject} · {teacherName(l.teacherId)}</option>)}</select></label></>}</>:mode==="cancel"?<p>선택한 날짜의 수업만 운영에서 제외합니다.</p>:<>
          {mode!=="cover"&&<label>교과·활동<select value={subject} onChange={e=>setSubject(e.target.value)}>{doc.subjects.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
          <label>{mode==="cover"?"보결 담당 교사":"담당 교사"}<select value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">선택</option>{doc.teachers.map(t=><option key={t.id} value={t.id} disabled={absent(t.id,date,selected.period)}>{t.label}{absent(t.id,date,selected.period)?" · 부재":""}</option>)}</select></label>
          {mode!=="cover"&&<label>특별실<select value={room} onChange={e=>setRoom(e.target.value)}><option value="">일반 교실</option>{doc.rooms.map(r=><option key={r} value={r}>{doc.roomLabels?.[r]??r}</option>)}</select></label>}
        </>}
        {mode!=="swap"&&<label>변경 사유<input value={note} maxLength={200} onChange={e=>setNote(e.target.value)} placeholder="선택 입력"/></label>}
        {error&&<p className="tt-server-error" role="alert">{error}</p>}
        <div className="tt-actions"><Button onClick={commit} loading={pending} disabled={!editable||mode==="swap"&&(!swapPeriod||!sameVersion||(swapMode==="auto"&&!recommendations.some(x=>x.date===swapDate&&x.period===swapPeriod)))}>변경 저장</Button></div>
        <p className="tt-caption">저장하면 해당 날짜의 공통 시간표에 반영됩니다. 기본 시간표는 변경되지 않습니다.</p>
      </div>}
    </Drawer>
  </section>;
}
