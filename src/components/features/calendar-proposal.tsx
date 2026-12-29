"use client";
import {useMemo,useState} from "react";
import {Modal,Notice} from "@/components/common";
import {Button} from "@/components/ui/button";
import {publishedCalendarSource} from "@/app/actions";
import type {Context} from "@/lib/models";
import type {AnnualPlan} from "@/lib/academic";
import {eventDraft,eventChange,type CalendarChange, type CalendarEvent} from "@/lib/academic-calendar";
import {proposeCalendar} from "@/lib/calendar-rollover";
import {addDays} from "@/lib/domain";

export type CalendarSource=Extract<Awaited<ReturnType<typeof publishedCalendarSource>>,{ok:true}>["data"];

export function CalendarProposal({context:c,plan,source,commit,close}:{
  context:Context;plan:AnnualPlan;source:CalendarSource;commit:(changes:CalendarChange[],label:string)=>Promise<boolean>;close:()=>void;
}){
  const [target,setTarget]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const {proposal,message}=useMemo(()=>{
    try {
      const proposal=proposeCalendar({year:c.year!.year,plan,terms:c.semesters},source,source.events,target?Number(target):undefined);
      return {proposal,message:""};
    }catch(e){return {proposal:null,message:(e as Error).message};}
  },[source,target,c,plan]);
  const events = new Map<string,CalendarEvent>(source.events.map(e=>[e.id,e]));
  const excluded=(event:CalendarEvent)=>!!event.target_class_ids?.length||source.plan.allocations.some(a=>a.eventId===event.id&&a.classId);
  async function apply(){
    if(!proposal||busy)return;
    setBusy(true);
    try{
      const changes:CalendarChange[]=Object.entries(proposal.proposed).map(([date,value])=>({kind:"day",date,before:null,value}));
      for(const move of proposal.moves){
        const original=events.get(move.id)!;
        if(excluded(original))continue;
        const draft=eventDraft(original,source.plan);
        const shift=(Date.parse(move.start)-Date.parse(original.start_date))/86400000;
        for(const [scope,slots] of Object.entries(draft.slots)){
          draft.slots[scope]=Object.fromEntries(Object.entries(slots).map(([date,data])=>[addDays(date,shift),data]));
        }
        draft.event={...draft.event,id:crypto.randomUUID(),version:0,start_date:move.start,end_date:move.end,
          workspace_id:c.workspace.id,academic_year_id:c.year!.id};
        changes.push(eventChange(draft,c,plan));
      }
      if(!changes.length||changes.length>366)throw Error("한 번에 반영할 변경은 1~366건입니다. 초안은 변경되지 않았습니다.");
      if(await commit(changes,"전년도 공개본 기반 초안"))close();
      else setError("저장 충돌 또는 입력 오류가 있습니다. 기존 일정을 확인하세요.");
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <Modal open wide title="전년도 학사일정으로 자동 편성" closeBlocked={busy} onOpenChange={open=>{if(!open)close();}}>
    <label>목표 수업일수 <input type="number" min={1} max={366} value={target}
      placeholder={String(proposal?.goal??"")} onChange={e=>setTarget(e.target.value)} disabled={busy}/></label>
    <p>비워 두면 전년도 실제 수업일수를 사용합니다. 방학·휴업일과 공휴일 확정 여부, 학교별 법정 기준을 공개 전에 검토하세요.</p>
    {(error||message)&&<Notice error message={error||message}/>}
    {proposal&&<>
      <p>목표 {proposal.goal}일 · 1학기 {proposal.counts[1]}일 · 2학기 {proposal.counts[2]}일 · 연간 {proposal.actual}일</p>
      <ul>{proposal.notes.map((line,i)=><li key={i}>{line}</li>)}</ul>
      <ul>{proposal.moves.map(move=><li key={move.id}>{events.get(move.id)?.title} · {excluded(events.get(move.id)!)?"학급 재지정 필요 (제외)":move.start+" ~ "+move.end+" · "+move.reason}</li>)}</ul>
      <Button disabled={busy||!Object.keys(plan.holidays).length} onClick={apply}>초안에 반영</Button>
    </>}
  </Modal>;
}
