import { NextResponse } from "next/server";
import { z } from "zod";
import { ownedLiveReservation } from "@/lib/checkout";
import { instalmentsAllowed } from "@/lib/instalments";
import { getPublicEvents } from "@/lib/events";
import { redis } from "@/lib/redis";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  reservationId: z.string().uuid(),
  upsells: z.array(z.object({ upsellId: z.string().uuid(), qty: z.number().int().min(1).max(4) })).max(5).default([]),
  promo: z.string().trim().max(20).regex(/^[A-Za-z0-9]*$/).optional(),
  // Bought for someone else: delivered to their account (or a claim link) once paid.
  gift: z
    .object({ email: z.string().trim().email().max(200).optional().or(z.literal("")), phone: z.string().trim().max(30).optional(), message: z.string().trim().max(280).optional() })
    .refine((g) => Boolean(g.email || g.phone), { message: "recipient_required" })
    .optional(),
  // Pay in 3 or 6 interest-free instalments (the card is charged again automatically).
  instalments: z.union([z.literal(1), z.literal(3), z.literal(6)]).default(1),
});

type CheckoutResponse = { orderId: string; clientSecret: string; totalCents: number; discountCents: number; currency: string; instalments: number; firstCents: number };

/**
 * POST /api/checkout (spec section 9, step 1). Header Idempotency-Key: one UUID per checkout attempt.
 * Verifies the reservation is the caller's and still held, prices everything from the database,
 * creates the pending order and a Stripe PaymentIntent with idempotency key order:{orderId}.
 */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  if (!stripeConfigured()) return NextResponse.json({ error: "payments_not_configured" }, { status: 503 });

  const idemKey = request.headers.get("idempotency-key") ?? "";
  if (!z.string().uuid().safeParse(idemKey).success) return NextResponse.json({ error: "idempotency_key_required" }, { status: 400 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  // A repeated request gets exactly the same answer (spec key idem:{key}, 24 h).
  const idemRedisKey = `idem:${viewer.id}:${idemKey}`;
  const cached = await redis?.get<CheckoutResponse>(idemRedisKey);
  if (cached) return NextResponse.json(cached);

  const reservation = await ownedLiveReservation(parsed.data.reservationId, viewer.id);
  if (!reservation || reservation.status !== "held") return NextResponse.json({ error: "reservation_expired" }, { status: 409 });

  const event = (await getPublicEvents()).find((e) => e.id === reservation.eventId);
  if (!event) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const instalments = parsed.data.instalments;
  if (instalments > 1) {
    // A gift can't be held for someone else while the buyer pays it off; and the plan must end before the event.
    if (parsed.data.gift) return NextResponse.json({ error: "instalments_no_gift" }, { status: 400 });
    if (!instalmentsAllowed(instalments, event.starts_at)) return NextResponse.json({ error: "instalments_too_late" }, { status: 400 });
  }
  const upsellIds = new Set(event.upsells.map((u) => u.id));
  if (parsed.data.upsells.some((u) => !upsellIds.has(u.upsellId))) return NextResponse.json({ error: "invalid_upsell" }, { status: 400 });

  const admin = createServiceClient();
  const items = [
    ...reservation.lines.map((l) => ({ ticket_type_id: l.ticketTypeId, qty: l.qty })),
    ...parsed.data.upsells.map((u) => ({ upsell_id: u.upsellId, qty: u.qty })),
  ];
  const { data: order, error } = await admin.rpc("create_pending_order", {
    p_user: viewer.id,
    p_event: event.id,
    p_reservation: reservation.reservationId,
    p_idempotency_key: idemKey,
    p_items: items,
    p_promo: parsed.data.promo || null,
  });
  if (error?.message.includes("promo_invalid")) return NextResponse.json({ error: "promo_invalid" }, { status: 400 });
  if (error || !order) {
    console.error("[checkout] create_pending_order", error?.message);
    return NextResponse.json({ error: "order_failed" }, { status: 500 });
  }

  const g = parsed.data.gift;
  if (g) {
    await admin.from("orders").update({ gift_email: g.email || null, gift_phone: g.phone || null, gift_message: g.message || null }).eq("id", (order as { order_id: string }).order_id);
  }

  const o = order as { order_id: string; total_cents: number; discount_cents: number; currency: string; payment_intent: string | null };

  // Instalments: the schedule is created with the order; the first instalment is charged now and
  // the card is saved for the next ones (off-session). Tickets stay held until the last is paid.
  let plan: { plan_id: string; first_cents: number } | null = null;
  if (instalments > 1) {
    const { data: p, error: pe } = await admin.rpc("create_instalment_plan", { p_order_id: o.order_id, p_instalments: instalments });
    if (pe) {
      const code = ["instalments_too_late", "instalments_amount_too_small", "instalments_mismatch"].find((c) => pe.message.includes(c));
      return NextResponse.json({ error: code ?? "order_failed" }, { status: code ? 400 : 500 });
    }
    plan = p as { plan_id: string; first_cents: number };
  }

  let pi;
  if (o.payment_intent) {
    pi = await stripe().paymentIntents.retrieve(o.payment_intent);
  } else if (plan) {
    const customer = await stripe().customers.create(
      { name: viewer.displayName, metadata: { userId: viewer.id } },
      { idempotencyKey: `customer:${o.order_id}` },
    );
    await admin.from("instalment_plans").update({ stripe_customer_id: customer.id }).eq("id", plan.plan_id);
    pi = await stripe().paymentIntents.create(
      {
        amount: plan.first_cents,
        currency: o.currency.toLowerCase(),
        customer: customer.id,
        setup_future_usage: "off_session",
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        description: `${event.title}: instalment 1/${instalments} (biletzel demo)`,
        metadata: { kind: "instalment", seq: "1", planId: plan.plan_id, orderId: o.order_id, reservationId: reservation.reservationId, eventId: event.id, userId: viewer.id },
      },
      { idempotencyKey: `order:${o.order_id}:inst${instalments}` },
    );
  } else {
    pi = await stripe().paymentIntents.create(
      {
        amount: o.total_cents,
        currency: o.currency.toLowerCase(),
        automatic_payment_methods: { enabled: true, allow_redirects: "never" },
        description: `${event.title} — biletzel demo`,
        metadata: { orderId: o.order_id, reservationId: reservation.reservationId, eventId: event.id, userId: viewer.id },
      },
      { idempotencyKey: `order:${o.order_id}` },
    );
  }
  if (!o.payment_intent) {
    await admin.from("orders").update({ stripe_payment_intent_id: pi.id }).eq("id", o.order_id);
  }

  const response: CheckoutResponse = {
    orderId: o.order_id,
    clientSecret: pi.client_secret!,
    totalCents: o.total_cents,
    discountCents: o.discount_cents ?? 0,
    currency: o.currency,
    instalments,
    firstCents: plan?.first_cents ?? o.total_cents,
  };
  await redis?.set(idemRedisKey, response, { ex: 24 * 3600 });
  return NextResponse.json(response);
}
