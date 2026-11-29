"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The page's scrollbar, redrawn as a perforated rail with a ticket stub that slides down it.
 * Drag the stub or click the rail to jump; wheel, keys and touch scroll as always. Only on
 * devices with a mouse (phones keep their own overlay bar) and never in print.
 */
export function ScrollRail() {
  const rail = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ top: 0, size: 0, show: false });
  const drag = useRef<{ y: number; scroll: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const h = rail.current?.clientHeight ?? window.innerHeight;
      const size = Math.max(36, Math.min(h, (window.innerHeight / doc.scrollHeight) * h));
      setState({ size, top: max > 0 ? (window.scrollY / max) * (h - size) : 0, show: max > 40 });
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    const ro = new ResizeObserver(queue);
    ro.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      ro.disconnect();
    };
  }, []);

  const scrollFor = (railY: number) => {
    const doc = document.documentElement;
    const h = rail.current!.clientHeight - state.size;
    return Math.max(0, Math.min(1, railY / h)) * (doc.scrollHeight - window.innerHeight);
  };

  return (
    <div
      ref={rail}
      aria-hidden
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          const r = rail.current!.getBoundingClientRect();
          window.scrollTo({ top: scrollFor(e.clientY - r.top - state.size / 2), behavior: "smooth" });
        }
      }}
      className={`pointer-events-auto fixed inset-y-3 right-1.5 z-50 hidden w-3 cursor-pointer transition-opacity duration-300 print:hidden [@media(hover:hover)_and_(pointer:fine)]:block ${state.show ? "opacity-100" : "opacity-0"}`}
    >
      {/* The perforation */}
      <span className="pointer-events-none absolute inset-y-0 left-1/2 border-l-2 border-dashed border-line" />
      {/* The stub: lime, with two die-cut notches */}
      <span
        onPointerDown={(e) => {
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, scroll: state.top };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          window.scrollTo({ top: scrollFor(drag.current.scroll + e.clientY - drag.current.y) });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onLostPointerCapture={() => (drag.current = null)}
        style={{ height: state.size, transform: `translateY(${state.top}px)` }}
        className="absolute left-0 top-0 w-3 cursor-grab rounded-[4px] bg-accent transition-[width] hover:w-3.5 active:cursor-grabbing"
      >
        <span className="absolute -left-1 top-1/2 size-2 -translate-y-1/2 rounded-full bg-bg" />
        <span className="absolute -right-1 top-1/2 size-2 -translate-y-1/2 rounded-full bg-bg" />
      </span>
    </div>
  );
}
