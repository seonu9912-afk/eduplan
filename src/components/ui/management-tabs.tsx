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
  items, value, onChange, label, disabled = false, compactOnMobile = false,
}: {
  items: readonly ManagementStep<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  disabled?: boolean;
  compactOnMobile?: boolean;
}) {
  const navRef = useRef<HTMLElement>(null);
  const layerRef = useRef<HTMLSpanElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const nav = navRef.current, layer = layerRef.current, indicator = indicatorRef.current;
    if (!nav || !layer || !indicator) return;
    const buttons = Array.from(nav.querySelectorAll<HTMLButtonElement>("button"));
    const active = buttons.find(button => button.getAttribute("aria-current") === "step");
    if (!active) { delete nav.dataset.indicatorReady; return; }
    let frame = 0, previous = "";
    const measure = () => {
      if (!nav.clientWidth || !active.offsetWidth) { delete nav.dataset.indicatorReady; previous = ""; return; }
      const left = active.offsetLeft, top = active.offsetTop;
      const width = active.offsetWidth, height = active.offsetHeight;
      const extent = Math.max(...buttons.map(button => button.offsetLeft + button.offsetWidth));
      const bottom = Math.max(...buttons.map(button => button.offsetTop + button.offsetHeight));
      const geometry = [nav.clientWidth, left, top, width, height, extent, bottom].join(":");
      if (geometry === previous) return;
      previous = geometry;
      // Clip the animated decoration to the actual buttons.
      layer.style.width = extent + "px";
      layer.style.height = bottom + "px";
      indicator.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      indicator.style.width = width + "px";
      indicator.style.height = height + "px";
      nav.dataset.indicatorReady = "true";
      const padding = parseFloat(getComputedStyle(nav).paddingRight) || 0;
      const maxScroll = Math.max(0, Math.min(nav.scrollWidth, extent + padding) - nav.clientWidth);
      const current = nav.scrollLeft;
      const right = left + width;
      const wanted = left < current + padding ? left - padding
        : right > current + nav.clientWidth - padding ? right - nav.clientWidth + padding
        : current;
      const next = Math.min(maxScroll, Math.max(0, wanted));
      if (Math.abs(current - next) > .5) nav.scrollLeft = next;
    };
    measure();
    const animationFrame = requestAnimationFrame(() => { nav.dataset.indicatorAnimate = "true"; });
    // Observe layout changes, not the indicator. Avoid observer feedback.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; measure(); });
    });
    observer?.observe(nav);
    buttons.forEach(button => observer?.observe(button));
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(animationFrame); observer?.disconnect(); };
  }, [value, items]);
  return (
    <nav ref={navRef} className="ep-management-tabs no-print" aria-label={label} data-arrow-axis="horizontal" data-compact-mobile={compactOnMobile ? "" : undefined}>
      {compactOnMobile && <select className="ep-management-mobile-select" aria-label={label} value={String(items.findIndex(item => item.id === value))} disabled={disabled} onChange={event => { const item = items[Number(event.target.value)]; if (item && !item.disabled) onChange(item.id); }}>
        {items.map((item, index) => <option key={item.id} value={String(index)} disabled={item.disabled}>{index + 1}. {item.label}</option>)}
      </select>}
      <span ref={layerRef} className="ep-management-indicator-layer" aria-hidden="true"><span ref={indicatorRef} className="ep-management-indicator" /></span>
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
