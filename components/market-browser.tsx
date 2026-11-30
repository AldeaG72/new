"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownUp, Check, MapPin, Search as SearchIcon } from "lucide-react";
import { MarketTicket, type MarketTicketView } from "@/components/market-ticket";
import { RollingNumber } from "@/components/motion/rolling-number";
import { cn } from "@/lib/utils";

export type MarketItem = {
  view: MarketTicketView;
  title: string;
  venue: string | null;
  city: string | null;
  genres: string[];
  /** Who plays: searching an artist finds their shows. */
  artists: string[];
  startsAt: string;
  vip: boolean;
  /** Price in RON (EUR converted) for sorting across currencies. */
  priceRon: number;
  savePct: number;
};

const WHEN = ["all", "week", "month", "later"] as const;
const KIND = ["all", "general", "vip"] as const;
const SORT = ["price", "saving", "soon"] as const;
const RO_CITIES = ["Cluj-Napoca", "București"];
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * The whole Market, searchable and filterable on the spot: search (event, venue, city, ticket
 * type), city, genre, date, general / VIP, and the order (cheapest, biggest saving, soonest).
 */
export function MarketBrowser({ items, labels, initialQuery = "" }: { items: MarketItem[]; labels: { buy: string; was: string; save: string; vip: string; from?: string }; initialQuery?: string }) {
  const t = useTranslations("marketSearch");
  const tf = useTranslations("feed");
  const tg = useTranslations("genres");
  const [q, setQ] = useState(initialQuery);
  const [city, setCity] = useState("");
  const [genre, setGenre] = useState("");
  const [when, setWhen] = useState<(typeof WHEN)[number]>("all");
  const [kind, setKind] = useState<(typeof KIND)[number]>("all");
  const [sort, setSort] = useState<(typeof SORT)[number]>("price");

  const cities = useMemo(() => {
    const all = [...new Set(items.map((i) => i.city).filter(Boolean) as string[])];
    return [...all.filter((c) => RO_CITIES.includes(c)).sort(), ...all.filter((c) => !RO_CITIES.includes(c)).sort()];
  }, [items]);
  const genres = useMemo(() => [...new Set(items.flatMap((i) => i.genres))].sort(), [items]);

  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const now = Date.now();
    const out = items.filter((i) => {
      if (words.length) {
        const hay = fold([i.title, i.venue, i.city, i.view.typeName, i.view.typeDescription, ...i.artists, ...i.genres.map((g) => `${g} ${tg.has(g) ? tg(g) : ""}`)].filter(Boolean).join(" "));
        if (!words.every((w) => hay.includes(w))) return false;
      }
      if (city && i.city !== city) return false;
      if (genre && !i.genres.includes(genre)) return false;
      if (kind === "vip" && !i.vip) return false;
      if (kind === "general" && i.vip) return false;
      const days = (new Date(i.startsAt).getTime() - now) / 86_400_000;
      if (when === "week" && days > 7) return false;
      if (when === "month" && days > 31) return false;
      if (when === "later" && days <= 31) return false;
      return true;
    });
    return out.sort((a, b) =>
      sort === "saving" ? b.savePct - a.savePct || a.priceRon - b.priceRon : sort === "soon" ? a.startsAt.localeCompare(b.startsAt) || a.priceRon - b.priceRon : a.priceRon - b.priceRon,
    );
  }, [items, q, city, genre, kind, when, sort, tg]);

  const filtering = Boolean(q.trim() || city || genre || when !== "all" || kind !== "all");
  const clear = () => {
    setQ("");
    setCity("");
    setGenre("");
    setWhen("all");
    setKind("all");
  };

  return (
    <div className="mt-8">
      {/* Search is a paper ticket, like on the home page: what you type left, how many tickets on the stub */}
      <form role="search" onSubmit={(e) => e.preventDefault()} className="grid max-w-2xl grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-[22px] outline-offset-2 focus-within:outline-2 focus-within:outline-accent">
        <div className="relative flex items-center gap-3 bg-paper px-5 text-ink">
          <SearchIcon className="size-5 shrink-0" aria-hidden />
          <label htmlFor="market-search" className="sr-only">{t("searchLabel")}</label>
          <input
            id="market-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("placeholder")}
            className="min-h-14 w-full bg-transparent text-base text-ink placeholder:text-ink/65"
          />
          <span aria-hidden className="absolute inset-y-3 right-0 border-r-2 border-dashed border-ink/30" />
          <span aria-hidden className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-bg" />
          <span aria-hidden className="absolute -bottom-2.5 -right-2.5 size-5 rounded-full bg-bg" />
        </div>
        <p className="flex min-w-28 flex-col items-center justify-center bg-accent px-4 py-2 text-accent-fg" aria-live="polite">
          <span className="font-poster text-3xl font-black leading-none tabular-nums">
            <RollingNumber value={shown.length} />
          </span>
          <span className="text-xs font-semibold">{t("count", { count: shown.length })}</span>
        </p>
      </form>

      <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        {/* Genres: stamp chips (tap again to remove) */}
        {genres.length > 0 && (
          <div role="group" aria-label={tf("genre")} className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:-mx-8 sm:px-8 lg:mx-0 lg:overflow-visible lg:px-0">
            {genres.map((g) => (
              <Stamp key={g} active={genre === g} onClick={() => setGenre(genre === g ? "" : g)}>
                {tg.has(g) ? tg(g) : g}
              </Stamp>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <label className={cn("relative inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed pl-4 pr-3 text-sm font-medium", city ? "border-accent bg-accent text-accent-fg" : "border-fg/25 text-muted hover:border-fg/60")}>
            <MapPin className="size-4" aria-hidden />
            <span className="sr-only">{t("city")}</span>
            <select value={city} onChange={(e) => setCity(e.target.value)} className="min-h-11 cursor-pointer appearance-none bg-transparent pr-1 font-medium outline-none">
              <option value="">{tf("anyCity")}</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Segmented label={t("when")} value={when} onChange={setWhen} options={WHEN.map((w) => ({ value: w, label: tf(`when.${w}`) }))} />
          <Segmented label={t("kindLabel")} value={kind} onChange={setKind} options={KIND.map((k) => ({ value: k, label: t(`kind.${k}`) }))} />
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {filtering ? t("results", { count: shown.length }) : t("all", { count: items.length })}
          {filtering && (
            <button type="button" onClick={clear} className="hit-44 ml-3 font-semibold text-accent hover:underline">
              {t("clear")}
            </button>
          )}
        </p>
        <label className="inline-flex items-center gap-2 text-sm">
          <ArrowDownUp className="size-4 text-muted" aria-hidden />
          <span className="text-muted">{t("sortBy")}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as (typeof SORT)[number])} className="min-h-10 rounded-full border border-line bg-surface px-3 font-medium">
            {SORT.map((s) => (
              <option key={s} value={s}>
                {t(`sort.${s}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="mt-6 rounded-card border border-dashed border-line px-5 py-10 text-center">
          <p className="font-display text-xl font-bold">{t("none")}</p>
          <p className="mt-1 text-muted">{t("noneHelp")}</p>
          <button type="button" onClick={clear} className="mt-4 min-h-11 rounded-full border border-line px-5 font-semibold hover:border-accent">
            {t("clear")}
          </button>
        </div>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {shown.map((i) => (
            <li key={i.view.id}>
              <MarketTicket t={i.view} labels={labels} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A filter chip that looks like the home page's stamped filters (button, not a link). */
function Stamp({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={cn(
          "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-dashed px-4 text-sm font-medium transition-colors",
          active ? "border-accent bg-accent text-accent-fg" : "border-fg/25 text-muted hover:border-fg/60 hover:text-fg",
        )}
      >
        {children}
      </button>
      {active && (
        <span aria-hidden className="pointer-events-none absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-fg text-bg ring-2 ring-bg">
          <Check className="size-3" strokeWidth={3.5} />
        </span>
      )}
    </span>
  );
}

function Segmented<V extends string>({ label, value, onChange, options }: { label: string; value: V; onChange: (v: V) => void; options: { value: V; label: string }[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("hit-44 inline-flex min-h-10 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors", value === o.value ? "bg-fg text-bg" : "text-muted hover:text-fg")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
