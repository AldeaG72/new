import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { redis, reservationStore } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Spec C4 — "real mini-test": 200 simultaneous reservations against the REAL Redis with the
 * real Lua scripts, on a throw-away sandbox event with 50 tickets. Once per minute for the
 * whole site; the sandbox keys are deleted right after, so it resets itself.
 */
export async function POST() {
  if (!redis || !reservationStore) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const lock = await redis.set("sandbox:test:lock", Date.now(), { nx: true, ex: 60 });
  if (lock !== "OK") {
    const ttl = await redis.ttl("sandbox:test:lock");
    return NextResponse.json({ error: "busy", retryInSeconds: Math.max(1, ttl) }, { status: 429 });
  }

  const eventId = `sandbox-${Date.now().toString(36)}`;
  await reservationStore.initStock(eventId, { ga: 50 });
  const started = Date.now();
  const results = await Promise.all(
    Array.from({ length: 200 }, (_, i) =>
      reservationStore!.reserve({
        eventId,
        userId: `tester-${i}`,
        reservationId: `${eventId}-${randomUUID()}`,
        lines: [{ ticketTypeId: "ga", qty: 1 }],
        maxPerPerson: 4,
        expiresAt: Date.now() + 60_000,
      }),
    ),
  );
  const ms = Date.now() - started;
  const ok = results.filter((r) => r.ok).length;
  const refused = results.length - ok;
  const finalStock = (await reservationStore.getStock(eventId, ["ga"])).ga;
  await reservationStore.purgeEvents(eventId);
  return NextResponse.json({ requests: 200, tickets: 50, ok, refused, finalStock, ms });
}
