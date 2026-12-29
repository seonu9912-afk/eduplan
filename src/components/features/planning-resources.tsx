"use client";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { Disclosure } from "@/components/ui/disclosure";
import { useEditGuard } from "@/lib/device-session";
import { canPlan } from "@/lib/planning-completion";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { ListTable } from "@/components/ui/workspace-content";
import { ReaderViewSegment } from "./reader-controls";
import { Plus, CalendarDays, Clock, RotateCcw, ChevronRight, Pencil } from "lucide-react";
import { seoulClock } from "@/lib/school-operations";
import {
  applyBell,
  removeBell,
  saveBell,
  saveRoom,
} from "@/app/planning-actions";
import {
  emptyResources,
  shortenedSchedules,
  unresolvedReferences,
  type BellRow,
  type ReferenceLink,
  type ShortenedInput,
} from "@/lib/planning-resources";
import type { Context } from "@/lib/models";
import type { TimetableDocument } from "@/lib/timetable-bridge";

function BellPreview({ rows }: { rows: readonly BellRow[] }) {
  return (
    <div className="tt-special-preview">
      <ListTable aria-label="특별 시정표 시간">
        <thead><tr><th scope="col">구분</th><th scope="col">시작</th><th scope="col">종료</th></tr></thead>
        <tbody>{rows.map((row, index) => (
          <tr key={index}><td>{row.label}</td><td>{row.start}</td><td>{row.end}</td></tr>
        ))}</tbody>
      </ListTable>
    </div>
  );
}

