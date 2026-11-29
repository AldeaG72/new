import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyQrToken } from "@/lib/tickets/qr";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ token: z.string().min(10).max(200) });

/**
 * POST /api/scan — gate check (spec section 9): verifies the rotating QR (≤ 60 s old) and
 * marks the ticket used exactly once; a second scan reports when it was used.
 */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "organizer") return NextResponse.json({ result: "forbidden" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ result: "malformed" }, { status: 400 });

  const check = verifyQrToken(parsed.data.token);
  if (!check.ok) return NextResponse.json({ result: check.reason });

  const admin = createServiceClient();
  const { data: ticket } = await admin
    .from("tickets")
    .select("id, seq, status, used_at, ticket_types(name, events(title, starts_at)), profiles(display_name)")
    .eq("id", check.ticketId)
    .single();
  if (!ticket) return NextResponse.json({ result: "unknown_ticket" });

  const info = ticket as unknown as {
    seq: number;
    status: string;
    used_at: string | null;
    ticket_types: { name: string; events: { title: string } | null } | null;
    profiles: { display_name: string } | null;
  };
  const details = { event: info.ticket_types?.events?.title, type: info.ticket_types?.name, holder: info.profiles?.display_name, seq: info.seq };
  if (info.status === "used") return NextResponse.json({ result: "already_used", usedAt: info.used_at, ...details });
  if (info.status !== "valid") return NextResponse.json({ result: info.status, ...details });

  // Conditional update: only one concurrent scan can flip valid → used.
  const { data: updated } = await admin
    .from("tickets")
    .update({ status: "used", used_at: new Date().toISOString() })
    .eq("id", check.ticketId)
    .eq("status", "valid")
    .select("used_at");
  if (!updated?.length) {
    const { data: again } = await admin.from("tickets").select("used_at").eq("id", check.ticketId).single();
    return NextResponse.json({ result: "already_used", usedAt: again?.used_at, ...details });
  }
  return NextResponse.json({ result: "ok", ageSeconds: Math.round(check.ageMs / 1000), ...details });
}
