import "server-only";
import { createServiceClient } from "@/lib/supabase/server";

/** Resale: the seller sets at most 90% of what they paid; the platform keeps 20% of the sale. */
export const RESALE_CAP = 0.9;
export const RESALE_FEE = 0.2;
export const capFor = (paidCents: number) => Math.floor(paidCents * RESALE_CAP);

/** A listing as the public sees it. Who sells is never part of it. */
export type MarketListing = {
  id: string;
  priceCents: number;
  originalCents: number;
  currency: string;
  typeName: string;
  typeDescription: string | null;
  vip: boolean;
  /** Resold from a group pack: how many tickets the pack had (the listing is one of them). */
  packOf: number;
  event: { title: string; slug: string; startsAt: string; cover: string | null; venue: string | null; city: string | null; genres: string[]; artists: string[] };
};

type Row = {
  id: string;
  price_cents: number;
  paid_cents: number;
  currency: string;
  status: string;
  reserved_until: string | null;
  tickets: { ticket_types: { name: string; description: string | null; wave: number | null; bundle_size: number | null } | null } | null;
  events: { title: string; slug: string; starts_at: string; cover_image_url: string | null; status: string; is_sandbox: boolean; genres: string[] | null; venues: { name: string; city: string } | null; event_artists: { artists: { name: string } | null }[] | null } | null;
};

/** Open listings (reservations that ran out count as open again), cheapest first. */
export async function getMarketListings(opts: { eventId?: string; limit?: number } = {}): Promise<MarketListing[]> {
  // The Market is a bonus on the pages that show it: if it can't load, those pages still work.
  try {
    return await loadListings(opts);
  } catch (e) {
    console.error("[market]", (e as Error).message);
    return [];
  }
}

async function loadListings({ eventId, limit = 60 }: { eventId?: string; limit?: number }): Promise<MarketListing[]> {
  const admin = createServiceClient();
  let q = admin
    .from("resale_listings")
    .select("id, price_cents, paid_cents, currency, status, reserved_until, tickets(ticket_types(name, description, wave, bundle_size)), events(title, slug, starts_at, cover_image_url, status, is_sandbox, genres, venues(name, city), event_artists(artists(name)))")
    .in("status", ["active", "reserved"])
    .order("price_cents", { ascending: true })
    .limit(limit);
  if (eventId) q = q.eq("event_id", eventId);
  const { data } = await q.returns<Row[]>();
  const now = Date.now();
  return (data ?? [])
    .filter((r) => r.status === "active" || (r.reserved_until && new Date(r.reserved_until).getTime() < now))
    .filter((r) => r.events && !r.events.is_sandbox && ["published", "on_sale", "sold_out"].includes(r.events.status) && new Date(r.events.starts_at).getTime() > now)
    .map((r) => {
      const tt = r.tickets?.ticket_types;
      return {
        id: r.id,
        priceCents: r.price_cents,
        originalCents: r.paid_cents,
        currency: r.currency,
        typeName: tt?.name ?? "",
        typeDescription: tt?.description ?? null,
        vip: (tt?.wave === null && (tt?.bundle_size ?? 1) <= 1) || /vip|table|backstage/i.test(tt?.name ?? ""),
        packOf: tt?.bundle_size ?? 1,
        event: {
          title: r.events!.title,
          slug: r.events!.slug,
          startsAt: r.events!.starts_at,
          cover: r.events!.cover_image_url,
          venue: r.events!.venues?.name ?? null,
          city: r.events!.venues?.city ?? null,
          genres: r.events!.genres ?? [],
          artists: (r.events!.event_artists ?? []).map((ea) => ea.artists?.name).filter(Boolean) as string[],
        },
      };
    });
}
