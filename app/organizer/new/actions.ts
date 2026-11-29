"use server";

import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { checkDraft, GeneratedEvent, type Venue } from "@/lib/ai/schema";
import { getPublicEvents } from "@/lib/events";
import { cityTimeZone } from "@/lib/format";
import { createClient, getViewer } from "@/lib/supabase/server";

const COVERS: Record<string, number[]> = { techno: [1, 2, 3, 4], rock: [1, 2, 3, 4], "hip-hop": [2, 3, 4], indie: [1, 2, 3, 4], jazz: [1, 2, 4], pop: [1, 2, 3, 4] };

/** "2027-03-15T20:00" in a city's time zone → UTC ISO string. */
function localToUtc(local: string, timeZone: string) {
  const asUtc = new Date(`${local}:00Z`).getTime();
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(asUtc));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(asUtc - (shown - asUtc)).toISOString();
}

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50);

export type PublishState = { error?: string };

/** D1.5 — publish: the event goes live (published / on_sale) and appears in the feed at once. */
export async function publishEvent(_prev: PublishState, formData: FormData): Promise<PublishState> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "organizer") return { error: "organizer_only" };

  const parsed = GeneratedEvent.safeParse(JSON.parse(String(formData.get("draft") ?? "null")));
  if (!parsed.success) return { error: "invalid_draft" };
  const d = parsed.data;

  const venues: Venue[] = [];
  for (const e of await getPublicEvents()) if (e.venues && !venues.some((v) => v.id === e.venues!.id)) venues.push({ ...e.venues });
  const problems = checkDraft(d, venues);
  if (problems.length) return { error: problems.join("; ") };
  const venue = venues.find((v) => v.id === d.venue_id)!;

  const supabase = await createClient(); // RLS: organizers can only insert their own events
  const { data: org } = await supabase.from("organizers").select("id").eq("owner_id", viewer.id).single();
  if (!org) return { error: "no_organizer" };

  const now = Date.now();
  const onsale = new Date(now + Math.max(0, d.launch.onsale_days_from_now) * 86_400_000).toISOString();
  const startsAt = localToUtc(d.starts_at_local, cityTimeZone(venue.city));
  const covers = COVERS[d.genres[0]] ?? [1];
  const slug = `${slugify(d.title) || "event"}-${Math.random().toString(36).slice(2, 6)}`;

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      organizer_id: org.id,
      venue_id: venue.id,
      title: d.title,
      slug,
      description: d.description_en,
      description_ro: d.description_ro,
      genres: d.genres,
      starts_at: startsAt,
      ends_at: new Date(Date.parse(startsAt) + 5 * 3_600_000).toISOString(),
      cover_image_url: `/covers/${d.genres[0]}-${covers[Math.floor(Math.random() * covers.length)]}.jpg`,
      status: d.launch.onsale_days_from_now <= 0 ? "on_sale" : "published",
      onsale_at: onsale,
      max_per_order: d.max_per_order,
      currency: d.currency,
      queue_rate_per_min: d.launch.queue_rate_per_min,
      presale_followers: d.launch.presale_followers,
      social_text: d.social_post,
      created_by_ai: true,
    })
    .select("id, slug")
    .single();
  if (error || !event) return { error: error?.message ?? "insert_failed" };

  const types = await supabase.from("ticket_types").insert(
    d.ticket_types.map((t, i) => ({ event_id: event.id, name: t.name, price_cents: t.price * 100, currency: d.currency, quantity_total: t.quantity, wave: t.wave, sort_order: i })),
  );
  if (types.error) return { error: types.error.message };
  if (d.upsells.length) {
    await supabase.from("upsells").insert(
      d.upsells.map((u) => ({ event_id: event.id, kind: u.kind, name: u.name_en, name_ro: u.name_ro, price_cents: u.price * 100, quantity_total: Math.max(50, Math.round(venue.capacity * 0.1)) })),
    );
  }

  revalidateTag("events");
  redirect(`/e/${event.slug}`);
}
