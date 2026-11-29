import { NextResponse } from "next/server";
import { z } from "zod";
import { reservationStore } from "@/lib/redis";
import { getViewer } from "@/lib/supabase/server";
import { offerForEvent } from "@/lib/waitlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ reservationId: z.string().uuid() });

/** POST /api/reserve/release — the fan gives up their hold; stock returns immediately. */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  if (!reservationStore) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const r = await reservationStore.get(parsed.data.reservationId);
  if (!r || r.userId !== viewer.id) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const released = await reservationStore.release(r.eventId, r.reservationId);
  // Released tickets go to the waitlist first (spec B3.4).
  const offered = released ? await offerForEvent(r.eventId) : 0;
  return NextResponse.json({ released, offered });
}
