import { z } from "zod";

export const GENRES = ["techno", "rock", "hip-hop", "indie", "jazz", "pop"] as const;

// What the AI returns (spec D1.3) — kept free of numeric/length constraints so it maps
// cleanly to a structured-output JSON schema; business rules are checked in checkDraft().
export const GeneratedEvent = z.object({
  title: z.string(),
  description_en: z.string(),
  description_ro: z.string(),
  genres: z.array(z.enum(GENRES)),
  venue_id: z.string(),
  starts_at_local: z.string().describe("Local date and time, format YYYY-MM-DDTHH:mm"),
  currency: z.enum(["RON", "EUR"]),
  ticket_types: z.array(
    z.object({
      name: z.string(),
      wave: z.number().int().nullable().describe("0, 1, 2… for price waves in order; null for an independent type such as VIP"),
      price: z.number().int().describe("Price in major units (lei / euro)"),
      quantity: z.number().int(),
    }),
  ),
  max_per_order: z.number().int(),
  launch: z.object({
    presale_followers: z.boolean(),
    presale_hours_before: z.number().int(),
    onsale_days_from_now: z.number().int(),
    queue_rate_per_min: z.number().int(),
  }),
  upsells: z.array(z.object({ kind: z.enum(["parking", "merch", "vip_upgrade"]), name_en: z.string(), name_ro: z.string(), price: z.number().int() })),
  social_post: z.string(),
  why: z.object({
    prices: z.string(),
    quantities: z.string(),
    date: z.string(),
    venue: z.string(),
    launch: z.string(),
    upsells: z.string(),
  }),
});
export type GeneratedEvent = z.infer<typeof GeneratedEvent>;

export type Venue = { id: string; name: string; city: string; country: string; capacity: number };

/** Business rules the structured output can't express. Returns human-readable problems. */
export function checkDraft(d: GeneratedEvent, venues: Venue[]): string[] {
  const problems: string[] = [];
  const venue = venues.find((v) => v.id === d.venue_id);
  if (!venue) problems.push(`venue_id must be one of: ${venues.map((v) => v.id).join(", ")}`);
  if (!d.title.trim()) problems.push("title is empty");
  if (!d.genres.length) problems.push("at least one genre is required");
  if (Number.isNaN(Date.parse(d.starts_at_local))) problems.push("starts_at_local is not a valid date");
  else if (Date.parse(d.starts_at_local) < Date.now()) problems.push("starts_at_local is in the past");
  if (d.ticket_types.length < 2 || d.ticket_types.length > 6) problems.push("use 2–6 ticket types");
  if (d.ticket_types.some((t) => t.price <= 0 || t.quantity <= 0)) problems.push("prices and quantities must be positive");
  const total = d.ticket_types.reduce((s, t) => s + t.quantity, 0);
  if (venue && total > venue.capacity) problems.push(`total quantity ${total} exceeds venue capacity ${venue.capacity}`);
  if (d.max_per_order < 1 || d.max_per_order > 10) problems.push("max_per_order must be 1–10");
  if (d.launch.queue_rate_per_min < 50) problems.push("queue_rate_per_min must be at least 50");
  return problems;
}
