import "server-only";
import { aiConfigured } from "@/lib/ai/generate";
import { redis } from "@/lib/redis";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/server";

export type Check = { name: "database" | "redis" | "stripe" | "ai" | "antibot"; ok: boolean; ms: number; detail: string };

async function timed(name: Check["name"], fn: () => Promise<string>): Promise<Check> {
  const t0 = Date.now();
  try {
    const detail = await Promise.race([fn(), new Promise<string>((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000))]);
    return { name, ok: true, ms: Date.now() - t0, detail };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - t0, detail: (e as Error).message.slice(0, 120) };
  }
}

/** Spec section 10: the status of the database, Redis, Stripe and AI, for /status and /api/health. */
export async function healthChecks(): Promise<Check[]> {
  return Promise.all([
    timed("database", async () => {
      const { count, error } = await createServiceClient().from("events").select("id", { count: "exact", head: true });
      if (error) throw new Error(error.message);
      return `${count} events`;
    }),
    timed("redis", async () => {
      if (!redis) throw new Error("not configured");
      return String(await redis.ping());
    }),
    timed("stripe", async () => {
      if (!stripeConfigured()) throw new Error("not configured");
      const b = await stripe().balance.retrieve();
      return b.livemode ? "LIVE MODE (should never happen)" : "test mode";
    }),
    // Audit 2026-12-01, finding 6: with Cloudflare's test keys the queue check always passes.
    timed("antibot", async () => {
      if (!process.env.TURNSTILE_SECRET_KEY || !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) throw new Error("Turnstile test keys: every visitor passes the bot check");
      return "Turnstile keys configured";
    }),
    timed("ai", async () => {
      if (!aiConfigured()) throw new Error("no API key — template + saved examples in use");
      return "key configured";
    }),
  ]);
}
