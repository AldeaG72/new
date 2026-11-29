// Database operations shared by the production build step (scripts/db/deploy-db.mjs)
// and the operator route (/api/admin/db). Plain ESM so Node can run it before `next build`.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

export const DEMO_FAN_ID = "d0000000-0000-4000-8000-00000000fa01";
export const DEMO_ORG_ID = "d0000000-0000-4000-8000-00000000c001";

/** Owner-role connection through the session-mode pooler (server/build only). */
export function connect(env = process.env) {
  const raw = env.POSTGRES_URL_NON_POOLING ?? env.POSTGRES_URL;
  if (!raw) throw new Error("POSTGRES_URL_NON_POOLING is not set");
  // Drop query params such as `supa=` / `sslmode=` that postgres.js would forward as server settings.
  return postgres(raw.split("?")[0], { ssl: "require", max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15, onnotice: () => {} });
}

async function ensureLedger(sql) {
  await sql.unsafe(`
    create schema if not exists pulse_ops;
    revoke all on schema pulse_ops from public;
    create table if not exists pulse_ops.migrations (
      name text primary key,
      checksum text,
      applied_at timestamptz not null default now()
    );
    alter table pulse_ops.migrations add column if not exists checksum text;
  `);
}

/**
 * Applies new migrations in order. Files whose first line contains "-- repeatable" are
 * re-applied whenever their content changes (used for the generated seed function).
 * @returns {{ applied: string[], reapplied: string[], unchanged: string[] }}
 */
export async function migrate(sql, dir) {
  await ensureLedger(sql);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const ledger = new Map((await sql`select name, checksum from pulse_ops.migrations`).map((r) => [r.name, r.checksum]));
  const result = { applied: [], reapplied: [], unchanged: [] };
  for (const file of files) {
    const text = await readFile(path.join(dir, file), "utf8");
    const checksum = createHash("sha256").update(text).digest("hex");
    const repeatable = text.split("\n", 1)[0].includes("-- repeatable");
    const known = ledger.has(file);
    if (known && (!repeatable || ledger.get(file) === checksum)) {
      result.unchanged.push(file);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into pulse_ops.migrations (name, checksum) values (${file}, ${checksum})
               on conflict (name) do update set checksum = excluded.checksum, applied_at = now()`;
    });
    (known ? result.reapplied : result.applied).push(file);
  }
  return result;
}

export async function demoSeeded(sql) {
  const [row] = await sql`select exists (select 1 from auth.users where id = ${DEMO_FAN_ID}) as seeded`;
  return row.seeded;
}

/** Rebuilds every demo row (seed_demo is idempotent; dates are relative to now()). */
export async function resetDemo(sql, env = process.env) {
  const fan = env.DEMO_FAN_PASSWORD;
  const org = env.DEMO_ORGANIZER_PASSWORD;
  if (!fan || !org) throw new Error("DEMO_FAN_PASSWORD / DEMO_ORGANIZER_PASSWORD are not set");
  const admin = env.DEMO_ADMIN_PASSWORD ?? null;
  const [row] = await sql`select public.seed_demo(${fan}, ${org}, ${admin}) as result`;
  return row.result;
}

/**
 * After the demo is re-seeded, live launch state in Redis (stock, holds, per-person counters,
 * queues) must start over too; it is re-initialised from Postgres on the next request.
 */
export async function purgeLaunchState(env = process.env) {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (!url || !token) return 0;
  const { Redis } = await import("@upstash/redis");
  const redis = new Redis({ url, token });
  let removed = 0;
  for (const match of ["stock:*", "res:*", "res_expiry:*", "held:*", "q:*", "wl:*"]) {
    let cursor = "0";
    do {
      const [next, found] = await redis.scan(cursor, { match, count: 500 });
      cursor = String(next);
      if (found.length) removed += await redis.del(...found);
    } while (cursor !== "0");
  }
  return removed;
}

/** Data sanity + RLS checks, each in a rolled-back transaction. */
export async function verify(sql) {
  const results = {};
  const rollback = new Error("rollback");
  async function as(label, role, sub, query) {
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx`select set_config('request.jwt.claim.sub', ${sub ?? ""}, true)`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify(sub ? { sub, role } : { role })}, true)`;
        results[label] = await tx.unsafe(query);
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) results[label] = `refused: ${e.message}`;
    }
  }

  results.data = (await sql`
    select
      (select count(*)::int from public.events) events,
      (select count(*)::int from public.events where status in ('on_sale','published','sold_out') and starts_at > now()) upcoming_public,
      (select count(*)::int from public.events where status = 'ended') past,
      (select count(*)::int from public.ticket_types where quantity_sold > quantity_total) oversold,
      (select count(*)::int from public.orders) orders,
      (select count(*)::int from public.tickets) tickets,
      (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) tables_without_rls`)[0];

  const FAN = DEMO_FAN_ID;
  const ORG = DEMO_ORG_ID;
  await as("anon: drafts visible", "anon", null, `select count(*)::int n from public.events where status = 'draft'`);
  await as("anon: orders visible", "anon", null, `select count(*)::int n from public.orders`);
  await as("fan: orders (all own)", "authenticated", FAN, `select count(*)::int n, count(*) filter (where user_id <> '${FAN}')::int foreign_rows from public.orders`);
  await as("fan: friends going", "authenticated", FAN, `select count(distinct event_id)::int events from public.friends_going(array(select id from public.events))`);
  await as("fan: insert order", "authenticated", FAN, `insert into public.orders (user_id, event_id, total_cents) select '${FAN}', id, 1 from public.events limit 1 returning id`);
  await as("fan: become organizer", "authenticated", FAN, `update public.profiles set role = 'organizer' where id = '${FAN}' returning id`);
  await as("organizer: own events' orders", "authenticated", ORG, `select count(distinct event_id)::int events, count(*)::int orders from public.orders`);
  await as("organizer: edit other organizer event", "authenticated", ORG, `update public.events set title = 'x' where slug = 'bassline-theory' returning id`);
  await as("anon: call seed_demo", "anon", null, `select public.seed_demo('aaaaaaaa', 'bbbbbbbb')`);
  return results;
}
