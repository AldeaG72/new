"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

type Option = { label: string; href: string; active: boolean };

/**
 * One chip for the city filter instead of ten: it shows the chosen city (or "Any city") and opens
 * a short list with Romanian cities first. Built on <details>, so it works before JavaScript
 * loads; once it has, a click outside or Escape closes it.
 */
export function CityPicker({
  label,
  active,
  any,
  groups,
}: {
  label: string;
  active: boolean;
  any: Option;
  groups: { title: string; options: Option[] }[];
}) {
  const root = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const el = root.current!;
    const outside = (e: PointerEvent) => {
      if (el.open && !el.contains(e.target as Node)) el.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  const item = (o: Option) => (
    <li key={o.href}>
      <Link
        href={o.href}
        scroll={false}
        aria-current={o.active ? "true" : undefined}
        onClick={() => root.current && (root.current.open = false)}
        className={cn(
          "flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 text-sm",
          o.active ? "font-semibold text-fg" : "text-muted hover:bg-bg hover:text-fg",
        )}
      >
        {o.label}
        {o.active && <Check className="size-4 text-accent" strokeWidth={3} aria-hidden />}
      </Link>
    </li>
  );

  return (
    <details ref={root} className="group relative">
      <summary
        className={cn(
          "inline-flex min-h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap rounded-full border border-dashed px-4 text-sm font-medium transition-colors [&::-webkit-details-marker]:hidden",
          active ? "border-accent bg-accent text-accent-fg" : "border-fg/25 text-muted hover:border-fg/60 hover:text-fg",
        )}
      >
        <MapPin className="size-4" aria-hidden />
        {label}
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="absolute left-0 z-30 mt-2 w-64 rounded-card border border-line bg-surface p-2 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.6)]">
        <ul>{item(any)}</ul>
        {groups.map((g) => (
          <div key={g.title} className="mt-2 border-t border-line pt-2">
            <p className="px-3 pb-1 text-xs font-semibold text-muted">{g.title}</p>
            <ul>{g.options.map(item)}</ul>
          </div>
        ))}
      </div>
    </details>
  );
}
