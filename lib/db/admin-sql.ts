import "server-only";
import postgres from "postgres";

/**
 * Direct Postgres connection with the database owner role — server only, used for
 * migrations, the demo reset and verification. Never import this from client code.
 * Uses the session-mode pooler URL that the Supabase Marketplace integration provides.
 */
export function adminSql() {
  const raw = process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL;
  if (!raw) throw new Error("POSTGRES_URL_NON_POOLING is not set");
  // Drop query params such as `supa=` / `sslmode=` that postgres.js would forward as server settings.
  const url = raw.split("?")[0];
  return postgres(url, { ssl: "require", max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });
}
