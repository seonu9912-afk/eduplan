"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import type { Row } from "@/lib/models";

/** Unified PC & Mobile school selector dropdown.
 * Shows school name + chevron in brand blue without heavy background/border,
 * lists all member schools, and places '학교 만들기' below a bottom divider. */
export function SchoolSwitcher({
  currentWorkspace,
  workspaces,
  onSelectWorkspace,
  onCreateSchool,
}: {
  currentWorkspace: Row<"workspaces">;
  workspaces: readonly Row<"workspaces">[];
  onSelectWorkspace: (workspaceId: string) => void;
  onCreateSchool: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Keep panel cleanly within horizontal viewport bounds on both desktop and narrow mobile screens.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    panel.style.setProperty("--switcher-shift", "0px");
    const rect = panel.getBoundingClientRect();
    const pad = 12;
    let shift = 0;
    if (rect.right > window.innerWidth - pad) {
      shift = window.innerWidth - pad - rect.right;
    } else if (rect.left < pad) {
      shift = pad - rect.left;
    }
    if (shift !== 0) {
      panel.style.setProperty("--switcher-shift", `${Math.round(shift)}px`);
    }
  }, [open]);

  return (
    <div ref={rootRef} className="workspace-pickers school-switcher">
      <button
        ref={triggerRef}
        id="workspace-picker"
        type="button"
        className="school-switcher-trigger"
        aria-label={`학교 선택: ${currentWorkspace.name}`}
        title={currentWorkspace.name}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="school-switcher-name">{currentWorkspace.name}</span>
        <ChevronDown className="school-switcher-arrow" size={15} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="menu"
          aria-label="학교 목록"
          className="school-switcher-panel"
        >
          <div className="school-switcher-list">
            {workspaces.map((w) => {
              const selected = w.id === currentWorkspace.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className={`school-switcher-item${selected ? " active" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    if (!selected) onSelectWorkspace(w.id);
                  }}
                >
                  <span className="school-switcher-item-label">{w.name}</span>
                  {selected && <Check size={15} className="school-switcher-check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <div className="school-switcher-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="school-switcher-create"
            onClick={() => {
              setOpen(false);
              onCreateSchool();
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>학교 만들기</span>
          </button>
        </div>
      )}
    </div>
  );
}
