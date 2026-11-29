import { NextResponse } from "next/server";
import { qrToken } from "@/lib/tickets/qr";
import { createClient, createServiceClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/tickets/{id}/qr — current 30-second QR token for the caller's own valid ticket. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const { id } = await params;
  const supabase = await createClient(); // RLS: only the owner's tickets are visible
  const { data: ticket } = await supabase.from("tickets").select("id, status").eq("id", id).single();
  if (!ticket) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (ticket.status !== "valid") return NextResponse.json({ error: ticket.status }, { status: 409 });
  // On the market or waiting for a gift's recipient: nobody can walk in with it meanwhile.
  const { data: locked } = await createServiceClient().rpc("ticket_is_locked", { p_ticket: ticket.id });
  if (locked) return NextResponse.json({ error: "locked" }, { status: 409 });
  return NextResponse.json(qrToken(ticket.id), { headers: { "cache-control": "no-store" } });
}
