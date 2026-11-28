// Launch engine contracts (spec module B). Pure TypeScript, no I/O: the server plugs in
// Redis (lib/redis/store.ts), the control-room simulator plugs in memory (memory-store.ts).

export const RESERVATION_MS = 8 * 60_000; // hold while the fan checks out
export const PAYMENT_EXTENSION_MS = 2 * 60_000; // one extension when "Pay" is pressed
export const WAITLIST_HOLD_MS = 15 * 60_000; // hold offered to the next person on the waitlist
export const SWEEP_BATCH = 50; // expired reservations released per sweep

export type Line = { ticketTypeId: string; qty: number };

export type ReserveRequest = {
  eventId: string;
  userId: string;
  reservationId: string;
  lines: Line[];
  maxPerPerson: number;
  expiresAt: number; // epoch ms
};

export type ReserveResult =
  | { ok: true; reservationId: string; expiresAt: number }
  | { ok: false; reason: "sold_out"; ticketTypeId: string }
  | { ok: false; reason: "limit"; held: number }
  | { ok: false; reason: "exists" | "not_initialized"; ticketTypeId?: string };

export type Reservation = {
  reservationId: string;
  eventId: string;
  userId: string;
  lines: Line[];
  expiresAt: number;
  status: "held" | "paid";
  extended: boolean;
};

/**
 * Every method must be atomic: the Redis implementation runs each one as a single Lua script,
 * the memory implementation runs synchronously inside one JS tick.
 */
export interface ReservationStore {
  /** Sets stock for ticket types that have no stock yet (SET NX). Returns current stock. */
  initStock(eventId: string, stock: Record<string, number>): Promise<Record<string, number>>;
  getStock(eventId: string, ticketTypeIds: string[]): Promise<Record<string, number>>;
  /** Seeds the per-person counter with tickets already bought (SET NX). */
  initHeld(eventId: string, userId: string, alreadyOwned: number): Promise<void>;
  /** All-or-nothing: checks the per-person limit and every line's stock, then decrements. */
  reserve(req: ReserveRequest): Promise<ReserveResult>;
  /** Puts stock back unless paid. Idempotent. Returns tickets released. */
  release(eventId: string, reservationId: string): Promise<number>;
  /** Marks paid and removes it from the expiry index. Idempotent. -1 = missing/expired, 0 = already paid, 1 = confirmed. */
  confirm(eventId: string, reservationId: string): Promise<-1 | 0 | 1>;
  /** One-time extension of a held reservation. Returns the new expiry or null. */
  extend(eventId: string, reservationId: string, byMs: number): Promise<number | null>;
  /** Releases up to `limit` reservations that expired before `now`. Returns their ids. */
  sweep(eventId: string, now: number, limit: number): Promise<string[]>;
  get(reservationId: string): Promise<Reservation | null>;
}
