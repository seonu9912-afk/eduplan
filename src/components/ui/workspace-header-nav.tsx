"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { Briefcase, Check, ChevronDown, Ellipsis, type LucideIcon } from "lucide-react";
import { useReaderMore } from "@/components/features/reader-controls";

export type HeaderNavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
  active: boolean;
};

/** Partition primary items into directly visible links and overflow links while keeping
 * at least one link visible and preserving original navigation order. */
export function partitionHeaderNavItems(items: readonly HeaderNavItem[], overflowCount: number) {
  const clamped = Math.max(0, Math.min(overflowCount, Math.max(0, items.length - 1)));
  if (clamped === 0) return { visible: items, overflow: [] as readonly HeaderNavItem[] };
  const split = items.length - clamped;
  return { visible: items.slice(0, split), overflow: items.slice(split) };
}

/** Unified desktop center navigation with an overlay dropdown for assigned work
 * and an automatic overflow safety menu when narrow widths/large type exceed space. */
export function WorkspaceHeaderNav({
  primary,
  assigned,
  activeKey,
  onGuardedNavigate,
}: {
  primary: readonly HeaderNavItem[];
  assigned: readonly HeaderNavItem[];
  activeKey: string;
  onGuardedNavigate: (event: MouseEvent<HTMLAnchorElement>) => boolean;
}) {
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { ref: assignedRef, open: assignedOpen, setOpen: setAssignedOpen } = useReaderMore();
  const { ref: moreRef, open: moreOpen, setOpen: setMoreOpen } = useReaderMore();
  const assignedPanelId = useId();
  const morePanelId = useId();
  const [overflowCount, setOverflowCount] = useState(0);
  const overflowCountRef = useRef(0);
  const collapsedAtWidthRef = useRef<number[]>([]);

  useEffect(() => {
    setAssignedOpen(false);
    setMoreOpen(false);
  }, [activeKey, setAssignedOpen, setMoreOpen]);

  useLayoutEffect(() => {
    overflowCountRef.current = overflowCount;
  }, [overflowCount]);

  // Step 5 safety net: fold trailing primary items into a "더보기" dropdown only if
  // the nav list still overflows its container after CSS steps 1–4.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (getComputedStyle(nav).display === "none") return;
      const available = nav.clientWidth;
      if (available <= 0) return;
      const needed = list.scrollWidth;
      const current = overflowCountRef.current;
      if (needed > available + 1 && current < primary.length - 1) {
        collapsedAtWidthRef.current[current] = available;
        overflowCountRef.current = current + 1;
        setOverflowCount(current + 1);
      } else if (current > 0) {
        const threshold = collapsedAtWidthRef.current[current - 1] ?? 0;
        const spare = available - needed;
        if (available > threshold + 16 && spare > 24) {
          overflowCountRef.current = current - 1;
          setOverflowCount(current - 1);
        }
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(nav);
    observer.observe(list);
    const mutation = new MutationObserver(() => {
      collapsedAtWidthRef.current = [];
      overflowCountRef.current = 0;
      setOverflowCount(0);
      schedule();
    });
    mutation.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-size"] });
    window.addEventListener("resize", schedule);
    let active = true;
    document.fonts?.ready?.then(() => {
      if (active) schedule();
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutation.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [primary.length, assigned.length, overflowCount]);

  const { visible: visiblePrimary, overflow: overflowPrimary } = partitionHeaderNavItems(primary, overflowCount);
  const activeOverflow = overflowPrimary.find((item) => item.active);
  const activeAssigned = assigned.find((item) => item.active);

  function openWithArrow(
    event: React.KeyboardEvent<HTMLButtonElement>,
    isOpen: boolean,
    openMenu: () => void,
    root: HTMLDivElement | null,
  ) {
    if (
      isOpen ||
      (event.key !== "ArrowDown" && event.key !== "ArrowUp") ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    ) {
      return;
    }
    event.preventDefault();
    openMenu();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    requestAnimationFrame(() => {
      const items = root?.querySelectorAll<HTMLElement>("[data-toolbar-panel] a[href]");
      if (items?.length) items[direction === 1 ? 0 : items.length - 1]?.focus();
    });
  }

  return (
    <nav ref={navRef} className="header-nav" aria-label="주요 메뉴">
      <div ref={listRef} className="header-nav-list" data-arrow-axis="horizontal">
        {visiblePrimary.map(({ id, label, icon: Icon, href, active }) => (
          <Link
            data-guarded-navigation
            key={id}
            href={href}
            className={`nav-item${active ? " active" : ""}`}
            aria-current={active ? "page" : undefined}
            aria-label={label}
            title={label}
            onClick={onGuardedNavigate}
          >
            <Icon aria-hidden="true" />
            <span className="nav-item-label">{label}</span>
          </Link>
        ))}

        {overflowPrimary.length > 0 && (
          <div ref={moreRef} className="header-nav-dropdown header-more-menu">
            <button
              type="button"
              data-reader-more=""
              className={`nav-item header-dropdown-trigger${activeOverflow ? " active" : ""}`}
              aria-label={activeOverflow ? `더보기 메뉴 (${activeOverflow.label})` : "더보기 메뉴"}
              title={activeOverflow ? `더보기 · ${activeOverflow.label}` : "더보기 메뉴"}
              aria-haspopup="true"
              aria-expanded={moreOpen}
              aria-controls={morePanelId}
              aria-current={activeOverflow ? "true" : undefined}
              onKeyDown={(event) =>
                openWithArrow(
                  event,
                  moreOpen,
                  () => {
                    setAssignedOpen(false);
                    setMoreOpen(true);
                  },
                  moreRef.current,
                )
              }
              onClick={() => {
                setAssignedOpen(false);
                setMoreOpen((open) => !open);
              }}
            >
              <Ellipsis aria-hidden="true" />
              <span className="nav-item-label">더보기</span>
            </button>
            <div
              id={morePanelId}
              data-toolbar-panel=""
              className="header-dropdown-panel"
              hidden={!moreOpen}
            >
              <div className="header-dropdown-list">
                {overflowPrimary.map(({ id, label, icon: Icon, href, active }) => (
                  <Link
                    data-guarded-navigation
                    key={id}
                    href={href}
                    className={`header-dropdown-item${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={(event) => {
                      if (onGuardedNavigate(event)) setMoreOpen(false);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    <span>{label}</span>
                    {active && <Check size={15} className="header-dropdown-check" aria-hidden="true" />}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}

        {assigned.length > 0 && (
          <div ref={assignedRef} className="header-nav-dropdown header-assigned-menu" role="group" aria-label="담당 업무">
            <button
              type="button"
              data-reader-more=""
              className={`nav-item header-dropdown-trigger header-assigned-trigger${activeAssigned ? " active" : ""}`}
              aria-label={activeAssigned ? `담당 업무 (${activeAssigned.label})` : "담당 업무"}
              title={activeAssigned ? `담당 업무 · ${activeAssigned.label}` : "담당 업무"}
              aria-haspopup="true"
              aria-expanded={assignedOpen}
              aria-controls={assignedPanelId}
              aria-current={activeAssigned ? "true" : undefined}
              onKeyDown={(event) =>
                openWithArrow(
                  event,
                  assignedOpen,
                  () => {
                    setMoreOpen(false);
                    setAssignedOpen(true);
                  },
                  assignedRef.current,
                )
              }
              onClick={() => {
                setMoreOpen(false);
                setAssignedOpen((open) => !open);
              }}
            >
              <Briefcase aria-hidden="true" />
              <span className="nav-item-label">
                <span>담당 업무</span>
                <ChevronDown className="header-dropdown-chevron" aria-hidden="true" />
              </span>
            </button>
            <div
              id={assignedPanelId}
              data-toolbar-panel=""
              className="header-dropdown-panel header-assigned-panel"
              data-columns={assigned.length > 8 ? "2" : undefined}
              hidden={!assignedOpen}
            >
              <div className="header-dropdown-heading" aria-hidden="true">담당 업무</div>
              <div className="header-dropdown-list">
                {assigned.map(({ id, label, icon: Icon, href, active }) => (
                  <Link
                    data-guarded-navigation
                    key={id}
                    href={href}
                    className={`header-dropdown-item${active ? " active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={(event) => {
                      if (onGuardedNavigate(event)) setAssignedOpen(false);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    <span>{label}</span>
                    {active && <Check size={15} className="header-dropdown-check" aria-hidden="true" />}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
