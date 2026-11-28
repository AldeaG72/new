import "server-only";
import { NextResponse } from "next/server";
import { hasCronSecret } from "@/lib/auth/bearer";
import { connect, purgeLaunchState, resetDemo } from "@/lib/db/ops.mjs";

// Daily (vercel.json): brings demo accounts back to their initial state. Also keeps the
// free Supabase project active, so it is never paused for inactivity before 9 December.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!hasCronSecret(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sql = connect();
  try {
    const seed = await resetDemo(sql);
    const redisKeysPurged = await purgeLaunchState();
    return NextResponse.json({ ok: true, ...seed, redisKeysPurged });
  } catch (error) {
    return NextResponse.json({ ok: false, error: (error as Error).message }, { status: 500 });
  } finally {
    await sql.end({ timeout: 2 });
  }
}
