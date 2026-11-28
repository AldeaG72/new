import "server-only";
import { reservationStore } from "@/lib/redis";
import { createServiceClient } from "@/lib/supabase/server";

/** Valid tickets the person already owns for this event (counts toward the per-person limit). */
export async function ownedTicketCount(userId: string, eventId: string) {
  const admin = createServiceClient();
  const { count } = await admin
    .from("tickets")
    .select("id, ticket_types!inner(event_id)", { count: "exact", head: true })
    .eq("owner_id", userId)
    .eq("status", "valid")
    .eq("ticket_types.event_id", eventId);
  return count ?? 0;
}

/** A held, unexpired reservation that belongs to this user — or null. */
export async function ownedLiveReservation(reservationId: string, userId: string) {
  if (!reservationStore) return null;
  const r = await reservationStore.get(reservationId);
  if (!r || r.userId !== userId) return null;
  if (r.status === "held" && r.expiresAt <= Date.now()) {
    await reservationStore.release(r.eventId, r.reservationId); // lazy expiry
    return null;
  }
  return r;
}
