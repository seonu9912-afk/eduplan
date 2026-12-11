"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceSidebar } from "./workspace-content";
import { SearchField } from "./search-field";

export type TeacherChoice = { id: string; label: string; subject?: string; summary?: string };

/** A single selection and navigation pattern for teacher-focused workspaces. */
export function TeacherWorkspace({ teachers, value, onChange, children, detail, noun = "교원", searchPlaceholder = "이름·교과 검색", compactMobile = false }: {
  teachers: readonly TeacherChoice[];
  value: string;
  onChange: (id: string) => void;
  children: ReactNode;
  detail?: string;
  noun?: string;
  searchPlaceholder?: string;
  compactMobile?: boolean;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const matching = teachers.filter(t => (t.label + " " + (t.subject ?? "")).toLocaleLowerCase().includes(query));
  const selected = teachers.find(t => t.id === value);
  const index = matching.findIndex(t => t.id === value);
  const move = (direction: number) => {
    const next = matching[index + direction];
    if (next) onChange(next.id);
  };
  return (
    <div className={`ep-teacher-workspace${compactMobile?" ep-teacher-compact-mobile":""}`}>
      <WorkspaceSidebar className="ep-teacher-list" aria-label={`${noun} 목록`}>
        <div className="ep-teacher-list-title"><strong>{noun} 목록</strong><span>{matching.length}/{teachers.length}{noun==="교원"?"명":"개"}</span></div>
        <SearchField className="ep-teacher-search" compact aria-label={`${noun} 검색`} placeholder={searchPlaceholder} value={search} onChange={e=>setSearch(e.target.value)}/>
        <div className="ep-teacher-items">
          {matching.map(t => <button key={t.id} type="button" aria-pressed={t.id===value} onClick={()=>onChange(t.id)}>
            <span><strong>{t.label}</strong>{t.subject && <small>{t.subject}</small>}</span>
            {t.summary && <small>{t.summary}</small>}
          </button>)}
          {!matching.length && <p>{teachers.length ? "검색 결과가 없습니다." : `등록된 ${noun} 항목이 없습니다.`}</p>}
        </div>
      </WorkspaceSidebar>
      <section className="ep-teacher-content" aria-label={`선택한 ${noun} 작업 영역`}>
        <header className="ep-teacher-heading">
          <div className="ep-teacher-current"><h3>{selected?.label ?? `${noun} 선택`}</h3>{compactMobile&&<select className="ep-teacher-mobile-select" aria-label={`${noun} 선택`} value={value} onChange={e=>{setSearch("");onChange(e.target.value);}}>{teachers.map(t=><option key={t.id} value={t.id}>{t.label}{t.subject?" · "+t.subject:""}</option>)}</select>}<p>{[selected?.subject,detail,index>=0?(`${index+1}/${matching.length}${noun==="교원"?"명":"개"}`):selected?"검색 결과 밖의 항목":""].filter(Boolean).join(" · ")}</p></div>
          <div className="ep-teacher-navigation">
            <button type="button" aria-label={`이전 ${noun}`} disabled={index<=0} onClick={()=>move(-1)}><ChevronLeft size={16}/><span>이전 {noun==="교원"?"교사":noun}</span></button>
            <button type="button" aria-label={`다음 ${noun}`} disabled={!matching.length||index>=matching.length-1} onClick={()=>move(1)}><span>다음 {noun==="교원"?"교사":noun}</span><ChevronRight size={16}/></button>
          </div>
        </header>
        {selected ? children : <p className="ep-teacher-empty">{noun} 항목을 등록한 후 선택해 주세요.</p>}
      </section>
    </div>
  );
}
