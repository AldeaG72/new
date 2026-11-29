import "server-only";
import { getPublicEvents, totals, type PublicEvent } from "@/lib/events";
import type { Venue } from "./schema";

// Spec D1.2: the AI gets real context so recommendations aren't invented — the venues and
// up to 10 comparable (fictional) events with their prices and how fast they sold.

export async function aiContext(prompt: string) {
  const events = await getPublicEvents();
  const venues = new Map<string, Venue>();
  for (const e of events) if (e.venues) venues.set(e.venues.id, { id: e.venues.id, name: e.venues.name, city: e.venues.city, country: e.venues.country, capacity: e.venues.capacity });
  const allVenues = [...venues.values()];

  const text = prompt.toLowerCase();
  const city = allVenues.map((v) => v.city).find((c) => text.includes(c.toLowerCase()) || text.includes(c.toLowerCase().replace("-napoca", "")) || (c === "București" && /bucure|bucharest/.test(text)));
  const genres = ["techno", "rock", "hip-hop", "indie", "jazz", "pop"].filter((g) => text.includes(g.replace("-", "")) || text.includes(g));

  const score = (e: PublicEvent) => (e.genres.some((g) => genres.includes(g)) ? 2 : 0) + (e.venues?.city === city ? 1 : 0);
  const comparable = events
    .filter((e) => e.ticket_types.length && e.onsale_at)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 10)
    .map((e) => {
      const t = totals(e);
      const w1 = e.ticket_types.find((x) => x.wave === 1) ?? e.ticket_types[0];
      const daysOnSale = Math.max(1, Math.round((Math.min(Date.now(), Date.parse(e.starts_at)) - Date.parse(e.onsale_at!)) / 86_400_000));
      return {
        title: e.title,
        genres: e.genres,
        city: e.venues?.city,
        capacity: e.venues?.capacity,
        wave1_price: w1.price_cents / 100,
        currency: e.currency,
        sold_pct: Math.round(t.pct * 100),
        days_on_sale: daysOnSale,
        status: e.status,
      };
    });

  return { venues: city ? allVenues.filter((v) => v.city === city) : allVenues, allVenues, comparable, city: city ?? null };
}
