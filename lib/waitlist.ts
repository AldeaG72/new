import "server-only";
import { randomUUID } from "node:crypto";
import { WAITLIST_HOLD_MS } from "@/lib/engine/types";
import type { PublicEvent } from "@/lib/events";
import { redis, reservationStore } from "@/lib/redis";
import { keys } from "@/lib/redis/store";
import { createServiceClient } from "@/lib/supabase/server";

// Spec B3. Redis keeps the order of the line (wl:{eventId}:{ticketTypeId}, score = join time);
// Postgres keeps the entries (status waiting / offered / converted / expired).
const wlKey = (eventId: string, ticketTypeId: string) => `wl:${eventId}:${ticketTypeId}`;

export async function joinWaitlist(userId: string, eventId: string, ticketTypeId: string, qty: number) {
  if (!redis) throw new Error("Redis is not configured");
  const admin = createServiceClient();
  const { data: existing } = await admin
    .from("waitlist_entries")
    .select("id, status")
    .eq("user_id", userId)
    .eq("ticket_type_id", ticketTypeId)
    .in("status", ["waiting", "offered"])
    .maybeSingle();
  if (!existing) {
    const { error } = await admin.from("waitlist_entries").insert({ event_id: eventId, ticket_type_id: ticketTypeId, user_id: userId, quantity: qty });
    if (error) throw new Error(error.message);
  }
  await redis.zadd(wlKey(eventId, ticketTypeId), { nx: true }, { score: Date.now(), member: userId });
  return waitlistPosition(userId, eventId, ticketTypeId);
}

export async function waitlistPosition(userId: string, eventId: string, ticketTypeId: string) {
  const rank = await redis!.zrank(wlKey(eventId, ticketTypeId), userId);
  return rank === null ? null : rank + 1;
}

/**
 * offerFromWaitlist: whenever stock is back (expired hold, refund, resale), the next person in
 * line gets a 15-minute reservation in their name — before the tickets return to open sale.
 */
export async function offerFromWaitlist(event: Pick<PublicEvent, "id" | "max_per_order" | "ticket_types">) {
  if (!redis || !reservationStore) return 0;
  // Cheap check first: most events have nobody waiting.
  const lengths = await Promise.all(event.ticket_types.map((tt) => redis!.zcard(wlKey(event.id, tt.id))));
  if (lengths.every((n) => !n)) return 0;
  const admin = createServiceClient();
  // Offers that ran out become expired (their hold is released by sweep → stock comes back).
  await admin.from("waitlist_entries").update({ status: "expired" }).eq("event_id", event.id).eq("status", "offered").lt("offered_until", new Date().toISOString());

  let offered = 0;
  for (const [idx, tt] of event.ticket_types.entries()) {
    const key = wlKey(event.id, tt.id);
    if (!lengths[idx]) continue;
    await reservationStore.sweep(event.id, Date.now(), 50);
    let stock = (await reservationStore.getStock(event.id, [tt.id]))[tt.id] ?? 0;
    while (stock > 0) {
      const next = (await redis.zpopmin<string>(key, 1)) as unknown as (string | number)[];
      if (!next?.length) break;
      const userId = String(next[0]);
      const score = Number(next[1]);
      const { data: entry } = await admin
        .from("waitlist_entries")
        .select("id, quantity")
        .eq("user_id", userId)
        .eq("ticket_type_id", tt.id)
        .eq("status", "waiting")
        .maybeSingle();
      if (!entry) continue; // left the list or already served
      const qty = Math.min(entry.quantity, stock);
      const reservationId = randomUUID();
      const expiresAt = Date.now() + WAITLIST_HOLD_MS;
      const r = await reservationStore.reserve({ eventId: event.id, userId, reservationId, lines: [{ ticketTypeId: tt.id, qty }], maxPerPerson: event.max_per_order, expiresAt });
      if (!r.ok) {
        if (r.reason === "sold_out") await redis.zadd(key, { score, member: userId }); // keep their place
        break;
      }
      await admin
        .from("waitlist_entries")
        .update({ status: "offered", reservation_id: reservationId, offered_until: new Date(expiresAt).toISOString() })
        .eq("id", entry.id);
      offered++;
      stock -= qty;
    }
  }
  return offered;
}

/** Convenience for routes that just released stock. Never throws. */
export async function offerForEvent(eventId: string) {
  try {
    const { getPublicEvents } = await import("@/lib/events");
    const event = (await getPublicEvents()).find((e) => e.id === eventId);
    return event ? await offerFromWaitlist(event) : 0;
  } catch {
    return 0;
  }
}

/** Demo affordance: a ticket comes back (as after a refund or resale) for a sold-out type. */
export async function simulateReturnedTicket(eventId: string, ticketTypeId: string) {
  if (!redis) return 0;
  return Number(await redis.incrby(keys.stock(eventId, ticketTypeId), 1));
}

/** The signed-in fan's live offer (for the in-app banner). */
export type Offer = { id: string; reservation_id: string; offered_until: string; quantity: number; events: { title: string; slug: string } | null };
