import "server-only";
import { position, shuffle, type QueueState } from "@/lib/engine/queue";
import { redis } from "@/lib/redis";
import { demoCycle, QUEUE_RATE_PER_MIN, virtualInLine, type Cycle } from "./cycle";

// Redis keys for one launch cycle (spec section 3, "q:{eventId}:…"), kept 3 hours.
const k = (eventId: string, launchAt: number) => {
  const base = `q:${eventId}:${launchAt}`;
  return { pre: `${base}:pre`, pos: `${base}:pos`, late: `${base}:late`, open: `${base}:open` };
};
const TTL = 3 * 3600;

/**
 * Opens the queue once per cycle (SET NX lock, spec B1.3): everyone in the waiting room
 * gets a random position among the virtual crowd, so click speed gives no advantage.
 */
async function ensureOpen(eventId: string, cycle: Cycle) {
  if (!redis || !cycle.saleOpen) return;
  const keys = k(eventId, cycle.launchAt);
  if (await redis.exists(keys.open)) return;
  const members = (await redis.smembers(keys.pre)) as string[];
  const got = await redis.set(keys.open, members.length, { nx: true, ex: TTL });
  if (got !== "OK") return; // another request opened it
  if (members.length) {
    const slots = shuffle(Array.from({ length: virtualInLine({ ...cycle, minutesOpen: 0 }) + members.length }, (_, i) => i + 1));
    const p = redis.pipeline();
    members.forEach((m, i) => p.hsetnx(keys.pos, m, slots[i]));
    p.expire(keys.pos, TTL);
    await p.exec();
  }
}

async function preCount(eventId: string, cycle: Cycle) {
  return Number((await redis!.get(k(eventId, cycle.launchAt).open)) ?? 0);
}

/** POST /api/queue/join — one place per account per cycle; joining again returns the same place. */
export async function joinQueue(eventId: string, userId: string, now = Date.now()) {
  if (!redis) throw new Error("Redis is not configured");
  const cycle = demoCycle(now);
  const keys = k(eventId, cycle.launchAt);
  if (cycle.waitingRoomOpen) {
    await redis.sadd(keys.pre, userId);
    await redis.expire(keys.pre, TTL);
    return { stage: "waiting_room" as const, launchAt: cycle.launchAt };
  }
  if (!cycle.saleOpen) return { stage: "closed" as const, launchAt: cycle.launchAt };
  await ensureOpen(eventId, cycle);
  const existing = await redis.hget<number>(keys.pos, userId);
  if (existing === null || existing === undefined) {
    const late = await redis.incr(keys.late);
    await redis.expire(keys.late, TTL);
    const pos = virtualInLine(cycle) + (await preCount(eventId, cycle)) + late;
    await redis.hsetnx(keys.pos, userId, pos);
    await redis.expire(keys.pos, TTL);
  }
  return { stage: "in_line" as const, launchAt: cycle.launchAt };
}

/** GET /api/queue/status — position, people ahead and ETA, computed lazily (spec B1.4). */
export async function queueStatus(eventId: string, userId: string, now = Date.now()) {
  if (!redis) throw new Error("Redis is not configured");
  const cycle = demoCycle(now);
  const keys = k(eventId, cycle.launchAt);
  if (cycle.waitingRoomOpen || !cycle.saleOpen) {
    const inRoom = cycle.waitingRoomOpen ? Boolean(await redis.sismember(keys.pre, userId)) : false;
    return { stage: cycle.waitingRoomOpen ? "waiting_room" : "closed", inRoom, launchAt: cycle.launchAt } as const;
  }
  await ensureOpen(eventId, cycle);
  let mine = await redis.hget<number>(keys.pos, userId);
  if ((mine === null || mine === undefined) && (await redis.sismember(keys.pre, userId))) {
    await joinQueue(eventId, userId, now); // joined the room in the last instant before the lock
    mine = await redis.hget<number>(keys.pos, userId);
  }
  if (mine === null || mine === undefined) return { stage: "not_joined", launchAt: cycle.launchAt } as const;

  const late = Number((await redis.get(keys.late)) ?? 0);
  const state: QueueState = {
    status: "open",
    ratePerMin: QUEUE_RATE_PER_MIN,
    base: 0,
    baseAt: cycle.launchAt,
    total: virtualInLine(cycle) + (await preCount(eventId, cycle)) + late,
  };
  const p = position(state, Number(mine), now);
  return {
    stage: p.admitted ? "admitted" : "in_line",
    position: Number(mine),
    ahead: p.ahead,
    etaSeconds: p.etaSeconds,
    admittedUpTo: p.admittedUpTo,
    total: state.total,
    ratePerMin: state.ratePerMin,
    launchAt: cycle.launchAt,
    queueId: `${cycle.launchAt}:${mine}`,
  } as const;
}
