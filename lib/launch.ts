import "server-only";
import type { PublicEvent, TicketType } from "@/lib/events";
import { reservationStore } from "@/lib/redis";

/**
 * During a launch, stock lives in Redis (spec rule 1). The first request for an event seeds
 * Redis from Postgres (SET NX, so live stock is never overwritten); afterwards Redis is the truth.
 */
export async function liveStock(event: Pick<PublicEvent, "id" | "ticket_types">) {
  if (!reservationStore) throw new Error("Redis is not configured");
  return reservationStore.initStock(
    event.id,
    Object.fromEntries(event.ticket_types.map((t) => [t.id, Math.max(0, t.quantity_total - t.quantity_sold)])),
  );
}

/** Ticket types with quantity_sold derived from live Redis stock. */
export async function liveTicketTypes(event: Pick<PublicEvent, "id" | "ticket_types">): Promise<TicketType[]> {
  const stock = await liveStock(event);
  return event.ticket_types.map((t) => ({ ...t, quantity_sold: t.quantity_total - (stock[t.id] ?? 0) }));
}
