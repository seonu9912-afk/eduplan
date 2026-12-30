"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { SummaryMetrics, ListTable, ListTableSurface, StatusText } from "@/components/ui/workspace-content";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { ReaderViewSegment } from "./reader-controls";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import {operatingHourReport,recordedHourCounts,type RecordedHour,type HourAxis} from "@/lib/timetable-hours";
import {readRecordedHours} from "@/app/planning-completion-actions";
import { addDays } from "@/lib/domain";
import type { Context } from "@/lib/models";
export function LessonLedger({context:c,today,standalone=false,fixture=false}:{context:Context;today:string;standalone?:boolean;fixture?:boolean}){
 const year=c.year?.year??Number(today.slice(0,4)),min=year+"-03-01",max=addDays((year+1)+"-03-01",-1);
 const day=today>=min&&today<=max?today:min;
 const [from,setFrom]=useState(min),[to,setTo]=useState(max),[classId,setClassId]=useState(""),[subjectId,setSubjectId]=useState(""),[teacherId,setTeacherId]=useState(""),[group,setGroup]=useState<HourAxis>("subject");
 const valid=from>=min&&to<=max&&from<=to;
 const rangeKey=[c.workspace.id,c.year?.id,from,to].join(":");
 const [recorded,setRecorded]=useState<{key:string;rows:RecordedHour[]}>();
 const [recordState,setRecordState]=useState("");
 const autoReloadRecords=useRef(false);
 const filter=useMemo(()=>({classId,subjectId,teacherId}),[classId,subjectId,teacherId]);
 const data=useMemo(()=>operatingHourReport(c,from,to,group,filter),[c,from,to,group,filter]);
 const className=(id:string)=>{const x=c.classes.find(x=>x.id===id);return x?x.grade+"학년 "+x.class_number+"반":id;};
 const groups=new Map([...data.groups].map(([id,row])=>[id,{...row}]));
 const recordsReady=recorded?.key===rangeKey;
 if(recordsReady)for(const [id,n] of recordedHourCounts(recorded.rows,group,filter,c.classes)){
    const label=group==="class"?className(id):group==="grade"?id+"학년":group==="subject"?c.subjects.find(s=>s.id===id)?.name:c.operations?.directory.find(t=>t.id===id)?.display_name;
    const row=groups.get(id)??{id,label:label??id,elapsed:0,future:0,base:0,credit:0,target:null,held:0};
    row.held=n;groups.set(id,row);
 }
 const sortedRows=[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label,"ko",{numeric:true}));
 const totals=sortedRows.reduce((total,row)=>({elapsed:total.elapsed+row.elapsed,future:total.future+row.future}),{elapsed:0,future:0});
 async function loadRecords(){
   if(!c.year || !valid)return;
   autoReloadRecords.current=true;
   setRecordState("조회 중");
   try{
     const result=fixture?{ok:true as const,data:[]}:await readRecordedHours({workspaceId:c.workspace.id,year,yearId:c.year.id,from,to});
     if(!result.ok)throw Error(result.error);
     setRecorded({key:rangeKey,rows:result.data});setRecordState("");
   }catch(error){setRecordState(error instanceof Error?error.message:"실시 기록을 불러오지 못했습니다.");}
 }
 useEffect(()=>{
   if(!autoReloadRecords.current||!c.year||!valid||recorded?.key===rangeKey)return;
   let active=true;
   void (fixture?Promise.resolve({ok:true as const,data:[] as RecordedHour[]}):readRecordedHours({workspaceId:c.workspace.id,year,yearId:c.year.id,from,to}))
     .then(result=>{
       if(!active)return;
       if(result.ok){setRecorded({key:rangeKey,rows:result.data});setRecordState("");}
       else setRecordState(result.error);
     })
     .catch(()=>{if(active)setRecordState("실시 기록을 불러오지 못했습니다.");});
   return()=>{active=false;};
 },[c.workspace.id,c.year,fixture,from,rangeKey,recorded?.key,to,valid,year]);
 function downloadCsv(){
   const esc=(v:string|number)=>`"${String(v).replace(/"/g,'""')}"`;
   const header=["대상","교육과정 계획","운영 예정","계획 대비","기본 시간표 대비",...(group==="teacher"?["교원 인정 예정"]:[]),"실제 실시"];
   const body=sortedRows.map(g=>[
     g.label,
     g.target??"—",
     g.elapsed+g.future,
     g.target==null||data.missing?"—":g.elapsed+g.future-g.target,
     g.elapsed+g.future-g.base,
     ...(group==="teacher"?[g.credit]:[]),
     group==="group"?"구분 기록 없음":recordsReady?g.held:"조회 전",
   ]);
   const csv=[header,...body].map(r=>r.map(esc).join(",")).join("\n");
   const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"});
   const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`운영시수_${from}_${to}.csv`;a.click();URL.revokeObjectURL(url);
 }
 const content=<div className="tt-ledger-workbench tt-auto-hours">
   <PageToolbar className="tt-ledger-toolbar no-print">
     <ToolbarGroup className="tt-auto-hours-presets">{[["학년도 전체",min,max],...c.semesters.map(t=>[t.number+"학기",t.start_date,t.end_date]),["누적",min,day],["최근 7일",addDays(day,-6)<min?min:addDays(day,-6),day]].map(([label,a,b])=><Button key={label} size="sm" variant="outline" aria-pressed={from===a&&to===b} onClick={()=>{setFrom(a);setTo(b);}}>{label}</Button>)}</ToolbarGroup>
     <Disclosure compact label="조회 기간 직접 지정"><div className="tt-auto-hours-dates"><label>시작일<input type="date" min={min} max={max} value={from} onChange={e=>setFrom(e.target.value)}/></label><label>종료일<input type="date" min={min} max={max} value={to} onChange={e=>setTo(e.target.value)}/></label></div></Disclosure>
     <Disclosure compact label="상세 조회 조건"><div className="tt-ledger-filters"><select aria-label="학급" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">전체 학급</option>{c.classes.map(x=><option key={x.id} value={x.id}>{className(x.id)}</option>)}</select><select aria-label="교과" value={subjectId} onChange={e=>setSubjectId(e.target.value)}><option value="">전체 교과</option>{c.subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="교원" value={teacherId} onChange={e=>setTeacherId(e.target.value)}><option value="">전체 교원</option>{c.operations?.directory.map(x=><option key={x.id} value={x.id}>{x.display_name}</option>)}</select></div></Disclosure>
   </PageToolbar>
   <div className="tt-auto-hours-presets no-print">
     <Button type="button" size="sm" variant="outline" disabled={!valid||recordState==="조회 중"} onClick={loadRecords}>실제 실시 기록 조회</Button>
     <Button type="button" size="sm" variant="outline" disabled={!sortedRows.length} onClick={downloadCsv}>CSV 저장</Button>
     <Button type="button" size="sm" variant="outline" onClick={()=>window.print()}>인쇄</Button>
     {recordState&&<StatusText tone={recordState==="조회 중"?"progress":"danger"}>{recordState}</StatusText>}
   </div>
   {!valid?<p role="alert">조회 기간을 확인하세요.</p>:!data.hasPublication&&!recordsReady?<p>확정 시간표가 없어 운영 시수를 산출할 수 없습니다.</p>:<>
   {(data.missing>0||data.blocked>0)&&<p className="tt-ledger-warning" role="alert">부분 집계 · 확정 자료 확인 필요 {data.missing}일 · 충돌 또는 미운영 수업 {data.blocked}건 제외</p>}
   <SummaryMetrics className="tt-ledger-stats" label="운영 시수 요약" items={[{label:"종료 시각 경과 예정",value:totals.elapsed+"차시"},{label:"향후 예정",value:totals.future+"차시"},{label:"예상 합계",value:totals.elapsed+totals.future+"차시"}]}/>
   <section className="tt-ledger-section"><div className="tt-ledger-heading"><h3>운영 시수</h3><ReaderViewSegment variant="page" className="tt-compose-tabs no-print" options={[{value:"class",label:"학급별"},{value:"subject",label:"교과별"},{value:"teacher",label:"교사별"},{value:"grade",label:"학년별"},{value:"group",label:"학생군별"}] as const} value={group} label="집계 기준" onChange={setGroup}/></div>
   <ListTableSurface className="tt-table-scroll"><ListTable className="tt-table tt-ledger-summary" aria-label="운영 시수 집계"><thead><tr>{["대상","교육과정 계획","운영 예정","계획 대비","기본 시간표 대비",...(group==="teacher"?["교원 인정 예정"]:[]),"실제 실시"].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{sortedRows.map(g=><tr key={g.id}>
      <th>{g.label}</th><td>{g.target??"—"}</td><td>{g.elapsed+g.future}</td><td>{g.target==null||data.missing?"—":g.elapsed+g.future-g.target}</td>
      <td>{g.elapsed+g.future-g.base}</td>{group==="teacher"&&<td>{g.credit}</td>}<td>{group==="group"?"구분 기록 없음":recordsReady?g.held:"조회 전"}</td></tr>)}</tbody></ListTable></ListTableSurface>
   {!sortedRows.length&&<p className="tt-caption">집계할 수업이 없습니다.</p>}
   <p className="tt-caption">예정 시수는 확정 시간표와 학사일정으로 계산하며 실제 실시 또는 법정 인정 시수 증빙은 아닙니다. 실제 실시 열에는 실시로 확인된 기록만 집계합니다. 교육과정 계획은 전체 학기 또는 학년도에 공개된 시수 단위의 공통 교과를 비교합니다.</p></section></>}
 </div>;
 return standalone?<section className="tt-ledger-standalone">{content}</section>:content;
}
