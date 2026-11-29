import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, BadgeCheck, CalendarDays, MapPin, Info } from "lucide-react";
import { Avatar, AvatarStack } from "@/components/avatars";
import { BottomNav } from "@/components/bottom-nav";
import { ShareButton } from "@/components/share-button";
import { SiteHeader } from "@/components/site-header";
import { EventMarket } from "@/components/market-section";
import { ParallaxCover } from "@/components/parallax-cover";
import { TicketPicker } from "@/components/ticket-picker";
import { effectiveOnsale, getPublicEvent, localizedDescription, phase, queueActive, waitingRoomOpen } from "@/lib/events";
import { formatEventDate } from "@/lib/format";
import { redis } from "@/lib/redis";
import { hasReminder, markReminderSeen } from "@/lib/reminders";
import { getViewer } from "@/lib/supabase/server";
import { getViewerContext } from "@/lib/viewer-context";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getPublicEvent((await params).slug);
  if (!event) return {};
  return {
    title: `${event.title} · biletzel`,
    description: event.description.slice(0, 150),
    openGraph: { images: event.cover_image_url ? [event.cover_image_url] : [] },
  };
}

// A2 — event page. Event data is cached (60 s); only "friends going" is per user.
export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const [event, t, locale, viewer] = await Promise.all([
    getPublicEvent(slug),
    getTranslations("event"),
    getLocale(),
    getViewer(),
  ]);
  if (!event) notFound();

  // Page visitors for the organizer dashboard: a Redis counter, not a database write per visit.
  void redis?.incr(`pv:${event.id}`).catch(() => null);
  // "Notify me": opening the event counts as seeing its reminder, so the banner goes away.
  const [ctx, reminded] = await Promise.all([
    getViewerContext(viewer, [event.id]),
    viewer ? markReminderSeen(event.id, viewer.id).then(() => hasReminder(event.id, viewer.id)) : Promise.resolve(false),
  ]);
  const friends = ctx?.friendsGoing.get(event.id) ?? [];
  const p = phase(event);
  const venue = event.venues;
  const bbox = venue ? [venue.lng - 0.01, venue.lat - 0.006, venue.lng + 0.01, venue.lat + 0.006].join(",") : "";

  return (
    <div className="pb-28 md:pb-12">
      <div className="mx-auto w-full max-w-6xl px-5 pt-5 sm:px-8">
        <SiteHeader viewer={viewer} />
      </div>

      <div className="relative mx-auto mt-5 aspect-[16/9] w-full max-w-6xl overflow-hidden sm:mt-6 sm:rounded-card md:aspect-[21/9]">
        {event.cover_image_url && <ParallaxCover src={event.cover_image_url} />}
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/30 to-transparent" />
        <Link
          href="/"
          aria-label={t("back")}
          className="absolute left-4 top-4 grid size-11 place-items-center rounded-full bg-bg/70 backdrop-blur hover:bg-bg"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
      </div>

      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_380px]">
        <main className="-mt-16 relative min-w-0 space-y-8 sm:-mt-20">
          <header className="space-y-3">
            <p className="flex flex-wrap gap-2">
              {event.genres.map((g) => (
                <span key={g} className="rounded-full border border-line bg-bg/70 px-3 py-1 text-xs font-medium backdrop-blur">
                  {g}
                </span>
              ))}
            </p>
            <h1 className="font-poster text-5xl font-black leading-[0.9] text-balance sm:text-7xl">{event.title}</h1>
            <p className="flex items-center gap-2 text-muted">
              <CalendarDays className="size-4 shrink-0" aria-hidden />
              {formatEventDate(event.starts_at, locale, venue?.city)}
            </p>
            <p className="flex items-center gap-2 text-muted">
              <MapPin className="size-4 shrink-0" aria-hidden />
              {venue?.name}, {venue?.city}
            </p>
            {event.organizers && (
              <p className="flex items-center gap-1.5 text-sm text-muted">
                {t("organizer")} <span className="font-semibold text-fg">{event.organizers.name}</span>
                {event.organizers.verified && <BadgeCheck className="size-4 text-accent" aria-hidden />}
              </p>
            )}
          </header>

          {/* Mobile: tickets right after the header */}
          <section className="space-y-4 lg:hidden" aria-label={t("tickets")}>
            <Tickets />
          </section>

          {event.event_artists.some(({ artists }) => artists?.real_person) && (
            <p role="note" className="flex items-start gap-2 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">
              <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> {t("demoReal")}
            </p>
          )}

          {event.event_artists.some(({ artists }) => artists) && (
          <section>
            <h2 className="mb-3 font-display text-xl font-bold">{t("lineup")}</h2>
            <ol className="flex flex-wrap gap-3">
              {event.event_artists.map(({ artists: a }, i) =>
                a ? (
                  <li key={a.id}>
                    <Link
                      href={a.slug ? `/a/${a.slug}` : "#"}
                      className="flex items-center gap-3 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 transition-colors hover:border-accent"
                    >
                      <Avatar name={a.name} src={a.image_url} size={i === 0 ? 40 : 32} />
                      <span className={i === 0 ? "font-semibold" : "text-sm"}>{a.name}</span>
                    </Link>
                  </li>
                ) : null,
              )}
            </ol>
          </section>
          )}

          <EventMarket eventId={event.id} />

          <section>
            <h2 className="mb-3 font-display text-xl font-bold">{t("about")}</h2>
            <p className="max-w-2xl leading-relaxed text-muted text-pretty">{localizedDescription(event, locale)}</p>
          </section>

          {venue && (
            <section>
              <h2 className="mb-3 font-display text-xl font-bold">{t("venue")}</h2>
              <p className="mb-3 text-sm text-muted">
                {venue.name} · {venue.address}, {venue.city}
              </p>
              <div className="overflow-hidden rounded-card border border-line">
                <iframe
                  title={venue.name}
                  loading="lazy"
                  className="h-56 w-full grayscale invert-[0.92] hue-rotate-180"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${venue.lat},${venue.lng}`}
                />
              </div>
              <a
                className="mt-2 inline-block text-sm text-accent hover:underline"
                href={`https://www.openstreetmap.org/?mlat=${venue.lat}&mlon=${venue.lng}#map=16/${venue.lat}/${venue.lng}`}
                target="_blank"
                rel="noreferrer"
              >
                {t("openMap")}
              </a>
            </section>
          )}
        </main>

        {/* Desktop: sticky ticket panel */}
        <aside className="hidden lg:block">
          <div className="sticky top-6 mt-6 space-y-4">
            <Tickets />
          </div>
        </aside>
      </div>
      <BottomNav />
    </div>
  );

  function Tickets() {
    return (
      <>
        <h2 className="font-display text-xl font-bold">{t("tickets")}</h2>
        <TicketPicker
          eventId={event!.id}
          reminded={reminded}
          slug={event!.slug}
          phase={p}
          onsaleAt={effectiveOnsale(event!)}
          maxPerOrder={event!.max_per_order}
          types={event!.ticket_types}
          queued={queueActive(event!)}
          waitingRoom={waitingRoomOpen(event!)}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {friends.length > 0 ? (
            <span className="flex items-center gap-2 text-sm">
              <AvatarStack names={friends.map((f) => f.display_name)} />
              {t("friendsGoing", { name: friends[0].display_name.split(" ")[0], rest: friends.length - 1 })}
            </span>
          ) : (
            <span />
          )}
          <ShareButton title={event!.title} />
        </div>
      </>
    );
  }
}
