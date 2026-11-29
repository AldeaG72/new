"use client";

import { useEffect, useRef } from "react";

/**
 * A row that scrolls sideways on phones. When it loads with a chosen item that sits past the
 * edge, it slides that item into view (sideways only; the page itself doesn't move).
 */
export function ActiveStrip({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current!;
    const active = el.querySelector<HTMLElement>("[aria-current]");
    if (!active || el.scrollWidth <= el.clientWidth) return;
    const box = el.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < box.left || item.right > box.right) el.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
  }, []);
  return (
    <div ref={row} role="group" aria-label={label} className={className}>
      {children}
    </div>
  );
}
