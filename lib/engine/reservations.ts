import { RESERVATION_MS, SWEEP_BATCH, type Line, type ReservationStore, type ReserveResult } from "./types";

export type ReserveInput = {
  eventId: string;
  userId: string;
  reservationId: string;
  lines: Line[];
  maxPerOrder: number;
  /** Ticket types that may be bought right now (current wave + independent types). */
  buyableTypeIds: string[];
  now: number;
  holdMs?: number;
};

export type EngineReserveResult = ReserveResult | { ok: false; reason: "invalid"; message: string };

/** Merges duplicate lines and drops empty ones. */
export function normalizeLines(lines: Line[]): Line[] {
  const merged = new Map<string, number>();
  for (const l of lines) merged.set(l.ticketTypeId, (merged.get(l.ticketTypeId) ?? 0) + Math.trunc(l.qty));
  return [...merged].filter(([, q]) => q > 0).map(([ticketTypeId, qty]) => ({ ticketTypeId, qty }));
}

/**
 * Reserve tickets (spec B2). Rules checked here (cheap, pure) before the atomic store call:
 * quantities, max per order, only buyable waves. Stock and the per-person limit are
 * checked atomically inside the store. Expired holds are swept first (lazy expiry).
 */
export async function reserveTickets(store: ReservationStore, input: ReserveInput): Promise<EngineReserveResult> {
  const lines = normalizeLines(input.lines);
  const total = lines.reduce((s, l) => s + l.qty, 0);
  if (lines.length === 0) return { ok: false, reason: "invalid", message: "no tickets selected" };
  if (total > input.maxPerOrder) return { ok: false, reason: "invalid", message: `max ${input.maxPerOrder} per order` };
  const notBuyable = lines.find((l) => !input.buyableTypeIds.includes(l.ticketTypeId));
  if (notBuyable) return { ok: false, reason: "invalid", message: "ticket type is not on sale" };

  await store.sweep(input.eventId, input.now, SWEEP_BATCH);
  return store.reserve({
    eventId: input.eventId,
    userId: input.userId,
    reservationId: input.reservationId,
    lines,
    maxPerPerson: input.maxPerOrder,
    expiresAt: input.now + (input.holdMs ?? RESERVATION_MS),
  });
}
