"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, ChevronRight, List, Printer, Table2 } from "lucide-react";
import { Empty, Modal } from "@/components/common";
import { PageToolbar, ToolbarGroup, ToolbarIconGroup, ToolbarIconButton } from "@/components/ui/page-toolbar";
import { SearchField } from "@/components/ui/search-field";
import { StatusText, WorkspaceSidebar } from "@/components/ui/workspace-content";
import { Button } from "@/components/ui/button";
import { addDays, dateLabel } from "@/lib/domain";
import type { Context } from "@/lib/models";
import { dailyLessonStatus, myTeacherIds, seoulClock } from "@/lib/school-operations";
import { lessonBadgeLabel, readerTimetableEntries, timetableModeForWeek, timetableWeek, type TimetableAudience, type TimetableCell, type TimetableMode } from "@/lib/timetable-view";
import { TimetableGrid, type TimetableDayColumn, type TimetableDetail } from "./timetable-grid";
import "./official-timetable.css";
import { ReaderPeriodDialog, ReaderPeriodNavigator, ReaderViewSegment, ReaderMoreButton, useReaderMore } from "./reader-controls";
import "./reader-controls.css";

const audiences: Record<TimetableAudience, string> = {
  mine: "나의 시간표",
  teacher: "교사별",
  class: "학급별",
};

export function OfficialTimetable({ context: c, today, actions, initialDate }: { context: Context; today: string; actions?: ReactNode; initialDate?: string }) {
  if (!c.year) return <p>학년도를 선택하세요.</p>;
  return <TimetableSheet context={c} today={today} year={c.year.year} actions={actions} requestedDate={initialDate} />;
}

