import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CircleAlert, Search as SearchIcon } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { HomeHero } from "@/components/home-hero";
import { HomeMarket } from "@/components/market-section";
import { RollingNumber } from "@/components/motion/rolling-number";
import { ProgressRow } from "@/components/progress-row";
import { StampChip } from "@/components/stamp-chip";
import { CityPicker } from "@/components/city-picker";
import { ActiveStrip } from "@/components/active-strip";
import ScrollVelocity from "@/components/react-bits/scroll-velocity";
import { EventCard } from "@/components/event-card";
import { SiteHeader } from "@/components/site-header";
import { effectiveOnsale, getPublicEvents, phase, totals, type PublicEvent } from "@/lib/events";
import { getViewer } from "@/lib/supabase/server";
import { getViewerContext, recommendationScore, type ViewerContext } from "@/lib/viewer-context";
import { cn } from "@/lib/utils";

const GENRES = ["techno", "rock", "hip-hop", "indie", "jazz", "pop"] as const;
const RO_CITIES = ["Cluj-Napoca", "București"];
const OTHER_CITIES = ["Berlin", "Amsterdam", "Barcelona", "Lisboa", "Budapest", "Praha", "Wien", "Warszawa"];
const CITIES = [...RO_CITIES, ...OTHER_CITIES];
const WHEN = ["all", "week", "month", "later"] as const;
/** Cards a desktop section shows before "Show all": two rows of three. */
const DESKTOP_GRID = 6;

type Search = { error?: string; genre?: string; city?: string; when?: string; q?: string; focus?: string };

