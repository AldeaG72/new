import "server-only";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCronSecret } from "@/lib/auth/bearer";
import { connect, migrate, resetDemo, verify } from "@/lib/db/ops.mjs";

// Operator endpoint (same operations the production build runs): migrate, re-seed, verify.
// Protected by CRON_SECRET; the database credentials never leave the server.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ action: z.enum(["migrate", "seed", "verify"]) });
const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

export async function POST(request: Request) {
  if (!hasCronSecret(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const sql = connect();
  try {
    switch (parsed.data.action) {
      case "migrate":
        return NextResponse.json(await migrate(sql, MIGRATIONS_DIR));
      case "seed":
        return NextResponse.json(await resetDemo(sql));
      case "verify":
        return NextResponse.json(await verify(sql));
    }
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  } finally {
    await sql.end({ timeout: 2 });
  }
}
