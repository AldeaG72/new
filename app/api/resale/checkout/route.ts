import { NextResponse } from "next/server";
import { z } from "zod";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ listingId: z.string().uuid() });

/**
 * POST /api/resale/checkout — holds a market listing for the buyer for 10 minutes and returns a
 * Stripe PaymentIntent (test mode). The ticket changes owner only when the webhook confirms payment.
 */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
  if (!stripeConfigured()) return NextResponse.json({ error: "payments_not_configured" }, { status: 503 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const admin = createServiceClient();
  const { data, error } = await admin.rpc("reserve_listing", { p_buyer: viewer.id, p_listing: parsed.data.listingId });
  if (error) {
    const code = ["own_listing", "unavailable", "not_found"].find((k) => error.message.includes(k)) ?? "failed";
    return NextResponse.json({ error: code }, { status: 409 });
  }
  const listing = data as { id: string; price_cents: number; currency: string; event_id: string; reserved_until: string };

  // One PaymentIntent per buyer and hold: a retry of the same hold gets the same intent.
  const pi = await stripe().paymentIntents.create(
    {
      amount: listing.price_cents,
      currency: listing.currency.toLowerCase(),
      automatic_payment_methods: { enabled: true, allow_redirects: "never" },
      description: "biletzel market (resale) — demo",
      metadata: { kind: "resale", listingId: listing.id, buyerId: viewer.id, eventId: listing.event_id },
    },
    { idempotencyKey: `resale:${listing.id}:${viewer.id}:${listing.reserved_until}` },
  );
  return NextResponse.json({ clientSecret: pi.client_secret, priceCents: listing.price_cents, currency: listing.currency, heldUntil: listing.reserved_until });
}
