import type { Line, Reservation, ReservationStore, ReserveRequest, ReserveResult } from "./types";

/**
 * In-memory ReservationStore with exactly the semantics of the Redis Lua scripts.
 * Used by unit tests and by the control-room simulator (Web Worker). Every method body
 * runs synchronously, so it is atomic in JavaScript's single-threaded model.
 */
export class MemoryReservationStore implements ReservationStore {
  private stock = new Map<string, number>(); // `${eventId}:${ticketTypeId}`
  private held = new Map<string, number>(); // `${eventId}:${userId}`
  private reservations = new Map<string, Reservation>();
  private expiry = new Map<string, Map<string, number>>(); // eventId → reservationId → expiresAt

  private sk = (e: string, t: string) => `${e}:${t}`;

  async initStock(eventId: string, stock: Record<string, number>) {
    for (const [t, n] of Object.entries(stock)) if (!this.stock.has(this.sk(eventId, t))) this.stock.set(this.sk(eventId, t), n);
    return this.getStock(eventId, Object.keys(stock));
  }

  initStockSync(eventId: string, stock: Record<string, number>) {
    for (const [t, n] of Object.entries(stock)) if (!this.stock.has(this.sk(eventId, t))) this.stock.set(this.sk(eventId, t), n);
  }

  async getStock(eventId: string, ids: string[]) {
    return Object.fromEntries(ids.map((t) => [t, this.stock.get(this.sk(eventId, t)) ?? 0]));
  }

  async initHeld(eventId: string, userId: string, alreadyOwned: number) {
    const k = `${eventId}:${userId}`;
    if (!this.held.has(k) && alreadyOwned > 0) this.held.set(k, alreadyOwned);
  }

  async reserve(req: ReserveRequest): Promise<ReserveResult> {
    return this.reserveSync(req);
  }

  /** Synchronous variant for the simulator's tight loop. */
  reserveSync(req: ReserveRequest): ReserveResult {
    if (this.reservations.has(req.reservationId)) return { ok: false, reason: "exists" };
    const total = req.lines.reduce((s, l) => s + l.qty, 0);
    const heldKey = `${req.eventId}:${req.userId}`;
    const held = this.held.get(heldKey) ?? 0;
    if (held + total > req.maxPerPerson) return { ok: false, reason: "limit", held };
    for (const l of req.lines) {
      const s = this.stock.get(this.sk(req.eventId, l.ticketTypeId));
      if (s === undefined) return { ok: false, reason: "not_initialized", ticketTypeId: l.ticketTypeId };
      if (s < l.qty) return { ok: false, reason: "sold_out", ticketTypeId: l.ticketTypeId };
    }
    for (const l of req.lines) {
      const k = this.sk(req.eventId, l.ticketTypeId);
      this.stock.set(k, this.stock.get(k)! - l.qty);
    }
    this.held.set(heldKey, held + total);
    this.reservations.set(req.reservationId, {
      reservationId: req.reservationId,
      eventId: req.eventId,
      userId: req.userId,
      lines: req.lines.map((l: Line) => ({ ...l })),
      expiresAt: req.expiresAt,
      status: "held",
      extended: false,
    });
    this.expiryOf(req.eventId).set(req.reservationId, req.expiresAt);
    return { ok: true, reservationId: req.reservationId, expiresAt: req.expiresAt };
  }

  async release(eventId: string, reservationId: string) {
    return this.releaseSync(eventId, reservationId);
  }

  releaseSync(eventId: string, reservationId: string): number {
    const r = this.reservations.get(reservationId);
    if (!r || r.status === "paid") return 0;
    let total = 0;
    for (const l of r.lines) {
      const k = this.sk(eventId, l.ticketTypeId);
      this.stock.set(k, (this.stock.get(k) ?? 0) + l.qty);
      total += l.qty;
    }
    const heldKey = `${eventId}:${r.userId}`;
    this.held.set(heldKey, Math.max(0, (this.held.get(heldKey) ?? 0) - total));
    this.reservations.delete(reservationId);
    this.expiryOf(eventId).delete(reservationId);
    return total;
  }

  async confirm(eventId: string, reservationId: string): Promise<-1 | 0 | 1> {
    return this.confirmSync(eventId, reservationId);
  }

  confirmSync(eventId: string, reservationId: string): -1 | 0 | 1 {
    const r = this.reservations.get(reservationId);
    if (!r) return -1;
    if (r.status === "paid") return 0;
    r.status = "paid";
    this.expiryOf(eventId).delete(reservationId);
    return 1;
  }

  async extend(eventId: string, reservationId: string, byMs: number) {
    const r = this.reservations.get(reservationId);
    if (!r || r.status !== "held" || r.extended) return null;
    r.expiresAt += byMs;
    r.extended = true;
    this.expiryOf(eventId).set(reservationId, r.expiresAt);
    return r.expiresAt;
  }

  async sweep(eventId: string, now: number, limit: number) {
    return this.sweepSync(eventId, now, limit);
  }

  sweepSync(eventId: string, now: number, limit: number): string[] {
    const due = [...this.expiryOf(eventId)]
      .filter(([, at]) => at <= now)
      .sort((a, b) => a[1] - b[1])
      .slice(0, limit)
      .map(([id]) => id);
    for (const id of due) this.releaseSync(eventId, id);
    return due;
  }

  async get(reservationId: string) {
    return this.reservations.get(reservationId) ?? null;
  }

  /** Simulator helpers. */
  peekHeld(reservationId: string) {
    return this.reservations.get(reservationId)?.status === "held";
  }
  activeCount(eventId: string) {
    return this.expiryOf(eventId).size;
  }
  stockSync(eventId: string, ticketTypeId: string) {
    return this.stock.get(this.sk(eventId, ticketTypeId)) ?? 0;
  }

  private expiryOf(eventId: string) {
    let m = this.expiry.get(eventId);
    if (!m) this.expiry.set(eventId, (m = new Map()));
    return m;
  }
}
