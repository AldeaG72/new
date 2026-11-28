import { NextResponse } from "next/server";
import { createClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/orders/{id} — the caller's order status (RLS: own orders only). Polled after payment. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  const { id } = await params;
  const supabase = await createClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, status, total_cents, currency, last_error, paid_at, tickets(count)")
    .eq("id", id)
    .single();
  if (!order) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const tickets = (order.tickets as unknown as { count: number }[])[0]?.count ?? 0;
  return NextResponse.json({ ...order, tickets });
}
