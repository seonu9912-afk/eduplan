"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronRight, Menu } from "lucide-react";
import { useState, type MouseEvent, type ReactNode } from "react";
import { useGlobalSidebarCollapsed } from "@/lib/sidebar-state";
import "./work-sidebar.css";

export type WorkSidebarItem<T extends string | number = string> = {
  id: T;
  label: string;
  icon: LucideIcon;
  description?: string;
  href?: string;
  disabled?: boolean;
  group?: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

export function WorkSidebarLayout<T extends string | number>({
  title,
  navLabel,
  items,
  value,
  onChange,
  initiallyCollapsed,
  numbered = false,
  disabled = false,
  mobileVariant = "tabs",
  className = "",
  mainClassName = "",
  children,
}: {
  title: string;
  navLabel: string;
  items: readonly WorkSidebarItem<T>[];
  value: T;
  onChange?: (id: T) => void;
  /** When set, keep this rail independent from the global preference. */
  initiallyCollapsed?: boolean;
  numbered?: boolean;
  disabled?: boolean;
  mobileVariant?: "tabs" | "list";
  className?: string;
  mainClassName?: string;
  children: ReactNode;
}) {
  const shared = useGlobalSidebarCollapsed();
  const [local, setLocal] = useState(initiallyCollapsed ?? false);
  const independent = initiallyCollapsed !== undefined;
  const collapsed = independent ? local : shared.collapsed;
  const toggleCollapsed = independent ? () => setLocal(v=>!v) : shared.toggleCollapsed;

  // Group items while preserving original order (no jumping accordions: headings are always visible).
  const sections: { group?: string; entries: { item: WorkSidebarItem<T>; index: number }[] }[] = [];
  items.forEach((item, index) => {
    const last = sections[sections.length - 1];
    if (last && last.group === item.group) {
      last.entries.push({ item, index });
    } else {
      sections.push({ group: item.group, entries: [{ item, index }] });
    }
  });

  return (
    <div
      className={["ep-work-shell", className].filter(Boolean).join(" ")}
      data-sidebar-collapsed={collapsed ? "true" : "false"}
      data-local-rail={independent || undefined}
      data-mobile-variant={mobileVariant}
    >
      <aside className="ep-work-sidebar no-print" aria-label={`${title} 탐색`}>
        <div className="ep-work-sidebar-head">
          <button
            type="button"
            className="ep-work-sidebar-toggle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? `${title} 사이드바 펼치기` : `${title} 사이드바 접기`}
            title={collapsed ? "사이드바 펼치기" : "사이드바 접기"}
            onClick={toggleCollapsed}
          >
            <Menu size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <span className="ep-work-sidebar-title" title={title}>
            {title}
          </span>
        </div>

        <nav
          className="ep-work-sidebar-nav"
          aria-label={navLabel}
          data-arrow-axis="vertical"
        >
          {sections.map((section, sectionIdx) => (
            <div
              key={section.group ?? `section-${sectionIdx}`}
              className="ep-work-sidebar-group"
              data-has-heading={section.group ? "true" : undefined}
            >
              {section.group && (
                <div className="ep-work-sidebar-group-label" aria-hidden={collapsed || undefined}>
                  <span>{section.group}</span>
                </div>
              )}
              <div className="ep-work-sidebar-items">
                {section.entries.map(({ item, index }) => {
                  const Icon = item.icon;
                  const active = value === item.id;
                  const displayLabel = numbered ? `${index + 1}. ${item.label}` : item.label;
                  const tooltip = item.description
                    ? `${displayLabel} — ${item.description}`
                    : displayLabel;

                  if (item.href) {
                    return (
                      <Link
                        key={String(item.id)}
                        href={item.href}
                        className="ep-work-sidebar-item"
                        aria-current={active ? "page" : undefined}
                        title={collapsed ? item.label : item.description}
                        aria-label={displayLabel}
                        data-tooltip={item.label}
                        onClick={(event) => {
                          item.onClick?.(event);
                          if (!event.defaultPrevented && onChange) {
                            onChange(item.id);
                          }
                        }}
                      >
                        <Icon size={18} strokeWidth={1.9} aria-hidden="true" className="ep-work-sidebar-icon" />
                        <span className="ep-work-sidebar-copy">
                          <span className="ep-work-sidebar-label">{displayLabel}</span>
                          {mobileVariant === "list" && item.description && (
                            <small className="ep-work-sidebar-desc">{item.description}</small>
                          )}
                        </span>
                        {mobileVariant === "list" && (
                          <ChevronRight size={15} aria-hidden="true" className="ep-work-sidebar-mobile-arrow" />
                        )}
                      </Link>
                    );
                  }

                  return (
                    <button
                      key={String(item.id)}
                      type="button"
                      className="ep-work-sidebar-item"
                      aria-current={active ? "step" : undefined}
                      disabled={disabled || item.disabled}
                      title={collapsed ? displayLabel : tooltip}
                      aria-label={displayLabel}
                        data-tooltip={item.label}
                      onClick={() => onChange?.(item.id)}
                    >
                      <Icon size={18} strokeWidth={1.9} aria-hidden="true" className="ep-work-sidebar-icon" />
                      <span className="ep-work-sidebar-label">{displayLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      <div className={["ep-work-shell-main", mainClassName].filter(Boolean).join(" ")}>
        {children}
      </div>
    </div>
  );
}
