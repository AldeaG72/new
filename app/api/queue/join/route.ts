import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicEvents } from "@/lib/events";
import { joinQueue } from "@/lib/queue/server";
import { allow, limits } from "@/lib/redis";
import { getViewer } from "@/lib/supabase/server";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ eventId: z.string().uuid(), turnstileToken: z.string().min(1), website: z.string().optional() });

/** POST /api/queue/join (spec B1.1): Turnstile + rate limits, one place per account. */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  // Honeypot: bots fill hidden fields; silently pretend success.
  if (parsed.data.website) return NextResponse.json({ stage: "in_line" });

  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allow(limits.queueIp, ip)) || !(await allow(limits.queueUser, viewer.id))) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  if (!(await verifyTurnstile(parsed.data.turnstileToken, ip))) return NextResponse.json({ error: "bot_check_failed" }, { status: 403 });

  const event = (await getPublicEvents()).find((e) => e.id === parsed.data.eventId && e.is_demo_launch);
  if (!event) return NextResponse.json({ error: "no_queue" }, { status: 404 });
  return NextResponse.json(await joinQueue(event.id, viewer.id));
}
