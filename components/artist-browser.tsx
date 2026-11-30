"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Check, MapPin, Search as SearchIcon } from "lucide-react";
import { Avatar } from "@/components/avatars";
import { RollingNumber } from "@/components/motion/rolling-number";
import { cn } from "@/lib/utils";

export type ArtistItem = {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  genres: string[];
  upcoming: number;
  followers: number;
  cities: string[];
  next: { title: string; startsAt: string; city: string | null } | null;
  followed: boolean;
};

const RO_CITIES = ["Cluj-Napoca", "București"];
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * The artists as a poster wall, now searchable: name or genre, genre stamps, a city they play
 * in, and "only with shows announced". The artists you follow come first; every name says how
 * many shows are coming and when the next one is.
 */
export function ArtistBrowser({ items, signedIn }: { items: ArtistItem[]; signedIn: boolean }) {
  const t = useTranslations("artistList");
  const tg = useTranslations("genres");
  const tf = useTranslations("feed");
  const locale = useLocale();
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("");
  const [city, setCity] = useState("");
  const [withShows, setWithShows] = useState(false);

  const genres = useMemo(() => [...new Set(items.flatMap((a) => a.genres))].sort(), [items]);
  const cities = useMemo(() => {
    const all = [...new Set(items.flatMap((a) => a.cities))];
    return [...all.filter((c) => RO_CITIES.includes(c)).sort(), ...all.filter((c) => !RO_CITIES.includes(c)).sort()];
  }, [items]);
  const label = (g: string) => (tg.has(g) ? tg(g) : g);

  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return items.filter((a) => {
      if (words.length && !words.every((w) => fold([a.name, ...a.genres, ...a.genres.map(label), ...a.cities].join(" ")).includes(w))) return false;
      if (genre && !a.genres.includes(genre)) return false;
      if (city && !a.cities.includes(city)) return false;
      if (withShows && a.upcoming === 0) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, genre, city, withShows]);
  const followed = shown.filter((a) => a.followed);
  const rest = shown.filter((a) => !a.followed);
  const filtering = Boolean(q.trim() || genre || city || withShows);
  const date = (iso: string) => new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "numeric", month: "short", timeZone: "Europe/Bucharest" }).format(new Date(iso));

  const wall = (list: ArtistItem[]) => (
    <ul className="flex flex-wrap items-start gap-x-8 gap-y-5">
      {list.map((a) => (
        <li key={a.id} className="min-w-0">
          <Link href={`/a/${a.slug}`} className="group inline-flex items-center gap-3">
            <Avatar name={a.name} src={a.image} size={a.upcoming > 0 ? 48 : 34} />
            <span className={cn("font-poster font-black leading-none transition-colors group-hover:text-accent", a.upcoming > 0 ? "text-5xl text-fg sm:text-6xl" : "text-3xl text-muted sm:text-4xl")}>{a.name}</span>
          </Link>
          {/* What the number used to say on its own: shows coming, and the next one */}
          <p className={cn("mt-1 text-xs", a.upcoming > 0 ? "text-muted" : "text-muted/80")} style={{ paddingLeft: a.upcoming > 0 ? 60 : 46 }}>
            {a.upcoming > 0 && a.next ? (
              <>
                <span className="font-semibold text-accent">{t("shows", { count: a.upcoming })}</span> · {t("next", { date: date(a.next.startsAt), city: a.next.city ?? "—" })}
              </>
            ) : (
              t("noShows")
            )}
          </p>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mt-8">
      <form role="search" onSubmit={(e) => e.preventDefault()} className="grid max-w-2xl grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-[22px] outline-offset-2 focus-within:outline-2 focus-within:outline-accent">
        <div className="relative flex items-center gap-3 bg-paper px-5 text-ink">
          <SearchIcon className="size-5 shrink-0" aria-hidden />
          <label htmlFor="artist-search" className="sr-only">{t("searchLabel")}</label>
          <input id="artist-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("placeholder")} className="min-h-14 w-full bg-transparent text-base text-ink placeholder:text-ink/65" />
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
        <div role="group" aria-label={tf("genre")} className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:-mx-8 sm:px-8 lg:mx-0 lg:overflow-visible lg:px-0">
          {genres.map((g) => (
            <Stamp key={g} active={genre === g} onClick={() => setGenre(genre === g ? "" : g)}>
              {label(g)}
            </Stamp>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className={cn("relative inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed pl-4 pr-3 text-sm font-medium", city ? "border-accent bg-accent text-accent-fg" : "border-fg/25 text-muted hover:border-fg/60")}>
            <MapPin className="size-4" aria-hidden />
            <span className="sr-only">{t("city")}</span>
            <select value={city} onChange={(e) => setCity(e.target.value)} className="min-h-11 cursor-pointer appearance-none bg-transparent pr-1 font-medium outline-none">
              <option value="">{t("anyCity")}</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <Stamp active={withShows} onClick={() => setWithShows((v) => !v)}>
            {t("withShows")}
          </Stamp>
        </div>
      </div>

      {filtering && (
        <p className="mt-5 text-sm text-muted">
          {t("results", { count: shown.length })}
          <button
            type="button"
            onClick={() => {
              setQ("");
              setGenre("");
              setCity("");
              setWithShows(false);
            }}
            className="hit-44 ml-3 font-semibold text-accent hover:underline"
          >
            {t("clear")}
          </button>
        </p>
      )}

      {signedIn && followed.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-4 font-display text-2xl font-bold">{t("following")}</h2>
          {wall(followed)}
        </section>
      )}
      <section className="mt-8">
        {signedIn && followed.length > 0 && <h2 className="mb-4 font-display text-2xl font-bold">{t("everyone")}</h2>}
        {rest.length > 0 ? wall(rest) : followed.length === 0 && <p className="rounded-card border border-dashed border-line px-5 py-10 text-center text-muted">{t("none")}</p>}
      </section>
    </div>
  );
}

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
