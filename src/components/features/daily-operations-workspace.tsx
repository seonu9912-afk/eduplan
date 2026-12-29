"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";

import { PageToolbar } from "@/components/ui/page-toolbar";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { absenceReasons, analyzeDailyCase, dailyCaseOptions, type DailyCaseInput, type RegisteredCase } from "@/lib/daily-operations-cases";
import {adjustmentHourChanges} from "@/lib/timetable-hours";
import { addDays } from "@/lib/domain";
import { dailyCycleCandidates, type DailyCycle, dailyCandidates, type DailyCandidates, type DailyCover, type DailySwap } from "@/lib/daily-operations-candidates";
import type { Context } from "@/lib/models";
import { canPlan } from "@/lib/planning-completion";
import { seoulClock, type DatedLesson } from "@/lib/school-operations";
import { dailyCaseRegistry, listDailyOperationDrafts, saveDailyOperationDraft } from "@/app/daily-operations-draft-actions";
import { dailyDraftBase, appendDraftStep, moveDraftCursor, projectDailyDraft, savedDailyDraftSchema, startDailyDraft, type DailyDraft, type SavedDailyDraft } from "@/lib/daily-operations-drafts";
import type { Result } from "@/lib/models";
import { z } from "zod";
import { commitDailyOperationBatch, listDailyOperationBatches, restoreDailyOperationBatch } from "@/app/daily-operations-publication-actions";
import { dailyPublicationCanRestore, dailyPublicationReview, type DailyBatchHistory } from "@/lib/daily-operations-publication";
import { timetableAt } from "@/lib/timetable-view";
import type { OperationDay } from "@/lib/timetable-operations";
import { dailyGoals, planDailyAlternatives, type DailyGoal } from "@/lib/daily-operations-batch";
import { DailyOperationsGrid, type DailyDirectCell } from "./daily-operations-grid";
import {DailyEditForm} from "./daily-edit-form";
import { DigitalDailyWorkspace } from "./digital-daily-workspace";
import type {DailyEdit} from "@/lib/daily-lesson-changes";
import { LessonOperations } from "./lesson-operations";
import type { TimetableDocument } from "@/lib/timetable-bridge";

const goalEvent="eduplan-daily-goal";
const readGoal=(key:string): DailyGoal => {
  try {
    const value=localStorage.getItem(key);
    return value && Object.hasOwn(dailyGoals,value) ? value as DailyGoal : "preserve";
  } catch { return "preserve"; }
};
function listenGoal(listener:()=>void) {
  window.addEventListener("storage",listener);
  window.addEventListener(goalEvent,listener);
  return ()=>{ window.removeEventListener("storage",listener); window.removeEventListener(goalEvent,listener); };
}
function writeGoal(key:string,value:DailyGoal) {
  try { localStorage.setItem(key,value); window.dispatchEvent(new Event(goalEvent)); } catch { /* Browser storage may be disabled. */ }
}
type DraftCase = RegisteredCase;

type FixtureApply = (context:Context)=>void;
type DirectOptions = { document:TimetableDocument; editable:boolean; onBusyChange:(busy:boolean)=>void };
type FixtureBatch = DailyBatchHistory & { before:OperationDay[]; after:OperationDay[]; publicationId:string|null };
export function LegacyDailyOperationsWorkspace({ context, initialDate, fixture = false, onFixtureApply, direct }: { context: Context; initialDate?: string; fixture?: boolean; onFixtureApply?:FixtureApply; direct?:DirectOptions }) {
  if (!context.year || !canPlan(context, "timetable")) return null;
  const min = `${context.year.year}-03-01`, max = addDays(`${context.year.year + 1}-03-01`, -1);
  const date = initialDate ?? seoulClock(new Date()).date;
  return <CaseWorkspace key={context.workspace.id + ":" + context.year.id} direct={fixture?undefined:direct} fixture={fixture} context={context} onFixtureApply={onFixtureApply} initialDate={date >= min && date <= max ? date : min} min={min} max={max} />;
}

export function DailyOperationsWorkspace({context,initialDate,fixture=false,onFixtureApply,direct}: { context:Context; initialDate?:string;fixture?:boolean;onFixtureApply?:FixtureApply;direct?:DirectOptions }) {
  if(!context.year||!canPlan(context,"timetable"))return null;
  const min=`${context.year.year}-03-01`,max=addDays(`${context.year.year+1}-03-01`,-1);
  const requested=initialDate??seoulClock(new Date()).date;
  return <DigitalDailyWorkspace key={context.workspace.id+":"+context.year.id} context={context}
    initialDate={requested>=min&&requested<=max?requested:min} fixture={fixture} onFixtureApply={onFixtureApply} direct={direct}/>;
}

