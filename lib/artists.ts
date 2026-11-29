import "server-only";
import { getPublicEvents, phase, type PublicEvent } from "@/lib/events";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type Artist = { id: string; name: string; slug: string; genres: string[]; bio: string | null; bio_ro: string | null; real_person: boolean; image_url: string | null; image_credit: string | null; image_source: string | null };

/** Festivals are events with three or more acts; everything else is a concert. */
const isFestival = (e: PublicEvent) => e.event_artists.length >= 3;

export async function getArtists(): Promise<(Artist & { upcoming: number; followers: number })[]> {
  const admin = createServiceClient();
  const [{ data: artists }, { data: follows }, events] = await Promise.all([
    admin.from("artists").select("id, name, slug, genres, bio, bio_ro, real_person, image_url, image_credit, image_source").not("slug", "is", null).order("name"),
    admin.from("follows").select("target_id").eq("target_type", "artist"),
    getPublicEvents(),
  ]);
  const now = Date.now();
  const upcoming = new Map<string, number>();
  for (const e of events) if (phase(e, now) !== "past") for (const ea of e.event_artists) if (ea.artists) upcoming.set(ea.artists.id, (upcoming.get(ea.artists.id) ?? 0) + 1);
  const followers = new Map<string, number>();
  for (const f of follows ?? []) followers.set(f.target_id, (followers.get(f.target_id) ?? 0) + 1);
  return (artists ?? []).map((a) => ({ ...(a as Artist), upcoming: upcoming.get(a.id) ?? 0, followers: followers.get(a.id) ?? 0 }));
}

/** One artist's page: what's coming (concerts, festivals, ticket launches) and who follows. */
export async function getArtistPage(slug: string, viewerId: string | null) {
  const admin = createServiceClient();
  const { data: artist } = await admin.from("artists").select("id, name, slug, genres, bio, bio_ro, real_person, image_url, image_credit, image_source").eq("slug", slug).maybeSingle();
  if (!artist) return null;
  const [{ count }, following, events] = await Promise.all([
    admin.from("follows").select("*", { count: "exact", head: true }).eq("target_type", "artist").eq("target_id", artist.id),
    viewerId
      ? (await createClient()).from("follows").select("target_id").eq("user_id", viewerId).eq("target_type", "artist").eq("target_id", artist.id).maybeSingle().then((r) => Boolean(r.data))
      : Promise.resolve(false),
    getPublicEvents(),
  ]);
  const now = Date.now();
  const mine = events.filter((e) => e.event_artists.some((ea) => ea.artists?.id === artist.id));
  const upcoming = mine.filter((e) => phase(e, now) !== "past");
  return {
    artist: artist as Artist,
    followers: count ?? 0,
    following,
    launches: upcoming.filter((e) => phase(e, now) === "before_launch"),
    concerts: upcoming.filter((e) => !isFestival(e) && phase(e, now) !== "before_launch"),
    festivals: upcoming.filter((e) => isFestival(e) && phase(e, now) !== "before_launch"),
    past: mine.filter((e) => phase(e, now) === "past").slice(-6).reverse(),
  };
}
