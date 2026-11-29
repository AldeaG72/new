import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { reservationStore } from "@/lib/redis";
import { stripe } from "@/lib/stripe";
import { emailHtml, emailOf, sendEmail, siteUrl } from "@/lib/email";
import { deliverGift } from "@/lib/gifts";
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
  if (pi.metadata?.kind === "resale") return handleResale(event.type, pi);
  // Instalments 2..n are charged by the server itself (lib/instalments.ts), which records the
  // result; here a success is only re-recorded (idempotent) in case that request was cut short.
  if (pi.metadata?.kind === "instalment" && pi.metadata.seq !== "1") {
    if (event.type === "payment_intent.succeeded") {
      await createServiceClient().rpc("record_instalment_paid", { p_plan_id: pi.metadata.planId, p_seq: Number(pi.metadata.seq), p_payment_intent: pi.id });
    }
    return NextResponse.json({ ok: true, instalment: pi.metadata.seq });
  }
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
  // First instalment: mark it paid and keep the card for the next ones (charged off-session).
  if (pi.metadata.kind === "instalment" && pi.metadata.planId) {
    await admin.rpc("record_instalment_paid", { p_plan_id: pi.metadata.planId, p_seq: 1, p_payment_intent: pi.id });
    const pm = typeof pi.payment_method === "string" ? pi.payment_method : pi.payment_method?.id;
    const customer = typeof pi.customer === "string" ? pi.customer : pi.customer?.id;
    await admin.from("instalment_plans").update({ stripe_payment_method_id: pm ?? null, ...(customer ? { stripe_customer_id: customer } : {}) }).eq("id", pi.metadata.planId);
  }
  revalidateTag("events");
  if (!(issued as { already_paid?: boolean } | null)?.already_paid) await afterPurchase(orderId);
  return NextResponse.json({ ok: true, issued });
}

/** Confirmation email, and the gift hand-over when the order was bought for someone else. */
async function afterPurchase(orderId: string) {
  const admin = createServiceClient();
  const { data: o } = await admin
    .from("orders")
    .select("user_id, total_cents, currency, gift_email, gift_phone, gift_message, events(title, slug), profiles(display_name)")
    .eq("id", orderId)
    .single();
  const order = o as unknown as {
    user_id: string; total_cents: number; currency: string; gift_email: string | null; gift_phone: string | null; gift_message: string | null;
    events: { title: string; slug: string } | null; profiles: { display_name: string } | null;
  } | null;
  if (!order) return;
  const { data: tickets } = await admin.from("tickets").select("id").eq("order_id", orderId);
  const { data: plan } = await admin.from("instalment_plans").select("instalments, instalment_payments(seq, amount_cents, due_at)").eq("order_id", orderId).maybeSingle();
  if (plan) {
    const sched = (plan.instalment_payments as { seq: number; amount_cents: number; due_at: string }[]).sort((a, b) => a.seq - b.seq);
    const fmt = (c: number) => `${(c / 100).toFixed(2)} ${order.currency}`;
    await sendEmail({
      to: await emailOf(order.user_id),
      kind: "instalments_started",
      subject: `Prima rată plătită: ${order.events?.title ?? ""}`,
      html: emailHtml({
        title: `Ai plătit rata 1 din ${plan.instalments}`,
        lines: [
          `${tickets?.length ?? 0} bilet(e) la ${order.events?.title ?? ""}, total ${fmt(order.total_cents)}, în ${plan.instalments} rate fără dobândă.`,
          `Calendar: ${sched.map((x) => `rata ${x.seq}: ${fmt(x.amount_cents)} pe ${new Date(x.due_at).toLocaleDateString("ro-RO")}`).join("; ")}.`,
          "Biletele sunt rezervate pentru tine și apar în aplicație după ultima rată. Dacă o rată nu poate fi încasată după 3 încercări, biletele se anulează, iar sumele plătite nu se returnează.",
        ],
        cta: { label: "Biletele mele", href: `${siteUrl()}/tickets` },
      }),
    });
    return;
  }
  const gift = Boolean(order.gift_email || order.gift_phone);
  if (gift) {
    for (const t of tickets ?? []) {
      await deliverGift({ fromId: order.user_id, fromName: order.profiles?.display_name ?? "Un prieten", ticketId: t.id, email: order.gift_email ?? undefined, phone: order.gift_phone ?? undefined, message: order.gift_message ?? undefined });
    }
  }
  await sendEmail({
    to: await emailOf(order.user_id),
    kind: "purchase",
    subject: `Bilete confirmate: ${order.events?.title ?? ""}`,
    html: emailHtml({
      title: "Plata a fost confirmată",
      lines: [
        `${tickets?.length ?? 0} bilet(e) la ${order.events?.title ?? ""}, total ${(order.total_cents / 100).toFixed(2)} ${order.currency}.`,
        gift ? "Le-ai cumpărat cadou: destinatarul primește biletele în contul lui sau un link prin care și le revendică." : "Biletele sunt în contul tău. La intrare arăți codul QR din aplicație.",
      ],
      cta: { label: "Biletele mele", href: `${siteUrl()}/tickets` },
    }),
  });
}

/** Market purchase: transfer the ticket, or refund if the listing was lost in the meantime. */
async function handleResale(type: string, pi: Stripe.PaymentIntent) {
  if (type !== "payment_intent.succeeded") return NextResponse.json({ ok: true, ignored: type });
  const admin = createServiceClient();
  const { listingId, buyerId } = pi.metadata;
  const { data, error } = await admin.rpc("complete_resale", { p_listing: listingId, p_buyer: buyerId, p_payment_intent: pi.id });
  if (error) {
    // Someone else bought it after this hold expired: give the money back.
    await stripe().refunds.create({ payment_intent: pi.id, reason: "requested_by_customer" }, { idempotencyKey: `resale-refund:${pi.id}` });
    return NextResponse.json({ ok: true, refunded: true });
  }
  const res = data as { already: boolean; seller?: string; fee?: number; payout?: number };
  revalidateTag("events");
  if (!res.already && res.seller) {
    const { data: l } = await admin.from("resale_listings").select("price_cents, currency, events(title)").eq("id", listingId).single();
    const info = l as unknown as { price_cents: number; currency: string; events: { title: string } | null } | null;
    const money = (c: number) => `${(c / 100).toFixed(2)} ${info?.currency ?? ""}`;
    await sendEmail({
      to: await emailOf(res.seller),
      kind: "resale_sold",
      subject: `Biletul tău s-a vândut: ${info?.events?.title ?? ""}`,
      html: emailHtml({
        title: "Ai vândut un bilet",
        lines: [`Preț de vânzare: ${money(info?.price_cents ?? 0)}.`, `Comision biletzel (20%): ${money(res.fee ?? 0)}.`, `Primești: ${money(res.payout ?? 0)} (în prototip, decontarea e doar demonstrativă).`],
      }),
    });
    await sendEmail({
      to: await emailOf(buyerId),
      kind: "resale_bought",
      subject: `Bilet cumpărat din Market: ${info?.events?.title ?? ""}`,
      html: emailHtml({ title: "Biletul e al tău", lines: [`Ai cumpărat un bilet la ${info?.events?.title ?? ""} cu ${money(info?.price_cents ?? 0)}.`, "Codul QR e acum doar în contul tău; vechiul deținător nu-l mai poate folosi."], cta: { label: "Biletele mele", href: `${siteUrl()}/tickets` } }),
    });
  }
  return NextResponse.json({ ok: true, resale: res });
}
