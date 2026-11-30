import "server-only";
import { connect } from "@/lib/db/ops.mjs";
import { EUR_TO_RON } from "@/lib/reports/shared";

/** Direct SQL for admin aggregates (no PostgREST row caps). Call only after requireAdmin(). */
export async function withSql<T>(fn: (sql: ReturnType<typeof connect>) => Promise<T>): Promise<T> {
  const sql = connect();
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 2 });
  }
}

/** Demo FX for platform-wide totals (shown on screen as an assumption). */
export { EUR_TO_RON };
export const toRon = (cents: number, currency: string) => (currency === "EUR" ? Math.round(cents * EUR_TO_RON) : cents);
