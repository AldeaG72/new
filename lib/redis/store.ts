import type { Redis } from "@upstash/redis";
import type { Line, Reservation, ReservationStore, ReserveRequest, ReserveResult } from "@/lib/engine/types";
import { CONFIRM_LUA, EXTEND_LUA, MOVE_STOCK_LUA, RELEASE_LUA, RESERVE_LUA, SWEEP_LUA } from "./lua";

const RES_TTL_SECONDS = 24 * 3600; // garbage collection only — expiry is handled by sweep

export const keys = {
  stock: (eventId: string, ticketTypeId: string) => `stock:${eventId}:${ticketTypeId}`,
  res: (reservationId: string) => `res:${reservationId}`,
  expiry: (eventId: string) => `res_expiry:${eventId}`,
  held: (eventId: string, userId: string) => `held:${eventId}:${userId}`,
};

const encodeLines = (lines: Line[]) => lines.map((l) => `${l.ticketTypeId}:${l.qty}`).join(",");
const decodeLines = (s: string): Line[] =>
  s ? s.split(",").map((p) => ({ ticketTypeId: p.split(":")[0], qty: Number(p.split(":")[1]) })) : [];

/** ReservationStore on Upstash Redis: every mutating method is one atomic Lua script. */
export class RedisReservationStore implements ReservationStore {
  private scripts;

  constructor(private redis: Redis) {
    this.scripts = {
      reserve: redis.createScript<[number, string, string?]>(RESERVE_LUA),
      release: redis.createScript<number>(RELEASE_LUA),
      confirm: redis.createScript<number>(CONFIRM_LUA),
      extend: redis.createScript<number>(EXTEND_LUA),
      sweep: redis.createScript<string[]>(SWEEP_LUA),
    };
  }

  async initStock(eventId: string, stock: Record<string, number>) {
    const p = this.redis.pipeline();
    for (const [t, n] of Object.entries(stock)) p.set(keys.stock(eventId, t), n, { nx: true });
    await p.exec();
    return this.getStock(eventId, Object.keys(stock));
  }

  async getStock(eventId: string, ids: string[]) {
    if (ids.length === 0) return {};
    const values = await this.redis.mget<(number | string | null)[]>(...ids.map((t) => keys.stock(eventId, t)));
    return Object.fromEntries(ids.map((t, i) => [t, Number(values[i] ?? 0)]));
  }

  async initHeld(eventId: string, userId: string, alreadyOwned: number) {
    if (alreadyOwned > 0) await this.redis.set(keys.held(eventId, userId), alreadyOwned, { nx: true, ex: 172800 });
  }

  async reserve(req: ReserveRequest): Promise<ReserveResult> {
    const [ok, reason, extra] = await this.scripts.reserve.exec(
      [keys.held(req.eventId, req.userId), keys.res(req.reservationId), keys.expiry(req.eventId), ...req.lines.map((l) => keys.stock(req.eventId, l.ticketTypeId))],
      [
        req.reservationId,
        req.userId,
        req.eventId,
        String(req.expiresAt),
        String(req.maxPerPerson),
        String(RES_TTL_SECONDS),
        encodeLines(req.lines),
        ...req.lines.map((l) => String(l.qty)),
      ],
    );
    if (Number(ok) === 1) return { ok: true, reservationId: req.reservationId, expiresAt: req.expiresAt };
    const lineType = extra ? req.lines[Number(extra) - 1]?.ticketTypeId : undefined;
    if (reason === "limit") return { ok: false, reason: "limit", held: Number(extra ?? 0) };
    if (reason === "sold_out") return { ok: false, reason: "sold_out", ticketTypeId: lineType ?? "" };
    if (reason === "not_initialized") return { ok: false, reason: "not_initialized", ticketTypeId: lineType };
    return { ok: false, reason: "exists" };
  }

  async release(eventId: string, reservationId: string) {
    return Number(await this.scripts.release.exec([keys.res(reservationId), keys.expiry(eventId)], [reservationId]));
  }

  async confirm(eventId: string, reservationId: string) {
    return Number(await this.scripts.confirm.exec([keys.res(reservationId), keys.expiry(eventId)], [reservationId])) as -1 | 0 | 1;
  }

  async extend(eventId: string, reservationId: string, byMs: number) {
    const at = Number(await this.scripts.extend.exec([keys.res(reservationId), keys.expiry(eventId)], [reservationId, String(byMs)]));
    return at > 0 ? at : null;
  }

  async sweep(eventId: string, now: number, limit: number) {
    return ((await this.scripts.sweep.exec([keys.expiry(eventId)], [String(now), String(limit)])) ?? []).map(String);
  }

  async get(reservationId: string): Promise<Reservation | null> {
    const h = await this.redis.hgetall<Record<string, string | number>>(keys.res(reservationId));
    if (!h || !h.userId) return null;
    return {
      reservationId,
      eventId: String(h.eventId),
      userId: String(h.userId),
      lines: decodeLines(String(h.lines ?? "")),
      expiresAt: Number(h.expiresAt),
      status: h.status === "paid" ? "paid" : "held",
      extended: String(h.extended) === "1",
    };
  }

  /** Moves the remaining stock of one ticket type to another (atomic). Returns tickets moved. */
  async moveStock(eventId: string, fromType: string, toType: string) {
    return Number(await this.redis.eval(MOVE_STOCK_LUA, [keys.stock(eventId, fromType), keys.stock(eventId, toType)], []));
  }

  /** Removes every key of the given events (demo reset, sandbox reset, test cleanup). */
  async purgeEvents(eventIdPrefix: string) {
    let removed = 0;
    for (const pattern of [`stock:${eventIdPrefix}*`, `res_expiry:${eventIdPrefix}*`, `held:${eventIdPrefix}*`, `res:${eventIdPrefix}*`]) {
      let cursor = "0";
      do {
        const [next, found] = await this.redis.scan(cursor, { match: pattern, count: 500 });
        cursor = String(next);
        if (found.length) removed += await this.redis.del(...found);
      } while (cursor !== "0");
    }
    return removed;
  }
}
