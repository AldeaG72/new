import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCronSecret } from "@/lib/auth/bearer";
import { adminSql } from "@/lib/db/admin-sql";
import { resetDemo } from "@/lib/db/demo-reset";

// Operator endpoint: apply migrations, (re)seed the demo and verify RLS on the live database.
// Protected by CRON_SECRET; the database credentials never leave the server.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ action: z.enum(["status", "migrate", "seed", "verify"]) });
const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

export async function POST(request: Request) {
  if (!hasCronSecret(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const sql = adminSql();
  try {
    switch (parsed.data.action) {
      case "status":
        return NextResponse.json(await status(sql));
      case "migrate":
        return NextResponse.json(await migrate(sql));
      case "seed":
        return NextResponse.json({ seed: await resetDemo(sql), ...(await status(sql)) });
      case "verify":
        return NextResponse.json(await verify(sql));
    }
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  } finally {
    await sql.end({ timeout: 2 });
  }
}

type Sql = ReturnType<typeof adminSql>;

async function ensureLedger(sql: Sql) {
  await sql.unsafe(`
    create schema if not exists pulse_ops;
    revoke all on schema pulse_ops from public;
    create table if not exists pulse_ops.migrations (name text primary key, applied_at timestamptz not null default now());
  `);
}

async function migrate(sql: Sql) {
  await ensureLedger(sql);
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await sql`select name from pulse_ops.migrations`).map((r) => r.name as string));
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const text = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into pulse_ops.migrations (name) values (${file})`;
    });
    applied.push(file);
  }
  return { applied, skipped: files.filter((f) => done.has(f)) };
}

async function status(sql: Sql) {
  await ensureLedger(sql);
  const migrations = await sql`select name, applied_at from pulse_ops.migrations order by name`;
  const tables = await sql`
    select c.relname as table, c.reltuples::bigint as approx_rows, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by 1`;
  return { migrations, tables };
}

// Runs the same RLS checks as scripts/db/check-local.mjs, inside a rolled-back transaction.
async function verify(sql: Sql) {
  const FAN = "d0000000-0000-4000-8000-00000000fa01";
  const ORG = "d0000000-0000-4000-8000-00000000c001";
  const results: Record<string, unknown> = {};
  const rollback = new Error("rollback");

  async function as(label: string, role: "anon" | "authenticated", sub: string | null, query: string) {
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe(`set local role ${role}`);
        await tx`select set_config('request.jwt.claim.sub', ${sub ?? ""}, true)`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify(sub ? { sub, role } : { role })}, true)`;
        results[label] = await tx.unsafe(query);
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) results[label] = `refused: ${(e as Error).message}`;
    }
  }

  results.data = (await sql`
    select
      (select count(*)::int from public.events) events,
      (select count(*)::int from public.events where status in ('on_sale','published','sold_out') and starts_at > now()) upcoming_public,
      (select count(*)::int from public.events where status = 'ended') past,
      (select count(*)::int from public.ticket_types where quantity_sold > quantity_total) oversold,
      (select count(*)::int from public.orders) orders,
      (select count(*)::int from public.tickets) tickets`)[0];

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
