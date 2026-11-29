import { NextResponse } from "next/server";
import { z } from "zod";
import { aiConfigured, generateEventDraft } from "@/lib/ai/generate";
import { allow, limits, redis } from "@/lib/redis";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ prompt: z.string().trim().min(10).max(600), focus: z.enum(["prices", "description"]).optional(), website: z.string().optional() });

// Site-wide daily cap protects the API budget (spec D1: 10/hour/user, a daily site limit,
// plus a monthly budget set on the API key itself).
const SITE_DAILY_LIMIT = Number(process.env.AI_SITE_DAILY_LIMIT ?? 30);

/** POST /api/ai/generate — organizer only. */
export async function POST(request: Request) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "organizer") return NextResponse.json({ error: "organizer_only" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_prompt" }, { status: 400 });
  if (parsed.data.website) return NextResponse.json({ error: "invalid_prompt" }, { status: 400 }); // honeypot

  if (aiConfigured()) {
    if (!(await allow(limits.ai, viewer.id))) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    if (redis) {
      const key = `ai:day:${new Date().toISOString().slice(0, 10)}`;
      const used = await redis.incr(key);
      await redis.expire(key, 2 * 86400);
      if (used > SITE_DAILY_LIMIT) return NextResponse.json({ error: "daily_limit" }, { status: 429 });
    }
  }

  const result = await generateEventDraft(parsed.data.prompt, parsed.data.focus);
  await createServiceClient()
    .from("ai_generations")
    .insert({ user_id: viewer.id, prompt: parsed.data.prompt, output: { ...result }, cached: false })
    .then(() => null, () => null);
  return NextResponse.json(result);
}