/** Case- and diacritic-insensitive text for search ("Grădina" matches "gradina"). */
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// A1 — the feed. Event data comes from a 60-second cache; only personal signals
// (genres, city, friends, follows) are read per request, through RLS.
export default async function Feed({ searchParams }: { searchParams: Promise<Search> }) {
  const [t, locale, viewer, params, all] = await Promise.all([
    getTranslations(),
    getLocale(),
    getViewer(),
    searchParams,
    getPublicEvents(),
  ]);

  const now = Date.now();
  const upcoming = all.filter((e) => phase(e, now) !== "past");
  const ctx = await getViewerContext(viewer, upcoming.map((e) => e.id));
  const friendsOf = (e: PublicEvent) => ctx?.friendsGoing.get(e.id) ?? [];

  const genre = GENRES.find((g) => g === params.genre);
  const city = CITIES.find((c) => c === params.city);
  const when = WHEN.find((w) => w === params.when) ?? "all";
  const q = (params.q ?? "").trim().slice(0, 80);
  // Words are separated by whitespace ("rock cluj" = "rock" and "cluj").
  const terms = fold(q).split(/\s+/).filter(Boolean);
  const filtering = Boolean(genre || city || when !== "all" || terms.length);

  const filtered = upcoming.filter((e) => {
    if (terms.length) {
      // Title, artists, venue, city, organizer and genre (its key and its name in this language,
      // so "techno berlin" works): every word has to match somewhere.
      const genreNames = e.genres.flatMap((g) => ((GENRES as readonly string[]).includes(g) ? [g, g.replace(/-/g, " "), t(`genres.${g}`)] : [g]));
      const hay = fold([e.title, e.venues?.name, e.venues?.city, e.organizers?.name, ...e.event_artists.map((a) => a.artists?.name), ...genreNames].filter(Boolean).join(" "));
      if (!terms.every((w) => hay.includes(w))) return false;
    }
    if (genre && !e.genres.includes(genre)) return false;
    if (city && e.venues?.city !== city) return false;
    const days = (new Date(e.starts_at).getTime() - now) / 86_400_000;
    if (when === "week" && days > 7) return false;
    if (when === "month" && days > 31) return false;
    if (when === "later" && days <= 31) return false;
    return true;
  });

  const sections = filtering ? [] : buildSections(upcoming, ctx, t);

  // The landing ticket's stub: the next sale to open, with its real countdown.
  const launch = upcoming
    .filter((e) => phase(e, now) === "before_launch")
    .map((e) => ({ e, at: effectiveOnsale(e, now) }))
    .filter((x): x is { e: PublicEvent; at: string } => Boolean(x.at))
    .sort((a, b) => a.at.localeCompare(b.at))[0];
  const nextLaunch = launch ? { title: launch.e.title, slug: launch.e.slug, city: launch.e.venues?.city ?? null, onsaleAt: launch.at } : null;

  const href = (patch: Partial<Search>) => {
    const next = { q: q || undefined, genre, city, when: when === "all" ? undefined : when, ...patch };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
    return qs ? `/?${qs}#filters` : "/#filters";
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-28 pt-5 sm:px-8 md:pb-12">
      <a href="#main" className="skip-link rounded-full bg-accent px-4 py-3 text-sm font-semibold text-accent-fg">
        {t("common.skipToContent")}
      </a>
      <SiteHeader viewer={viewer} />
      <main id="main" tabIndex={-1} className="outline-none">

      {params.error && (
        <p role="alert" className="mt-6 flex items-start gap-2 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {params.error === "rate_limited" ? t("auth.errorRateLimited") : t("auth.errorDemoUnavailable")}
        </p>
      )}

      {!viewer && (
        <HomeHero
          headline={t("landing.headline")}
          sub={t("landing.promise")}
          nextLaunch={nextLaunch}
          labels={{
            next: t("landing.nextLaunch"),
            none: t("landing.noLaunch"),
            see: t("landing.seeEvent"),
            find: t("landing.findEvent"),
            pro: t("auth.areOrganizer"),
          }}
        />
      )}

      {/* What's on: the page leads with finding an event. Signed in, this is the page's h1. */}
      <WhatsOn as={viewer ? "h1" : "h2"} className={viewer ? "mt-10" : "mt-20 md:mt-6"}>
        {t("feed.whatsOn")}
      </WhatsOn>

      {/* Search is a paper ticket: what you type on the left, how many shows match on the stub */}
      <nav id="filters" aria-label={t("feed.filters")} className="mt-5 scroll-mt-4 space-y-4">
        <form role="search" action="/#filters" className="grid max-w-2xl grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-[22px] outline-offset-2 focus-within:outline-2 focus-within:outline-accent">
          <div className="relative flex items-center gap-3 bg-paper px-5 text-ink">
            <SearchIcon className="size-5 shrink-0" aria-hidden />
            <label htmlFor="feed-search" className="sr-only">{t("feed.searchLabel")}</label>
            <input
              id="feed-search"
              name="q"
              type="search"
              defaultValue={q}
              autoFocus={params.focus === "search"}
              placeholder={t("feed.searchPlaceholder")}
              className="min-h-14 w-full bg-transparent text-base text-ink placeholder:text-ink/65 focus:outline-none"
            />
            <span aria-hidden className="absolute inset-y-3 right-0 border-r-2 border-dashed border-ink/30" />
            <span aria-hidden className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-bg" />
            <span aria-hidden className="absolute -bottom-2.5 -right-2.5 size-5 rounded-full bg-bg" />
            {genre && <input type="hidden" name="genre" value={genre} />}
            {city && <input type="hidden" name="city" value={city} />}
            {when !== "all" && <input type="hidden" name="when" value={when} />}
          </div>
          <p className="flex min-w-28 flex-col items-center justify-center bg-accent px-4 py-2 text-accent-fg" aria-live="polite">
            <span className="font-poster text-3xl font-black leading-none tabular-nums">
              <RollingNumber value={filtering ? filtered.length : upcoming.length} />
            </span>
            <span className="text-xs font-semibold">{t("feed.countLabel", { count: filtering ? filtered.length : upcoming.length })}</span>
          </p>
        </form>

        {/* Three controls instead of a wall of chips: genres as stamps (one swipeable line on phones),
            one city picker with Romania first, and a When switch. */}
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-3">
          <ActiveStrip key={genre ?? "all"} label={t("feed.genre")} className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:-mx-8 sm:px-8 lg:mx-0 lg:overflow-visible lg:px-0">
            {GENRES.map((g) => (
              <StampChip key={`${g}-${genre === g}`} href={href({ genre: genre === g ? undefined : g })} active={genre === g}>
                {t(`genres.${g}`)}
              </StampChip>
            ))}
          </ActiveStrip>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
            <CityPicker
              key={city ?? "any"}
              label={city ?? t("feed.anyCity")}
              active={Boolean(city)}
              any={{ label: t("feed.anyCity"), href: href({ city: undefined }), active: !city }}
              groups={[
                { title: t("feed.romania"), options: RO_CITIES.map((c) => ({ label: c, href: href({ city: c }), active: city === c })) },
                { title: t("feed.otherCities"), options: OTHER_CITIES.map((c) => ({ label: c, href: href({ city: c }), active: city === c })) },
              ]}
            />
            {/* Fits in English; in Romanian on a narrow phone it scrolls inside itself (the chosen
                option slides into view) instead of pushing the whole page sideways. */}
            <ActiveStrip
              key={`when-${when}`}
              label={t("feed.date")}
              className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-surface p-0.5"
            >
              {WHEN.map((w) => (
                <Link
                  key={w}
                  href={href({ when: w === "all" ? undefined : w })}
                  scroll={false}
                  aria-current={when === w ? "true" : undefined}
                  className={cn(
                    "hit-44 inline-flex min-h-10 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors",
                    when === w ? "bg-fg text-bg" : "text-muted hover:text-fg",
                  )}
                >
                  {t(`feed.when.${w}`)}
                </Link>
              ))}
            </ActiveStrip>
          </div>
        </div>
      </nav>

      {filtering ? (
        <section className="pt-8">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-display text-2xl font-bold">{t("feed.results", { count: filtered.length })}</h2>
            <Link href="/#filters" className="text-sm font-medium text-accent hover:underline">
              {/* Say exactly what the link removes: it resets the search text too */}
              {terms.length ? t(genre || city || when !== "all" ? "feed.clearAll" : "feed.clearSearch") : t("feed.clear")}
            </Link>
          </div>
          {filtered.length === 0 && <p className="-mt-2 mb-4 text-muted">{t("feed.noResultsHelp")}</p>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((e) => (
              <EventCard key={e.id} event={e} friends={friendsOf(e)} />
            ))}
          </div>
          <HomeMarket />
        </section>
      ) : (
        <>
          {sections.length === 0 && (
            <section className="pt-10">
              <p className="text-sm text-muted">{t("feed.empty")}</p>
              <HomeMarket />
            </section>
          )}
          {sections.map((s, i) => (
            // Phones: one swipeable row per section. Desktop: a grid of six, and "Show all" opens
            // the rest in place (a checkbox toggle, so it works without JavaScript).
            <section key={s.title} className="group/sec pt-10">
              <h2 className="mb-4 font-display text-2xl font-bold">{s.title}</h2>
              <ProgressRow className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 sm:-mx-8 sm:px-8 lg:mx-0 lg:grid lg:snap-none lg:grid-cols-3 lg:overflow-visible lg:px-0">
                {s.events.map((e, j) => (
                  <div
                    key={e.id}
                    className={cn(
                      "w-[78vw] max-w-80 shrink-0 snap-start sm:w-72 lg:w-auto lg:max-w-none",
                      j >= DESKTOP_GRID && "lg:hidden lg:group-has-[:checked]/sec:block",
                    )}
                  >
                    <EventCard event={e} friends={friendsOf(e)} priority={i === 0 && j < 2} />
                  </div>
                ))}
              </ProgressRow>
              {s.events.length > DESKTOP_GRID && (
                <label className="mt-4 hidden w-fit cursor-pointer items-center rounded-full border border-line px-5 text-sm font-semibold text-fg hover:border-fg/60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent lg:inline-flex lg:min-h-11">
                  <input type="checkbox" data-more className="sr-only" />
                  <span className="group-has-[:checked]/sec:hidden">{t("feed.showAll", { count: s.events.length })}</span>
                  <span className="hidden group-has-[:checked]/sec:inline">{t("feed.showFewer")}</span>
                </label>
              )}
              {/* Fans' resale market: one row, after the first row of events */}
              {i === 0 && <HomeMarket />}
            </section>
          ))}
        </>
      )}

      {!viewer && (
        <>
          {/* Tour-poster city list: drifts on its own, speeds up with the scroll */}
          <div aria-hidden className="-mx-5 mt-16 overflow-hidden py-6 sm:-mx-8">
            <ScrollVelocity
              texts={[CITIES.join("  ✦  "), GENRES.map((g) => t(`genres.${g}`)).join("  ✦  ")]}
              velocity={28}
              numCopies={4}
              outlineAlternate
              className="font-poster font-black"
              scrollerClassName="!text-5xl md:!text-7xl !leading-[1.05] !tracking-normal !font-poster !drop-shadow-none text-fg/90"
              parallaxClassName="py-1"
            />
          </div>
          <p className="text-center text-sm text-muted">
            <Link href="/control-room" className="font-semibold text-accent hover:underline">
              {t("landing.controlRoom")}
            </Link>
          </p>
        </>
      )}

      </main>
      <footer>
        <p className="pt-10 text-center text-xs text-muted" lang={locale}>
          {t("landing.eyebrow")}
        </p>
      </footer>
      <BottomNav />
    </div>
  );
}

