import "server-only";
import { getPublicEvents, phase, type PublicEvent } from "@/lib/events";
import { getMarketListings } from "@/lib/market";
import { EUR_TO_RON } from "@/lib/reports/shared";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type Artist = { id: string; name: string; slug: string; genres: string[]; bio: string | null; bio_ro: string | null; real_person: boolean; image_url: string | null; image_credit: string | null; image_source: string | null };
export type NextShow = { title: string; slug: string; startsAt: string; city: string | null };

/** Festivals are events with three or more acts; everything else is a concert. */
const isFestival = (e: PublicEvent) => e.event_artists.length >= 3;

/** Upcoming events per artist, soonest first. */
function upcomingByArtist(events: PublicEvent[], now = Date.now()) {
  const by = new Map<string, PublicEvent[]>();
  for (const e of events) {
    if (phase(e, now) === "past") continue;
    for (const ea of e.event_artists) if (ea.artists) by.set(ea.artists.id, [...(by.get(ea.artists.id) ?? []), e]);
  }
  for (const list of by.values()) list.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return by;
}
const show = (e: PublicEvent): NextShow => ({ title: e.title, slug: e.slug, startsAt: e.starts_at, city: e.venues?.city ?? null });

export async function getArtists(): Promise<(Artist & { upcoming: number; followers: number; next: NextShow | null; cities: string[] })[]> {
  const admin = createServiceClient();
  const [{ data: artists }, { data: follows }, events] = await Promise.all([
    admin.from("artists").select("id, name, slug, genres, bio, bio_ro, real_person, image_url, image_credit, image_source").not("slug", "is", null).order("name"),
    admin.from("follows").select("target_id").eq("target_type", "artist"),
    getPublicEvents(),
  ]);
  const upcoming = upcomingByArtist(events);
  const followers = new Map<string, number>();
  for (const f of follows ?? []) followers.set(f.target_id, (followers.get(f.target_id) ?? 0) + 1);
  return (artists ?? []).map((a) => {
    const list = upcoming.get(a.id) ?? [];
    return {
      ...(a as Artist),
      upcoming: list.length,
      followers: followers.get(a.id) ?? 0,
      next: list[0] ? show(list[0]) : null,
      cities: [...new Set(list.map((e) => e.venues?.city).filter(Boolean) as string[])],
    };
  });
}

/** The artists this viewer follows (RLS: their own rows). */
export async function followedArtistIds(viewerId: string | null) {
  if (!viewerId) return [] as string[];
  const { data } = await (await createClient()).from("follows").select("target_id").eq("user_id", viewerId).eq("target_type", "artist");
  return (data ?? []).map((r) => r.target_id as string);
}

/** Where to listen (search pages, so nothing is invented): only for real artists. */
export function listenLinks(a: Pick<Artist, "name" | "real_person">) {
  if (!a.real_person) return [];
  const q = encodeURIComponent(a.name);
  return [
    { kind: "spotify" as const, href: `https://open.spotify.com/search/${q}` },
    { kind: "youtube" as const, href: `https://www.youtube.com/results?search_query=${q}` },
    { kind: "apple" as const, href: `https://music.apple.com/ro/search?term=${q}` },
  ];
}

/** One artist's page: what's coming, resale tickets for it, who follows and similar artists. */
export async function getArtistPage(slug: string, viewerId: string | null) {
  const admin = createServiceClient();
  const { data: artist } = await admin.from("artists").select("id, name, slug, genres, bio, bio_ro, real_person, image_url, image_credit, image_source").eq("slug", slug).maybeSingle();
  if (!artist) return null;
  const [{ count }, following, events, { data: allFollows }, all, listings] = await Promise.all([
    admin.from("follows").select("*", { count: "exact", head: true }).eq("target_type", "artist").eq("target_id", artist.id),
    viewerId
      ? (await createClient()).from("follows").select("target_id").eq("user_id", viewerId).eq("target_type", "artist").eq("target_id", artist.id).maybeSingle().then((r) => Boolean(r.data))
      : Promise.resolve(false),
    getPublicEvents(),
    admin.from("follows").select("user_id, target_id").eq("target_type", "artist"),
    getArtists(),
    getMarketListings({ limit: 200 }),
  ]);
  const now = Date.now();
  const mine = events.filter((e) => e.event_artists.some((ea) => ea.artists?.id === artist.id));
  const upcoming = mine.filter((e) => phase(e, now) !== "past");

  // Resale tickets for this artist's upcoming shows: how many, and the cheapest (compared in RON).
  const slugs = new Set(upcoming.map((e) => e.slug));
  const resale = listings.filter((l) => slugs.has(l.event.slug));
  const cheapest = resale.reduce<(typeof resale)[number] | null>((m, l) => {
    const ron = (x: typeof l) => (x.currency === "EUR" ? x.priceCents * EUR_TO_RON : x.priceCents);
    return !m || ron(l) < ron(m) ? l : m;
  }, null);

  // Similar: fans who follow this artist also follow… (then shared genres, then busy artists).
  const fans = new Set((allFollows ?? []).filter((f) => f.target_id === artist.id).map((f) => f.user_id));
  const coFollow = new Map<string, number>();
  for (const f of allFollows ?? []) if (fans.has(f.user_id) && f.target_id !== artist.id) coFollow.set(f.target_id, (coFollow.get(f.target_id) ?? 0) + 1);
  const genres = new Set(artist.genres as string[]);
  const similar = all
    .filter((a) => a.id !== artist.id)
    .map((a) => ({ a, score: (coFollow.get(a.id) ?? 0) * 3 + a.genres.filter((g) => genres.has(g)).length * 2 + (a.upcoming > 0 ? 1 : 0), shared: coFollow.get(a.id) ?? 0 }))
    .filter((x) => x.score > 1)
    .sort((x, y) => y.score - x.score || y.a.upcoming - x.a.upcoming)
    .slice(0, 6)
    .map(({ a, shared }) => ({ id: a.id, name: a.name, slug: a.slug, image_url: a.image_url, genres: a.genres, upcoming: a.upcoming, sharedFans: shared }));

  return {
    artist: artist as Artist,
    followers: count ?? 0,
    following,
    launches: upcoming.filter((e) => phase(e, now) === "before_launch"),
    concerts: upcoming.filter((e) => !isFestival(e) && phase(e, now) !== "before_launch"),
    festivals: upcoming.filter((e) => isFestival(e) && phase(e, now) !== "before_launch"),
    past: mine.filter((e) => phase(e, now) === "past").slice(-6).reverse(),
    resale: { count: resale.length, cheapest: cheapest ? { cents: cheapest.priceCents, currency: cheapest.currency } : null },
    similar,
  };
}
