import { NextResponse } from "next/server";
import { getPublicEvents } from "@/lib/events";
import { queueStatus } from "@/lib/queue/server";
import { queueCookie, signQueueToken } from "@/lib/queue/token";
import { getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/queue/status?eventId=… — polled every 3 s; issues the access token on admission. */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const eventId = new URL(request.url).searchParams.get("eventId");
  const event = (await getPublicEvents()).find((e) => e.id === eventId && e.is_demo_launch);
  if (!event) return NextResponse.json({ error: "no_queue" }, { status: 404 });

  const status = await queueStatus(event.id, viewer.id);
  const res = NextResponse.json(status, { headers: { "cache-control": "no-store" } });
  if (status.stage === "admitted") {
    const token = await signQueueToken({ eventId: event.id, userId: viewer.id, queueId: status.queueId, cycle: status.launchAt, slug: event.slug });
    res.cookies.set(queueCookie(event.slug), token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  }
  return res;
}
