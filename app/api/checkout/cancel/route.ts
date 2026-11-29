import { NextResponse } from "next/server";
import { z } from "zod";
import { reservationStore } from "@/lib/redis";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { createServiceClient, getViewer } from "@/lib/supabase/server";
import { offerForEvent } from "@/lib/waitlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ reservationId: z.string().uuid(), orderId: z.string().uuid().optional() });

/**
 * POST /api/checkout/cancel — reservation expired or the fan gave up (spec section 9, step 5):
 * stock is released, the pending order becomes expired and its PaymentIntent is cancelled.
 */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer || !reservationStore) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const r = await reservationStore.get(parsed.data.reservationId);
  let released = 0;
  if (r && r.userId === viewer.id) {
    released = await reservationStore.release(r.eventId, r.reservationId);
    if (released) await offerForEvent(r.eventId); // waitlist first (spec B3.4)
  }

  if (parsed.data.orderId) {
    const admin = createServiceClient();
    const { data: order } = await admin
      .from("orders")
      .select("id, status, stripe_payment_intent_id")
      .eq("id", parsed.data.orderId)
      .eq("user_id", viewer.id)
      .single();
    if (order?.status === "pending") {
      await admin.from("orders").update({ status: "expired" }).eq("id", order.id).eq("status", "pending");
      if (order.stripe_payment_intent_id && stripeConfigured()) {
        await stripe().paymentIntents.cancel(order.stripe_payment_intent_id).catch(() => null);
      }
    }
  }
  return NextResponse.json({ released });
}
