"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { ExternalLink, Plus, Settings2 } from "lucide-react";
import type { ResolvedMenuGroup, UserMenuLinkRecord } from "@/lib/school-menu";

const DROPDOWN_EXIT_MS = 150;

export type HeaderNavItem = {
  id: string;
  label: string;
  href: string;
  active: boolean;
};

/** Partition top-level menu items into directly visible triggers and overflow triggers
 * while keeping at least one menu visible and preserving school-configured order. */
export function partitionHeaderNavItems<T>(items: readonly T[], overflowCount: number) {
  const clamped = Math.max(0, Math.min(overflowCount, Math.max(0, items.length - 1)));
  if (clamped === 0) return { visible: items, overflow: [] as readonly T[] };
  const split = items.length - clamped;
  return { visible: items.slice(0, split), overflow: items.slice(split) };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** Text-centric online staffroom desktop top navigation with school-configured menus,
 * hover+click vertical dropdown panels with downward unfold/fold motion, per-menu personal links,
 * and automatic overflow '더보기'. */
export function WorkspaceHeaderNav({
  groups,
  activeKey,
  personalLinksSupported,
  onGuardedNavigate,
  onAddPersonalLink,
  onManagePersonalLinks,
}: {
  groups: readonly ResolvedMenuGroup[];
  activeKey: string;
  personalLinksSupported: boolean;
  onGuardedNavigate: (event: MouseEvent<HTMLAnchorElement>) => boolean;
  onAddPersonalLink: (groupId: string) => void;
  onManagePersonalLinks: (groupId: string) => void;
}) {
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const closeTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const baseId = useId();

  const [openState, setOpenState] = useState<{
    key: string;
    menuId: string | null;
    pinnedId: string | null;
    closingId: string | null;
  }>({ key: activeKey, menuId: null, pinnedId: null, closingId: null });
  const [overflowState, setOverflowState] = useState<{
    groupCount: number;
    count: number;
  }>({ groupCount: groups.length, count: 0 });

  const openMenuId = openState.key === activeKey ? openState.menuId : null;
  const pinnedMenuId = openState.key === activeKey ? openState.pinnedId : null;
  const closingMenuId = openState.key === activeKey ? openState.closingId : null;
  const overflowCount =
    overflowState.groupCount === groups.length ? overflowState.count : 0;

  const overflowCountRef = useRef(0);
  const collapsedAtWidthRef = useRef<number[]>([]);
  const lastGroupCountRef = useRef(groups.length);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearExitTimer = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const scheduleExitClear = useCallback(
    (closingId: string) => {
      clearExitTimer();
      if (prefersReducedMotion()) {
        setOpenState((prev) =>
          prev.key === activeKey && prev.closingId === closingId
            ? { ...prev, closingId: null }
            : prev,
        );
        return;
      }
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        setOpenState((prev) =>
          prev.key === activeKey && prev.closingId === closingId
            ? { ...prev, closingId: null }
            : prev,
        );
      }, DROPDOWN_EXIT_MS);
    },
    [activeKey, clearExitTimer],
  );

  const closeAll = useCallback(
    (animate = true) => {
      clearCloseTimer();
      let exitedId: string | null = null;
      setOpenState((prev) => {
        const currentOpen = prev.key === activeKey ? prev.menuId : null;
        if (!currentOpen) {
          return { key: activeKey, menuId: null, pinnedId: null, closingId: null };
        }
        const nextClosing = animate && !prefersReducedMotion() ? currentOpen : null;
        exitedId = nextClosing;
        return {
          key: activeKey,
          menuId: null,
          pinnedId: null,
          closingId: nextClosing,
        };
      });
      if (exitedId) {
        scheduleExitClear(exitedId);
      } else {
        clearExitTimer();
      }
    },
    [activeKey, clearCloseTimer, clearExitTimer, scheduleExitClear],
  );

  useEffect(
    () => () => {
      clearCloseTimer();
      clearExitTimer();
    },
    [clearCloseTimer, clearExitTimer],
  );

  // Outside click and Escape key handling.
  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) {
        closeAll(true);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        const trigger = triggerRefs.current[openMenuId];
        closeAll(true);
        trigger?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuId, closeAll]);

  useLayoutEffect(() => {
    if (lastGroupCountRef.current !== groups.length) {
      lastGroupCountRef.current = groups.length;
      collapsedAtWidthRef.current = [];
    }
    overflowCountRef.current = overflowCount;
  }, [groups.length, overflowCount]);

  // Automatically fold trailing top menus into a '더보기' menu only if the single row overflows.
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
      if (needed > available + 1 && current < groups.length - 1) {
        collapsedAtWidthRef.current[current] = available;
        overflowCountRef.current = current + 1;
        setOverflowState({ groupCount: groups.length, count: current + 1 });
      } else if (current > 0) {
        const threshold = collapsedAtWidthRef.current[current - 1] ?? 0;
        const spare = available - needed;
        if (available > threshold + 18 && spare > 28) {
          overflowCountRef.current = current - 1;
          setOverflowState({ groupCount: groups.length, count: current - 1 });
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
      setOverflowState({ groupCount: groups.length, count: 0 });
      schedule();
    });
    mutation.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-text-size"],
    });
    window.addEventListener("resize", schedule);
    let mounted = true;
    document.fonts?.ready?.then(() => {
      if (mounted) schedule();
    });
    return () => {
      mounted = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      mutation.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [groups.length, overflowCount]);

  // Prevent opened dropdown panel from clipping past left or right viewport edges.
  useLayoutEffect(() => {
    if (!openMenuId) return;
    const panel = panelRefs.current[openMenuId];
    if (!panel) return;
    panel.style.setProperty("--dropdown-shift", "0px");
    const rect = panel.getBoundingClientRect();
    const pad = 16;
    let shift = 0;
    if (rect.right > window.innerWidth - pad) {
      shift = window.innerWidth - pad - rect.right;
    } else if (rect.left < pad) {
      shift = pad - rect.left;
    }
    if (shift !== 0) {
      panel.style.setProperty("--dropdown-shift", `${Math.round(shift)}px`);
    }
  }, [openMenuId]);

  const { visible: visibleGroups, overflow: overflowGroups } = partitionHeaderNavItems(
    groups,
    overflowCount,
  );
  const activeOverflow = overflowGroups.some((g) => g.active);

  function handleMouseEnterMenu(menuId: string) {
    clearCloseTimer();
    clearExitTimer();
    setOpenState((prev) => ({
      key: activeKey,
      menuId,
      pinnedId: prev.key === activeKey ? prev.pinnedId : null,
      closingId: null,
    }));
  }

  function handleMouseLeaveMenu(menuId: string) {
    if (pinnedMenuId === menuId) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      let exitedId: string | null = null;
      setOpenState((prev) => {
        if (
          prev.key === activeKey &&
          prev.menuId === menuId &&
          prev.pinnedId !== menuId
        ) {
          exitedId = prefersReducedMotion() ? null : menuId;
          return {
            key: activeKey,
            menuId: null,
            pinnedId: null,
            closingId: exitedId,
          };
        }
        return prev;
      });
      if (exitedId) scheduleExitClear(exitedId);
    }, 150);
  }

  function handleClickTrigger(menuId: string) {
    clearCloseTimer();
    if (pinnedMenuId === menuId) {
      closeAll(true);
    } else {
      clearExitTimer();
      setOpenState({
        key: activeKey,
        menuId,
        pinnedId: menuId,
        closingId: null,
      });
    }
  }

  function handleTriggerKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    menuId: string,
  ) {
    if (
      (event.key === "ArrowDown" || event.key === "ArrowUp") &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey
    ) {
      event.preventDefault();
      clearCloseTimer();
      clearExitTimer();
      setOpenState({
        key: activeKey,
        menuId,
        pinnedId: menuId,
        closingId: null,
      });
      const direction = event.key === "ArrowDown" ? 1 : -1;
      requestAnimationFrame(() => {
        const panel = panelRefs.current[menuId];
        const focusables = panel?.querySelectorAll<HTMLElement>(
          "a[href], button:not(:disabled)",
        );
        if (focusables?.length) {
          focusables[direction === 1 ? 0 : focusables.length - 1]?.focus();
        }
      });
    }
  }

  function renderGroupContent(group: ResolvedMenuGroup) {
    return (
      <>
        <div className="header-dropdown-list">
          {group.items.length === 0 ? (
            <p className="header-dropdown-empty">표시할 메뉴가 없습니다.</p>
          ) : (
            group.items.map((item) =>
              item.itemType === "feature" ? (
                <Link
                  key={item.id}
                  data-guarded-navigation
                  href={item.href}
                  prefetch={false}
                  className={`header-dropdown-item${item.active ? " active" : ""}`}
                  aria-current={item.active ? "page" : undefined}
                  onClick={(event) => {
                    if (onGuardedNavigate(event)) closeAll(false);
                  }}
                >
                  <span className="menu-dot" aria-hidden="true" />
                  <span className="header-dropdown-label">{item.label}</span>
                  {item.isAssigned && <span className="menu-assigned-badge">담당</span>}
                </Link>
              ) : (
                <a
                  key={item.id}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="header-dropdown-item"
                  onClick={() => closeAll(false)}
                >
                  <span className="menu-dot" aria-hidden="true" />
                  <span className="header-dropdown-label">
                    {item.label}
                    <span className="sr-only"> (새 탭)</span>
                  </span>
                  <ExternalLink size={13} className="menu-ext-icon" aria-hidden="true" />
                </a>
              ),
            )
          )}
        </div>

        {group.id !== "lab" && <div className="header-dropdown-personal">
          <div className="header-dropdown-personal-head">
            <span className="header-dropdown-personal-title">개인 링크</span>
            <div className="header-dropdown-personal-actions">
              <button
                type="button"
                className="header-dropdown-personal-btn"
                title={`${group.name}에 개인 링크 추가`}
                disabled={!personalLinksSupported}
                onClick={() => {
                  closeAll(false);
                  onAddPersonalLink(group.id);
                }}
              >
                <Plus size={12} aria-hidden="true" />
                <span>추가</span>
              </button>
              <button
                type="button"
                className="header-dropdown-personal-btn"
                title={`${group.name} 개인 링크 관리`}
                aria-label={`${group.name} 개인 링크 관리`}
                disabled={!personalLinksSupported}
                onClick={() => {
                  closeAll(false);
                  onManagePersonalLinks(group.id);
                }}
              >
                <Settings2 size={12} aria-hidden="true" />
              </button>
            </div>
          </div>
          {group.personalLinks.length > 0 && (
            <div className="header-dropdown-list">
              {group.personalLinks.map((link: UserMenuLinkRecord) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="header-dropdown-item header-dropdown-personal-item"
                  onClick={() => closeAll(false)}
                >
                  <span className="menu-dot" aria-hidden="true" />
                  <span className="header-dropdown-label">
                    {link.label}
                    <span className="sr-only"> (새 탭)</span>
                  </span>
                  <ExternalLink size={13} className="menu-ext-icon" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>}
      </>
    );
  }

  return (
    <nav ref={navRef} className="header-nav" aria-label="학교 메뉴">
      <div ref={listRef} className="header-nav-list" data-arrow-axis="horizontal">
        {visibleGroups.map((group) => {
          const isOpen = openMenuId === group.id;
          const isClosing = !isOpen && closingMenuId === group.id;
          const showPanel = isOpen || isClosing;
          const panelId = `${baseId}-${group.id}`;
          return (
            <div
              key={group.id}
              className="header-nav-dropdown"
              onMouseEnter={() => handleMouseEnterMenu(group.id)}
              onMouseLeave={() => handleMouseLeaveMenu(group.id)}
            >
              <button
                ref={(node) => {
                  triggerRefs.current[group.id] = node;
                }}
                type="button"
                className={`nav-item header-top-trigger${group.active ? " active" : ""}`}
                aria-haspopup="true"
                aria-expanded={isOpen}
                aria-controls={panelId}
                aria-current={group.active ? "true" : undefined}
                onClick={() => handleClickTrigger(group.id)}
                onKeyDown={(event) => handleTriggerKeyDown(event, group.id)}
              >
                <span className="nav-item-label">{group.name}</span>
              </button>

              {showPanel && (
                <div
                  ref={(node) => {
                    panelRefs.current[group.id] = node;
                  }}
                  id={panelId}
                  className="header-dropdown-panel"
                  data-state={isOpen ? "open" : "closing"}
                >
                  {renderGroupContent(group)}
                </div>
              )}
            </div>
          );
        })}

        {overflowGroups.length > 0 && (
          <div
            className="header-nav-dropdown header-more-menu"
            onMouseEnter={() => handleMouseEnterMenu("__more__")}
            onMouseLeave={() => handleMouseLeaveMenu("__more__")}
          >
            <button
              ref={(node) => {
                triggerRefs.current.__more__ = node;
              }}
              type="button"
              className={`nav-item header-top-trigger${activeOverflow ? " active" : ""}`}
              aria-haspopup="true"
              aria-expanded={openMenuId === "__more__"}
              aria-controls={`${baseId}-more`}
              aria-current={activeOverflow ? "true" : undefined}
              onClick={() => handleClickTrigger("__more__")}
              onKeyDown={(event) => handleTriggerKeyDown(event, "__more__")}
            >
              <span className="nav-item-label">더보기</span>
            </button>

            {(openMenuId === "__more__" || closingMenuId === "__more__") && (
              <div
                ref={(node) => {
                  panelRefs.current.__more__ = node;
                }}
                id={`${baseId}-more`}
                className="header-dropdown-panel header-overflow-panel"
                data-state={openMenuId === "__more__" ? "open" : "closing"}
              >
                {overflowGroups.map((group, idx) => (
                  <div
                    key={group.id}
                    className={`header-overflow-section${idx > 0 ? " has-divider" : ""}`}
                  >
                    <div className="header-dropdown-heading">{group.name}</div>
                    {renderGroupContent(group)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
