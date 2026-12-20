"use client";

import { useRef, type PointerEvent } from "react";

type Drag = {
  sheet: HTMLElement;
  pointer: number;
  origin: number;
  start: number;
  offset: number;
  last: number;
  time: number;
  velocity: number;
};

/** Only the grip captures gestures. The body keeps native scrolling and text selection. */
export function SheetHandle({ onDismiss }: { onDismiss: () => void }) {
  const active = useRef<Drag | null>(null);
  const returning = useRef<Animation | null>(null);

  function start(e: PointerEvent<HTMLSpanElement>) {
    if (!e.isPrimary || e.button !== 0 || active.current) return;
    const sheet = e.currentTarget.closest<HTMLElement>('[role="dialog"]');
    if (!sheet || sheet.dataset.state !== "open") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // Pick up the sheet exactly where the user caught it, even mid-animation.
    const top = sheet.getBoundingClientRect().top;
    returning.current?.cancel();
    for (const animation of sheet.getAnimations()) {
      if ("animationName" in animation && animation.animationName === "edu-sheet-in") animation.finish();
    }
    sheet.style.removeProperty("transform");
    const offset = Math.max(0, top - sheet.getBoundingClientRect().top);
    active.current = {
      sheet, pointer: e.pointerId, origin: e.clientY, start: e.clientY - offset,
      offset, last: e.clientY, time: e.timeStamp, velocity: 0,
    };
    sheet.style.transform = `translateY(${offset}px)`;
  }

  function move(e: PointerEvent<HTMLSpanElement>) {
    const drag = active.current;
    if (!drag || drag.pointer !== e.pointerId) return;
    const elapsed = e.timeStamp - drag.time;
    if (elapsed >= 8) {
      drag.velocity = elapsed > 100 ? 0 : (e.clientY - drag.last) / elapsed;
      drag.last = e.clientY;
      drag.time = e.timeStamp;
    }
    drag.offset = Math.max(0, e.clientY - drag.start);
    drag.sheet.style.transform = `translateY(${drag.offset}px)`;
  }

  function end(e: PointerEvent<HTMLSpanElement>) {
    const drag = active.current;
    if (!drag || drag.pointer !== e.pointerId) return;
    active.current = null;
    const { sheet, offset } = drag;
    const speed = e.timeStamp - drag.time > 80 ? 0 : drag.velocity;
    const pulled = e.clientY - drag.origin;
    if (e.type === "pointerup" && pulled > 8 &&
      (offset > sheet.offsetHeight * 0.3 || (pulled > 32 && speed > 0.65))) {
      // Follow the same Radix close path, including the unsaved-change prompt.
      onDismiss();
    }
    requestAnimationFrame(() => {
      if (!sheet.isConnected || sheet.dataset.state !== "open" || active.current) return;
      sheet.style.removeProperty("transform");
      if (!offset || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      // Critically damped return with the release velocity, in px/ms.
      const v = Math.max(-offset / 45, Math.min(speed, 1));
      const frames = Array.from({ length: 19 }, (_, index) => {
        const t = index * 18;
        const y = index === 18 ? 0 : (offset + (v + offset / 45) * t) * Math.exp(-t / 45);
        return { transform: `translateY(${y}px)` };
      });
      returning.current = sheet.animate(frames, 324);
    });
  }

  return (
    <span aria-hidden="true" className="sheet-handle" onPointerDown={start}
      onPointerMove={move} onPointerUp={end} onLostPointerCapture={end} onPointerCancel={end} />
  );
}
