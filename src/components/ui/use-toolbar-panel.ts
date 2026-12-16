"use client";

import { useLayoutEffect, type RefObject } from "react";

/** Fit an end-aligned toolbar panel without portalling its controls out of the tab order. */
export function useToolbarPanel(root: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const anchor = root.current;
    const panel = anchor?.querySelector<HTMLElement>(":scope > [data-toolbar-panel]");
    if (!open || !anchor || !panel) return;

    const position = () => {
      // Mobile filters use a fixed sheet. More menus stay next to their button.
      if (getComputedStyle(panel).position !== "absolute") return;
      const rect = anchor.getBoundingClientRect();
      const gutter = 12;
      const gap = 6;
      const nav = document.querySelector<HTMLElement>(".mobile-bottom-nav");
      const bottom = nav?.offsetHeight ? nav.getBoundingClientRect().top : window.innerHeight;
      const above = rect.top - gap - gutter;
      const below = bottom - rect.bottom - gap - gutter;
      const flip = above > below && below < Math.min(panel.scrollHeight, window.innerHeight * 0.6);
      const right = Math.min(document.documentElement.clientWidth - gutter,
        Math.max(panel.offsetWidth + gutter, rect.right));
      panel.toggleAttribute("data-above", flip);
      panel.style.setProperty("--panel-end", (rect.right - right) + "px");
      panel.style.setProperty("--panel-room", Math.max(0, flip ? above : below) + "px");
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    observer.observe(panel);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, root]);
}
