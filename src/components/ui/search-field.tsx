"use client";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToolbarPanel } from "./use-toolbar-panel";
import { Button } from "@/components/ui/button";

export type SearchFilterGroup = {
  id: string;
  label: string;
  allLabel?: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
};

type SearchFieldProps = Omit<ComponentProps<"input">, "type" | "size" | "className"> & {
  "aria-label": string;
  onValueChange?: (value: string) => void;
  compact?: boolean;
  className?: string;
  inputClassName?: string;
  filters?: readonly SearchFilterGroup[];
  onResetFilters?: () => void;
};

/** Native search input with optional, controlled single-choice filter groups. */
export function SearchField({ compact = false, className, inputClassName, filters = [], onResetFilters, onValueChange, ...props }: SearchFieldProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const filterCountId = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const focusFilter = useRef(false);
  useToolbarPanel(root, open);
  const active = filters.filter(group => group.value !== "");
  useEffect(() => {
    if (!open) return;
    if (focusFilter.current) {
      root.current?.querySelector<HTMLButtonElement>('[data-toolbar-scroll] button[aria-pressed="true"]')?.focus();
      focusFilter.current = false;
    }
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onFocus = (event: FocusEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || !root.current?.contains(document.activeElement)) return;
      event.preventDefault(); // Closing filters must not clear a native search input.
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const clearable = onValueChange && !props.disabled && !props.readOnly;
  const field = <div className={cn("ep-search-field", !filters.length && className)}
      data-compact={compact || undefined} data-clearable={clearable || undefined}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.querySelector("input")?.focus();
      }}>
      <Search aria-hidden="true" />
      <input {...props} type="search" data-slot="search-input" className={inputClassName}
        onChange={onValueChange ? event => onValueChange(event.target.value) : props.onChange} />
      {clearable && !!props.value && <button type="button" className="ep-search-clear"
        aria-label={props["aria-label"] + " 지우기"} title="검색어 지우기"
        onClick={event => {
          event.currentTarget.parentElement?.querySelector("input")?.focus();
          onValueChange("");
        }}><X size={16} aria-hidden="true" /></button>}
      {filters.length > 0 && <button ref={toggle} type="button" className="ep-search-filter-toggle" disabled={props.disabled}
        data-active={active.length ? "" : undefined} aria-label="검색 필터" aria-expanded={open} aria-controls={open?panelId:undefined}
        aria-describedby={active.length ? filterCountId : undefined}
        onClick={event => {
          // Safari does not automatically focus a button on pointer activation.
          event.currentTarget.focus({ preventScroll: true });
          focusFilter.current = !open && event.detail === 0;
          setOpen(value => !value);
        }}>
        <SlidersHorizontal size={17} aria-hidden="true" />
        {active.length > 0 && <span className="sr-only" id={filterCountId}>{active.length}개 조건 적용 중</span>}
      </button>}
      {active.length > 0 && <div className="ep-search-filter-tags">{active.map(group => {
        const label = group.options.find(option => option.value === group.value)?.label ?? group.value;
        return <button key={group.id} type="button" className="ep-search-filter-tag" disabled={props.disabled}
          aria-label={group.label + ": " + label + " 필터 해제"} onClick={() => { group.onChange(""); toggle.current?.focus(); }}>{label}<X size={12} aria-hidden="true" /></button>;
      })}</div>}
    </div>;
  if (!filters.length) return field;
  return <div ref={root} className={cn("ep-search-field-wrap", className)}>
    {field}
    {open && <div data-toolbar-panel="" id={panelId} className="ep-search-filter-panel" role="group" aria-label="검색 필터 조건">
      <header><h3>검색 필터</h3><Button type="button" variant="ghost" size="icon-sm" aria-label="필터 닫기" onClick={() => {setOpen(false);toggle.current?.focus();}}><X size={16} /></Button></header>
      <div className="ep-search-filter-body" data-toolbar-scroll="">
        {filters.map(group => <fieldset key={group.id}>
          <legend>{group.label}</legend>
          <div className="ep-search-filter-options">
            <button type="button" aria-pressed={!group.value} onClick={() => group.onChange("")}>{group.allLabel??"전체"}</button>
            {group.options.map(option => <button key={option.value} type="button" aria-pressed={group.value === option.value}
              onClick={() => group.onChange(group.value === option.value ? "" : option.value)}>{option.label}</button>)}
          </div>
        </fieldset>)}
      </div>
      <footer>
        <small>{active.length ? `${active.length}개 조건 적용 중` : "선택 즉시 반영"}</small>
        <Button type="button" variant="secondary" size="sm" onClick={() =>
          onResetFilters ? onResetFilters() : filters.forEach(group => group.onChange(""))}>초기화</Button>
      </footer>
    </div>}
  </div>;
}
