import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ownedLiveReservation, ownedTicketCount } from "@/lib/checkout";
import { buyableTypes } from "@/lib/engine/waves";
import { reserveTickets } from "@/lib/engine/reservations";
import { getPublicEvents, phase } from "@/lib/events";
import { liveTicketTypes } from "@/lib/launch";
import { allow, limits, reservationStore } from "@/lib/redis";
import { getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  eventId: z.string().uuid(),
  lines: z
    .array(z.object({ ticketTypeId: z.string().uuid(), qty: z.number().int().min(1).max(10) }))
    .min(1)
    .max(5),
});

/** POST /api/reserve — atomic reservation in Redis (spec B2). Checkout calls this on entry. */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  if (!reservationStore) return NextResponse.json({ error: "unavailable" }, { status: 503 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  if (!(await allow(limits.reserve, viewer.id))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const event = (await getPublicEvents()).find((e) => e.id === parsed.data.eventId);
  if (!event) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (phase(event) !== "on_sale") return NextResponse.json({ error: "not_on_sale" }, { status: 409 });
  // Step 8 adds: when the queue is active, a valid queue access token is required here.

  const types = await liveTicketTypes(event);
  // Tickets already bought count toward the per-person limit (Postgres → Redis, once).
  await reservationStore.initHeld(event.id, viewer.id, await ownedTicketCount(viewer.id, event.id));

  const result = await reserveTickets(reservationStore, {
    eventId: event.id,
    userId: viewer.id,
    reservationId: randomUUID(),
    lines: parsed.data.lines,
    maxPerOrder: event.max_per_order,
    buyableTypeIds: buyableTypes(types).map((t) => t.id),
    now: Date.now(),
  });

  if (!result.ok) {
    const status = result.reason === "invalid" ? 400 : 409;
    return NextResponse.json({ error: result.reason, ...result }, { status });
  }
  return NextResponse.json(result);
}

/** GET /api/reserve?id=… — the caller's own reservation, if it is still alive. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });
  const r = await ownedLiveReservation(id, viewer.id);
  return r ? NextResponse.json(r) : NextResponse.json({ error: "expired" }, { status: 404 });
}
