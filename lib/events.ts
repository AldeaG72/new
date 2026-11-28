import "server-only";
import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { buyableTypes, remaining } from "@/lib/engine/waves";
import { supabaseAnonKey, supabaseConfigured, supabaseUrl } from "@/lib/supabase/env";

export type TicketType = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  currency: string;
  quantity_total: number;
  quantity_sold: number;
  wave: number | null;
  sort_order: number;
};

export type PublicEvent = {
  id: string;
  slug: string;
  title: string;
  description: string;
  description_ro: string | null;
  genres: string[];
  starts_at: string;
  ends_at: string | null;
  cover_image_url: string | null;
  status: "published" | "on_sale" | "sold_out" | "ended";
  onsale_at: string | null;
  max_per_order: number;
  currency: string;
  is_demo_launch: boolean;
  organizer_id: string;
  organizers: { name: string; slug: string; verified: boolean } | null;
  venues: { name: string; city: string; country: string; lat: number; lng: number; address: string | null; capacity: number } | null;
  event_artists: { billing_order: number; artists: { id: string; name: string; genres: string[] } | null }[];
  ticket_types: TicketType[];
  upsells: { id: string; kind: string; name: string; name_ro: string | null; price_cents: number }[];
};

const SELECT = `id, slug, title, description, description_ro, genres, starts_at, ends_at, cover_image_url, status,
  onsale_at, max_per_order, currency, is_demo_launch, organizer_id,
  organizers(name, slug, verified),
  venues(name, city, country, lat, lng, address, capacity),
  event_artists(billing_order, artists(id, name, genres)),
  ticket_types(id, name, description, price_cents, currency, quantity_total, quantity_sold, wave, sort_order),
  upsells(id, kind, name, name_ro, price_cents)`;

/**
 * Every public event, read anonymously (RLS: published / on_sale / sold_out / ended) and
 * cached for 60 s, so the feed and event pages don't hit the database on each visit (spec rule 3).
 */
export const getPublicEvents = unstable_cache(
  async (): Promise<PublicEvent[]> => {
    if (!supabaseConfigured) return [];
    const anon = createSupabaseClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false } });
    const { data, error } = await anon.from("events").select(SELECT).order("starts_at").returns<PublicEvent[]>();
    if (error) throw new Error(`getPublicEvents: ${error.message}`);
    return (data ?? []).map((e) => ({
      ...e,
      ticket_types: [...e.ticket_types].sort((a, b) => a.sort_order - b.sort_order),
      event_artists: [...e.event_artists].sort((a, b) => a.billing_order - b.billing_order),
    }));
  },
  ["public-events-v2"],
  { revalidate: 60, tags: ["events"] },
);

export async function getPublicEvent(slug: string) {
  return (await getPublicEvents()).find((e) => e.slug === slug) ?? null;
}

// ───────── Derived state ─────────

/** The demo launch always opens at the next full hour, whenever the link is opened. */
export function effectiveOnsale(e: Pick<PublicEvent, "onsale_at" | "is_demo_launch">, now = Date.now()): string | null {
  if (e.is_demo_launch) {
    const next = new Date(now);
    next.setUTCMinutes(0, 0, 0);
    next.setUTCHours(next.getUTCHours() + 1);
    return next.toISOString();
  }
  return e.onsale_at;
}

export function totals(e: Pick<PublicEvent, "ticket_types">) {
  const total = e.ticket_types.reduce((s, t) => s + t.quantity_total, 0);
  const sold = e.ticket_types.reduce((s, t) => s + t.quantity_sold, 0);
  return { total, sold, left: total - sold, pct: total ? sold / total : 0 };
}

export type EventPhase = "past" | "sold_out" | "before_launch" | "on_sale";

export function phase(e: PublicEvent, now = Date.now()): EventPhase {
  if (e.status === "ended" || new Date(e.starts_at).getTime() < now) return "past";
  if (e.status === "sold_out" || totals(e).left === 0) return "sold_out";
  const onsale = effectiveOnsale(e, now);
  if (e.status === "published" || (onsale && new Date(onsale).getTime() > now)) return "before_launch";
  return "on_sale";
}

/** Lowest price that can be bought now (or the first wave's price before launch). */
export function fromPrice(e: PublicEvent): number | null {
  const pool = buyableTypes(e.ticket_types).filter((t) => remaining(t) > 0);
  const list = pool.length ? pool : e.ticket_types;
  return list.length ? Math.min(...list.map((t) => t.price_cents)) : null;
}

export type Badge =
  | { kind: "sold_out" }
  | { kind: "last_tickets" }
  | { kind: "launch"; at: string }
  | { kind: "past" }
  | null;

export function badge(e: PublicEvent, now = Date.now()): Badge {
  const p = phase(e, now);
  if (p === "past") return { kind: "past" };
  if (p === "sold_out") return { kind: "sold_out" };
  if (p === "before_launch") return { kind: "launch", at: effectiveOnsale(e, now)! };
  return totals(e).pct >= 0.9 ? { kind: "last_tickets" } : null;
}

export function localizedDescription(e: PublicEvent, locale: string) {
  return locale === "ro" && e.description_ro ? e.description_ro : e.description;
}
