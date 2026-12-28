"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, FolderOpen, RotateCcw, Rows3, Save, Sheet, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DynamicTableEditor } from "@/components/ui/dynamic-table";
import { confirmDialog } from "@/components/ui/feedback-dialog";
import { PageToolbar, ToolbarGroup } from "@/components/ui/page-toolbar";
import { ReaderViewSegment } from "@/components/features/reader-controls";
import { sampleTable } from "./sample";
import type { LabSession, RowAction } from "./runtime";
import "./sheet-lab.css";

const storageKey = "eduplan:sheet-lab:example:v1";
const modes = [{ value: "ieum", label: "이음 시트" }, { value: "original", label: "기존 표" }] as const;
type Mode = (typeof modes)[number]["value"];

export function SheetLab() {
  const [mode, setMode] = useState<Mode>("ieum");
  const [table, setTable] = useState(sampleTable);
  const [revision, setRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [address, setAddress] = useState("A1");
  const host = useRef<HTMLDivElement>(null);
  const session = useRef<LabSession | null>(null);
  const snapshot = useRef<string | null | undefined>(undefined);
  const ieum = mode === "ieum";

  useEffect(() => {
    if (!ieum) return;
    let cancelled = false;
    void import("./runtime").then(({ openSheet }) => {
      if (cancelled || !host.current) return;
      if (snapshot.current === undefined) {
        try {
          snapshot.current = localStorage.getItem(storageKey);
          if (snapshot.current) setStatus("저장본을 열었어요.");
        } catch {
          snapshot.current = null;
          setStatus("브라우저 저장소를 사용할 수 없어요.");
        }
      }
      session.current = openSheet(host.current, snapshot.current, () => {
        setDirty(true);
        setStatus("");
      }, setAddress);
      setReady(true);
    }).catch(() => {
      if (cancelled) return;
      setFailed(true);
      setStatus("시트를 열 수 없어요. 예시 복원으로 다시 시작하세요.");
    });
    return () => {
      cancelled = true;
      session.current?.dispose();
      session.current = null;
    };
  }, [ieum, revision]);

  async function save() {
    const active = session.current;
    if (!active) return;
    try {
      const json = await active.snapshot();
      if (session.current !== active) return;
      localStorage.setItem(storageKey, json);
      snapshot.current = json;
      setDirty(false);
      setStatus("이 브라우저에 저장했어요.");
    } catch {
      setStatus("저장하지 못했어요. 편집 상태와 브라우저 저장 공간을 확인하세요.");
    }
  }
  function rows(action: RowAction) {
    if (session.current) setStatus(session.current.act(action));
  }
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const active = session.current;
      if (!active || event.isComposing || event.defaultPrevented || document.querySelector('[role="alertdialog"]')) return;
      if ((event.ctrlKey || event.metaKey) && event.code === "KeyS" && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        void save();
      } else if (event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && !active.editing() &&
        (event.key === "ArrowUp" || event.key === "ArrowDown") &&
        !(event.target instanceof Element && event.target.closest("input,textarea,select,[role=dialog],[role=listbox]"))) {
        event.preventDefault();
        event.stopPropagation();
        rows(event.key === "ArrowUp" ? "up" : "down");
      }
    }
    function guard(event: BeforeUnloadEvent) {
      if (!dirty && !session.current?.editing()) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeunload", guard);
    };
  }, [dirty]);

  async function choose(next: Mode) {
    if (mode === next) return;
    try {
      if (session.current) snapshot.current = await session.current.snapshot();
      setStatus("");
      setReady(false);
      setFailed(false);
      setMode(next);
    } catch {
      setStatus("셀 입력을 마치고 전환하세요.");
    }
  }

  async function reopen(example: boolean) {
    try {
      const data = example ? null : localStorage.getItem(storageKey);
      if (!example && !data) return setStatus("아직 저장한 시트가 없어요.");
      if ((dirty || session.current?.editing()) && !await confirmDialog({
        title: example ? "처음 예시로 돌아갈까요?" : "마지막 저장본을 열까요?",
        description: "이음 시트에서 저장하지 않은 변경 사항은 사라져요. 저장본은 유지돼요.",
        confirmLabel: example ? "예시 복원" : "다시 열기",
      })) return;
      snapshot.current = data;
      setReady(false);
      setFailed(false);
      setDirty(false);
      setStatus(example ? "처음 예시를 열었어요." : "저장본을 열었어요.");
      setRevision(n => n + 1);
    } catch {
      setStatus("브라우저 저장소를 읽지 못했어요.");
    }
  }

  return <main className="sheet-lab">
    <header className="sheet-lab-heading">
      <PageToolbar>
        <ToolbarGroup>
          <Sheet className="text-emerald-600" aria-hidden="true" />
          <h1 className="font-semibold">국어 교수학습계획</h1>
          <span className="text-xs text-muted-foreground">비교용 예시</span>
        </ToolbarGroup>
        <ReaderViewSegment<Mode> variant="page" label="편집기 선택" options={modes} value={mode} onChange={choose} />
        {ieum && <ToolbarGroup className="sheet-lab-file">
          <Button variant="ghost" size="sm" onClick={() => reopen(true)}><RotateCcw />예시 복원</Button>
          <Button variant="outline" size="sm" onClick={() => reopen(false)}><FolderOpen />다시 열기</Button>
          <Button size="sm" onClick={save} disabled={!ready} title="이 브라우저에 저장 (Ctrl+S)"><Save />저장</Button>
        </ToolbarGroup>}
      </PageToolbar>
    </header>
    {ieum ? <>
      <section className="sheet-lab-actions" aria-label="선택 범위와 행 작업"
        onMouseDown={event => { if (event.target instanceof Element && event.target.closest("button")) event.preventDefault(); }}>
        <output aria-label="선택 범위">{address}</output>
        <ToolbarGroup>
          <Button variant="ghost" size="sm" disabled={!ready} title="선택 행 위로 (Alt+↑)" onClick={() => rows("up")}><ArrowUp />행 위로</Button>
          <Button variant="ghost" size="sm" disabled={!ready} title="선택 행 아래로 (Alt+↓)" onClick={() => rows("down")}><ArrowDown />행 아래로</Button>
          <Button variant="ghost" size="sm" disabled={!ready} onClick={() => rows("insert")}><Rows3 />아래 삽입</Button>
          <Button variant="ghost" size="sm" disabled={!ready} onClick={() => rows("delete")}><Trash2 />행 삭제</Button>
        </ToolbarGroup>
        <span className="sheet-lab-state text-xs text-muted-foreground" role="status">
          {status || (dirty ? "저장 전" : "이 브라우저에만 저장")}
        </span>
      </section>
      <div className="sheet-lab-stage">
        <div className="sheet-lab-host" ref={host} />
        {!ready && <p className="sheet-lab-loading">{failed ? "시트를 열지 못했어요." : "시트를 여는 중…"}</p>}
      </div>
    </> : <div className="sheet-lab-old">
      <DynamicTableEditor mode="write" table={table} frameless allowRows onChange={setTable} />
    </div>}
    <footer className="sheet-lab-info text-xs text-muted-foreground">
      <span>{ieum ? "Alt + ↑↓ 행 이동　·　Ctrl + Z 실행 취소　·　E열에서 코드나 설명 검색　·　실제 학교 자료 입력 금지" :
        "같은 예시로 시작해요. 기존 표의 변경은 이 창에서만 유지돼요."}</span>
      <a href="/licenses/eduplan-sheet-lab.txt" target="_blank" rel="noreferrer">이음오피스 · Univer 라이선스</a>
    </footer>
  </main>;
}