export function PlanningResources({
  context: c,
  document: doc,
  onLinks,
  section = "all",
}: {
  context: Context;
  document: TimetableDocument;
  onLinks: (links: ReferenceLink[]) => void;
  section?: "all" | "settings" | "operations";
}) {
  const router = useRouter(),
    [pending, startTransition] = useTransition(),
    [message, setMessage] = useState("");
  const [links, setLinks] = useState<Record<string, string>>({}),
    [room, setRoom] = useState(""),
    [editingRoom, setEditingRoom] = useState<{ id: string; name: string } | null>(null);
  const resources = c.operations?.resources ?? emptyResources(),
    missing = unresolvedReferences(c, doc),
    canWrite = canPlan(c, "timetable");
  const [name, setName] = useState("단축수업"),
    [kind, setKind] = useState("shortened"),
    [schedule, setSchedule] = useState("");
  const [dialog, setDialog] = useState<"create" | "apply" | "detail" | null>(null);
  const [optionIndex, setOptionIndex] = useState(0);
  const [dialogMessage, setDialogMessage] = useState("");
  const year = c.year?.year ?? doc.year;
  const minDate = `${year}-03-01`, maxDate = new Date(Date.UTC(year+1,2,0)).toISOString().slice(0,10);
  const today = seoulClock(new Date()).date;
  const selectedBell = resources.bells.find(b=>b.id===schedule);
  const applications = resources.applications.filter(a=>a.starts_on<=maxDate&&a.ends_on>=minDate).sort((a,b)=>a.starts_on.localeCompare(b.starts_on)||a.ends_on.localeCompare(b.ends_on));
  const kindLabels: Record<string,string> = {shortened:"단축수업",exam:"시험",event:"학교 행사",vacation:"방학식",temporary:"임시"};
  const closeDialog = () => { if(!pending){setDialog(null);setDialogMessage("");} };
  const openApply = (id:string) => {setSchedule(id);const date=today>=minDate&&today<=maxDate?today:minDate;setStart(date);setEnd(date);setReason("");setDialogMessage("");setDialog("apply");};
  const [start, setStart] = useState(`${c.year?.year}-03-02`),
    [end, setEnd] = useState(`${c.year?.year}-03-02`),
    [reason, setReason] = useState("");
  const [v, setV] = useState<ShortenedInput>({
    start: "09:00",
    lessonEnd: "14:30",
    dismissal: "14:40",
    periods: 6,
    lesson: 45,
    minLesson: 30,
    break: 10,
    minBreak: 5,
    lunchAfter: 4,
    lunch: 50,
    closing: 10,
    step: 5,
  });
  const [inputDirty, setInputDirty] = useState(false);
  useEditGuard("planning-resources", inputDirty || pending);
  const result = shortenedSchedules(v);
  const execute = (
    task: () => Promise<{ ok: boolean; error?: string }>,
    success: string,
    afterSuccess?: () => void,
    inDialog = false,
  ) =>
    startTransition(async () => {
      try {
        const r = await task();
        const status = r.ok ? success : (r.error ?? "저장하지 못했습니다.");
        if(inDialog&&!r.ok)setDialogMessage(status);else setMessage(status);
        if (r.ok) {
          if(!inDialog)setInputDirty(false);
          afterSuccess?.();
          router.refresh();
        }
      } catch {
        (inDialog?setDialogMessage:setMessage)("요청을 완료하지 못했습니다. 현재 입력은 유지됩니다.");
      }
    });
  return (
    <section
      className="planning-resources"
    >
      <div hidden={section === "operations"} className="tt-resource-section" onChangeCapture={()=>setInputDirty(true)}>
      {missing.length > 0 && <Disclosure
        open={true}
        label={
          <>
            <strong>공통 자료 연결</strong>
            {missing.length > 0 && ` · 미연결 ${missing.length}개`}
          </>
        }
      >
        <p>
          학급·과목·교원은 학교 공통 목록을 사용합니다. 기존 자료의 연결은
          담당자가 선택하며, 연결 전 원본과 변환 관계를 보존합니다.
        </p>
        <p>
          <Link href={`/app/${c.workspace.id}/settings?year=${c.year?.year}`}>
            학교·과목 설정
          </Link>{" "}
          ·{" "}
          <Link href={`/app/${c.workspace.id}/teachers?year=${c.year?.year}`}>
            교원 명부
          </Link>
        </p>
        {missing.map((row) => (
          <label className="field" key={`${row.kind}:${row.id}`}>
            <span>
              {row.kind === "subject"
                ? "과목"
                : row.kind === "teacher"
                  ? "교원"
                  : "특별실"}{" "}
              · {row.label}
            </span>
            <select
              disabled={!canWrite || pending}
              value={links[`${row.kind}:${row.id}`] ?? ""}
              onChange={(e) =>
                setLinks({
                  ...links,
                  [`${row.kind}:${row.id}`]: e.target.value,
                })
              }
            >
              <option value="">공통 목록에서 직접 연결</option>
              {row.choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {missing.length > 0 && canWrite && (
          <Button
            disabled={
              pending || missing.some((r) => !links[`${r.kind}:${r.id}`])
            }
            onClick={() => {
              onLinks(
                missing.map((r) => ({
                  kind: r.kind,
                  legacyId: r.id,
                  targetId: links[`${r.kind}:${r.id}`],
                })),
              );
              setInputDirty(false);
              setMessage(
                "연결을 편집안에 적용했습니다. ‘학교에 저장’하면 수업 배정과 함께 저장됩니다.",
              );
            }}
          >
            선택한 연결 적용
          </Button>
        )}
      </Disclosure>}
      <section className="tt-room-workbench">
        <div className="tt-room-heading"><h3>특별실 목록</h3><span>{resources.rooms.length}개</span></div>
        {resources.rooms.length ? (
          <ul className="tt-room-list">
            {resources.rooms.map((r) => (
              <li key={r.id}>
                <span>{r.name}</span>
                {canWrite && (
                  <button
                    type="button"
                    className="tt-icon"
                    aria-label={`${r.name} 이름 수정`}
                    title="이름 수정"
                    disabled={pending}
                    onClick={() => setEditingRoom({ id: r.id, name: r.name })}
                  >
                    <Pencil size={13} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="tt-caption">등록된 특별실이 없습니다.</p>
        )}
        {canWrite && editingRoom && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingRoom.name.trim()) return;
              execute(
                () =>
                  saveRoom({
                    workspaceId: c.workspace.id,
                    id: editingRoom.id,
                    name: editingRoom.name,
                  }),
                "특별실 이름을 수정했습니다.",
                () => setEditingRoom(null),
              );
            }}
            className="inline-form"
          >
            <label>
              <input
                aria-label="수정할 특별실 이름"
                required
                maxLength={70}
                value={editingRoom.name}
                onChange={(e) =>
                  setEditingRoom({ ...editingRoom, name: e.target.value })
                }
              />
            </label>
            <Button size="sm" disabled={pending || !editingRoom.name.trim()}>
              이름 저장
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => setEditingRoom(null)}
            >
              취소
            </Button>
          </form>
        )}
        {canWrite && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              execute(
                () =>
                  saveRoom({
                    workspaceId: c.workspace.id,
                    id: null,
                    name: room,
                  }),
                "특별실을 등록했습니다.",
                ()=>setRoom(""),
              );
            }}
            className="inline-form"
          >
            <label>
              <input
                aria-label="특별실 이름"
                placeholder="특별실 이름"
                required
                maxLength={70}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              />
            </label>
            <Button disabled={pending || !room.trim()}>특별실 등록</Button>
          </form>
        )}
      </section>
      </div>
      {section !== "settings" && <div className="tt-special-workbench">
        <section className="tt-special-section">
          <div className="tt-special-heading"><div><h3>등록된 특별 시정표</h3><small>{resources.bells.length}개 · 학교 공통</small></div>{canWrite&&<Button disabled={pending} onClick={()=>{setName("단축수업");setKind("shortened");setOptionIndex(0);setDialogMessage("");setDialog("create");}}><Plus size={16}/> 시정표 만들기</Button>}</div>
          {resources.bells.length ? <div className="tt-special-list">{resources.bells.map(b=>{
            const lessons=b.rows.filter(r=>r.type==="lesson"), first=lessons[0],last=lessons.at(-1);
            return <div key={b.id} className="tt-special-row"><button type="button" className="tt-special-name" onClick={()=>{setSchedule(b.id);setDialogMessage("");setDialog("detail");}}><Clock size={17}/><span><strong>{b.name}</strong><small>{kindLabels[b.kind]??b.kind} · {lessons.length}교시{first&&last?" · "+first.start+"~"+last.end:""}</small></span><ChevronRight size={16}/></button>{canWrite&&<Button size="sm" variant="outline" disabled={pending||!c.year} onClick={()=>openApply(b.id)}><CalendarDays size={14}/> 기간 적용</Button>}</div>;
          })}</div>:<p className="tt-special-empty">등록된 특별 시정표가 없습니다. 필요한 일과표를 만들어 재사용할 수 있습니다.</p>}
        </section>
        <section className="tt-special-section">
          <div className="tt-special-heading"><div><h3>적용 기간</h3><small>{year}학년도 · {applications.length}건</small></div></div>
          {applications.length?<div className="tt-table-scroll"><table className="tt-table tt-special-applications"><thead><tr><th>적용 기간</th><th>시정표</th><th>사유</th><th>상태</th>{canWrite&&<th>관리</th>}</tr></thead><tbody>{applications.map(a=><tr key={a.id}><td>{a.starts_on}{a.starts_on!==a.ends_on?" ~ "+a.ends_on:""}</td><td>{resources.bells.find(b=>b.id===a.schedule_id)?.name??"원본 확인 필요"}</td><td>{a.reason}</td><td>{today<a.starts_on?"예정":today>a.ends_on?"종료":"적용 중"}</td>{canWrite&&<td><Button size="sm" variant="outline" disabled={pending} onClick={async ()=>{if((await confirmDialog("이 특별 시정표의 적용을 해제할까요? 적용 이력은 보존됩니다.")))execute(()=>removeBell({workspaceId:c.workspace.id,id:a.id}),"특별 시정표 적용을 해제했습니다. 해제 이력은 보존됩니다.");}}><RotateCcw size={14}/> 해제</Button></td>}</tr>)}</tbody></table></div>:<p className="tt-special-empty">해당 학년도에 적용된 특별 시정표가 없습니다.</p>}
          <p className="tt-caption">기간이 끝나면 기본 시정표로 돌아갑니다. 요일 교체는 학사일정에서 관리하며, 수업 운영 시간과 교육과정 인정 시수는 구분합니다.</p>
        </section>
        <Drawer open={dialog!==null} onOpenChange={open=>{if(!open)closeDialog();}} size="md" trackFormChanges={dialog!=="detail"} title={dialog==="create"?"특별 시정표 만들기":dialog==="apply"?"특별 시정표 기간 적용":selectedBell?.name??"시정표 상세"} description={dialog==="create"?"목표 종료 시각과 수업·휴식 조건으로 일과표를 계산합니다.":dialog==="apply"?"선택한 기간에만 특별 시정표를 적용합니다.":"저장된 시정표의 교시별 운영 시간입니다."}>
          {dialog==="detail"&&selectedBell&&<div className="tt-special-modal"><BellPreview rows={selectedBell.rows}/>{canWrite&&<Button disabled={pending||!c.year} onClick={()=>openApply(selectedBell.id)}>기간 적용</Button>}</div>}
          {dialog==="create"&&<div className="tt-special-modal">
            <div className="form-two"><label>시정표 이름<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label>유형<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(kindLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
            <div className="form-stack tt-special-form-grid">{([["start","첫 수업 시작"],["lessonEnd","마지막 수업 종료 목표"],["dismissal","학생 귀가 목표"]] as const).map(([key,label])=><label key={key}>{label}<input type="time" value={v[key]} onChange={e=>{setV({...v,[key]:e.target.value});setOptionIndex(0);}}/></label>)}{([["periods","운영 교시",1,12],["lesson","수업 시간(분)",1,120],["break","쉬는 시간(분)",0,60],["lunchAfter","점심 직전 교시(0=없음)",0,12],["lunch","점심시간(분)",0,180],["closing","종례·귀가 준비(분)",0,120]] as const).map(([key,label,min,max])=><label key={key}>{label}<input type="number" min={min} max={max} value={v[key]} onChange={e=>{setV({...v,[key]:Number(e.target.value)});setOptionIndex(0);}}/></label>)}</div>
            <details className="tt-special-advanced"><summary>세부 계산 조건</summary><div className="form-stack tt-special-form-grid">{([["minLesson","최소 수업 시간(분)",1,120],["minBreak","최소 쉬는 시간(분)",0,60],["step","수업 조정 단위(분)",1,15]] as const).map(([key,label,min,max])=><label key={key}>{label}<input type="number" min={min} max={max} value={v[key]} onChange={e=>{setV({...v,[key]:Number(e.target.value)});setOptionIndex(0);}}/></label>)}</div></details>
            {result.error&&<p role="alert" className="tt-server-error">{result.error}</p>}
            {result.options.length>0&&<>
              <ReaderViewSegment variant="page" label="계산 대안"
                options={result.options.map((o,i)=>({value:String(i),label:o.priority}))}
                value={String(optionIndex)} onChange={index=>setOptionIndex(Number(index))}/>
              {(()=>{const o=result.options[optionIndex]??result.options[0];return <><p className="tt-caption">수업 {o.lesson}분 · 쉬는 시간 {o.break}분 · 귀가 {o.dismissal}</p><BellPreview rows={o.rows}/><Button disabled={pending||!name.trim()} onClick={()=>execute(()=>saveBell({workspaceId:c.workspace.id,name,kind,rows:o.rows}),"시정표를 저장했습니다. 목록에서 적용 기간을 지정할 수 있습니다.",()=>{setDialog(null);setDialogMessage("");},true)}>시정표 저장</Button></>})()}</>}
          </div>}
          {dialog==="apply"&&<form className="form-stack tt-special-modal" onSubmit={e=>{e.preventDefault();if(!c.year||!schedule||start<minDate||end>maxDate||end<start||!reason.trim())return;execute(()=>applyBell({workspaceId:c.workspace.id,yearId:c.year!.id,schedule,start,end,reason}),"특별 시정표 적용 기간을 저장했습니다.",()=>{setDialog(null);setDialogMessage("");},true);}}>
            <label>시정표<select required value={schedule} onChange={e=>setSchedule(e.target.value)}>{resources.bells.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <div className="form-two"><label>적용 시작<input required type="date" min={minDate} max={maxDate} value={start} onChange={e=>{setStart(e.target.value);if(end<e.target.value)setEnd(e.target.value);}}/></label><label>적용 종료<input required type="date" min={start} max={maxDate} value={end} onChange={e=>setEnd(e.target.value)}/></label></div>
            <label>적용 사유<input required maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
            {applications.some(a=>a.starts_on<=end&&a.ends_on>=start)&&<p className="tt-server-error" role="alert">이미 적용된 특별 시정표와 기간이 겹칩니다. 기존 적용 기간을 먼저 확인하세요.</p>}
            <Button type="submit" disabled={pending||!schedule||!reason.trim()||!start||!end||start<minDate||end>maxDate||end<start||applications.some(a=>a.starts_on<=end&&a.ends_on>=start)}>기간에 적용</Button>
          </form>}
          {dialogMessage&&<p role="alert" className="tt-server-error">{dialogMessage}</p>}
        </Drawer>
      </div>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
