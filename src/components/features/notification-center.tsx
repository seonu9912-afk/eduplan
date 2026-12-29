"use client";
import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { Bell, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { menuIcons } from "@/components/ui/menu-icons";
import { Empty } from "@/components/common";
import type { Context } from "@/lib/models";
import type { PublishedChange } from "@/lib/published-changes";
import { submissionAlertLabels, submissionScopeLabel } from "@/lib/teaching-submissions";
import { reminderId, type NotificationFeed, useNotificationFeed } from "./published-changes";
import { ReaderViewSegment } from "./reader-controls";
import "./school-operations.css";

const labels = { calendar: "학사일정", plans: "업무계획", timetable: "시간표", tasks: "할 일", teaching: "수업·평가" };
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric",
});
function date(value: string) {
  const parsed = new Date(value.length === 10 ? value + "T00:00:00+09:00" : value);
  return Number.isNaN(parsed.getTime()) ? value : dateFormat.format(parsed);
}

type Entry = {
  id: string;
  domain: keyof typeof labels;
  title: string;
  body: string;
  href: string;
  at?: string;
  change?: PublishedChange;
};

function entries(c: Context, feed: NotificationFeed): Entry[] {
  const base = `/app/${c.workspace.id}`;
  const year = c.year?.year;
  const rows: Entry[] = feed.operations.map(n => {
    const domain = n.task_id ? "tasks" : n.request_id ? "calendar" : "timetable";
    const targetYear = c.years.find(y => y.id === n.academic_year_id)?.year ?? year;
    return { id: n.id, domain, title: n.title, body: n.body, at: n.created_at,
      href: `${base}/${domain}?year=${targetYear}` + (n.task_id ? `&task=${n.task_id}#my-tasks` : "") };
  });
  for (const change of feed.items) {
    rows.push({
      id: change.id, domain: change.domain, title: `${labels[change.domain]} 변경`,
      body: `${date(change.startsOn)}부터 적용`, at: change.publishedAt, change,
      href: `${base}/${change.domain}?year=${year}&date=${change.startsOn}`,
    });
  }
  rows.sort((a, b) => Number(!!b.change?.related) - Number(!!a.change?.related) ||
    (b.at ?? b.change?.startsOn ?? "").localeCompare(a.at ?? a.change?.startsOn ?? ""));
  return [...feed.reminders.map(n => ({
    id: reminderId(n), domain: "teaching" as const, title: submissionAlertLabels[n.kind],
    at: n.due_date ?? undefined,
    body: [`${n.grade}학년 ${n.subject_name}`, submissionScopeLabel(n.scope), n.note].filter(Boolean).join(" · "),
    href: `${base}/teaching?year=${year}&submissionCourse=${n.course_id}`,
  })), ...rows];
}

function Changes({ change }: { change: PublishedChange }) {
  const [limit, setLimit] = useState(30);
  return <>
    <ul className="notification-diff">
      {change.rows.slice(0, limit).map((row, i) => <li key={i}>
        <strong>{row.title}</strong> <small>{row.before === undefined ? "추가" : row.after === undefined ? "삭제" : "변경"}{row.related && " · 나의 수업"}</small>
        {row.before !== undefined && <p>이전 · {row.before}</p>}
        {row.after !== undefined && <p>변경 후 · {row.after}</p>}
        {row.before !== undefined && row.before === row.after && <p>세부 정보 변경</p>}
      </li>)}
    </ul>
    {limit < change.rows.length && <Button variant="link" onClick={() => setLimit(n => n + 30)}>
      변경 내역 더 보기 ({limit}/{change.rows.length})
    </Button>}
  </>;
}

type Props = {
  context: Context;
  feed: NotificationFeed;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>, afterConfirm: () => void) => void;
};

export function NotificationCenter({ context, feed, onNavigate }: Props) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [expanded, setExpanded] = useState<string[]>([]);
  const visible = entries(context, feed).filter(n => filter === "all" || feed.unread.has(n.id) || expanded.includes(n.id));
  return (
    <section className="notification-center">
      {!onNavigate && <h1 className="ep-page-toolbar-title">내 알림</h1>}
      <div className="notification-filter">
        <ReaderViewSegment<"all" | "unread"> label="알림 필터" variant="page" value={filter}
          options={[{ value: "all", label: "전체" }, { value: "unread", label: "읽지 않음" }]}
          onChange={value => { if (value !== filter) { setFilter(value); setExpanded([]); } }} />
        <Button variant="link" disabled={feed.loading || !feed.unread.size}
          onClick={() => { setExpanded([]); feed.markRead(); }}>모두 읽음</Button>
      </div>
      <ul className="notification-list">
        {visible.map(item => {
          const Icon = menuIcons[item.domain];
          const unread = feed.unread.has(item.id);
          return <li key={item.id} className="notification-card" data-unread={unread || undefined}>
            <Icon aria-hidden="true" size={21} />
            <div className="notification-content">
              <div className="notification-heading">
                <h2>{item.title}{item.change?.related && " · 나의 수업"}
                  {unread && <span className="sr-only"> (읽지 않음)</span>}
                </h2>
                {item.at && <time dateTime={item.at}>{date(item.at)}{item.domain === "teaching" ? " 마감" : item.change ? " 공개" : ""}</time>}
              </div>
              <p>{item.body}</p>
              {item.change && <Disclosure compact label={`변경 내역 ${item.change.rows.length}건`}
                open={expanded.includes(item.id)}
                onToggle={event => {
                  const open = event.currentTarget.open;
                  setExpanded(old => open ? [...new Set([...old, item.id])] : old.filter(id => id !== item.id));
                  if (open) feed.markRead(item.id);
                }}>
                {expanded.includes(item.id) && <Changes change={item.change} />}
              </Disclosure>}
              <Link href={item.href} prefetch={false} data-guarded-navigation={onNavigate ? "" : undefined} className="notification-link"
                onClick={event => {
                  const mark = () => feed.markRead(item.id);
                  if (onNavigate) onNavigate(event, mark);
                  else mark();
                }}>
                {labels[item.domain]} 열기 <ChevronRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </li>;
        })}
      </ul>
      {feed.loading && <p role="status">변경 내역을 확인하고 있습니다.</p>}
      {feed.failed && <p role="alert">공개 계획 변경 내역을 불러오지 못했습니다.</p>}
      {!visible.length && !feed.failed && !feed.loading && <div className="notification-empty" role="status">
        {onNavigate ? <><Bell size={18} aria-hidden="true" /> 확인할 새 알림이 없습니다.</> :
          <Empty icon={<Bell />} title="확인할 새 알림이 없습니다." description="새 업무와 공개 계획 변경 사항이 이곳에 표시됩니다." />}
      </div>}
    </section>
  );
}

export function StandaloneNotificationCenter({ context }: Pick<Props, "context">) {
  const feed = useNotificationFeed(context);
  return <NotificationCenter context={context} feed={feed} />;
}
