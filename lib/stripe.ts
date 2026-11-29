import "server-only";
import Stripe from "stripe";
import { assertStripeTestMode } from "@/lib/env/stripe-guard";

let client: Stripe | null = null;

/** Stripe client — TEST MODE ONLY (throws on any non-test key). */
export function stripe(): Stripe {
  if (client) return client;
  assertStripeTestMode();
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  client = new Stripe(key, { appInfo: { name: "biletzel prototype" } });
  return client;
}

export const stripeConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);
