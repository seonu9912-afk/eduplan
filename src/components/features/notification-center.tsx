"use client";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, useMutation, InlineNotice } from "@/components/common";
import { markOperationRead } from "@/app/operations-actions";
import type { Context } from "@/lib/models";
import {submissionAlertLabels,submissionScopeLabel} from "@/lib/teaching-submissions";
import { PublishedChanges, type PublishedChangesState } from "./published-changes";
import "./school-operations.css";
export function NotificationCenter({ context: c, onNavigate, changes }: { context: Context; onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => boolean; changes?: PublishedChangesState }) {
  const m = useMutation();
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const items = (c.operations?.notifications ?? []).filter((n) => !n.read_at && !confirmed.includes(n.id));
  const reminders=c.teachingDeadlines?.alerts??[];
  return (
    <section className="notification-center">
      {!onNavigate && <h1 className="ep-page-toolbar-title">내 알림</h1>}
      <ul className="notification-list">
        {reminders.map(n=><li className="notification-card" key={`teaching:${n.course_id}:${n.scope}`}>
          <div className="notification-content"><div className="notification-heading"><h2>{submissionAlertLabels[n.kind]}</h2>{n.due_date&&<time dateTime={n.due_date}>{n.due_date}</time>}</div>
          <p>{n.grade}학년 {n.subject_name} · {submissionScopeLabel(n.scope)}</p>{n.note&&<p>{n.note}</p>}</div>
          <div className="notification-actions"><Button asChild variant="ghost" size="sm"><Link href={`/app/${c.workspace.id}/teaching?year=${c.year?.year}&submissionCourse=${n.course_id}`} onClick={event=>{if(onNavigate&&!onNavigate(event))event.preventDefault();}}>수업·평가 열기</Link></Button></div>
        </li>)}
        {items.map((n) => (
          <li className="notification-card" key={n.id}>
            <div className="notification-content">
              <div className="notification-heading">
                <h2>{n.title}</h2>
                <time dateTime={n.created_at}>
                  {new Date(n.created_at).toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </div>
              <p>{n.body}</p>
            </div>
            <div className="notification-actions">
              <Button asChild variant="ghost" size="sm">
                <Link
                  href={n.task_id ? `/app/${c.workspace.id}/tasks?year=${c.year?.year}&task=${n.task_id}#my-tasks`
                    : `/app/${c.workspace.id}/${n.request_id ? "calendar" : "timetable"}?year=${c.years.find(y=>y.id===n.academic_year_id)?.year??c.year?.year}`}
                  onClick={(event) => { if (onNavigate && !onNavigate(event)) event.preventDefault(); }}
                >
                  {n.task_id ? "할 일 열기" : n.request_id ? "학사일정 열기" : "시간표 열기"}
                </Link>
              </Button>
              <Button variant="outline" size="sm" disabled={m.pending} onClick={() => m.execute(
                () => markOperationRead({ workspaceId: c.workspace.id, id: n.id }),
                () => setConfirmed((old) => [...old, n.id]),
                "",
              )}>확인<span className="sr-only"> · {n.title}</span></Button>
            </div>
          </li>
        ))}
      </ul>
      {changes && <PublishedChanges context={c} state={changes} onNavigate={onNavigate} />}
      {!items.length && !reminders.length && !changes?.items.length && <div className="notification-empty" role="status">
        {onNavigate ? <><Bell size={18} aria-hidden="true" /> 확인할 새 알림이 없습니다.</> :
          <Empty icon={<Bell />} title="확인할 새 알림이 없습니다." description="새 업무와 공개 계획 변경 사항이 이곳에 표시됩니다." />}
      </div>}
      <InlineNotice mutation={m} />
    </section>
  );
}
