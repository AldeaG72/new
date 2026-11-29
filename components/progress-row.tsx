"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A horizontal row without a scrollbar: under it, a perforated line whose lime part shows how
 * much of the row is in view and where. Hidden when everything already fits.
 */
export function ProgressRow({ children, className }: { children: React.ReactNode; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ left: 0, width: 100 });

  useEffect(() => {
    const el = row.current!;
    const measure = () => {
      const width = Math.min(100, (el.clientWidth / el.scrollWidth) * 100);
      const max = el.scrollWidth - el.clientWidth;
      setBar({ width, left: max > 0 ? (el.scrollLeft / max) * (100 - width) : 0 });
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, []);

  return (
    <div>
      <div ref={row} className={cn("no-scrollbar", className)}>
        {children}
      </div>
      {bar.width < 99.5 && (
        <div aria-hidden className="relative mx-0 mt-3 h-0.5 border-t-2 border-dashed border-line">
          <span className="absolute -top-0.5 h-0.5 rounded-full bg-accent transition-[left] duration-150 ease-out" style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />
        </div>
      )}
    </div>
  );
}
