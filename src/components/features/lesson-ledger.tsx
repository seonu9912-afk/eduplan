"use client";
import { Disclosure } from "@/components/ui/disclosure";
import { useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InlineNotice, Modal, useMutation } from "@/components/common";
import { loadLessonLedger, saveLessonRecords } from "@/app/planning-completion-actions";
import { canPlan, type LessonInput, type LessonRecord } from "@/lib/planning-completion";
import { myTeacherIds, seoulClock, clockMinutes } from "@/lib/school-operations";
import type { Context } from "@/lib/models";
type Data = Extract<Awaited<ReturnType<typeof loadLessonLedger>>, { ok: true }>["data"];
type Lesson = Data["lessons"][number];
type Group = { id: string; label: string; planned: number; held: number; cancelled: number; unconfirmed: number; future: number; minutes: number; recognized: number; undecided: number };
const recordKey=(x:{date:string;class_id:string;period:number})=>x.date+":"+x.class_id+":"+x.period;
const sameRecord=(l:Lesson,r:LessonRecord)=>l.id===r.lesson_id&&l.subjectId===r.subject_id&&l.teacherId===r.teacher_id&&l.publication_id===r.publication_id;
const pageSize=30;
const formatHours=(n:number)=>Number(n.toFixed(2)).toLocaleString("ko-KR");

