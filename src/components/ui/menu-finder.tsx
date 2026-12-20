"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CornerDownLeft, Search, X, type LucideIcon } from "lucide-react";
import { Button } from "./button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./dialog";
import { SearchField } from "./search-field";

export type MenuDestination = {
  label: string;
  icon: LucideIcon;
  group: string;
  href: string;
  current: boolean;
};

function normalize(value: string) {
  return value.replace(/[\s·]/g, "");
}

/** Only the destinations already available to this user in the desktop navigation. */
export function MenuFinder({ items, navigate }: {
  items: MenuDestination[];
  navigate: (href: string) => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const term = normalize(query);
  const results = items.filter(item => normalize(item.label).includes(term) || normalize(item.group).includes(term));
  const selected = Math.min(index, results.length - 1);
  // Consecutive headings follow the same permission-filtered order as the navigation.
  const groups = Array.from(new Set(results.map(item => item.group)));

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery("");
      setIndex(0);
    }
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
        !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest("input, textarea, select, [role=grid], [role=textbox], [data-dt-keyboard]"))) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]')) return;
      event.preventDefault();
      changeOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (selected === 0) document.getElementById(listId)?.scrollTo({top:0});
    else document.getElementById(listId + "-" + selected)?.scrollIntoView({block:"nearest"});
  }, [open, listId, selected, query]);

  function choose(item: MenuDestination) {
    if (item.current || navigate(item.href)) changeOpen(false);
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button type="button" variant="ghost" className="menu-finder-trigger" aria-label="메뉴 찾기"
        aria-keyshortcuts="Control+K Meta+K" title="메뉴 찾기 (Ctrl+K 또는 ⌘K)">
        <Search aria-hidden="true" /><span>메뉴 찾기</span><kbd>Ctrl K</kbd>
      </Button>
    </DialogTrigger>
    <DialogContent className="edu-dialog menu-finder" showCloseButton={false}
      onOpenAutoFocus={event => {event.preventDefault();input.current?.focus();}}>
      <DialogTitle className="sr-only">메뉴 찾기</DialogTitle>
      <DialogDescription className="sr-only">위아래 방향키로 메뉴를 선택하고 Enter를 눌러 이동합니다.</DialogDescription>
      <div className="menu-finder-top">
        <SearchField ref={input} role="combobox" aria-label="메뉴 이름" placeholder="메뉴 이름으로 찾기"
          aria-expanded="true" aria-controls={listId} aria-autocomplete="list" autoComplete="off"
          aria-activedescendant={selected >= 0 ? listId + "-" + selected : undefined}
          value={query} onValueChange={value => { setQuery(value); setIndex(0); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !results.length || event.altKey || event.ctrlKey || event.metaKey) return;
            if (event.key === "Enter") {
              event.preventDefault();
              choose(results[selected]);
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const offset = event.key === "ArrowDown" ? 1 : -1;
              setIndex((selected + offset + results.length) % results.length);
            }
          }} />
        <DialogClose asChild><Button variant="ghost" size="icon" aria-label="닫기"><X/></Button></DialogClose>
      </div>
      <div id={listId} role="listbox" aria-label="이동할 메뉴" className="edu-dialog-body menu-finder-list">
        {groups.map(group => <div key={group} role="group" aria-label={group}>
          <div className="menu-finder-section" aria-hidden="true">{group}</div>
          {results.map((item, i) => item.group === group &&
            <button type="button" key={item.href} id={listId + "-" + i} role="option"
              tabIndex={-1} aria-selected={selected === i} onClick={() => choose(item)}>
              <item.icon aria-hidden="true"/><span>{item.label}</span>
              {item.current && <small>현재 화면</small>}
              <CornerDownLeft aria-hidden="true"/>
            </button>)}
        </div>)}
      </div>
      {results.length === 0
        ? <p className="menu-finder-empty" role="status">일치하는 메뉴가 없습니다.</p>
        : <div className="menu-finder-help" aria-hidden="true">
            <span><kbd>↑</kbd><kbd>↓</kbd> 선택</span>
            <span><kbd>Enter</kbd> 이동</span>
            <span><kbd>Esc</kbd> 닫기</span>
          </div>}
    </DialogContent>
  </Dialog>;
}