function CaseWorkspace({ context, initialDate, min, max, fixture, onFixtureApply, direct }: { context: Context; initialDate: string; min: string; max: string; fixture: boolean; onFixtureApply?:FixtureApply; direct?:DirectOptions }) {
  const router=useRouter();
  const [history,setHistory]=useState<DailyBatchHistory[]>([]);
  const [showCases,setShowCases]=useState(true);
  const [showCandidates,setShowCandidates]=useState(true);
  const [focused,setFocused]=useState(false);
  const workspaceRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let opened=false;
    const handle=()=>{
      if(document.fullscreenElement===workspaceRef.current) opened=true;
      else if(opened){ opened=false;setFocused(false); }
    };
    document.addEventListener("fullscreenchange",handle);
    return ()=>document.removeEventListener("fullscreenchange",handle);
  },[]);
  async function toggleFullScreen() {
    if(document.fullscreenElement===workspaceRef.current) {
      try { await document.exitFullscreen(); } catch { /* Use the in-page view. */ }
      setFocused(false);
      return;
    }
    const element=workspaceRef.current;
    if(!element)return;
    setFocused(true);
    try { await element.requestFullscreen?.(); } catch { /* Collapsed side panels remain available. */ }
  }
  const [mode, setMode] = useState<"event"|"absence">("absence");
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(initialDate);
  const [teachers, setTeachers] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [periods, setPeriods] = useState<number[]>([]);
  const [reason, setReason] = useState<(typeof absenceReasons)[number]>("출장");
  const [event, setEvent] = useState("");
  const [error, setError] = useState("");
  const [cases, setCases] = useState<DraftCase[]>([]);
  const [registryVersion,setRegistryVersion] = useState<number|null>(fixture ? 0 : null);
  const [registryBusy,setRegistryBusy] = useState(false);
  const registrySaving = useRef(false);
  const [reload,setReload] = useState(0);
  const [editingId,setEditingId] = useState<number>();
  const workspaceId=context.workspace.id, yearId=context.year!.id;
  useEffect(()=>{
    if (fixture) return;
    let current=true;
    dailyCaseRegistry({workspaceId,yearId}).then(result=>{
      if (!current) return;
      if (!result.ok) { setError(result.error); return; }
      setCases(items=>[...result.data.cases,...items.filter(row=>row.id<0)]);
      setRegistryVersion(result.data.version);
    }).catch(()=>{ if(current) setError("조정 업무에 연결할 수 없어요."); });
    return ()=>{current=false;};
  },[workspaceId,yearId,fixture,reload]);
  async function storeCases(next:DraftCase[]) {
    if (registrySaving.current || registryVersion===null) return false;
    if (fixture) {setCases(next); return true;}
    registrySaving.current=true; setRegistryBusy(true);
    try {
      const result=await dailyCaseRegistry({workspaceId,yearId,change:{version:registryVersion,cases:next.filter(row=>row.id>0)}});
      if (!result.ok) throw Error(result.error);
      setCases([...result.data.cases,...next.filter(row=>row.id<0)]);
      setRegistryVersion(result.data.version);
      setError("");
      return true;
    } catch(e) {
      setError(e instanceof Error?e.message:"조정 업무를 저장하지 못했어요.");
      setRegistryVersion(null);
      return false;
    } finally {registrySaving.current=false;setRegistryBusy(false);}
  }
  const [activeId, setActiveId] = useState<number>();
  const [choice, setChoice] = useState<Choice>();
  const [focus, setFocus] = useState<{ entry: DatedLesson; revision: number; dayView?:boolean }>();
  const [draft, setDraft] = useState<{ id: string; version: number; payload: DailyDraft }>();
  const [virtual, setVirtual] = useState(false);
  const [saved, setSaved] = useState<SavedDailyDraft[]>([]);
  const [compareId, setCompareId] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [batch, setBatch] = useState<{caseId:number; input:string; data:ReturnType<typeof planDailyAlternatives>}>();
  const [alternative, setAlternative] = useState(0);
  const [batchError, setBatchError] = useState("");
  const [pending, setPending] = useState(false);
  const [gridDate,setGridDate]=useState(initialDate);
  const [directEditor,setDirectEditor]=useState<{date:string;cell?:DailyDirectCell}>();
  const [directBusy,setDirectBusy]=useState(false);
  const directAllowed=registryVersion!==null&&!registryBusy&&!!direct?.editable&&!draft&&!pending&&!directBusy&&!directEditor;
  function openDirect(cell?:DailyDirectCell) {
    if(!directAllowed)return;
    setChoice(undefined);
    setDirectEditor({date:cell?.date??focus?.entry.date??gridDate,cell});
  }
  const [editCell,setEditCell]=useState<DailyDirectCell>();
  const saving = useRef(false);
  const scope = { workspaceId: context.workspace.id, yearId: context.year!.id };
  const goalKey = "eduplan-daily-preference:" + scope.workspaceId;
  const goal = useSyncExternalStore(
    listenGoal, () => readGoal(goalKey), () => "preserve" as DailyGoal,
  );
  const storageKey = "eduplan-fixture-daily-drafts:" + scope.workspaceId + ":" + scope.yearId;
  const registeredInputs = useMemo(() => cases.filter(item=>item.id>0).map(item => item.input), [cases]);
  const projected = useMemo(() => {
    if (!draft) return null;
    try { return { result: projectDailyDraft(context, draft.payload,registeredInputs), error: "" }; }
    catch (error) { return { result: null, error: error instanceof Error ? error.message : "조정안을 확인하세요." }; }
  }, [context, draft,registeredInputs]);
  const hourChanges=useMemo(()=>{
    const view=projected?.result;
    return view?adjustmentHourChanges(view.official,view.before,view.after,view.days.map(day=>day.date)):[];
  },[projected]);
  const active = cases.find(item => item.id === activeId);
  const currentResult = batch?.caseId === activeId && batch?.input === JSON.stringify(registeredInputs) ? batch.data : undefined;
  const currentAlternative = currentResult?.options[alternative];
  const currentBatch = currentAlternative?.result ?? currentResult?.primary;
  const selectedSource = focus?.entry;
  const candidateContext = projected?.result?.context ?? context;
  const optionsForLesson = useMemo(() => selectedSource ? dailyCandidates(candidateContext, selectedSource, registeredInputs) : null,
    [candidateContext, selectedSource, registeredInputs]);
  const [cycleSource,setCycleSource]=useState<DatedLesson>();
  const cycles=useMemo(()=>cycleSource && cycleSource===selectedSource ? dailyCycleCandidates(candidateContext,cycleSource,registeredInputs) : undefined,
    [cycleSource,selectedSource,candidateContext,registeredInputs]);
  const markedCycles=new Set(cycles?.candidates.flatMap(entry=>[entry.target,entry.third].map(row=>JSON.stringify([row.date,row.id]))));
  const markedSwaps = useMemo(() => new Set(optionsForLesson?.swaps.map(({target}) => JSON.stringify([target.date, target.id]))), [optionsForLesson]);
  const coverTeachers = useMemo(() => new Set(optionsForLesson?.covers.map(item => item.teacherId)), [optionsForLesson]);
  const options = useMemo(() => {
    try { return dailyCaseOptions(context, from, to); } catch { return null; }
  }, [context, from, to]);
  const results = useMemo(() => {
    if (!active) return null;
    try { return { data: analyzeDailyCase(context, active.input), error: "" }; }
    catch { return { data: null, error: "연결 자료가 변경됐어요. 날짜와 대상을 다시 확인하세요." }; }
  }, [context, active]);

  const affectedKeys = new Set(results?.data?.affected.filter(item=>item.status === "조정 대상").map(({lesson})=>JSON.stringify([lesson.date,lesson.id])));
  const focusTeachers = new Set(active?.input.kind === "absence" ? active.input.teacherIds : []);
  const relatedClasses = new Set(selectedSource?.classIds ?? results?.data?.affected.flatMap(({lesson})=>lesson.classIds) ?? []);
  const relatedTeachers = new Set<string>([...coverTeachers, ...(optionsForLesson?.swaps.map(({target})=>target.teacherId) ?? [])]);
  const relevantDocument = timetableAt(candidateContext, selectedSource?.date ?? active?.input.from ?? initialDate).document;
  for (const lesson of relevantDocument?.weekly ?? []) if (lesson.scope === "class" && relatedClasses.has(lesson.scopeId)) relatedTeachers.add(lesson.teacherId);

  function openDailyEdit(cell:DailyDirectCell){
    try{dailyDraftBase(candidateContext,cell.date);setEditCell(cell);}
    catch(error){setDraftNote(error instanceof Error?error.message:"공개 시간표를 확인하세요.");}
  }
  function addDailyEdit(edit:DailyEdit){
    const date=edit.cells[0].date;
    const current=draft??{id:crypto.randomUUID(),version:0,payload:startDailyDraft(context,date,active?.input??{kind:"schedule",from:date,to:date})};
    const payload=appendDraftStep(current.payload,edit);
    projectDailyDraft(context,payload,registeredInputs);
    setDraft({...current,payload});setVirtual(true);setEditCell(undefined);setChoice(undefined);setFocus(undefined);
    setDraftNote("변경을 임시 조정안에 담았어요.");
  }
  function selectSource(key: string) {
    const lesson = results?.data?.affected.find(item=>item.status === "조정 대상" && JSON.stringify([item.lesson.date,item.lesson.id]) === key)?.lesson;
    if (!lesson) return;
    setChoice(undefined); setShowCandidates(true);
    setFocus(previous=>({entry:lesson,revision:(previous?.revision ?? 0)+1}));
  }

  async function create(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    const selected = teachers.filter(id => options?.teachers.has(id));
    if (!options) { setError("같은 학년도 안에서 1~31일의 기간을 선택하세요."); return; }
    if (mode === "absence" && !selected.length) { setError("부재 교원을 한 명 이상 선택하세요."); return; }
    if (mode === "event" && !options.events.has(event)) { setError("교시가 배정된 공개 행사를 선택하세요."); return; }
    const input: DailyCaseInput = mode === "absence" ?
      { kind: "absence", from, to, teacherIds: selected.slice().sort(), periods: periods.slice().sort((a,b) => a - b), reason } :
      { kind: "event", from, to, eventId: event };
    if (cases.some(item => item.id!==editingId && item.id>0 && JSON.stringify(item.input) === JSON.stringify(input))) { setError("이미 등록한 조정 업무예요."); return; }
    const id = editingId ?? (Math.max(0,...cases.map(row=>row.id)) + 1);
    const title = mode === "event" ? options.events.get(event)! : `${reason} · 교원 ${selected.length}명`;
    const updated:DraftCase = {id,input,title,status:cases.find(row=>row.id===id)?.status ?? "미처리"};
    if (!await storeCases(editingId ? cases.map(row=>row.id===id?updated:row) : [...cases,updated])) return;
    setEditingId(undefined);
    setActiveId(id);
    setFocus(undefined);
    setChoice(undefined);
    setError("");
  }

  function analyzeBatch() {
    if (!active || pending) return;
    try {
      const data = planDailyAlternatives(context,active.input,registeredInputs,goal);
      setAlternative(0);
      setBatch({caseId:active.id, input:JSON.stringify(registeredInputs), data});
      setBatchError("");
    } catch (error) {
      setBatch(undefined);
      setBatchError(error instanceof Error ? error.message : "일괄 분석을 완료하지 못했어요.");
    }
  }
  async function useBatch() {
    const result = currentBatch?.draft;
    if (!result || pending) return;
    try {
      projectDailyDraft(context,result,registeredInputs);
      const prior = saved.find(row=>row.id===draft?.id);
      if (draft && (!prior || JSON.stringify(prior.payload)!==JSON.stringify(draft.payload)) &&
        !(await confirmDialog("저장하지 않은 조정안 변경은 화면에서 사라집니다. 새 조정안을 열까요?"))) return;
      setDraft({id:crypto.randomUUID(),version:0,payload:result});
      setFocus(undefined);
      setChoice(undefined);
      setVirtual(true);
      setDraftNote("일괄 조정안을 새 임시 조정안으로 열었어요.");
    } catch (error) { setBatchError(error instanceof Error ? error.message : "공식 자료를 다시 확인하세요."); }
  }
  function addDraftChoice() {
    if (!active || !choice || !selectedSource || pending) return;
    try {
      if (draft && JSON.stringify(draft.payload.work) !== JSON.stringify(active.input)) {
        throw Error("다른 업무의 조정안이 열려 있어요. 저장한 다음 새 조정안을 시작하세요.");
      }
      const current = draft ?? { id: crypto.randomUUID(), version: 0, payload: startDailyDraft(context, selectedSource.date, active.input) };
      const source = { id:selectedSource.id, date:selectedSource.date, period:selectedSource.period };
      const payload = appendDraftStep(current.payload, choice.kind === "cover" ?
        { kind:"cover", source, teacherId:choice.entry.teacherId, replacesTeacherId:choice.entry.replacesTeacherId } :
        choice.kind==="cycle"?{kind:"cycle",source,target:choice.entry.target,third:choice.entry.third}:
        { kind:"swap", source, target:choice.entry.target });
      projectDailyDraft(context, payload,registeredInputs);
      setDraft({ ...current, payload });
      setChoice(undefined);
      setFocus(undefined);
      setVirtual(true);
      setDraftNote("운영 시간표를 바꾸지 않고 조정안에 넣었어요.");
    } catch (error) { setDraftNote(error instanceof Error ? error.message : "선택한 후보를 확인하세요."); }
  }
  function fixtureRecords() {
    return z.array(savedDailyDraftSchema).parse(JSON.parse(localStorage.getItem(storageKey) ?? "[]"));
  }
  async function refreshDrafts() {
    if (saving.current) return;
    saving.current = true; setPending(true);
    try {
      const result = fixture ? { ok:true as const, data:fixtureRecords() } : await listDailyOperationDrafts(scope);
      if (!result.ok) throw Error(result.error);
      setSaved(result.data);
      setDraftNote(result.data.length ? "저장한 조정안 목록을 불러왔어요." : "저장한 조정안이 없어요.");
    } catch (error) { setDraftNote(error instanceof Error ? error.message : "조정안을 읽지 못했어요."); }
    finally { saving.current = false; setPending(false); }
  }
  async function saveDraft(asCopy = false) {
    if (saving.current || !draft || !projected?.result) return;
    saving.current = true; setPending(true);
    const update = asCopy ? { ...draft, id:crypto.randomUUID(), version:0,
      payload:{...draft.payload, steps:draft.payload.steps.map(step=>step.kind==="edit"?{...step,id:crypto.randomUUID()}:step)} } : draft;
    try {
      let result: Result<SavedDailyDraft>;
      if (fixture) {
        const rows = fixtureRecords(), existing = rows.find(row => row.id === update.id);
        if ((existing?.version ?? 0) !== update.version) throw Error("다른 곳에서 저장했어요. 목록을 다시 불러오세요.");
        const next = { ...update, version:update.version+1, updated_at:new Date().toISOString() };
        localStorage.setItem(storageKey, JSON.stringify([next,...rows.filter(row => row.id !== next.id)]));
        result = { ok:true, data:next };
      } else { result = await saveDailyOperationDraft({ ...scope, ...update }); }
      if (!result.ok) throw Error(result.error);
      setDraft(result.data);
      setSaved(rows => [result.data,...rows.filter(row => row.id !== result.data.id)]);
      setDraftNote("임시 조정안을 저장했어요.");
    } catch (error) { setDraftNote(error instanceof Error ? error.message : "조정안을 저장하지 못했어요."); }
    finally { saving.current = false; setPending(false); }
  }
  async function loadDraft(row: SavedDailyDraft) {
    const existing = saved.find(item => item.id === draft?.id);
    const changed = draft && (!existing || JSON.stringify(existing.payload) !== JSON.stringify(draft.payload));
    if (changed && !(await confirmDialog("저장하지 않은 변경은 작업표에서 사라집니다. 계속할까요?"))) return;
    const matching = cases.find(item => JSON.stringify(item.input) === JSON.stringify(row.payload.work));
    if (matching) setActiveId(matching.id);
    else {
      const id = Math.min(0,...cases.map(row=>row.id))-1;
      const work = row.payload.work;
      const title = work.kind === "absence" ? `${work.reason} · 교원 ${work.teacherIds.length}명` : work.kind==="event"?"학교 행사 조정":"수업 일정 조정";
      setCases(items => [...items,{ id, input:work, title, status:"조정 중" }]);
      setActiveId(id);
    }
    setFocus(undefined);
    setChoice(undefined);
    setDraft(row);
    setVirtual(true);
    setDraftNote("저장한 조정안을 열었어요.");
  }
  async function newDraft() {
    const existing = saved.find(item => item.id === draft?.id);
    const changed = draft && (!existing || JSON.stringify(existing.payload) !== JSON.stringify(draft.payload));
    if (changed && !(await confirmDialog("저장하지 않은 변경은 작업표에서 사라집니다. 계속할까요?"))) return;
    setDraft(undefined);
    setVirtual(false);
    setDraftNote("후보를 골라 새 조정안을 시작하세요.");
  }
  const compared = saved.find(item => item.id === compareId);
  const savedInSync = saved.some(row=>row.id===draft?.id&&row.version===draft.version&&JSON.stringify(row.payload)===JSON.stringify(draft.payload));
  const fixtureHistoryKey = storageKey+":history";
  const isConfirmed = history.some(row=>row.id===draft?.id);
  function localHistory():FixtureBatch[] {
    return JSON.parse(localStorage.getItem(fixtureHistoryKey) ?? "[]") as FixtureBatch[];
  }
  async function refreshHistory() {
    if (saving.current) return;
    saving.current=true; setPending(true);
    try {
      if(fixture) setHistory(localHistory());
      else {
        const result=await listDailyOperationBatches(scope);
        if(!result.ok) throw Error(result.error);
        setHistory(result.data);
      }
      setDraftNote("확정·복원 이력을 불러왔어요.");
    } catch(error) { setDraftNote(error instanceof Error?error.message:"확정 이력을 읽지 못했어요."); }
    finally { saving.current=false; setPending(false); }
  }
  async function confirmBatch() {
    if(saving.current || !draft || !savedInSync || isConfirmed || !projected?.result) return;
    const changeCount=projected.result.days.length;
    if(!(await confirmDialog(`${changeCount}일의 조정안을 확정하고 교원·학급 시간표에 공유할까요? 실제 수업 기록은 바뀌지 않습니다.`))) return;
    saving.current=true; setPending(true);
    try {
      if(fixture) {
        const row=fixtureRecords().find(item=>item.id===draft.id&&item.version===draft.version);
        if(!row||!onFixtureApply||localHistory().some(item=>item.id===draft.id)) throw Error("저장한 조정안을 다시 확인하세요.");
        const review=dailyPublicationReview(context,row.payload,new Date(),registeredInputs);
        const next=projectDailyDraft(context,row.payload).context;
        // Persist the exact snapshot, not freshly generated proposal IDs from a second replay.
        const effective=timetableAt(next,row.payload.sourceDate).document;
        if(!effective||!next.operations?.publication) throw Error("가상 시간표를 확인하세요.");
        const scopeDates=new Set(review.after.map(day=>day.date));
        next.operations.publication={...next.operations.publication,document:{...effective,
          overrides:[...effective.overrides.filter(entry=>!scopeDates.has(entry.date)),...review.after.flatMap(day=>day.overrides)]}};
        const entry:FixtureBatch={id:draft.id,dates:review.after.map(day=>day.date),confirmed_at:new Date().toISOString(),restored_at:null,
          before:review.before,after:review.after,publicationId:review.publicationId};
        const rows=[entry,...localHistory()];
        localStorage.setItem(fixtureHistoryKey,JSON.stringify(rows));
        onFixtureApply(next); setHistory(rows);
      } else {
        const result=await commitDailyOperationBatch({...scope,id:draft.id,version:draft.version,year:context.year!.year});
        if(!result.ok) throw Error(result.error);
        const updated=await listDailyOperationBatches(scope);
        if(updated.ok) setHistory(updated.data);
        router.refresh();
      }
      setDraft(undefined);setVirtual(false);setFocus(undefined);setChoice(undefined);
      setDraftNote(fixture?"가상 학교 시간표에 확정했어요.":"공식 시간표에 확정했어요. 실제 수업 기록은 그대로예요.");
    } catch(error) { setDraftNote(error instanceof Error?error.message:"확정하지 못했어요."); }
    finally { saving.current=false;setPending(false); }
  }
  async function restoreBatch(id:string) {
    if(saving.current||!(await confirmDialog("이 조정안의 모든 날짜를 함께 복원할까요?"))) return;
    saving.current=true;setPending(true);
    try {
      if(fixture) {
        const row=localHistory().find(item=>item.id===id&&!item.restored_at);
        const doc=row?.dates[0]&&timetableAt(context,row.dates[0]).document;
        if(!row||!doc||!onFixtureApply||!context.operations?.publication||
          !dailyPublicationCanRestore(row.dates.map(date=>({date,overrides:doc.overrides.filter(entry=>entry.date===date)})),row.after))
          throw Error("다른 운영 변경이 있어 복원하지 않았어요.");
        if(row.dates.some(date=>date<=seoulClock(new Date()).date)) throw Error("오늘이나 지난 날짜는 복원할 수 없어요.");
        const rows=localHistory().map(item=>item.id===id?{...item,restored_at:new Date().toISOString()}:item);
        const operations={...context.operations,publication:{...context.operations.publication,document:{...doc,
          overrides:[...doc.overrides.filter(entry=>!row.dates.includes(entry.date)),...row.before.flatMap(day=>day.overrides)]}}};
        localStorage.setItem(fixtureHistoryKey,JSON.stringify(rows));
        onFixtureApply({...context,operations});setHistory(rows);
      } else {
        const result=await restoreDailyOperationBatch({...scope,id});
        if(!result.ok) throw Error(result.error);
        const updated=await listDailyOperationBatches(scope);
        if(updated.ok) setHistory(updated.data);
        router.refresh();
      }
      setDraftNote("조정안의 모든 날짜를 함께 복원했어요.");
    } catch(error) { setDraftNote(error instanceof Error?error.message:"복원하지 못했어요."); }
    finally { saving.current=false;setPending(false); }
  }
  function summary(payload: DailyDraft) {
    const steps = payload.steps.slice(0,payload.cursor);
    const covers = steps.filter(step => step.kind === "cover").length;
    let unresolved = 0;
    try {
      unresolved = analyzeDailyCase(context,payload.work).affected.filter(({lesson,status}) =>
        status === "조정 대상" && !steps.some(step => step.kind==="edit"?step.cells.some(cell=>cell.beforeId===lesson.id&&cell.date===lesson.date):step.source.id === lesson.id && step.source.date === lesson.date)).length;
    } catch { return "공식 자료 다시 확인 필요"; }
    const edits=steps.filter(step=>step.kind==="edit").length;
    return `교환 ${steps.length-covers-edits} · 보결 ${covers} · 미해결 ${unresolved}${edits?" · 기타 조정 "+edits:""}`;
  }
  return <div ref={workspaceRef} className="daily-ops-workspace"
    data-has-candidates={!!selectedSource || undefined} data-cases={showCases&&!focused&&!directEditor?"open":"closed"}
    data-candidates={showCandidates&&!focused&&!directEditor&&!!selectedSource?"open":"closed"} data-focus={focused||undefined}
    onKeyDown={event=>{ if(event.key==="Escape"&&focused&&!document.fullscreenElement)setFocused(false); }}>
    <PageToolbar className="daily-ops-layout-tools" role="group" aria-label="작업 공간 보기" slots={{actions:<>
      {!editCell && !directEditor && context.classes[0] && <Button type="button" size="sm" variant="outline" disabled={pending||registryVersion===null} onClick={()=>openDailyEdit({date:focus?.entry.date??gridDate,classId:focus?.entry.classIds[0]??context.classes[0].id,period:focus?.entry.period??1,lessonId:focus?.entry.id})}>수업 조정 작성</Button>}
      {direct && !editCell && !directEditor && <Button type="button" size="sm" variant="outline" disabled={!directAllowed} onClick={()=>openDirect()}>수업 변경·이력</Button>}
      {directEditor && <Button type="button" size="sm" variant="outline" disabled={directBusy} onClick={()=>setDirectEditor(undefined)}>작업표 조정으로 돌아가기</Button>}
      {draft&&direct&&<small>직접 수업 변경은 열려 있는 임시 조정안을 저장·닫은 뒤 이용하세요.</small>}
      <Button type="button" size="sm" variant="outline" aria-controls="daily-ops-case-pane" aria-expanded={showCases&&!focused}
        onClick={()=>{if(focused)setFocused(false);setShowCases(focused||!showCases);}}>{showCases&&!focused?"조정 업무 접기":"조정 업무 펼치기"}</Button>
      {selectedSource && <Button type="button" size="sm" variant="outline" aria-controls="daily-ops-candidate-pane" aria-expanded={showCandidates&&!focused}
        onClick={()=>{if(focused)setFocused(false);setShowCandidates(focused||!showCandidates);}}>{showCandidates&&!focused?"후보 접기":"후보 펼치기"}</Button>}
      <Button type="button" size="sm" variant="outline" aria-pressed={focused} onClick={()=>setFocused(value=>!value)}>작업표 집중 보기</Button>
      <Button type="button" size="sm" variant="outline" onClick={()=>void toggleFullScreen()}>전체 화면 전환</Button>
    </>}}/>
    <section className="daily-ops-draft-controls daily-ops-cases" aria-label="임시 조정안" hidden={focused||!!directEditor}>
      <h2>임시 조정안</h2>
      <div className="daily-ops-case-segments">
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={refreshDrafts}>저장 목록 불러오기</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={refreshHistory}>확정·복원 이력</Button>
        {draft && <>
          <Button type="button" size="sm" variant="outline" onClick={() => setVirtual(v => !v)} aria-pressed={virtual}>가상 시간표</Button>
          <Button type="button" size="sm" variant="outline" disabled={pending || !draft.payload.cursor} onClick={() => setDraft({ ...draft,payload:moveDraftCursor(draft.payload,-1) })}>되돌리기</Button>
          <Button type="button" size="sm" variant="outline" disabled={pending || draft.payload.cursor === draft.payload.steps.length} onClick={() => setDraft({ ...draft,payload:moveDraftCursor(draft.payload,1) })}>다시 실행</Button>
          <Button type="button" size="sm" disabled={pending || !projected?.result} onClick={() => void saveDraft()}>임시 조정안 저장</Button>
          {!!draft.version && <Button type="button" size="sm" variant="outline" disabled={pending || !projected?.result} onClick={() => void saveDraft(true)}>다른 안으로 저장</Button>}
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={newDraft}>새 조정안</Button>
          {savedInSync && !isConfirmed && !!projected?.result?.days.length &&
            <Button type="button" size="sm" disabled={pending} onClick={()=>void confirmBatch()}>확정·공유</Button>}
        </>}
      </div>
      {draft && <small>{virtual && projected?.result ? "가상 시간표 표시 중" : "공식 시간표 표시 중"} · {summary(draft.payload)}</small>}
      {draft&&projected?.result&&<details><summary>조정 전후 예정 시수</summary>{hourChanges.length?hourChanges.map(row=>
        <p key={row.key}>{row.label} {row.amount>0?"+":""}{row.amount}교시</p>):<p>교과·교원·학급·학생군 시수 증감 없음</p>}</details>}
      {projected?.error && <p role="alert">{projected.error}</p>}
      {draftNote && <p role="status">{draftNote}</p>}
      {!!saved.length && <div className="daily-ops-case-segments">{saved.map((row,index) =>
        <Button key={row.id} type="button" size="sm" variant="outline" disabled={pending} onClick={() => loadDraft(row)}>
          조정안 {index + 1} 열기 · {row.payload.sourceDate} · v{row.version}
        </Button>)}
        {draft && <label>비교할 조정안 <select value={compareId} onChange={event => setCompareId(event.target.value)}>
          <option value="">선택</option>{saved.map((row,index) => <option key={row.id} value={row.id}>조정안 {index+1} · v{row.version}</option>)}
        </select></label>}
      </div>}
      {compared && draft && <small>현재: {summary(draft.payload)} / 저장본: {summary(compared.payload)}</small>}
      {!!history.length && <ul className="daily-ops-case-list" aria-label="확정 변경 이력">{history.map(row=>
        <li key={row.id}>
          <small>{row.dates.map(date=>date.slice(5)).join(", ")} · {row.restored_at?"복원됨":"확정"}</small>
          {!row.restored_at && <Button type="button" size="xs" variant="outline" disabled={pending} onClick={()=>void restoreBatch(row.id)}>이 조정안 전체 복원</Button>}
        </li>)}</ul>}
    </section>
    <aside id="daily-ops-case-pane" className="daily-ops-cases" aria-label="조정 업무" hidden={!showCases||focused||!!directEditor}>
      <h2>조정 업무</h2>
      <form onSubmit={create}>
        <div className="daily-ops-case-segments" role="group" aria-label="조정 업무 유형">
          <Button size="sm" type="button" variant={mode === "absence" ? "default" : "outline"} aria-pressed={mode === "absence"} onClick={() => { setMode("absence"); setError(""); }}>교원 부재</Button>
          <Button size="sm" type="button" variant={mode === "event" ? "default" : "outline"} aria-pressed={mode === "event"} onClick={() => { setMode("event"); setError(""); }}>학교 행사</Button>
        </div>
        <div className="daily-ops-case-dates">
          <label>시작일<input type="date" value={from} min={min} max={max} required onChange={e => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} /></label>
          <label>종료일<input type="date" value={to} min={from || min} max={max} required onChange={e => setTo(e.target.value)} /></label>
        </div>
        {mode === "absence" ? <>
          <label>부재 사유<select value={reason} onChange={e => setReason(e.target.value as typeof reason)}>{absenceReasons.map(item => <option key={item}>{item}</option>)}</select></label>
          <fieldset>
            <legend>부재 교원 ({teachers.filter(id => options?.teachers.has(id)).length}명 선택)</legend>
            <SearchField compact aria-label="부재 교원 검색" placeholder="교원 이름 검색" value={teacherSearch} onValueChange={setTeacherSearch} />
            <div className="daily-ops-case-teachers">
              {[...(options?.teachers ?? [])].filter(([,name]) => name.toLowerCase().includes(teacherSearch.trim().toLowerCase())).map(([id,name]) =>
                <label key={id}><input type="checkbox" checked={teachers.includes(id)} onChange={e => setTeachers(ids => e.target.checked ? [...ids,id] : ids.filter(item => item !== id))} /> {name}</label>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>부재 교시 (선택 없으면 종일)</legend>
            <div className="daily-ops-case-periods">{Array.from({ length: 12 }, (_, i) => i + 1).map(period =>
              <Button key={period} type="button" size="xs" variant={periods.includes(period) ? "default" : "outline"} aria-label={`${period}교시 부재`} aria-pressed={periods.includes(period)} onClick={() => setPeriods(previous => previous.includes(period) ? previous.filter(p => p !== period) : [...previous, period])}>{period}</Button>)}</div>
          </fieldset>
        </> : <label>교시 배정 행사<select value={options?.events.has(event) ? event : ""} onChange={e => setEvent(e.target.value)}>
          <option value="">행사 선택</option>{[...(options?.events ?? [])].map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>}
        {error && <p role="alert">{error}</p>}
        <Button size="sm" type="submit" disabled={registryVersion===null||registryBusy}>{editingId?"조정 업무 수정":"조정 업무 추가"}</Button>
        {editingId && <Button size="sm" type="button" variant="ghost" onClick={()=>setEditingId(undefined)}>수정 취소</Button>}
        {!fixture && registryVersion===null && <Button size="sm" type="button" variant="outline" onClick={()=>setReload(n=>n+1)}>조정 업무 다시 불러오기</Button>}
        <small>{fixture?"실습 화면에서 임시로 보관합니다.":"이 학교의 일과 담당자와 등록한 업무를 공유합니다."}</small>
      </form>
      {cases.length > 0 && <ul className="daily-ops-case-list" aria-label="등록한 조정 업무">{cases.map(item =>
        <li key={item.id}><Button variant="outline" size="sm" type="button" aria-pressed={item.id === activeId} onClick={() => {
          setActiveId(item.id); setFocus(undefined); setChoice(undefined); setBatchError("");
        }}>{item.title} · {item.status}</Button></li>)}</ul>}
      {active && results && <div className="daily-ops-case-results" aria-label="업무별 영향 수업">
        {results.error && <p role="alert">{results.error}</p>}
        {results.data && <>
          <p role="status">관련 {results.data.affected.length}개 수업 · {results.data.classes}개 학급</p>
          <small>조정 대상 {results.data.affected.filter(item => item.status === "조정 대상").length}개 · 확인 필요 {results.data.affected.filter(item => item.status === "확인 필요").length}개</small>
          {results.data.missing.map(day => <small key={day.date}>{day.date} · {day.reason}</small>)}
          {results.data.affected.length > 0 && <ul className="daily-ops-case-list" aria-label="영향받는 수업">
            {results.data.affected.map(({ lesson, status }) => <li key={JSON.stringify([lesson.date, lesson.id])}>
              <Button size="sm" variant="ghost" type="button" title={lesson.blockedBy.join(" · ")} onClick={() => { setChoice(undefined); setShowCandidates(true); setFocus(previous => ({ entry: lesson, dayView:true, revision: (previous?.revision ?? 0) + 1 })); }}>
                {lesson.date.slice(5)} {lesson.period}교시 · {lesson.classes} {lesson.subject} · {status}
              </Button>
            </li>)}
          </ul>}
          {active.input.kind === "absence" && <>
            <label>이 학교에서 먼저 볼 기준<select value={goal} onChange={event=>writeGoal(goalKey,event.target.value as DailyGoal)}>
              {(Object.keys(dailyGoals) as DailyGoal[]).map(id=><option key={id} value={id}>{dailyGoals[id].label}</option>)}
            </select></label>
            <small>선택한 기준은 이 브라우저에 학교별로 기억해요.</small>
            <Button size="sm" type="button" variant="outline" disabled={pending} onClick={analyzeBatch}>교환·보결 일괄 분석</Button>
          </>}
          {batchError && <p role="alert">{batchError}</p>}
          {currentBatch && <section className="daily-ops-case-results" aria-label="일괄 분석 결과">
            {!!currentResult?.options.length && <div className="daily-ops-case-segments" role="group" aria-label="조정 대안">
              {currentResult.options.map((option,index)=><Button size="xs" variant="outline" type="button"
                key={option.goals.join(":")} aria-pressed={index===alternative} onClick={()=>setAlternative(index)}>
                {option.goals.map(id=>dailyGoals[id].label).join(" · ")}
              </Button>)}
            </div>}
            <p>해결 {currentBatch.solved}/{currentBatch.total} · 교환 {currentBatch.swaps} · 보결 {currentBatch.covers}</p>
            <small>같은 적용본 안에서, 선택일 포함 8일씩 확인해요. {currentBatch.limited ? "후보 또는 탐색 한도에 도달했어요." : "다른 조합이 있을 수 있어요."}</small>
            {currentAlternative && <>
              <small>변경 {currentAlternative.metrics.changes}교시 · 교원 {currentAlternative.metrics.teachers}명 · 학급 {currentAlternative.metrics.classes}개</small>
              <small>변경일: {currentAlternative.metrics.dates.map(date=>date.slice(5)).join(", ")}</small>
              <small>예정 교과 시수 증감: {currentAlternative.metrics.plannedSubjectDifference}교시 · 한 교원 최대 보결 {currentAlternative.metrics.peakCover}회</small>
              {!!currentAlternative.metrics.peakDay && <small>보결을 배정받는 교원의 하루 수업 최대 {currentAlternative.metrics.peakDay}교시</small>}
              {currentAlternative.goals.map(id=><small key={id}>{dailyGoals[id].explanation}</small>)}
            </>}
            {currentBatch.missing.map(item => <small key={item.date}>{item.date}: {item.reason}</small>)}
            {!!currentBatch.unresolved.length && <ul className="daily-ops-case-list" aria-label="미해결 수업">{currentBatch.unresolved.map(({lesson,reason})=>
              <li key={JSON.stringify([lesson.date,lesson.id])}><small>{lesson.date.slice(5)} {lesson.period}교시 {lesson.classes} {lesson.subject}: {reason}</small></li>)}</ul>}
            {currentBatch.draft && <Button size="sm" type="button" disabled={pending} onClick={useBatch}>일괄안을 임시 조정안으로 열기</Button>}
          </section>}
          {active.id>0 && <><Button size="sm" type="button" variant="outline" disabled={registryBusy} onClick={()=>{
            const input=active.input;
            if(input.kind==="schedule")return;setEditingId(active.id);setMode(input.kind);setFrom(input.from);setTo(input.to);
            if(input.kind==="absence"){setTeachers(input.teacherIds);setPeriods(input.periods);setReason(input.reason);}else setEvent(input.eventId);
          }}>등록 내용 수정</Button>
          <Button size="sm" type="button" variant="outline" disabled={registryBusy} onClick={async()=>{
            if(!(await confirmDialog("등록한 업무를 취소할까요? 확정한 수업 변경은 별도 이력에서 복원할 수 있어요.")))return;
            if(await storeCases(cases.filter(row=>row.id!==active.id))){setActiveId(undefined);setEditingId(undefined);setFocus(undefined);setChoice(undefined);}
          }}>등록 취소</Button></>}
          <Button size="sm" type="button" disabled={registryBusy} variant="outline" onClick={() => void storeCases(cases.map(item => item.id === active.id ?
            { ...item, status: item.status === "미처리" ? "조정 중" : "미처리" } : item))}>{active.status === "미처리" ? "조정 시작" : "미처리로 돌리기"}</Button>
        </>}
      </div>}
    </aside>
    <DailyOperationsGrid key={focus ? `${activeId}:${focus.revision}` : draft ? `${activeId}:${draft.id}` : `${activeId}:overview`} context={(virtual && projected?.result && projected.result.context) || context}
      initialDate={focus?.entry.date ?? active?.input.from ?? draft?.payload.sourceDate ?? initialDate} initialView={focus?.dayView?"date":"teacher"}
      affectedKeys={affectedKeys} focusTeachers={focusTeachers} relatedTeachers={relatedTeachers} absences={registeredInputs}
      onSourceSelect={directEditor?undefined:selectSource} onSourceClear={()=>{if(!directEditor){setFocus(undefined);setChoice(undefined);}}}
      onDirectEdit={!directEditor&&!pending&&registryVersion!==null?openDailyEdit:undefined} onDayChange={setGridDate}
      initialSelection={focus ? JSON.stringify([focus.entry.date, focus.entry.id]) : undefined}
      printLabel={virtual&&projected?.result?"가상 조정안 (미확정)":"공식 운영 시간표"}
      markedCycles={directEditor?undefined:markedCycles} onCycleSelect={key=>{
        const entry=cycles?.candidates.find(item=>[item.target,item.third].some(row=>JSON.stringify([row.date,row.id])===key));
        if(entry)setChoice({kind:"cycle",entry});
      }}
      markedSwaps={directEditor?undefined:markedSwaps}
      onSwapSelect={key => {
        const entry = optionsForLesson?.swaps.find(({target}) => JSON.stringify([target.date, target.id]) === key);
        if (entry) setChoice({ kind:"swap", entry });
      }}
      onCoverSelect={id => {
        const entry = optionsForLesson?.covers.find(cover => cover.teacherId === id);
        if (entry) setChoice({ kind:"cover", entry });
      }}
      markedCover={!directEditor && selectedSource ? { date: selectedSource.date, period: selectedSource.period, teachers: coverTeachers } : undefined} />
    {selectedSource && optionsForLesson && <CandidatePane key={`${activeId}:${focus?.revision}`}
      cycles={cycles} onFindCycles={()=>setCycleSource(selectedSource)} context={context} source={selectedSource} candidates={optionsForLesson} choice={choice} onChoice={setChoice} onAddDraft={addDraftChoice} pending={pending} hidden={!showCandidates||focused||!!directEditor} />}
    {editCell && <DailyEditForm context={candidateContext} initial={editCell} onAdd={addDailyEdit} onClose={()=>setEditCell(undefined)}/>}
    {directEditor && direct && <section className="daily-ops-direct-editor daily-ops-cases" aria-label="작업표 수업 변경">
      <h2>수업 변경·이력</h2>
      <small>이 영역의 저장은 공식 운영 시간표에 바로 반영됩니다. 임시 조정안과 별도로 처리합니다.</small>
      <LessonOperations key={`${directEditor.date}:${directEditor.cell?.classId??""}:${directEditor.cell?.period??0}`} context={context} document={direct.document} editable={direct.editable} initialDate={directEditor.date} initialCell={directEditor.cell} registeredAbsences={registeredInputs} onBusyChange={busy=>{setDirectBusy(busy);direct.onBusyChange(busy);}}/>
    </section>}
  </div>;
}

type Choice = {kind:"cycle";entry:DailyCycle} | { kind: "swap"; entry: DailySwap } | { kind: "cover"; entry: DailyCover };
function CandidatePane({ cycles,onFindCycles,context, source, candidates, choice, onChoice, onAddDraft, pending, hidden }: { cycles?:ReturnType<typeof dailyCycleCandidates>;onFindCycles:()=>void;context: Context; source: DatedLesson; candidates: DailyCandidates; choice?: Choice; onChoice: (choice: Choice) => void; onAddDraft: () => void; pending: boolean; hidden: boolean }) {
  const teacherName = (id: string) => context.operations?.directory.find(item => item.id === id)?.display_name ?? "교원";
  const when = (lesson: DatedLesson) => `${lesson.date.slice(5)} ${lesson.period}교시`;
  return <aside id="daily-ops-candidate-pane" className="daily-ops-cases daily-ops-candidates" aria-label="교환·보결 후보" hidden={hidden}>
    <h2>교환·보결 후보</h2>
    <small>{when(source)} · {source.classes} {source.subject}</small>
    {candidates.warning ? <p>{candidates.warning}</p> : <>
      <small>공식 시간표와 등록된 부재를 기준으로 계산합니다.</small>
      <b>교환 후보 {candidates.swaps.length}개</b>
      <small>선택일 포함 8일 · 같은 학급 양방향 교환{candidates.limited ? " · 탐색 한도에 도달했어요" : ""}</small>
      <ul className="daily-ops-case-list" aria-label="가능한 교환">{candidates.swaps.map(entry =>
        <li key={JSON.stringify([entry.target.date, entry.target.id])}>
          <Button type="button" size="sm" variant="outline" aria-pressed={choice?.kind === "swap" && choice.entry.target.id === entry.target.id && choice.entry.target.date === entry.target.date}
            onClick={() => onChoice({ kind:"swap", entry })}>{when(entry.target)} {entry.target.subject} · {teacherName(entry.target.teacherId)}</Button>
        </li>)}</ul>
      <Button type="button" size="sm" variant="outline" onClick={onFindCycles}>세 수업 연쇄 교환 찾기</Button>
      {cycles && <><small>연쇄 교환 후보 {cycles.candidates.length}개{cycles.limited?" · 탐색 한도 도달":""}</small>
        <ul className="daily-ops-case-list" aria-label="가능한 연쇄 교환">{cycles.candidates.map(entry=><li key={JSON.stringify([entry.target.date,entry.target.id,entry.third.date,entry.third.id])}>
          <Button type="button" size="sm" variant="outline" onClick={()=>onChoice({kind:"cycle",entry})}>{when(source)} → {when(entry.target)} → {when(entry.third)}</Button>
        </li>)}</ul></>}
      <b>보결 후보 {candidates.covers.length}명</b>
      <ul className="daily-ops-case-list" aria-label="가능한 보결">{candidates.covers.map(entry =>
        <li key={entry.teacherId}>
          <Button type="button" size="sm" variant="outline" aria-pressed={choice?.kind === "cover" && choice.entry.teacherId === entry.teacherId}
            onClick={() => onChoice({ kind:"cover", entry })}>{entry.label}</Button>
        </li>)}</ul>
      {candidates.blockedSwaps.length + candidates.blockedCovers.length > 0 && <details>
        <summary>제외 사유 {candidates.blockedSwaps.length + candidates.blockedCovers.length}개</summary>
        <ul className="daily-ops-case-list">{[...candidates.blockedSwaps, ...candidates.blockedCovers].map(({label,reason}, index) =>
          <li key={index}><small>{label}: {reason}</small></li>)}</ul>
      </details>}
      {choice && <div className="daily-ops-compare" role="status">
        <b>변경 미리보기</b>
        <span>{when(source)} · {source.classes}</span>
        <small>전: {source.subject} / {teacherName(source.teacherId)}{source.room ? ` / ${source.room}` : ""}</small>
        {choice.kind==="cycle" ? [source,choice.entry.target,choice.entry.third].map((row,i,all)=>
          <small key={row.date+row.id}>{when(row)} · {row.subject} / {teacherName(row.teacherId)} → {all[(i+2)%3].subject} / {teacherName(all[(i+2)%3].teacherId)}</small>) :
          choice.kind === "cover" ? <small>후: {source.subject} / {choice.entry.label}{source.room ? ` / ${source.room}` : ""} (보결)</small> :
          <>
            <small>후: {choice.entry.target.subject} / {teacherName(choice.entry.target.teacherId)}{choice.entry.target.room ? ` / ${choice.entry.target.room}` : ""}</small>
            <span>{when(choice.entry.target)} · {choice.entry.target.classes}</span>
            <small>전: {choice.entry.target.subject} / {teacherName(choice.entry.target.teacherId)}{choice.entry.target.room ? ` / ${choice.entry.target.room}` : ""}</small>
            <small>후: {source.subject} / {teacherName(source.teacherId)}{source.room ? ` / ${source.room}` : ""}</small>
          </>}
        <small>공식 시간표에는 반영하지 않아요.</small>
        <Button type="button" size="sm" disabled={pending} onClick={onAddDraft}>임시 조정안에 담기</Button>
      </div>}
    </>}
  </aside>;
}
