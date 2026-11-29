import "server-only";
import { NextResponse } from "next/server";
import { hasCronSecret } from "@/lib/auth/bearer";
import { chargeDueInstalments } from "@/lib/instalments";

// Daily (vercel.json): charges every instalment that has fallen due, on the card saved at
// checkout; a declined charge is retried every 2 days, and the third failure ends the plan.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!hasCronSecret(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, results: await chargeDueInstalments() });
  } catch (error) {
    return NextResponse.json({ ok: false, error: (error as Error).message }, { status: 500 });
  }
}
