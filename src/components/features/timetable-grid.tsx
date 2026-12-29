"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/common";
import { dateLabel } from "@/lib/domain";
import { dailyLessonStatus } from "@/lib/school-operations";
import { commonPeriodTime, lessonTime } from "@/lib/timetable-display";
import { subjectColor } from "@/lib/subject-color";
import { visibleTimetableCell, readerTimetableEntries, lessonBadgeLabel, type timetableWeek, type TimetableAudience, type TimetableCell, type TimetableMode } from "@/lib/timetable-view";
import "./official-timetable.css";

const days = ["월", "화", "수", "목", "금"];

export type TimetableDetail = {
  cell?: TimetableCell;
  history?: TimetableCell[];
  date: string;
  notice?: string;
};

export type TimetableDayColumn = ReturnType<typeof timetableWeek>["weekdays"][number];

export function TimetableGrid({ week, mode, audience, label, visible, dayPanel, compact = false, today, currentMinutes, showFreePeriods = false, showChangeBadges = false }: {
  week: ReturnType<typeof timetableWeek>;
  mode: TimetableMode;
  audience: TimetableAudience;
  label: string;
  visible: (cell: TimetableCell) => boolean;
  dayPanel?: {
    index: number;
    sheet?: { description?: string; close: () => void; onCloseAutoFocus: (event: Event) => void };
    render: (day: TimetableDayColumn, openDetail: (detail: TimetableDetail, trigger: HTMLButtonElement) => void) => ReactNode;
  };
  compact?: boolean;
  today?: string;
  currentMinutes?: number;
  showFreePeriods?: boolean;
  showChangeBadges?: boolean;
}) {
  const [detail, setDetail] = useState<TimetableDetail | null>(null);
  const columns = week.weekdays.map((column) => ({ ...column, allCells: column.cells, cells: column.cells.filter(cell => visible(cell) && (showChangeBadges || visibleTimetableCell(cell, audience))) }));
  const current = (cell: TimetableCell, date: string) => mode === "weekly" && date === today && currentMinutes !== undefined && dailyLessonStatus({ start: cell.start ?? null, end: cell.end ?? null, blockedBy: cell.blocked ? [cell.blocked] : [] }, currentMinutes) === "current";
  const sheet = dayPanel?.sheet;
  const [lessonTrigger, setLessonTrigger] = useState<HTMLButtonElement | null>(null);
  const lessonDetails = useRef<HTMLDListElement>(null);
  // Keep one focus scope for the agenda and its detail. Escape goes back one level.
  useLayoutEffect(() => {
    if (!lessonTrigger) return;
    if (detail) lessonDetails.current?.focus();
    else lessonTrigger.focus();
  }, [detail, lessonTrigger]);
  const panel = dayPanel?.render(columns[dayPanel.index], (next, trigger) => {
    if (sheet) setLessonTrigger(trigger);
    setDetail(next);
  });
  function closeLevel() {
    if (detail) setDetail(null);
    else {
      setLessonTrigger(null);
      sheet?.close();
    }
  }
  return (
    <>
    <div className={`official-timetable-scroll${compact ? " timetable-compact" : ""}`}
      tabIndex={0} role="region" aria-label={label}>
      <table className="official-timetable-grid" data-audience={audience} data-change-badges={showChangeBadges ? "" : undefined}>
        <caption className="sr-only">{label}</caption>
        <colgroup><col className="timetable-period-col"/>{columns.map(column=><col key={column.date}/>)}</colgroup>
        <thead><tr>
          <th scope="col">교시</th>
          {columns.map((column, index) => {
            const weekday = days[index];
            const weekly = mode === "weekly";
            const dayLabel = `${Number(column.date.slice(8))}(${weekday})`;
            const dateContent = <time className="timetable-date-inline" dateTime={column.date}
              aria-current={column.date === today ? "date" : undefined}>{dayLabel}</time>;
            return <th scope="col" key={column.date} data-day-selected={dayPanel?.index === index ? "" : undefined} data-today={weekly && column.date === today ? "" : undefined}>
              {weekly ? (showChangeBadges && column.notice ? <button type="button" className="timetable-date-detail"
                aria-label={dateLabel(column.date) + " " + weekday + "요일 일과 운영 상세 보기: " + column.notice}
                title={column.notice} data-notice={column.noticeLabel ?? "안내"} onClick={() => setDetail({date: column.date, notice: column.notice})}>
                {dateContent}</button> : dateContent) : <span className="timetable-weekday-label">{weekday}</span>}
              {column.referenceOnly ? <small className="timetable-day-notice">기본 시간표 참고</small> : !showChangeBadges && column.notice && <small className="timetable-day-notice">{column.notice}</small>}
            </th>;
          })}
        </tr></thead>
        <tbody>
          {Array.from({ length: week.rows }, (_, index) => {
            const period = index + 1;
            const time = mode === "weekly" ? commonPeriodTime(columns, period) : null;
            return <tr key={period}>
              <th scope="row"><strong>{period}교시</strong>{!showChangeBadges && time && <small className="timetable-period-time" title={time.start+"~"+time.end}>{time.start}<span className="timetable-period-end">{time.end}</span></small>}</th>
              {columns.map((column, dayIndex) => {
                const cells = column.cells.filter((cell) => cell.period === period);
                const entries = showChangeBadges ? readerTimetableEntries(cells) : cells.map(cell => ({cell, history: [] as TimetableCell[]}));
                const active = !column.referenceOnly && column.allCells.some((cell) => cell.period === period && current(cell, column.date));
                const free = showFreePeriods && !column.referenceOnly && column.teaching && period <= column.periodCount && !cells.length;
                return <td key={column.date} data-day-selected={dayPanel?.index === dayIndex ? "" : undefined} data-today={mode === "weekly" && column.date === today ? "" : undefined}
                  data-current-period={active ? "" : undefined} className={period > column.periodCount || !column.teaching ? "timetable-nonperiod" : undefined}>
                  {free && <span className="timetable-free-period" aria-label={audience === "class" ? "수업 없음" : "공강"}>{audience === "class" ? "—" : "공강"}</span>}
                  {entries.map(({cell, history}) => {
                    const classLabel = cell.classes.replace(/(\d+)학년\s+(\d+)반/g, "$1-$2");
                    const classFirst = (audience === "mine" || audience === "teacher") && !!classLabel.trim();
                    const grades = [...new Set(Array.from(classLabel.matchAll(/(?:^|[,\s])(\d+)-\d+(?=$|[,\s])/g), (match) => match[1]))];
                    const badges = cell.badges ?? [];
                    const content = <>
                      {showChangeBadges && badges.length > 0 && <span className="timetable-badges" aria-hidden="true">{badges.slice(0, 1).map(badge => <small key={badge} className="timetable-status-badge" data-status={badge}>{lessonBadgeLabel(badge)}{badges.length > 1 && <span className="timetable-extra-status">+{badges.length - 1}</span>}</small>)}</span>}
                      <strong className="timetable-lesson-subject">{classFirst ? classLabel : cell.subject}</strong>
                      {audience === "class" ? (cell.teacher && <span className="timetable-lesson-secondary">{cell.teacher}</span>) : <>
                        <span className="timetable-lesson-secondary">{classFirst ? cell.subject : classLabel}</span>
                      </>}

                      {!showChangeBadges && showFreePeriods && cell.room && <small className="timetable-lesson-meta">{cell.room}</small>}
                      {!showChangeBadges && mode === "weekly" && !time && lessonTime(cell) && <small className="timetable-lesson-meta timetable-varying-time">{cell.start}~{cell.end}</small>}
                      {!showChangeBadges && current(cell, column.date) && <small className="timetable-current-label">진행 중</small>}
                      {!showChangeBadges && (cell.blocked || cell.changed) && <small className="timetable-lesson-state">{cell.blocked || "변경 수업"}</small>}
                    </>;
                    const attributes = { className: "official-lesson", "data-kind": cell.kind, "data-subject-color": cell.kind === "subject" ? subjectColor(cell.subject) : undefined, "data-grade": classFirst && grades.length === 1 ? grades[0] : undefined, "data-blocked": cell.blocked ? "" : undefined, "data-current": current(cell, column.date) && !badges.includes("미실시") ? "" : undefined, "data-cancelled": badges.includes("미실시") ? "" : undefined, "data-changed": cell.changed || badges.length > 0 ? "" : undefined, "data-operation-kind": badges[0] };
                    return showChangeBadges ? <button type="button" {...attributes} key={cell.id} aria-label={[dateLabel(column.date), period + "교시", cell.classes, cell.subject, ...badges.map(lessonBadgeLabel), ...(current(cell, column.date) && !badges.includes("미실시") ? ["진행 중"] : []), "상세 보기"].join(" ")} onClick={() => setDetail({ cell, history, date: column.date, notice: column.notice })}>{content}</button> : <div {...attributes} key={cell.id}>{content}</div>;
                  })}
                </td>;
              })}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    {!sheet && panel}
    {(sheet || (showChangeBadges && detail)) && <Modal
      open presentation="sheet" onOpenChange={open => { if (!open) closeLevel(); }}
      title={!detail ? "요일별 수업" : detail.cell ? detail.cell.subject + " · " + detail.cell.period + "교시" : "일과 운영 안내"}
      description={detail ? dateLabel(detail.date) : sheet?.description}
      onCloseAutoFocus={sheet?.onCloseAutoFocus}>
      {sheet && <div hidden={!!detail}>{panel}</div>}
      {detail?.cell && <dl className="timetable-lesson-detail" ref={lessonDetails} tabIndex={-1}>
        <dt>학급</dt><dd>{detail.cell.classes || "—"}</dd>
        <dt>교사</dt><dd>{detail.cell.teacher || "—"}</dd>
        <dt>수업 시간</dt><dd>{detail.cell.start && detail.cell.end ? detail.cell.start + "–" + detail.cell.end : "미설정"}</dd>
        {detail.cell.room && <><dt>장소</dt><dd>{detail.cell.room}</dd></>}
        {!!detail.cell.badges?.length && <><dt>상태</dt><dd>{detail.cell.badges.map(lessonBadgeLabel).join(" · ")}</dd></>}
        {detail.cell.blocked && <><dt>사유</dt><dd>{detail.cell.blocked}</dd></>}
      </dl>}
      {!!detail?.history?.length && <section className="timetable-original-lessons">
        <h3>기존 수업 · 변경 이력</h3>
        <ul>{detail.history.map(old => <li key={old.id}><s>{old.classes} · {old.subject}</s>{old.teacher && <span> · {old.teacher}</span>}{old.blocked && <small>{old.blocked}</small>}</li>)}</ul>
      </section>}
      {detail?.notice && detail.notice !== detail.cell?.blocked && <p className="timetable-detail-notice">{detail.notice}</p>}
    </Modal>}
    </>
  );
}
