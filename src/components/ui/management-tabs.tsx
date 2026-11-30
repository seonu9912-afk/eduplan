"use client";
import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

export type ManagementStep<T extends string | number> = {
  id: T;
  label: string;
  icon: LucideIcon;
  description?: string;
  disabled?: boolean;
};

/** Shared, non-linear work navigation. Numbers indicate order, not completion. */
export function ManagementTabs<T extends string | number>({
  items, value, onChange, label, disabled = false,
}: {
  items: readonly ManagementStep<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  disabled?: boolean;
}) {
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const nav = navRef.current, indicator = indicatorRef.current;
    if (!nav || !indicator) return;
    const active = nav.querySelector<HTMLButtonElement>('button[aria-current="step"]');
    if (!active) { delete nav.dataset.indicatorReady; return; }
    const measure = () => {
      if (!nav.clientWidth || !active.offsetWidth) { delete nav.dataset.indicatorReady; return; }
      indicator.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      nav.dataset.indicatorReady = "true";
    };
    measure();
    // Scroll only the tab strip, never the page or its editing form.
    const reveal = () => {
      const left = active.offsetLeft;
      const right = left + active.offsetWidth;
      if (left < nav.scrollLeft) nav.scrollLeft = Math.max(0, left - 4);
      else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth + 4;
    };
    reveal();
    const frame = requestAnimationFrame(() => { nav.dataset.indicatorAnimate = "true"; });
    const observer = new ResizeObserver(() => { measure(); reveal(); });
    observer.observe(nav);
    nav.querySelectorAll("button").forEach(button => observer.observe(button));
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [value, items]);
  return (
    <nav ref={navRef} className="ep-management-tabs no-print" aria-label={label} data-arrow-axis="horizontal">
      <span ref={indicatorRef} className="ep-management-indicator" aria-hidden="true" />
      {items.map((item, index) => {
        const Icon = item.icon;
        return <button key={item.id} type="button"
          aria-current={value === item.id ? "step" : undefined}
          disabled={disabled || item.disabled}
          title={item.description}
          onClick={() => onChange(item.id)}>
          <Icon size={16} aria-hidden="true" />
          <span>{index + 1}. {item.label}</span>
        </button>;
      })}
    </nav>
  );
}