function TimetableSheet({ context: c, today, year, actions, requestedDate }: { context: Context; today: string; year: number; actions?: ReactNode; requestedDate?: string }) {
  const start = `${year}-03-01`;
  const end = addDays(`${year + 1}-03-01`, -1);
  const [clock, setClock] = useState<ReturnType<typeof seoulClock> | null>(null);
  useEffect(() => {
    const tick = () => setClock(seoulClock(new Date()));
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 10_000);
    window.document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => { window.clearTimeout(first); window.clearInterval(timer); window.document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); };
  }, []);
  const liveToday = clock?.date ?? today;
  const thisYear = liveToday >= start && liveToday <= end;
  const initialDate = thisYear ? today : c.operations?.effectiveTimetables?.[0]?.starts_on ?? c.semesters[0]?.start_date ?? start;
  const clamp = (value: string) => value < start ? start : value > end ? end : value;
  const validDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && !Number.isNaN(Date.parse(requestedDate));
  const [date, setDate] = useState(validDate ? clamp(requestedDate!) : clamp(initialDate));
  const [selectedMode, setMode] = useState<TimetableMode | null>(validDate ? "weekly" : null);
  const [agendaOpen, setAgendaOpen] = useState(false);
  const [chosenDay, setChosenDay] = useState<number | null>(null);
  const jumpToDate = (value: string) => {
    setDate(clamp(value));
    setChosenDay(null);
  };
  const [audience, setAudience] = useState<TimetableAudience>("mine");
  const [teacher, setTeacher] = useState("");
  const [classId, setClassId] = useState("");
  const [teacherQuery, setTeacherQuery] = useState("");
  const {ref:moreRef,open:moreOpen,setOpen:setMoreOpen}=useReaderMore();
  const [dateOpen, setDateOpen] = useState(false);
  const defaultMode = timetableModeForWeek(c, date);
  const mode = selectedMode ?? defaultMode;
  const week = useMemo(() => timetableWeek(c, date, mode, true, true), [c, date, mode]);
  // Browsing the detail panel never changes the effective date of the basic timetable.
  const selectedDay = chosenDay ?? Math.max(0, week.weekdays.findIndex(day => day.date === date));
  const hasReferenceDays = week.weekdays.some(day => day.referenceOnly);
  const firstDate = week.weekdays[0].date;
  const lastDate = week.weekdays[4].date;
  const endLabel = firstDate.slice(0, 7) === lastDate.slice(0, 7)
    ? `${Number(lastDate.slice(8))}일` : dateLabel(lastDate);
  const document = week.schedule.document;
  const teachers = new Map<string, string>([
    ...week.weekdays.flatMap((day) => day.cells.filter((cell) => cell.teacherId && cell.teacher).map((cell) => [cell.teacherId, cell.teacher] as const)),
    ...(c.operations?.directory ?? []).filter((t) => t.active).map((t) => [t.id, t.display_name] as const),
    ...(document?.teachers ?? []).map((t) => [t.id, t.label] as const),
  ]);
  const classes = new Map([
    ...c.classes.map((cls) => [cls.id, `${cls.grade}학년 ${cls.class_number}반`] as const),
    ...(document?.classes ?? []).map((cls) => [cls.id, cls.label] as const),
  ]);
  const mine = c.operations?.directory.find((t) => t.user_id === c.userId && t.active);
  const myIds = myTeacherIds(c);
  const selectedTeacher = teachers.has(teacher) ? teacher : teachers.keys().next().value ?? "";
  const selectedClass = classes.has(classId) ? classId : classes.keys().next().value ?? "";
  const normalized = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLocaleLowerCase("ko");
  const sortedTeachers = [...teachers].sort((a, b) => a[1].localeCompare(b[1], "ko"));
  const matchingTeachers = sortedTeachers.filter(([, name]) => normalized(name).includes(normalized(teacherQuery)));
  const chooseTeacher = (id: string) => {
    setTeacher(id);
    setTeacherQuery("");
  };
  const teacherOptions = matchingTeachers.some(([id]) => id === selectedTeacher) ? matchingTeachers : [...sortedTeachers.filter(([id]) => id === selectedTeacher), ...matchingTeachers];
  const term = c.semesters.find((s) => date >= s.start_date && date <= s.end_date);
  const visible = (cell: TimetableCell) => {
    switch (audience) {
      case "mine": return (cell.teacherIds??[cell.teacherId]).some(id=>myIds.has(id));
      case "teacher": return (cell.teacherIds??[cell.teacherId]).includes(selectedTeacher);
      case "class": return cell.classIds.includes(selectedClass);
    }
  };
  const available = week.rows > 0;
  const label = audience === "teacher" ? teachers.get(selectedTeacher) :
    audience === "class" ? classes.get(selectedClass) : audiences[audience];
  const showGrid = available && (audience !== "mine" || !!mine);
  return (
    <section className="official-timetable reader-surface" data-has-grid={showGrid ? "" : undefined}>
      <ReaderPeriodDialog open={dateOpen} onOpenChange={setDateOpen} period={mode==="weekly"?"week":"day"} date={date} start={start} end={end} weekStyle="timetable" showWeekends={false} onSelect={day=>{jumpToDate(day);setDateOpen(false);}} />
      <PageToolbar className="official-timetable-controls no-print" trailingLabel="시간표 도구" slots={{
        period:<ReaderPeriodNavigator grouped title={mode === "weekly" ? `${dateLabel(firstDate)} – ${dateLabel(lastDate)}` : term ? `${term.number}학기 기본시간표` : "기본시간표"}
          onTitleClick={() => { setMoreOpen(false); setDateOpen(true); }}
          previousLabel="이전 주" nextLabel="다음 주"
          previous={mode === "weekly" && addDays(firstDate, -1) >= start ? () => setDate(clamp(addDays(date, -7))) : undefined}
          next={mode === "weekly" && addDays(firstDate, 7) <= end ? () => setDate(clamp(addDays(date, 7))) : undefined}
          todayDisabled={!thisYear} today={() => { jumpToDate(liveToday); setMode("weekly"); }} />,
        search:(audience === "teacher" || audience === "class") && <div className="official-timetable-filters reader-target-filters">
          {audience === "teacher" && (
            <ToolbarGroup className="timetable-teacher-picker">
              <SearchField className="timetable-teacher-search" compact autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" value={teacherQuery} placeholder="교사 이름 검색" aria-label="교사 이름 검색" onValueChange={setTeacherQuery} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && matchingTeachers.length === 1) { e.preventDefault(); chooseTeacher(matchingTeachers[0][0]); } }} />
              <label className="timetable-target-select">교사
                <select value={selectedTeacher} onChange={e => chooseTeacher(e.target.value)}>
                  {teacherOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            </ToolbarGroup>
          )}
          {audience === "class" && (
            <label className="timetable-target-select">학급
              <select value={selectedClass} onChange={(e) => setClassId(e.target.value)}>
                {[...classes].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          )}
        </div>,
        menu:<ReaderViewSegment<TimetableAudience> className="official-timetable-tabs reader-audience" options={Object.entries(audiences).map(([value, label]) => ({ value: value as TimetableAudience, label }))} value={audience} label="시간표 조회 대상" onChange={(value) => { setAudience(value); setTeacherQuery(""); }} />,
        icons:<ToolbarIconGroup aria-label="시간표 보기 방식" className="timetable-mode-icons">
          <ToolbarIconButton aria-pressed={mode==="weekly"} aria-label="주간 시간표" onClick={()=>{setMode("weekly");setMoreOpen(false);}}><CalendarDays aria-hidden="true"/></ToolbarIconButton>
          <ToolbarIconButton aria-pressed={mode==="basic"} aria-label="기본 시간표" onClick={()=>{setMode("basic");setMoreOpen(false);}}><Table2 aria-hidden="true"/></ToolbarIconButton>
        </ToolbarIconGroup>,
        more:<div className="ep-page-more" ref={moreRef}>
          <ReaderMoreButton className="reader-more-toggle" label="시간표 더보기" controls="timetable-secondary-controls" open={moreOpen} onClick={() => setMoreOpen(open => !open)} />
          <div data-toolbar-panel="" id="timetable-secondary-controls" className="ep-page-more-menu reader-secondary-controls" hidden={!moreOpen} data-open={moreOpen}>
                {moreOpen && <label className="reader-desktop-date">날짜 이동
                  <input type="date" aria-label="기준 날짜" value={date} min={start} max={end} onChange={(e) => {
                    if (e.target.value) { jumpToDate(e.target.value); setMoreOpen(false); }
                  }} />
                </label>}
                {c.semesters.length > 0 && <label>학기 이동
                  <select className="ep-period-select ep-period-select-secondary" value={term?.number ?? ""} onChange={(e) => {
                    const chosen = c.semesters.find((s) => s.number === Number(e.target.value));
                    if (chosen) { jumpToDate(chosen.start_date); setMoreOpen(false); }
                  }}>
                    {!term && <option value="" disabled>학기 선택</option>}
                    {c.semesters.map((s) => <option key={s.number} value={s.number}>{s.number}학기</option>)}
                  </select>
                </label>}
                {showGrid && <Button type="button" variant="ghost" className="timetable-agenda-button" aria-haspopup="dialog"
                  onClick={() => { setMoreOpen(false); setAgendaOpen(true); }}>
                  <List aria-hidden="true" />요일별 수업
                </Button>}
                <Button variant="ghost" disabled={!available} onClick={() => window.print()}><Printer size={16} /> 인쇄·PDF 저장</Button>
                {mode === "basic" && (week.schedule.startsOn || week.schedule.publishedAt) && <details className="timetable-publication-info"><summary>시간표 정보</summary><dl>{week.schedule.startsOn && <><dt>적용 기간</dt><dd>{week.schedule.startsOn} ~ {week.schedule.endsOn}</dd></>}{week.schedule.publishedAt && <><dt>공개일</dt><dd>{week.schedule.publishedAt.slice(0,10)}</dd></>}</dl></details>}
                {actions}
          </div>
        </div>,
      }}/>
      {audience === "teacher" && !!teacherQuery.trim() && (
        <ToolbarGroup className="timetable-teacher-matches no-print" role="group" aria-label="교사 검색 결과">
          <span role="status">{matchingTeachers.length ? `검색 결과 ${matchingTeachers.length}명` : "일치하는 교사가 없습니다."}</span>
          {matchingTeachers.slice(0, 5).map(([id, name]) =>
            <Button key={id} type="button" size="sm" variant={selectedTeacher === id ? "soft" : "outline"}
              aria-label={name + " 시간표 보기"} aria-pressed={selectedTeacher === id} onClick={() => chooseTeacher(id)}>
              {name}
            </Button>
          )}
          {matchingTeachers.length > 5 && <span>교사 선택에서 전체 결과를 볼 수 있습니다.</span>}
        </ToolbarGroup>
      )}
      <header className="official-timetable-caption timetable-print-only" data-mode={mode}>
        <strong className="timetable-print-title">{label}</strong>
        {mode === "weekly" && <p>{dateLabel(firstDate)} – {endLabel}{hasReferenceDays && " · 학사일정 미연계 날짜는 기본 시간표 참고"}</p>}
        {mode === "basic" && week.schedule.startsOn && (
          <p>적용 {week.schedule.startsOn} ~ {week.schedule.endsOn}
            {week.schedule.publishedAt && ` · 공개 ${week.schedule.publishedAt.slice(0, 10)}`}
          </p>
        )}
      </header>
      {(hasReferenceDays || (defaultMode === "basic" && week.schedule.document)) && (audience !== "mine" || mine) && (
        <div className="timetable-calendar-note">
          <p>{hasReferenceDays ? "학사일정이 공개되지 않은 날짜는 기본 시간표를 참고용으로 표시합니다. 휴업·행사·보결 등 실제 수업 여부는 확인되지 않았습니다." : "이 주에 적용되는 공개 학사일정이 없습니다. 기본 시간표를 표시합니다."}</p>
          {mode === "weekly" && <Button variant="outline" onClick={() => setMode("basic")}>기본 시간표 보기</Button>}
        </div>
      )}
      {audience === "mine" && !mine ? (
        <Empty icon={<Table2 />} title="나의 시간표" description="교원 명부에 계정이 연결되면 나의 시간표를 볼 수 있습니다. 학교 관리자에게 연결을 요청하세요." />
      ) : !available ? (
        <Empty icon={<Table2 />} title={audiences[audience]} description="선택한 기간에 공개된 시간표가 없습니다." />
      ) : (
        <TimetableGrid week={week} mode={mode} audience={audience} label={label ?? "요일별 시간표"}
          visible={visible} today={liveToday} currentMinutes={clock?.minutes} showFreePeriods showChangeBadges
          dayPanel={{
            index: selectedDay,
            render: (day, openDetail) => {
              const agenda = <DayAgenda day={day} mode={mode} audience={audience}
                dayIndex={selectedDay} onSelect={setChosenDay} openDetail={openDetail}
                minutes={day.date === liveToday ? clock?.minutes : undefined} />;
              return agendaOpen ? (
                <Modal open onOpenChange={setAgendaOpen} presentation="sheet" title="요일별 수업"
                  description={audience === "mine" ? mine?.display_name : label}
                  onCloseAutoFocus={event => {
                    event.preventDefault();
                    moreRef.current?.querySelector<HTMLButtonElement>("[data-reader-more]")?.focus();
                  }}>
                  {agenda}
                </Modal>
              ) : agenda;
            },
          }}
        />
      )}
    </section>
  );
}

const weekdayOptions = ["월", "화", "수", "목", "금"].map((label, index) => ({ label, value: String(index) }));

function DayAgenda({ day, dayIndex, mode, audience, minutes, onSelect, openDetail }: {
  day: TimetableDayColumn;
  dayIndex: number;
  mode: TimetableMode;
  audience: TimetableAudience;
  minutes?: number;
  onSelect: (index: number) => void;
  openDetail: (detail: TimetableDetail) => void;
}) {
  const weekday = weekdayOptions[dayIndex].label + "요일";
  const title = mode === "weekly" ? dateLabel(day.date) + " " + weekday : weekday;
  const entries = readerTimetableEntries(day.cells).sort((a, b) => a.cell.period - b.cell.period);
  const scheduled = entries.filter(({ cell }) => !cell.blocked && !cell.badges?.includes("미실시"));
  const showTimes = mode === "weekly" && !day.referenceOnly;
  return (
    <WorkspaceSidebar className="timetable-day-panel no-print" aria-label="하루 시간표">
      <ReaderViewSegment options={weekdayOptions} label="요일 선택" value={String(dayIndex)}
        onChange={value => onSelect(Number(value))} />
      <header aria-live="polite">
        <h3>{title}</h3>
        <span>{day.referenceOnly ? "기본 시간표 참고" : `수업 ${scheduled.length}건`}</span>
      </header>
      {day.notice && <p className="timetable-day-info">{day.notice}</p>}
      {entries.length > 0 ? (
        <ol className="timetable-day-lessons">
          {entries.map(({ cell, history }) => {
            const time = showTimes && cell.start && cell.end ? cell.start + "–" + cell.end : null;
            const metadata = [audience === "class" ? cell.teacher : cell.classes, cell.room].filter(Boolean);
            const cancelled = cell.badges?.includes("미실시");
            const current = showTimes && !cancelled && dailyLessonStatus({
              start: cell.start ?? null,
              end: cell.end ?? null,
              blockedBy: cell.blocked ? [cell.blocked] : [],
            }, minutes ?? null) === "current";
            return (
              <li key={cell.id}>
                <button type="button" data-cancelled={cancelled || undefined} data-current={current || undefined}
                  aria-haspopup="dialog" onClick={() => openDetail({ cell, history, date: day.date, notice: day.notice })}>
                  <span className="timetable-day-time">
                    <strong>{cell.period}교시</strong>
                    {time && <small>{time}</small>}
                  </span>
                  <span className="timetable-day-subject">
                    <span>
                      <strong>{cell.subject}</strong>
                      {current && <StatusText tone="progress">진행 중</StatusText>}
                      {!!cell.badges?.length && <small>{cell.badges.map(lessonBadgeLabel).join(" · ")}</small>}
                    </span>
                    {metadata.length > 0 && <small>{metadata.join(" · ")}</small>}
                  </span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      ) : !day.notice && <p className="timetable-day-info">배정된 수업이 없습니다.</p>}
    </WorkspaceSidebar>
  );
}