function buildSections(
  upcoming: PublicEvent[],
  ctx: ViewerContext | null,
  t: Awaited<ReturnType<typeof getTranslations>>,
) {
  const onSale = upcoming.filter((e) => phase(e) === "on_sale");
  const sections: { title: string; events: PublicEvent[] }[] = [];

  if (ctx) {
    const scored = upcoming
      .map((e) => ({ e, score: recommendationScore(e, ctx) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.e.starts_at.localeCompare(b.e.starts_at));
    sections.push({ title: t("feed.forYou"), events: scored.slice(0, 10).map((x) => x.e) });
    if (ctx.city) {
      sections.push({ title: t("feed.inYourCity", { city: ctx.city }), events: upcoming.filter((e) => e.venues?.city === ctx.city) });
    }
    const withFriends = upcoming.filter((e) => (ctx.friendsGoing.get(e.id)?.length ?? 0) > 0);
    if (withFriends.length) sections.push({ title: t("feed.friendsGoing"), events: withFriends });
  } else {
    sections.push({
      title: t("feed.popular"),
      events: [...onSale].sort((a, b) => totals(b).pct - totals(a).pct).slice(0, 10),
    });
  }

  sections.push({
    title: t("feed.sellingFast"),
    events: onSale.filter((e) => totals(e).pct > 0.7).sort((a, b) => totals(b).pct - totals(a).pct),
  });
  sections.push({
    title: t("feed.launchingSoon"),
    events: upcoming.filter((e) => phase(e) === "before_launch"),
  });

  // Each event appears once, in the first (highest) section that wants it; the section title is
  // its reason. Sections left empty by this are dropped instead of showing "nothing here".
  const seen = new Set<string>();
  return sections
    .map((s) => ({ ...s, events: s.events.filter((e) => !seen.has(e.id) && seen.add(e.id)) }))
    .filter((s) => s.events.length > 0);
}

/** The feed's heading. Same look either way; only the level changes (the hero owns the h1 when signed out). */
function WhatsOn({ as: Tag, className, children }: { as: "h1" | "h2"; className?: string; children: React.ReactNode }) {
  return <Tag id="whats-on" className={cn("scroll-mt-6 font-poster text-5xl font-black leading-none sm:text-6xl", className)}>{children}</Tag>;
}
