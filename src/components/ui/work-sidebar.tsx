"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronRight, Menu } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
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
  numbered?: boolean;
  disabled?: boolean;
  mobileVariant?: "tabs" | "list";
  className?: string;
  mainClassName?: string;
  children: ReactNode;
}) {
  const { collapsed, toggleCollapsed } = useGlobalSidebarCollapsed();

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
      data-mobile-variant={mobileVariant}
    >
      <aside className="ep-work-sidebar no-print" aria-label={`${title} 탐색`}>
        <div className="ep-work-sidebar-head">
          <svg
            className="ep-work-sidebar-card-art"
            viewBox="0 0 240 70"
            preserveAspectRatio="xMaxYMid slice"
            aria-hidden="true"
          >
            <rect
              x="150"
              y="-45"
              width="135"
              height="105"
              rx="48"
              transform="rotate(30 217 7)"
              fill="#FFFFFF"
              fillOpacity="0.05"
            />
            <rect
              x="185"
              y="10"
              width="135"
              height="105"
              rx="48"
              transform="rotate(30 252 62)"
              fill="#FFFFFF"
              fillOpacity="0.07"
            />
          </svg>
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
                        title={collapsed ? displayLabel : item.description}
                        data-tooltip={displayLabel}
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
                      data-tooltip={displayLabel}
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