export function LessonLedger({context:c,today,personal=false,standalone=false,summaryOnly=false}:{
  context:Context;today:string;personal?:boolean;standalone?:boolean;summaryOnly?:boolean;
}){
  const year=c.year?.year??Number(today.slice(0,4));
  const min=year+"-03-01",max=new Date(Date.UTC(year+1,2,0)).toISOString().slice(0,10);
  const defaultDay=today>=min&&today<=max?today:min;
  const [from,setFrom]=useState(summaryOnly||!standalone?min:defaultDay);
  const [to,setTo]=useState(defaultDay);
  const [data,setData]=useState<Data|null>(null);
  const [classId,setClassId]=useState("");
  const [subjectId,setSubjectId]=useState("");
  const [teacherId,setTeacherId]=useState("");
  const [status,setStatus]=useState("all");
  const [groupBy,setGroupBy]=useState<"class"|"subject"|"teacher">("class");
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState<string[]>([]);
  const [editing,setEditing]=useState<Lesson|null>(null);
  const query=useMutation(),mutation=useMutation();
  if(!c.year)return null;
  const scope={workspaceId:c.workspace.id,year};
  const ids=myTeacherIds(c),canManage=!personal&&canPlan(c,"timetable");
  const clock=seoulClock(new Date());
  const ended=(l:Lesson)=>l.date<clock.date||(l.date===clock.date&&(clockMinutes(l.end)??1440)<=clock.minutes);
  const canWrite=(l:Lesson)=>(canManage||ids.has(l.teacherId))&&ended(l);
  const validRange=!!from&&!!to&&from>=min&&to<=max&&from<=to;
  const busy=query.pending||mutation.pending;
  const clear=()=>{setData(null);setSelected([]);setPage(0);};
  const filterChanged=()=>{setSelected([]);setPage(0);};
  const className=(id:string)=>{const x=c.classes.find(x=>x.id===id);return x?x.grade+"학년 "+x.class_number+"반":"이전 학급";};
  const subjectName=(id:string)=>c.subjects.find(x=>x.id===id)?.name??"이전 과목";
  const teacherName=(id:string)=>c.operations?.directory.find(x=>x.id===id)?.display_name??c.members.find(x=>x.user_id===id)?.display_name??"교원 미지정";
  const refresh=()=>{
    if(!validRange)return;
    clear();
    query.execute(()=>loadLessonLedger({...scope,from,to}),v=>setData(v),"수업 및 실시 기록을 조회했습니다.");
  };
  const allLessons=data?.lessons??[],allRecords=data?.records??[];
  const recordMap=new Map(allRecords.map(r=>[recordKey(r),r]));
  const lessonMap=new Map(allLessons.map(l=>[recordKey(l),l]));
  const recordFor=(l:Lesson)=>recordMap.get(recordKey(l));
  const currentRecord=(l:Lesson)=>{const r=recordFor(l);return r&&sameRecord(l,r)?r:undefined;};
  const filtered=allLessons.filter(l=>(!personal||ids.has(l.teacherId))&&(!classId||l.class_id===classId)&&(!subjectId||l.subjectId===subjectId)&&(!teacherId||l.teacherId===teacherId));
  const historical=allRecords.filter(r=>(!personal||ids.has(r.teacher_id))&&(!classId||r.class_id===classId)&&(!subjectId||r.subject_id===subjectId)&&(!teacherId||r.teacher_id===teacherId)&&(!lessonMap.has(recordKey(r))||!sameRecord(lessonMap.get(recordKey(r))!,r)));
  const rowStatus=(l:Lesson)=>{const r=currentRecord(l);return r?r.outcome:recordFor(l)?"changed":ended(l)?"unconfirmed":"future";};
  const rows=filtered.filter(l=>status==="all"||rowStatus(l)===status);
  const countPages=Math.max(1,Math.ceil(rows.length/pageSize)),pageIndex=Math.min(page,countPages-1);
  const shown=rows.slice(pageIndex*pageSize,(pageIndex+1)*pageSize);
  const eligible=(l:Lesson)=>canWrite(l)&&!recordFor(l);
  const available=rows.filter(eligible);
  const selectedRows=available.filter(l=>selected.includes(recordKey(l)));
  const summarize=(lessons:Lesson[]):Omit<Group,"id"|"label">=>{
    const values=lessons.map(currentRecord).filter((r):r is LessonRecord=>!!r);
    return {planned:lessons.length,held:values.filter(r=>r.outcome==="held").length,cancelled:values.filter(r=>r.outcome==="cancelled").length,unconfirmed:lessons.filter(l=>ended(l)&&!currentRecord(l)).length,future:lessons.filter(l=>!ended(l)&&!currentRecord(l)).length,minutes:values.reduce((n,r)=>n+r.actual_minutes,0),recognized:values.reduce((n,r)=>n+(r.recognized_hours??0),0),undecided:values.filter(r=>r.recognized_hours===null).length};
  };
  const total=summarize(filtered);
  const incomplete=!!data&&(!data.hasPublication||data.warnings.length>0);
  const grouped=new Map<string,Lesson[]>();
  for(const l of filtered){const id=groupBy==="class"?l.class_id:groupBy==="subject"?l.subjectId:l.teacherId;const group=grouped.get(id);if(group)group.push(l);else grouped.set(id,[l]);}
  const groups:Group[]=[...grouped].map(([id,lessons])=>({id,label:groupBy==="class"?className(id):groupBy==="subject"?subjectName(id):teacherName(id),...summarize(lessons)})).sort((a,b)=>a.label.localeCompare(b.label,"ko",{numeric:true}));
  const input=(l:Lesson):LessonInput=>({date:l.date,class_id:l.class_id,period:l.period,publication_id:l.publication_id,lesson_id:l.id,subject_id:l.subjectId,teacher_id:l.teacherId,outcome:"held",actual_minutes:l.actual_minutes,recognized_hours:null,reason:"",version:recordFor(l)?.version??0});
  const save=(entries:LessonInput[])=>{
    if(!data||!entries.length||entries.length>100)return;
    mutation.execute(()=>saveLessonRecords({...scope,stamp:data.stamp,entries}),()=>{setEditing(null);refresh();});
  };
  const setRange=(start:string,end:string)=>{setFrom(start);setTo(end);clear();};
  const content=<div className="tt-ledger-workbench">
    <div className="tt-ledger-toolbar">
      <div className="tt-ledger-range">
        <Button size="sm" variant="outline" disabled={busy} onClick={()=>setRange(defaultDay,defaultDay)}>오늘</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={()=>{const d=new Date(defaultDay+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-6);setRange(d.toISOString().slice(0,10)<min?min:d.toISOString().slice(0,10),defaultDay);}}>최근 7일</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={()=>setRange(min,max)}>학년도 전체</Button>
        <label><span>시작일</span><input aria-label="조회 시작일" type="date" min={min} max={max} value={from} disabled={busy} onChange={e=>{setFrom(e.target.value);clear();}}/></label>
        <label><span>종료일</span><input aria-label="조회 종료일" type="date" min={from||min} max={max} value={to} disabled={busy} onChange={e=>{setTo(e.target.value);clear();}}/></label>
        <Button disabled={busy||!validRange} onClick={refresh}>{query.pending?"조회 중…":"조회"}</Button>
      </div>
      <div className="tt-ledger-filters">
        <select aria-label="학급 필터" value={classId} disabled={busy} onChange={e=>{setClassId(e.target.value);filterChanged();}}><option value="">전체 학급</option>{c.classes.map(x=><option key={x.id} value={x.id}>{className(x.id)}</option>)}</select>
        <select aria-label="교과 필터" value={subjectId} disabled={busy} onChange={e=>{setSubjectId(e.target.value);filterChanged();}}><option value="">전체 교과</option>{c.subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
        {!personal&&<select aria-label="교사 필터" value={teacherId} disabled={busy} onChange={e=>{setTeacherId(e.target.value);filterChanged();}}><option value="">전체 교사</option>{c.operations?.directory.map(x=><option key={x.id} value={x.id}>{x.display_name}</option>)}</select>}
        {!summaryOnly&&<select aria-label="실시 상태 필터" value={status} disabled={busy} onChange={e=>{setStatus(e.target.value);filterChanged();}}>{[["all","전체 상태"],["unconfirmed","미확인"],["held","실시"],["cancelled","취소"],["changed","계획 변경"],["future","미종료"]].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>}
      </div>
    </div>
    {!data&&<div className="tt-ledger-empty"><ClipboardCheck size={20}/><p>{query.pending?"확정 시간표와 실시 기록을 조회하고 있습니다.":"조회 기간을 선택하고 조회 버튼을 누르세요."}</p></div>}
    {data&&<>
      {data.warnings.map(w=><p role="alert" key={w} className="tt-ledger-warning">{w}</p>)}
      {!data.hasPublication&&<p role="alert" className="tt-ledger-warning">확정 시간표가 없어 예정 시수를 계산할 수 없습니다. 이전 실시 기록은 아래에서 확인할 수 있습니다.</p>}
      <div className="tt-ledger-stats">{(summaryOnly?[["예정",data.hasPublication?total.planned+"차시"+(incomplete?" (부분)":""):"미산정"],["실시 확인",total.held+"차시"],["실제 수업 시간",total.minutes.toLocaleString()+"분"],["인정 시수",formatHours(total.recognized)+"시간"],["인정 미판정",total.undecided+"건"]]:[["예정",data.hasPublication?total.planned+"차시"+(incomplete?" (부분)":""):"미산정"],["실시",total.held+"차시"],["취소",total.cancelled+"차시"],["미확인",total.unconfirmed+"차시"],["미종료",total.future+"차시"]]).map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      {summaryOnly?<section className="tt-ledger-section">
        <div className="tt-ledger-heading"><h3>운영 시수 집계</h3><div className="tt-compose-tabs" role="group" aria-label="집계 방식">{([["class","학급별"],["subject","교과별"],["teacher","교사별"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={groupBy===id} onClick={()=>setGroupBy(id)}>{label}</button>)}</div></div>
        <div className="tt-table-scroll"><table className="tt-table tt-ledger-summary"><thead><tr>{["대상","예정(차시)","실시","취소","미확인","미종료","실제(분)","인정(시간)","미판정"].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{groups.map(g=><tr key={g.id}><th>{g.label}</th><td>{g.planned}</td><td>{g.held}</td><td>{g.cancelled}</td><td>{g.unconfirmed}</td><td>{g.future}</td><td>{g.minutes}</td><td>{formatHours(g.recognized)}</td><td>{g.undecided}</td></tr>)}</tbody>{groups.length>0&&<tfoot><tr><th>합계</th><td>{total.planned}</td><td>{total.held}</td><td>{total.cancelled}</td><td>{total.unconfirmed}</td><td>{total.future}</td><td>{total.minutes}</td><td>{formatHours(total.recognized)}</td><td>{total.undecided}</td></tr></tfoot>}</table></div>
        {!groups.length&&<p className="tt-caption">현재 확정 시간표에서 집계할 수업이 없습니다.</p>}
        <p className="tt-caption">학급별 수업 건수를 합산한 결과입니다. 합반 수업은 참여 학급별로 집계되므로 교사별 합계는 교사의 실제 근무 시수와 같지 않을 수 있습니다. 인정 시수는 별도 기록된 값만 합산합니다.</p>
      </section>:<section className="tt-ledger-section">
        <div className="tt-ledger-heading"><h3>수업 실시 기록 <small>{rows.length}건</small></h3><div className="tt-actions"><Button size="sm" variant="outline" disabled={busy||!available.length} onClick={()=>setSelected(available.slice(0,100).map(recordKey))}>미확인 선택 (최대 100)</Button><Button size="sm" variant="outline" disabled={busy||!selectedRows.length} onClick={()=>setSelected([])}>선택 해제</Button><Button size="sm" disabled={busy||!selectedRows.length} onClick={()=>{if(window.confirm("선택한 "+selectedRows.length+"개 수업을 예정 시간대로 실시 확인할까요? 인정 시수는 미판정으로 남습니다."))save(selectedRows.map(input));}}>{selectedRows.length}개 실시 확인</Button></div></div>
        <div className="tt-table-scroll"><table className="tt-table tt-ledger-records"><thead><tr><th>선택</th><th>날짜·교시</th><th>학급·교과</th><th>교사</th><th>예정 시간</th><th>상태</th><th>인정 시수</th><th>기록</th></tr></thead><tbody>{shown.map(l=>{
          const key=recordKey(l),r=currentRecord(l),changed=!!recordFor(l)&&!r,checked=selected.includes(key);
          return <tr key={key}><td><input type="checkbox" aria-label={l.date+" "+l.period+"교시 "+className(l.class_id)+" 선택"} checked={checked} disabled={busy||!eligible(l)||(!checked&&selected.length>=100)} onChange={e=>setSelected(old=>e.target.checked?[...old,key]:old.filter(x=>x!==key))}/></td><td>{l.date}<small>{l.period}교시</small></td><td>{className(l.class_id)}<small>{l.subject}</small></td><td>{teacherName(l.teacherId)}</td><td>{l.start}~{l.end}<small>{l.actual_minutes}분</small></td><td>{changed?"계획 변경":r?r.outcome==="held"?"실시 "+r.actual_minutes+"분":"취소":ended(l)?"미확인":"미종료"}</td><td>{r?.recognized_hours??(r?"미판정":"—")}</td><td><Button size="sm" variant="outline" disabled={busy||!canWrite(l)} onClick={()=>setEditing(l)}>{r||changed?"수정":"기록"}</Button></td></tr>;
        })}</tbody></table></div>
        {!rows.length&&<p className="tt-caption">조회 조건에 해당하는 수업이 없습니다.</p>}
        <div className="tt-ledger-pagination"><span>{rows.length? pageIndex*pageSize+1:0}~{Math.min((pageIndex+1)*pageSize,rows.length)} / {rows.length}건</span><Button size="icon" variant="ghost" aria-label="이전 페이지" disabled={busy||pageIndex===0} onClick={()=>setPage(pageIndex-1)}><ChevronLeft size={16}/></Button><Button size="icon" variant="ghost" aria-label="다음 페이지" disabled={busy||pageIndex+1>=countPages} onClick={()=>setPage(pageIndex+1)}><ChevronRight size={16}/></Button></div>
        <p className="tt-caption">종료된 수업만 실시 확인할 수 있습니다. 미확인 수업은 실시로 간주하지 않으며, 일괄 확인은 인정 시수를 자동 판정하지 않습니다.</p>
      </section>}
      {historical.length>0&&<Disclosure compact label={"현재 예정표와 일치하지 않는 이전 기록 "+historical.length+"건"}><p className="tt-caption">이전 기록은 보존되며 현재 예정표 집계와 별도로 표시합니다. 실시 {historical.filter(r=>r.outcome==="held").length}차시 · 취소 {historical.filter(r=>r.outcome==="cancelled").length}차시 · 실제 {historical.reduce((n,r)=>n+r.actual_minutes,0).toLocaleString()}분 · 기존 인정 시수 {formatHours(historical.reduce((n,r)=>n+(r.recognized_hours??0),0))}시간 · 미판정 {historical.filter(r=>r.recognized_hours===null).length}건.</p><div className="tt-table-scroll"><table className="tt-table"><thead><tr>{["날짜","교시","학급","교과","실제 시간","인정 시수","사유"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{historical.map(r=><tr key={recordKey(r)}><td>{r.date}</td><td>{r.period}</td><td>{className(r.class_id)}</td><td>{subjectName(r.subject_id)}</td><td>{r.actual_minutes}분</td><td>{r.recognized_hours??"미판정"}</td><td>{r.reason}</td></tr>)}</tbody></table></div></Disclosure>}
    </>}
    <InlineNotice mutation={query}/><InlineNotice mutation={mutation}/>
    <Modal open={!!editing} onOpenChange={v=>{if(!v&&!mutation.pending)setEditing(null);}} title="수업 실시·인정 기록" description={editing?editing.date+" · "+editing.period+"교시 · "+className(editing.class_id)+" · "+editing.subject:""}>{editing&&<><RecordForm key={recordKey(editing)+":"+String(recordFor(editing)?.version??0)} initial={input(editing)} record={currentRecord(editing)} changed={!!recordFor(editing)&&!currentRecord(editing)} pending={busy} save={entry=>save([entry])}/><InlineNotice mutation={mutation}/></>}</Modal>
  </div>;
  return standalone?<section className="tt-ledger-standalone no-print">{content}</section>:<Disclosure className="panel no-print" label="수업 실시 확인·인정 시수">{content}</Disclosure>;
}
function RecordForm({initial,record:r,changed,pending,save}:{initial:LessonInput;record?:LessonRecord;changed:boolean;pending:boolean;save:(entry:LessonInput)=>void}){
  const [outcome,setOutcome]=useState<LessonInput["outcome"]>(r?.outcome??"held");
  const [minutes,setMinutes]=useState(String(r?.actual_minutes||initial.actual_minutes));
  const [recognized,setRecognized]=useState(r?.recognized_hours==null?"":String(r.recognized_hours));
  const [reason,setReason]=useState(r?.reason??"");
  const requiresReason=outcome==="cancelled"||Number(minutes)!==initial.actual_minutes||recognized!=="";
  return <form className="tt-ledger-edit" onSubmit={e=>{e.preventDefault();save({...initial,outcome,actual_minutes:outcome==="cancelled"?0:Number(minutes),recognized_hours:recognized===""?null:Number(recognized),reason:reason.trim()});}}>
    {changed&&<p className="tt-ledger-warning" role="alert">기록 이후 확정 시간표가 변경되었습니다. 기존 기록을 다시 확인한 뒤 입력하세요. 이전 기록은 이력에 보존됩니다.</p>}
    <label>실시 여부<select value={outcome} disabled={pending} onChange={e=>setOutcome(e.target.value as LessonInput["outcome"])}><option value="held">실시</option><option value="cancelled">취소</option></select></label>
    <label>실제 수업 시간 (분)<input type="number" min={1} max={240} required value={minutes} disabled={pending||outcome==="cancelled"} onChange={e=>setMinutes(e.target.value)}/></label>
    <label>인정 시수 (미판정은 빈칸)<input type="number" min={0} max={10} step="0.01" value={recognized} disabled={pending} onChange={e=>setRecognized(e.target.value)}/></label>
    <label>변경 사유·시수 인정 기준<textarea value={reason} required={requiresReason} disabled={pending} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label>
    <Button type="submit" disabled={pending||(requiresReason&&!reason.trim())}>실시·인정 기록 저장</Button>
  </form>;
}
