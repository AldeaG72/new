import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicEvents } from "@/lib/events";
import { liveStock } from "@/lib/launch";
import { allow, limits } from "@/lib/redis";
import { getViewer } from "@/lib/supabase/server";
import { joinWaitlist, offerFromWaitlist, simulateReturnedTicket } from "@/lib/waitlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  eventId: z.string().uuid(),
  ticketTypeId: z.string().uuid(),
  qty: z.number().int().min(1).max(2).default(1),
  demoReturn: z.boolean().optional(),
});

/** POST /api/waitlist/join (spec B3) — also handles the clearly labelled demo "returned ticket". */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  if (!(await allow(limits.reserve, viewer.id))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  const event = (await getPublicEvents()).find((e) => e.id === parsed.data.eventId);
  const type = event?.ticket_types.find((t) => t.id === parsed.data.ticketTypeId);
  if (!event || !type) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await liveStock(event); // make sure Redis knows this event's stock

  if (parsed.data.demoReturn) {
    await simulateReturnedTicket(event.id, type.id);
    const offered = await offerFromWaitlist(event);
    return NextResponse.json({ returned: 1, offered });
  }
  const position = await joinWaitlist(viewer.id, event.id, type.id, parsed.data.qty);
  return NextResponse.json({ position });
}
