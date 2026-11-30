"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarRange, Check, ChevronDown, Search, X } from "lucide-react";
import { daysAgo, periodRange, PRESETS, type Selection } from "@/lib/admin/period";
import { cn } from "@/lib/utils";

export type PickerEvent = { id: string; title: string; startsAt: string; city?: string | null };

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Pick one or several concerts / festivals (searchable, with checkboxes) and a period
 * (last 7 / 30 / 90 days, everything, or your own dates).
 */
export function EventPeriodPicker({ events, value, onChange, periodLabel, hidePeriod = false }: { events: PickerEvent[]; value: Selection; onChange: (next: Selection) => void; periodLabel?: string; hidePeriod?: boolean }) {
  const t = useTranslations("picker");
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const date = (iso: string) => new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Bucharest" }).format(new Date(iso));
  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return events.filter((e) => words.every((w) => fold(`${e.title} ${e.city ?? ""}`).includes(w)));
  }, [events, q]);
  const chosen = new Set(value.events);
  const toggle = (id: string) => onChange({ ...value, events: chosen.has(id) ? value.events.filter((x) => x !== id) : [...value.events, id] });
  const summary =
    value.events.length === 0
      ? t("allEvents")
      : value.events.length === 1
        ? (events.find((e) => e.id === value.events[0])?.title ?? t("oneEvent"))
        : t("nEvents", { count: value.events.length });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div ref={box} className="relative">
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "inline-flex min-h-11 max-w-80 items-center gap-2 rounded-full border px-4 text-sm font-semibold",
            value.events.length ? "border-accent bg-accent/10 text-fg" : "border-line hover:border-fg/50",
          )}
        >
          <span className="truncate">{summary}</span>
          <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {open && (
          <div role="dialog" aria-label={t("pickEvents")} className="absolute left-0 z-40 mt-2 w-[min(26rem,calc(100vw-7rem))] rounded-card border border-line bg-surface p-3 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.7)]">
            <label className="relative block">
              <span className="sr-only">{t("search")}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="min-h-11 w-full rounded-xl border border-line bg-bg pl-9 pr-3 text-sm" />
            </label>
            <div className="mt-2 flex items-center justify-between px-1 text-xs text-muted">
              <span>{t("selected", { count: value.events.length })}</span>
              {value.events.length > 0 && (
                <button type="button" onClick={() => onChange({ ...value, events: [] })} className="font-semibold text-accent hover:underline">
                  {t("clear")}
                </button>
              )}
            </div>
            <ul className="mt-1 max-h-80 overflow-y-auto">
              {shown.map((e) => (
                <li key={e.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-bg">
                    <input type="checkbox" checked={chosen.has(e.id)} onChange={() => toggle(e.id)} className="peer sr-only" />
                    <span
                      aria-hidden
                      className={cn("grid size-5 shrink-0 place-items-center rounded-md border peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-accent", chosen.has(e.id) ? "border-accent bg-accent text-accent-fg" : "border-line")}
                    >
                      {chosen.has(e.id) && <Check className="size-3.5" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{e.title}</span>
                      <span className="block text-xs text-muted">
                        {date(e.startsAt)}
                        {e.city ? ` · ${e.city}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
              {shown.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted">{t("noMatch")}</li>}
            </ul>
          </div>
        )}
      </div>
      {value.events.slice(0, 3).map((id) => {
        const e = events.find((x) => x.id === id);
        return e ? (
          <span key={id} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-surface pl-3 pr-1 text-xs font-medium">
            <span className="max-w-44 truncate">{e.title}</span>
            <button type="button" onClick={() => toggle(id)} aria-label={t("remove", { name: e.title })} className="hit-44 grid size-7 place-items-center rounded-full text-muted hover:text-fg">
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ) : null;
      })}

      {!hidePeriod && (<>
      <div role="radiogroup" aria-label={periodLabel ?? t("period")} className="inline-flex flex-wrap items-center rounded-full border border-line bg-surface p-0.5">
        <CalendarRange className="mx-2 size-4 text-muted" aria-hidden />
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value.period.preset === p}
            onClick={() => {
              const r = periodRange({ preset: p, from: value.period.from, to: value.period.to });
              onChange({ ...value, period: p === "custom" ? { preset: p, from: value.period.from ?? daysAgo(29), to: value.period.to ?? daysAgo(0) } : { preset: p, ...r } });
            }}
            className={cn("hit-44 min-h-10 whitespace-nowrap rounded-full px-3 text-sm font-medium", value.period.preset === p ? "bg-fg text-bg" : "text-muted hover:text-fg")}
          >
            {t(`preset.${p}`)}
          </button>
        ))}
      </div>
      {value.period.preset === "custom" && (
        <span className="inline-flex flex-wrap items-center gap-2 text-sm">
          <label className="inline-flex items-center gap-1.5">
            <span className="text-muted">{t("from")}</span>
            <input type="date" value={value.period.from ?? ""} max={value.period.to ?? undefined} onChange={(e) => onChange({ ...value, period: { ...value.period, from: e.target.value || null } })} className="min-h-10 rounded-xl border border-line bg-bg px-2" />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-muted">{t("to")}</span>
            <input type="date" value={value.period.to ?? ""} min={value.period.from ?? undefined} onChange={(e) => onChange({ ...value, period: { ...value.period, to: e.target.value || null } })} className="min-h-10 rounded-xl border border-line bg-bg px-2" />
          </label>
        </span>
      )}
      </>)}
    </div>
  );
}
