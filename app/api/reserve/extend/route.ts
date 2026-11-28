import { NextResponse } from "next/server";
import { z } from "zod";
import { ownedLiveReservation } from "@/lib/checkout";
import { PAYMENT_EXTENSION_MS } from "@/lib/engine/types";
import { reservationStore } from "@/lib/redis";
import { getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ reservationId: z.string().uuid() });

/** POST /api/reserve/extend — one +2 min extension when the fan presses "Pay" (spec B2). */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer || !reservationStore) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const r = await ownedLiveReservation(parsed.data.reservationId, viewer.id);
  if (!r) return NextResponse.json({ error: "expired" }, { status: 404 });
  const expiresAt = await reservationStore.extend(r.eventId, r.reservationId, PAYMENT_EXTENSION_MS);
  return NextResponse.json({ expiresAt: expiresAt ?? r.expiresAt, extended: expiresAt !== null });
}
