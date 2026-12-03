"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { absenceReasons, analyzeDailyCase, dailyCaseOptions, type DailyCaseInput } from "@/lib/daily-operations-cases";
import { addDays } from "@/lib/domain";
import type { Context } from "@/lib/models";
import { canPlan } from "@/lib/planning-completion";
import { seoulClock, type DatedLesson } from "@/lib/school-operations";
import { DailyOperationsGrid } from "./daily-operations-grid";

type DraftCase = { id: number; input: DailyCaseInput; title: string; status: "미처리" | "조정 중" };

export function DailyOperationsWorkspace({ context, initialDate }: { context: Context; initialDate?: string }) {
  if (!context.year || !canPlan(context, "timetable")) return null;
  const min = `${context.year.year}-03-01`, max = addDays(`${context.year.year + 1}-03-01`, -1);
  const date = initialDate ?? seoulClock(new Date()).date;
  return <CaseWorkspace context={context} initialDate={date >= min && date <= max ? date : min} min={min} max={max} />;
}

function CaseWorkspace({ context, initialDate, min, max }: { context: Context; initialDate: string; min: string; max: string }) {
  const [mode, setMode] = useState<DailyCaseInput["kind"]>("absence");
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(initialDate);
  const [teachers, setTeachers] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState("");
  const [periods, setPeriods] = useState<number[]>([]);
  const [reason, setReason] = useState<(typeof absenceReasons)[number]>("출장");
  const [event, setEvent] = useState("");
  const [error, setError] = useState("");
  const [cases, setCases] = useState<DraftCase[]>([]);
  const [activeId, setActiveId] = useState<number>();
  const [focus, setFocus] = useState<{ entry: DatedLesson; revision: number }>();
  const active = cases.find(item => item.id === activeId);
  const options = useMemo(() => {
    try { return dailyCaseOptions(context, from, to); } catch { return null; }
  }, [context, from, to]);
  const results = useMemo(() => {
    if (!active) return null;
    try { return { data: analyzeDailyCase(context, active.input), error: "" }; }
    catch { return { data: null, error: "연결 자료가 변경됐어요. 날짜와 대상을 다시 확인하세요." }; }
  }, [context, active]);

  function create(eventObject: FormEvent<HTMLFormElement>) {
    eventObject.preventDefault();
    const selected = teachers.filter(id => options?.teachers.has(id));
    if (!options) { setError("같은 학년도 안에서 1~31일의 기간을 선택하세요."); return; }
    if (mode === "absence" && !selected.length) { setError("부재 교원을 한 명 이상 선택하세요."); return; }
    if (mode === "event" && !options.events.has(event)) { setError("교시가 배정된 공개 행사를 선택하세요."); return; }
    const input: DailyCaseInput = mode === "absence" ?
      { kind: "absence", from, to, teacherIds: selected.slice().sort(), periods: periods.slice().sort((a,b) => a - b), reason } :
      { kind: "event", from, to, eventId: event };
    if (cases.some(item => JSON.stringify(item.input) === JSON.stringify(input))) { setError("이미 등록한 조정 업무예요."); return; }
    const id = (cases.at(-1)?.id ?? 0) + 1;
    const title = mode === "event" ? options.events.get(event)! : `${reason} · 교원 ${selected.length}명`;
    setCases(items => [...items, { id, input, title, status: "미처리" }]);
    setActiveId(id);
    setFocus(undefined);
    setError("");
  }

  return <div className="daily-ops-workspace">
    <aside className="daily-ops-cases" aria-label="조정 업무">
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
            <input type="search" aria-label="부재 교원 검색" placeholder="교원 이름 검색" value={teacherSearch} onChange={e => setTeacherSearch(e.target.value)} />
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
        <Button size="sm" type="submit">조정 업무 추가</Button>
        <small>이 화면에서만 임시로 보관하며 시간표에는 반영하지 않아요.</small>
      </form>
      {cases.length > 0 && <ul className="daily-ops-case-list" aria-label="등록한 조정 업무">{cases.map(item =>
        <li key={item.id}><Button variant="outline" size="sm" type="button" aria-pressed={item.id === activeId} onClick={() => {
          setActiveId(item.id); setFocus(undefined);
        }}>{item.title} · {item.status}</Button></li>)}</ul>}
      {active && results && <div className="daily-ops-case-results" aria-label="업무별 영향 수업">
        {results.error && <p role="alert">{results.error}</p>}
        {results.data && <>
          <p role="status">관련 {results.data.affected.length}개 수업 · {results.data.classes}개 학급</p>
          <small>조정 대상 {results.data.affected.filter(item => item.status === "조정 대상").length}개 · 확인 필요 {results.data.affected.filter(item => item.status === "확인 필요").length}개</small>
          {results.data.missing.map(day => <small key={day.date}>{day.date} · {day.reason}</small>)}
          {results.data.affected.length > 0 && <ul className="daily-ops-case-list" aria-label="영향받는 수업">
            {results.data.affected.map(({ lesson, status }) => <li key={JSON.stringify([lesson.date, lesson.id])}>
              <Button size="sm" variant="ghost" type="button" title={lesson.blockedBy.join(" · ")} onClick={() => setFocus(previous => ({ entry: lesson, revision: (previous?.revision ?? 0) + 1 }))}>
                {lesson.date.slice(5)} {lesson.period}교시 · {lesson.classes} {lesson.subject} · {status}
              </Button>
            </li>)}
          </ul>}
          <Button size="sm" type="button" variant="outline" onClick={() => setCases(items => items.map(item => item.id === active.id ?
            { ...item, status: item.status === "미처리" ? "조정 중" : "미처리" } : item))}>{active.status === "미처리" ? "조정 시작" : "미처리로 돌리기"}</Button>
        </>}
      </div>}
    </aside>
    <DailyOperationsGrid key={focus ? `${activeId}:${focus.revision}` : "overview"} context={context}
      initialDate={focus?.entry.date ?? initialDate} initialView={focus ? "date" : undefined}
      initialSelection={focus ? JSON.stringify([focus.entry.date, focus.entry.id]) : undefined} />
  </div>;
}
