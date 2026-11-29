import { NextResponse } from "next/server";
import { healthChecks } from "@/lib/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/health — for the uptime monitor. 200 when the core services (DB, Redis) are up. */
export async function GET() {
  const checks = await healthChecks();
  const core = checks.filter((c) => c.name === "database" || c.name === "redis").every((c) => c.ok);
  return NextResponse.json({ ok: core, checks, at: new Date().toISOString() }, { status: core ? 200 : 503, headers: { "cache-control": "no-store" } });
}
