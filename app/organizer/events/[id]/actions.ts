"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { currentWave } from "@/lib/engine/waves";
import { reservationStore } from "@/lib/redis";
import { createClient, getViewer } from "@/lib/supabase/server";

type Result = { ok: boolean; message: string };

/** Loads the event only if the caller owns it (RLS + explicit owner check). */
async function ownEvent(eventId: string) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "organizer") return null;
  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("id, organizer_id, ticket_types(id, wave, price_cents, quantity_total, quantity_sold), organizers!inner(owner_id)")
    .eq("id", eventId)
    .eq("organizers.owner_id", viewer.id)
    .maybeSingle();
  return event ? { supabase, event } : null;
}

function done(eventId: string, message: string): Result {
  revalidateTag("events");
  revalidatePath(`/organizer/events/${eventId}`);
  return { ok: true, message };
}

/** "Open the next wave now": remaining stock of the current wave moves to the next one. */
export async function openNextWave(eventId: string): Promise<Result> {
  const own = await ownEvent(eventId);
  if (!own || !reservationStore) return { ok: false, message: "forbidden" };
  const types = own.event.ticket_types as { id: string; wave: number | null; quantity_total: number; quantity_sold: number }[];
  const stock = await reservationStore.getStock(eventId, types.map((t) => t.id));
  const live = types.map((t) => ({ ...t, quantity_sold: t.quantity_total - (stock[t.id] ?? t.quantity_total - t.quantity_sold) }));
  const cw = currentWave(live);
  const cur = live.find((t) => t.wave === cw);
  const next = live.filter((t) => t.wave !== null && cw !== null && t.wave > cw).sort((a, b) => a.wave! - b.wave!)[0];
  if (!cur || !next) return { ok: false, message: "no_next_wave" };
  const moved = await reservationStore.moveStock(eventId, cur.id, next.id);
  await own.supabase.from("ticket_types").update({ quantity_total: cur.quantity_total - moved }).eq("id", cur.id);
  await own.supabase.from("ticket_types").update({ quantity_total: next.quantity_total + moved }).eq("id", next.id);
  return done(eventId, `moved:${moved}`);
}

/** Change the price of a FUTURE wave (never the one on sale). */
export async function setFutureWavePrice(eventId: string, ticketTypeId: string, newPrice: number): Promise<Result> {
  const own = await ownEvent(eventId);
  if (!own) return { ok: false, message: "forbidden" };
  const types = own.event.ticket_types as { id: string; wave: number | null; quantity_total: number; quantity_sold: number }[];
  const stock = reservationStore ? await reservationStore.getStock(eventId, types.map((t) => t.id)) : {};
  const cw = currentWave(types.map((t) => ({ ...t, quantity_sold: stock[t.id] !== undefined ? t.quantity_total - stock[t.id] : t.quantity_sold })));
  const target = types.find((t) => t.id === ticketTypeId);
  if (!target || target.wave === null || cw === null || target.wave <= cw) return { ok: false, message: "only_future_waves" };
  if (!Number.isFinite(newPrice) || newPrice < 1 || newPrice > 100_000) return { ok: false, message: "invalid_price" };
  await own.supabase.from("ticket_types").update({ price_cents: Math.round(newPrice * 100) }).eq("id", ticketTypeId);
  return done(eventId, "price_updated");
}

/** Launch settings: queue rate, follower presale, max per order. */
export async function updateLaunchSettings(eventId: string, formData: FormData): Promise<Result> {
  const own = await ownEvent(eventId);
  if (!own) return { ok: false, message: "forbidden" };
  const rate = Math.max(50, Math.min(20_000, Number(formData.get("rate")) || 600));
  const max = Math.max(1, Math.min(10, Number(formData.get("max")) || 4));
  await own.supabase
    .from("events")
    .update({ queue_rate_per_min: rate, max_per_order: max, presale_followers: formData.get("presale") === "on" })
    .eq("id", eventId);
  return done(eventId, "settings_saved");
}

/** Demo action: in production this would notify followers; here nothing is sent. */
export async function sendReminder(eventId: string): Promise<Result> {
  const own = await ownEvent(eventId);
  if (!own) return { ok: false, message: "forbidden" };
  return { ok: true, message: "reminder_demo" };
}
