import "server-only";
import type { Sql } from "postgres";

/** Rebuilds every demo row (seed_demo is idempotent; dates are relative to now()). */
export async function resetDemo(sql: Sql) {
  const fan = process.env.DEMO_FAN_PASSWORD;
  const org = process.env.DEMO_ORGANIZER_PASSWORD;
  if (!fan || !org) throw new Error("DEMO_FAN_PASSWORD / DEMO_ORGANIZER_PASSWORD are not set");
  const [row] = await sql`select public.seed_demo(${fan}, ${org}) as result`;
  return row.result as Record<string, unknown>;
}
