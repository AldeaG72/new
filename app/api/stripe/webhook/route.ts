import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { reservationStore } from "@/lib/redis";
import { stripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/stripe/webhook — tickets are issued only after Stripe confirms, never on the
 * browser's word (spec section 9). Safe to receive the same event any number of times.
 */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "webhook_not_configured" }, { status: 503 });

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, request.headers.get("stripe-signature") ?? "", secret);
  } catch (e) {
    return NextResponse.json({ error: `bad signature: ${(e as Error).message}` }, { status: 400 });
  }

  const pi = event.data.object as Stripe.PaymentIntent;
  const orderId = pi.metadata?.orderId;
  if (!orderId) return NextResponse.json({ ignored: true });
  const admin = createServiceClient();

  if (event.type === "payment_intent.payment_failed") {
    // The order stays pending and the reservation is untouched: the fan can try another card.
    await admin
      .from("orders")
      .update({ last_error: pi.last_payment_error?.message ?? "payment failed" })
      .eq("id", orderId)
      .eq("status", "pending");
    return NextResponse.json({ ok: true });
  }

  if (event.type !== "payment_intent.succeeded") return NextResponse.json({ ignored: event.type });

  const { data: order } = await admin.from("orders").select("id, status, user_id, event_id").eq("id", orderId).single();
  if (!order) return NextResponse.json({ error: "order_not_found" }, { status: 404 });
  if (order.status === "paid" || order.status === "refunded") return NextResponse.json({ ok: true, already: order.status });

  const eventId = pi.metadata.eventId;
  const reservationId = pi.metadata.reservationId;
  if (reservationStore && eventId && reservationId) {
    const confirmed = await reservationStore.confirm(eventId, reservationId);
    if (confirmed === -1) {
      // Rare case (spec B2): the payment succeeded after the reservation expired.
      // Try to take the same tickets again; if they are gone, refund automatically.
      const { data: items } = await admin.from("order_items").select("ticket_type_id, quantity").eq("order_id", orderId).not("ticket_type_id", "is", null);
      const retryId = randomUUID();
      const again = await reservationStore.reserve({
        eventId,
        userId: order.user_id,
        reservationId: retryId,
        lines: (items ?? []).map((i) => ({ ticketTypeId: i.ticket_type_id as string, qty: i.quantity })),
        maxPerPerson: 1_000, // they already paid; the per-person limit was checked at checkout
        expiresAt: Date.now() + 60_000,
      });
      if (!again.ok) {
        await stripe().refunds.create({ payment_intent: pi.id, reason: "requested_by_customer" }, { idempotencyKey: `refund:${orderId}` });
        await admin.from("orders").update({ status: "refunded", last_error: "late_payment_sold_out" }).eq("id", orderId);
        return NextResponse.json({ ok: true, refunded: true });
      }
      await reservationStore.confirm(eventId, retryId);
      await admin.from("orders").update({ reservation_id: retryId }).eq("id", orderId);
    }
  }

  const { data: issued, error } = await admin.rpc("issue_order", { p_order_id: orderId });
  if (error) {
    console.error("[webhook] issue_order", error.message);
    return NextResponse.json({ error: "issue_failed" }, { status: 500 }); // Stripe retries
  }
  // A waitlist offer that was paid is converted (spec B3).
  const { data: paidOrder } = await admin.from("orders").select("reservation_id").eq("id", orderId).single();
  if (paidOrder?.reservation_id) {
    await admin.from("waitlist_entries").update({ status: "converted" }).eq("reservation_id", paidOrder.reservation_id);
  }
  revalidateTag("events");
  return NextResponse.json({ ok: true, issued });
}
