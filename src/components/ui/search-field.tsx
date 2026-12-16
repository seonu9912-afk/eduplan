"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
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
  compact?: boolean;
  className?: string;
  inputClassName?: string;
  filters?: readonly SearchFilterGroup[];
  onResetFilters?: () => void;
};

/** Native search input with optional, controlled single-choice filter groups. */
export function SearchField({ compact = false, className, inputClassName, filters = [], onResetFilters, ...props }: SearchFieldProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const anchor = root.current;
    const menu = panel.current;
    if (!open || !anchor || !menu) return;

    // On desktop the field can be in a narrow sidebar or low in a wrapping toolbar.
    // Keep the existing focus order and let CSS position the mobile sheet.
    const position = () => {
      if (window.innerWidth < 768) return;
      const rect = anchor.getBoundingClientRect();
      const gutter = 12;
      const gap = 6;
      const above = rect.top - gap - gutter;
      const below = window.innerHeight - rect.bottom - gap - gutter;
      const flip = above > below && below < Math.min(menu.scrollHeight, window.innerHeight * 0.6);
      const right = Math.min(document.documentElement.clientWidth - gutter,
        Math.max(menu.offsetWidth + gutter, rect.right));
      menu.toggleAttribute("data-above", flip);
      menu.style.setProperty("--filter-end", (rect.right - right) + "px");
      menu.style.setProperty("--filter-room", Math.max(0, flip ? above : below) + "px");
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);
  const active = filters.filter(group => group.value !== "");
  useEffect(() => {
    if (!open) return;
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
  const input = <input {...props} type="search" data-slot="search-input" className={inputClassName} />;
  if (!filters.length) return <label className={cn("ep-search-field", className)} data-compact={compact || undefined}>
    <Search aria-hidden="true" />{input}
  </label>;
  return <div ref={root} className={cn("ep-search-field-wrap", className)}>
    <div className="ep-search-field" data-compact={compact || undefined} data-many-filters={active.length > 1 || undefined}>
      <Search aria-hidden="true" />
      {active.length > 0 && <div className="ep-search-filter-tags">{active.map(group => {
        const label = group.options.find(option => option.value === group.value)?.label ?? group.value;
        return <button key={group.id} type="button" className="ep-search-filter-tag" disabled={props.disabled}
          aria-label={group.label + ": " + label + " 필터 해제"} onClick={() => { group.onChange(""); toggle.current?.focus(); }}>{label}<X size={12} aria-hidden="true" /></button>;
      })}</div>}
      {input}
      <button ref={toggle} type="button" className="ep-search-filter-toggle" disabled={props.disabled}
        data-active={active.length ? "" : undefined} aria-label="검색 필터" aria-expanded={open} aria-controls={open?panelId:undefined}
        onClick={() => setOpen(value => !value)}><SlidersHorizontal size={17} aria-hidden="true" /></button>
    </div>
    {open && <div ref={panel} id={panelId} className="ep-search-filter-panel" role="group" aria-label="검색 필터 조건">
      <header><h3>검색 필터</h3><Button type="button" variant="ghost" size="icon-sm" aria-label="필터 닫기" onClick={() => {setOpen(false);toggle.current?.focus();}}><X size={16} /></Button></header>
      {filters.map(group => <fieldset key={group.id}>
        <legend>{group.label}</legend>
        <div className="ep-search-filter-options">
          <button type="button" aria-pressed={!group.value} onClick={() => group.onChange("")}>{group.allLabel??"전체"}</button>
          {group.options.map(option => <button key={option.value} type="button" aria-pressed={group.value === option.value}
            onClick={() => group.onChange(group.value === option.value ? "" : option.value)}>{option.label}</button>)}
        </div>
      </fieldset>)}
      <footer><Button type="button" variant="secondary" size="sm" onClick={() => onResetFilters ? onResetFilters() : filters.forEach(group => group.onChange(""))}>초기화</Button><small>선택 즉시 반영</small></footer>
    </div>}
  </div>;
}
