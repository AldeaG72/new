import { NextResponse } from "next/server";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/resale/{id} — the buyer polls this after paying, until the ticket is theirs. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const { id } = await params;
  const { data } = await createServiceClient().from("resale_listings").select("status, buyer_id, reserved_by").eq("id", id).single();
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ status: data.status, mine: data.buyer_id === viewer.id, heldByMe: data.reserved_by === viewer.id });
}
