// Runs all migrations + seed_demo() against an in-memory Postgres (PGlite) with a minimal
// stand-in for Supabase's auth schema, then checks the data and the RLS rules.
//   node scripts/db/check-local.mjs
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const db = new PGlite({ extensions: { pgcrypto } });

await db.exec(`
  create schema auth;
  create schema extensions;
  create extension pgcrypto schema extensions;
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz, confirmation_token text, email_change text,
    email_change_token_new text, recovery_token text);
  create table auth.identities (
    id uuid primary key default gen_random_uuid(), provider_id text not null,
    user_id uuid not null references auth.users on delete cascade, identity_data jsonb, provider text,
    last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated;
  create publication supabase_realtime;
`);

const migDir = path.join(root, "supabase/migrations");
for (const f of readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) {
  try {
    await db.exec(readFileSync(path.join(migDir, f), "utf8"));
    console.log(`✓ ${f}`);
  } catch (e) {
    console.error(`✗ ${f}: ${e.message}`);
    process.exit(1);
  }
}

const seed = async () => (await db.query(`select public.seed_demo('fan-pass-123', 'org-pass-123', 'admin-pass-123') as r`)).rows[0].r;
console.log("seed #1:", JSON.stringify(await seed()));
console.log("seed #2 (reset is repeatable):", JSON.stringify(await seed()));

const one = async (sql, params) => (await db.query(sql, params)).rows;

// Per-visitor demo fan copy (0004)
await db.exec(`set role service_role;`);
const visitor = (await db.query(`select public.create_demo_fan('visitor-password-1234567') as id`)).rows[0].id;
await db.exec(`reset role;`);
console.log("visitor copy:", JSON.stringify(await one(`
  select (select email from auth.users where id = $1) email,
         (select count(*)::int from public.tickets where owner_id = $1) tickets,
         (select count(*)::int from public.friendships where user_id = $1) friends,
         (select count(*)::int from public.follows where user_id = $1) follows,
         (select city from public.profiles where id = $1) city`, [visitor])));
// Orders (0005): prices from DB, idempotent creation, webhook-safe issuing.
await db.exec(`set role service_role;`);
const tt = (await db.query(`select tt.id, tt.event_id, tt.price_cents from public.ticket_types tt join public.events e on e.id = tt.event_id where e.slug = 'subsol-sessions-raze-mc' and tt.name = 'Wave 2'`)).rows[0];
const up = (await db.query(`select id, price_cents from public.upsells where event_id = $1 limit 1`, [tt.event_id])).rows[0];
const items = JSON.stringify([{ ticket_type_id: tt.id, qty: 2 }, { upsell_id: up.id, qty: 1 }]);
const o1 = (await db.query(`select public.create_pending_order($1, $2, 'res-x', 'idem-1', $3::jsonb) r`, [visitor, tt.event_id, items])).rows[0].r;
const o2 = (await db.query(`select public.create_pending_order($1, $2, 'res-x', 'idem-1', $3::jsonb) r`, [visitor, tt.event_id, items])).rows[0].r;
const issued = [];
for (let i = 0; i < 3; i++) issued.push((await db.query(`select public.issue_order($1) r`, [o1.order_id])).rows[0].r);
await db.exec(`reset role;`);
const tcount = (await db.query(`select count(*)::int n from public.tickets where order_id = $1`, [o1.order_id])).rows[0].n;
console.log("order total from DB prices:", o1.total_cents === tt.price_cents * 2 + up.price_cents, "| same idempotency key → same order:", o1.order_id === o2.order_id && o2.existing);
console.log("webhook x3 → tickets issued once:", JSON.stringify(issued.map((x) => x.already_paid)), "tickets =", tcount);

console.log("seed after visitor removes visitors:", JSON.stringify(await seed()),
  JSON.stringify(await one(`select count(*)::int n from auth.users where email like '%@visitors.pulse.test'`)));
const checks = {
  "admin data": await one(`select (select count(*)::int from public.points_of_sale) pos, (select count(*)::int from public.cashiers) cashiers, (select count(*)::int from public.pos_sales) pos_sales, (select count(*)::int from public.accreditations) accreditations, (select count(*)::int from public.promo_codes) promos, (select count(*)::int from public.organizer_agreements) agreements, (select role from public.profiles where id = 'd0000000-0000-4000-8000-00000000ad01') admin_role`),
  "events by status": await one(`select status, count(*)::int n from public.events group by 1 order by 1`),
  "upcoming public": await one(`select count(*)::int n from public.events where status in ('on_sale','published','sold_out') and starts_at > now()`),
  "past": await one(`select count(*)::int n from public.events where status = 'ended'`),
  "oversold types": await one(`select count(*)::int n from public.ticket_types where quantity_sold > quantity_total`),
  "history event types": await one(`select tt.name, tt.quantity_sold, tt.quantity_total from public.ticket_types tt join public.events e on e.id = tt.event_id where e.slug = 'cluj-electric-weekender' order by sort_order`),
  "history tickets = orders items": await one(`select (select count(*) from public.tickets t join public.ticket_types tt on tt.id=t.ticket_type_id join public.events e on e.id=tt.event_id where e.slug='cluj-electric-weekender')::int tickets, (select sum(quantity) from public.order_items oi join public.orders o on o.id=oi.order_id join public.events e on e.id=o.event_id where e.slug='cluj-electric-weekender')::int items`),
  "orders per day (history)": await one(`select (paid_at at time zone 'utc')::date d, count(*)::int orders from public.orders o join public.events e on e.id=o.event_id where e.slug='cluj-electric-weekender' and o.idempotency_key is null group by 1 order by 1`),
  "demo launch onsale": await one(`select slug, onsale_at > now() as future, onsale_at - now() < interval '61 minutes' as within_hour from public.events where is_demo_launch`),
  "demo password works": await one(`select (encrypted_password = extensions.crypt('fan-pass-123', encrypted_password)) ok from auth.users where email='fan@demo.pulse.test'`),
};
for (const [k, v] of Object.entries(checks)) console.log(`\n${k}:`, JSON.stringify(v));

// ── RLS as the demo fan ──
const FAN = "d0000000-0000-4000-8000-00000000fa01";
const ORG = "d0000000-0000-4000-8000-00000000c001";
async function as(role, sub, sql) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec(`reset role;`);
  }
}
const rls = {
  "anon sees drafts?": await as("anon", null, `select count(*)::int n from public.events where status='draft'`),
  "anon sees public events": await as("anon", null, `select count(*)::int n from public.events`),
  "anon sees orders": await as("anon", null, `select count(*)::int n from public.orders`),
  "fan sees own orders only": await as("authenticated", FAN, `select count(*)::int n, count(*) filter (where user_id <> '${FAN}')::int foreign_rows from public.orders`),
  "fan sees own tickets only": await as("authenticated", FAN, `select count(*)::int n from public.tickets`),
  "fan friends_going": await as("authenticated", FAN, `select count(distinct event_id)::int events, count(*)::int rows from public.friends_going(array(select id from public.events))`),
  "organizer sees own draft": await as("authenticated", ORG, `select count(*)::int n from public.events where status='draft'`),
  "organizer sees orders of own events only": await as("authenticated", ORG, `select count(distinct event_id)::int events, count(*)::int orders from public.orders`),
};
for (const [k, v] of Object.entries(rls)) console.log(`${k}:`, JSON.stringify(v));

// Writes that must be refused from the browser roles
async function mustFail(label, role, sub, sql) {
  try {
    await as(role, sub, sql);
    console.log(`✗ ${label}: was ALLOWED`);
  } catch (e) {
    console.log(`✓ ${label}: refused (${e.message.split("\n")[0]})`);
  }
}
await mustFail("fan inserts an order", "authenticated", FAN, `insert into public.orders (user_id, event_id, total_cents) select '${FAN}', id, 1 from public.events limit 1`);
await mustFail("organizer edits quantity_sold", "authenticated", ORG, `update public.ticket_types set quantity_sold = 0 where true returning id`);
await mustFail("fan makes self organizer", "authenticated", FAN, `update public.profiles set role = 'organizer' where id = '${FAN}'`);
await mustFail("anon calls seed_demo", "anon", null, `select public.seed_demo('aaaaaaaa','bbbbbbbb')`);

const fanEdits = await as("authenticated", FAN, `update public.ticket_types set price_cents = 1 where true returning id`).catch(() => []);
console.log(`fan price edit affected rows: ${fanEdits.length} (expected 0)`);
const orgOther = await as("authenticated", ORG, `update public.events set title = 'hacked' where slug = 'bassline-theory' returning id`).catch(() => []);
console.log(`organizer edits another organizer's event: ${orgOther.length} rows (expected 0)`);

// ───────── Admin panel (0006/0007) ─────────
const promoOrder = (await db.query(`select public.create_pending_order($1, $2, 'res-p', 'idem-promo', $3::jsonb, 'biletzel10') r`, [FAN, tt.event_id, items])).rows[0].r;
console.log("promo order:", JSON.stringify({ total: promoOrder.total_cents, discount: promoOrder.discount_cents }));
await db.query(`select public.create_pending_order($1, $2, 'res-q', 'idem-bad', $3::jsonb, 'NOPE') r`, [FAN, tt.event_id, items])
  .then(() => console.log("FAIL invalid promo accepted"), (e) => console.log("invalid promo rejected:", e.message.includes("promo_invalid")));
await db.query(`select public.issue_order($1)`, [promoOrder.order_id]);
console.log("promo uses after paid:", JSON.stringify(await one(`select uses from public.promo_codes where code = 'BILETZEL10'`)));
const refund = (await db.query(`select public.refund_order($1) r`, [promoOrder.order_id])).rows[0].r;
console.log("refund:", JSON.stringify({ event: !!refund.event_id }), JSON.stringify(await one(`select status, (select count(*)::int from public.tickets k where k.order_id = o.id and k.status = 'void') void from public.orders o where id = $1`, [promoOrder.order_id])));
for (const t of ["promo_codes", "points_of_sale", "pos_sales", "accreditations", "organizer_agreements", "ticket_templates"]) {
  const fanRows = await as("authenticated", FAN, `select count(*)::int n from public.${t}`).catch(() => [{ n: "denied" }]);
  const orgRows = await as("authenticated", ORG, `select count(*)::int n from public.${t}`).catch(() => [{ n: "denied" }]);
  console.log(`admin table ${t}: fan ${fanRows[0].n}, organizer ${orgRows[0].n} (expected 0/denied)`);
}
// The admin pages' own queries must run.
const pageQueries = {
  customers: `select p.id, (select json_agg(json_build_object('currency', x.currency, 'cents', x.cents)) from (select currency, sum(total_cents)::bigint cents from public.orders o where o.user_id = p.id and o.status = 'paid' group by currency) x) spend from public.profiles p join auth.users u on u.id = p.id limit 3`,
  groups: `select (select count(*)::int from (select user_id from public.orders where status = 'paid' group by user_id having count(*) > 1) x) repeat_buyers,
    (select count(distinct user_id)::int from public.waitlist_entries where status in ('waiting','offered')) waitlisted,
    (select count(distinct user_id)::int from public.follows) followers, (select count(*)::int from public.profiles where not share_attendance) private_profiles`,
  marketing: `select p.code, coalesce((select sum(o.discount_cents)::int from public.orders o where o.promo_code_id = p.id and o.status = 'paid'), 0) d from public.promo_codes p left join public.events e on e.id = p.event_id`,
  reportsPerDay: `select o.paid_at::date::text as day, sum(case when o.currency = 'EUR' then o.total_cents * 5.4 else o.total_cents end)::bigint revenue, count(*)::int orders from public.orders o where o.status = 'paid' group by 1 order by 1`,
  reportsBy: `select coalesce(v.city, '—') as label, count(*)::int orders, sum((select coalesce(sum(i.quantity),0) from public.order_items i where i.order_id = o.id and i.ticket_type_id is not null))::int tickets
    from public.orders o join public.events e on e.id = o.event_id join public.organizers g on g.id = e.organizer_id left join public.venues v on v.id = e.venue_id where o.status = 'paid' group by 1 limit 2`,
  posByCashier: `select c.id::text as key, c.name as label, p.name as sub, sum(s.quantity)::int tickets,
    sum(case when s.payment = 'cash' then s.amount_cents else 0 end)::bigint cash from public.pos_sales s join public.cashiers c on c.id = s.cashier_id join public.points_of_sale p on p.id = s.pos_id group by 1, 2, 3 limit 2`,
  posPerDay: `select s.sold_at::date::text as day, sum(case when s.payment = 'card' then s.amount_cents else 0 end)::bigint card from public.pos_sales s group by 1 order by 1 limit 2`,
  covers: `select cover_image_url url, count(*)::int n from public.events where cover_image_url is not null group by 1 limit 2`,
  tables: `select relname, n_live_tup::int, pg_size_pretty(pg_total_relation_size(relid)) from pg_stat_user_tables where schemaname = 'public' limit 2`,
  indexes: `select s.indexrelname, i.indexdef from pg_stat_user_indexes s join pg_indexes i on i.schemaname = s.schemaname and i.indexname = s.indexrelname where s.schemaname = 'public' limit 2`,
};
for (const [k, q] of Object.entries(pageQueries)) {
  await db.query(q).then((r) => console.log(`page ${k}: ok`, JSON.stringify(r.rows[0] ?? null).slice(0, 140)), (e) => console.log(`page ${k}: FAIL ${e.message}`));
}

// ───────── 0008: the role can't be chosen through user metadata ─────────
await db.query(`insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('e0000000-0000-4000-8000-000000000001', 'sneaky@example.test', '{"provider":"email"}', '{"role":"admin","display_name":"Sneaky"}'),
  ('e0000000-0000-4000-8000-000000000002', 'org@example.test', '{"provider":"email","role":"organizer"}', '{"display_name":"Real Org"}')`);
console.log("role from user metadata ignored:", JSON.stringify(await one(`select email, p.role from public.profiles p join auth.users u on u.id = p.id where u.email in ('sneaky@example.test','org@example.test') order by email`)));
console.log("demo roles after seed:", JSON.stringify(await one(`select u.email, p.role from public.profiles p join auth.users u on u.id = p.id where u.email like '%@demo.pulse.test' order by 1`)));

// ───────── The daily reset keeps real users' data ─────────
{
  const venue = (await one(`select id from public.venues where name = 'Grădina Tei'`))[0].id;
  await db.query(`insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values ('e0000000-0000-4000-8000-000000000003', 'real@example.test', '{"provider":"email","role":"organizer"}', '{"display_name":"Real Org 2"}')`);
  await db.query(`insert into public.organizers (id, owner_id, name, slug) values ('e0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000003', 'Real Club', 'real-club')`);
  await db.query(`insert into public.events (id, organizer_id, venue_id, slug, title, starts_at, status, currency, genres)
                  values ('e0000000-0000-4000-8000-0000000000e1', 'e0000000-0000-4000-8000-0000000000a1', $1, 'real-event', 'Real Event', now() + interval '30 days', 'published', 'RON', array['jazz'])`, [venue]);
  await db.query(`insert into public.promo_codes (code, kind, value) values ('ADMINMADE', 'percent', 15)`);
  // A real account that bought on a demo event (what broke the first production reset).
  const demoTT = (await one(`select tt.id, tt.event_id, tt.price_cents from public.ticket_types tt join public.events e on e.id = tt.event_id where e.slug = 'cluj-electric-weekender' limit 1`))[0];
  const realOrder = (await db.query(`select public.create_pending_order($1, $2, 'res-real', 'idem-real', $3::jsonb) r`, ['e0000000-0000-4000-8000-000000000003', demoTT.event_id, JSON.stringify([{ ticket_type_id: demoTT.id, qty: 1 }])])).rows[0].r;
  await db.query(`select public.issue_order($1)`, [realOrder.order_id]);
  for (let i = 0; i < 2; i++) await seed();
  console.log("after two resets:", JSON.stringify(await one(`select
    (select venue_id is not null from public.events where id = 'e0000000-0000-4000-8000-0000000000e1') real_event_keeps_venue,
    (select count(*)::int from public.promo_codes where code = 'ADMINMADE') admin_promo_kept,
    (select count(*)::int from public.organizer_agreements where organizer_id = 'e0000000-0000-4000-8000-0000000000a1') real_org_agreements,
    (select count(*)::int from public.ticket_templates where is_default) default_templates,
    (select count(*)::int from public.points_of_sale) pos`)));
}

// ───────── 0009: reminders (Notify me) ─────────
{
  const ev = (await one(`select id from public.events where status = 'published' limit 1`))[0].id;
  const mine = await as("authenticated", FAN, `insert into public.event_reminders (user_id, event_id, notify_at) values ('${FAN}', '${ev}', now() - interval '1 minute') returning event_id`).catch((e) => e.message);
  const forged = await as("authenticated", FAN, `insert into public.event_reminders (user_id, event_id, notify_at, source) values ('${FAN}', '${ev}', now(), 'organizer') on conflict do nothing returning event_id`).catch(() => "refused");
  const forOther = await as("authenticated", FAN, `insert into public.event_reminders (user_id, event_id, notify_at) values ('${ORG}', '${ev}', now()) returning event_id`).catch(() => "refused");
  const orgSees = await as("authenticated", ORG, `select count(*)::int n from public.event_reminders`);
  const seen = await as("authenticated", FAN, `update public.event_reminders set seen_at = now() where user_id = '${FAN}' returning seen_at is not null as ok`);
  const moved = await as("authenticated", FAN, `update public.event_reminders set notify_at = now() + interval '1 day' where user_id = '${FAN}' returning 1`).catch(() => "refused");
  console.log("reminders:", JSON.stringify({ own_insert: Array.isArray(mine) && mine.length === 1, forged_organizer_source: forged, for_other_user: forOther, organizer_reads_fan_rows: orgSees[0].n, mark_seen: seen[0]?.ok, change_notify_at: moved }));
}

// ───────── 0011: resale market and gifts ─────────
{
  const rpc = async (sql, params) => (await db.query(sql, params)).rows[0]?.r;
  const tix = await one(`select k.id, k.paid_cents from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id join public.events e on e.id = tt.event_id
                         where k.owner_id = $1 and k.status = 'valid' and not public.ticket_is_locked(k.id) and e.starts_at > now() and e.status in ('on_sale','published','sold_out') order by k.issued_at limit 3`, [FAN]);
  const [t1] = tix;
  const overCap = await rpc(`select public.create_listing($1, $2, $3) r`, [FAN, t1.id, Math.floor(t1.paid_cents * 0.9) + 1]).then(() => "accepted", (e) => e.message.includes("price_over_cap") ? "refused" : e.message);
  const listing = await rpc(`select public.create_listing($1, $2, $3) r`, [FAN, t1.id, Math.floor(t1.paid_cents * 0.9)]);
  const locked = await rpc(`select public.ticket_is_locked($1) r`, [t1.id]);
  const ownBuy = await rpc(`select public.reserve_listing($1, $2) r`, [FAN, listing.listing_id]).then(() => "accepted", () => "refused");
  await db.query(`select public.reserve_listing($1, $2)`, [ORG, listing.listing_id]);
  const sale = await rpc(`select public.complete_resale($1, $2, 'pi_test_1') r`, [listing.listing_id, ORG]);
  const again = await rpc(`select public.complete_resale($1, $2, 'pi_test_1') r`, [listing.listing_id, ORG]);
  const after = (await one(`select owner_id = $2 as moved, paid_cents from public.tickets where id = $1`, [t1.id, ORG]))[0];
  console.log("resale:", JSON.stringify({ paid: t1.paid_cents, overCap, lockedWhileListed: locked, sellerBuysOwn: ownBuy, fee: sale.fee, payout: sale.payout, feeIs20pct: sale.fee === Math.round(Math.floor(t1.paid_cents * 0.9) * 0.2), idempotent: again.already, ownerMoved: after.moved, newPaid: after.paid_cents }));

  const giftable = await one(`select k.id, k.owner_id from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id join public.events e on e.id = tt.event_id
                              where k.status = 'valid' and not public.ticket_is_locked(k.id) and e.starts_at > now() and e.status in ('on_sale','published','sold_out') and k.owner_id <> $1 order by k.issued_at limit 2`, [ORG]);
  const [g2, g3] = giftable;
  const known = await rpc(`select public.gift_ticket($1, $2, 'org@example.test', null, 'enjoy', 'tok_known_123456789') r`, [g2.owner_id, g2.id]);
  const pending = await rpc(`select public.gift_ticket($1, $2, 'nobody@example.test', null, null, 'tok_new_1234567890') r`, [g3.owner_id, g3.id]);
  const lockedGift = await rpc(`select public.ticket_is_locked($1) r`, [g3.id]);
  const claimed = await rpc(`select public.claim_gift($1, 'tok_new_1234567890') r`, ['e0000000-0000-4000-8000-000000000001']);
  const owner3 = (await one(`select owner_id from public.tickets where id = $1`, [g3.id]))[0].owner_id;
  console.log("gifts:", JSON.stringify({ toExistingAccount: known.status, toNewPerson: pending.status, lockedUntilClaimed: lockedGift, claimed: !claimed.already, ownerIsClaimer: owner3 === 'e0000000-0000-4000-8000-000000000001' }));
  console.log("artists:", JSON.stringify(await one(`select count(*) filter (where real_person)::int real, count(*) filter (where slug is null)::int no_slug, count(*) filter (where image_url is not null and image_credit is not null)::int with_photo from public.artists`)));
  console.log("seeded market:", JSON.stringify(await one(`select count(*)::int listings, count(*) filter (where price_cents > floor(paid_cents * 0.9))::int over_cap from public.resale_listings where status = 'active'`)));
}

// ───────── 0013: demographics, bundles, instalments ─────────
{
  const rpc = async (sql, params) => (await db.query(sql, params)).rows[0]?.r;
  console.log("demographics:", JSON.stringify(await one(`select count(*)::int fans,
    count(*) filter (where birth_date is not null and gender is not null and address is not null and last_name is not null)::int complete
    from public.profiles p join auth.users u on u.id = p.id where u.email like '%@seed.pulse.test' and p.role = 'fan'`)));
  // Sign-up metadata lands on the profile; a bad date or gender is dropped, never stored.
  await db.query(`insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
    ('e0000000-0000-4000-8000-000000000011', 'newfan@example.test', '{"provider":"email"}',
     '{"display_name":"Ana Pop","first_name":"Ana","last_name":"Pop","birth_date":"1999-04-12","gender":"female","address":"Str. Horea 3","city":"Cluj-Napoca"}'),
    ('e0000000-0000-4000-8000-000000000012', 'badfan@example.test', '{"provider":"email"}', '{"display_name":"X","birth_date":"not-a-date","gender":"robot"}')`);
  console.log("sign-up fields:", JSON.stringify(await one(`select email, first_name, birth_date::text, gender, address, city from public.profiles p join auth.users u on u.id = p.id
    where u.email in ('newfan@example.test','badfan@example.test') order by email`)));

  // A bundle unit issues bundle_size tickets, each carrying its share of the price.
  const pack = (await one(`select tt.id, tt.event_id, tt.price_cents, tt.bundle_size, tt.quantity_sold from public.ticket_types tt where tt.bundle_size = 4 limit 1`))[0];
  const packOrder = await rpc(`select public.create_pending_order($1, $2, 'res-pack', 'idem-pack', $3::jsonb) r`, [FAN, pack.event_id, JSON.stringify([{ ticket_type_id: pack.id, qty: 1 }])]);
  const issued = await rpc(`select public.issue_order($1) r`, [packOrder.order_id]);
  console.log("bundle:", JSON.stringify({ size: pack.bundle_size, ticketsIssued: issued.tickets,
    paidEach: (await one(`select min(paid_cents) a, max(paid_cents) b from public.tickets where order_id = $1`, [packOrder.order_id]))[0], expectedEach: pack.price_cents / 4,
    stockCountsBundles: (await one(`select quantity_sold from public.ticket_types where id = $1`, [pack.id]))[0].quantity_sold === pack.quantity_sold + 1 }));

  // Instalments: schedule, lock until fully paid, default keeps the money and frees the stock.
  const ev = (await one(`select e.id, tt.id tt, tt.price_cents from public.events e join public.ticket_types tt on tt.event_id = e.id
    where e.starts_at > now() + interval '80 days' and e.status = 'on_sale' and tt.bundle_size = 1 and tt.quantity_sold < tt.quantity_total - 2 order by e.starts_at limit 1`))[0];
  const near = (await one(`select e.id, tt.id tt from public.events e join public.ticket_types tt on tt.event_id = e.id
    where e.starts_at < now() + interval '40 days' and e.starts_at > now() and e.status = 'on_sale' and tt.bundle_size = 1 limit 1`))[0];
  const tooLate = await db.query(`select public.create_pending_order($1, $2, 'res-i0', 'idem-i0', $3::jsonb) r`, [FAN, near.id, JSON.stringify([{ ticket_type_id: near.tt, qty: 1 }])])
    .then((r) => db.query(`select public.create_instalment_plan($1, 3)`, [r.rows[0].r.order_id])).then(() => "accepted", (e) => (e.message.includes("instalments_too_late") ? "refused" : e.message));
  const o1 = await rpc(`select public.create_pending_order($1, $2, 'res-i1', 'idem-i1', $3::jsonb) r`, [FAN, ev.id, JSON.stringify([{ ticket_type_id: ev.tt, qty: 2 }])]);
  const plan = await rpc(`select public.create_instalment_plan($1, 3) r`, [o1.order_id]);
  const again = await rpc(`select public.create_instalment_plan($1, 3) r`, [o1.order_id]);
  const sched = await one(`select seq, amount_cents, (due_at::date - now()::date) days from public.instalment_payments where plan_id = $1 order by seq`, [plan.plan_id]);
  await db.query(`select public.issue_order($1)`, [o1.order_id]);
  const s1 = await rpc(`select public.record_instalment_paid($1, 1, 'pi_i1') r`, [plan.plan_id]);
  const tk = (await one(`select id from public.tickets where order_id = $1 limit 1`, [o1.order_id]))[0].id;
  const lockedWhilePaying = await rpc(`select public.ticket_is_locked($1) r`, [tk]);
  const listWhilePaying = await rpc(`select public.create_listing($1, $2, 100) r`, [FAN, tk]).then(() => "accepted", () => "refused");
  await rpc(`select public.record_instalment_paid($1, 2, 'pi_i2') r`, [plan.plan_id]);
  const done = await rpc(`select public.record_instalment_paid($1, 3, 'pi_i3') r`, [plan.plan_id]);
  const unlocked = !(await rpc(`select public.ticket_is_locked($1) r`, [tk]));
  console.log("instalments plan:", JSON.stringify({ tooLate, total: o1.total_cents, sum: sched.reduce((s, x) => s + x.amount_cents, 0), days: sched.map((x) => x.days), idempotent: again.existing,
    afterFirst: s1.status, lockedWhilePaying, listWhilePaying, afterLast: done.status, unlocked }));

  const before = (await one(`select quantity_sold from public.ticket_types where id = $1`, [ev.tt]))[0].quantity_sold;
  const o2 = await rpc(`select public.create_pending_order($1, $2, 'res-i2', 'idem-i2', $3::jsonb) r`, [FAN, ev.id, JSON.stringify([{ ticket_type_id: ev.tt, qty: 1 }])]);
  const p2 = await rpc(`select public.create_instalment_plan($1, 3) r`, [o2.order_id]);
  await db.query(`select public.issue_order($1)`, [o2.order_id]);
  await rpc(`select public.record_instalment_paid($1, 1, 'pi_j1') r`, [p2.plan_id]);
  const f1 = await rpc(`select public.record_instalment_failed($1, 2, 'declined') r`, [p2.plan_id]);
  await rpc(`select public.record_instalment_failed($1, 2, 'declined') r`, [p2.plan_id]);
  const f3 = await rpc(`select public.record_instalment_failed($1, 2, 'declined') r`, [p2.plan_id]);
  const after = (await one(`select (select status from public.orders where id = $1) order_status,
    (select count(*)::int from public.tickets where order_id = $1 and status = 'void') void_tickets,
    (select quantity_sold from public.ticket_types where id = $2) sold`, [o2.order_id, ev.tt]))[0];
  const late = await rpc(`select public.record_instalment_paid($1, 2, 'pi_late') r`, [p2.plan_id]);
  console.log("instalments default:", JSON.stringify({ firstFailure: f1.status, third: f3.status, kept: f3.kept_cents, keptIsFirst: f3.kept_cents === p2.first_cents, ...after, stockBack: after.sold === before, latePaymentIgnored: late.late === true }));
  const fanReads = await as("authenticated", FAN, `select count(*)::int n from public.instalment_plans`);
  const orgReads = await as("authenticated", ORG, `select count(*)::int n from public.instalment_plans`);
  const fanWrites = await as("authenticated", FAN, `update public.instalment_plans set status = 'completed' returning id`).then((r) => r.length, () => "refused");
  console.log("instalments rls:", JSON.stringify({ fanSeesOwn: fanReads[0].n, organizerSees: orgReads[0].n, fanCanComplete: fanWrites }));
  console.log("seeded plans:", JSON.stringify(await one(`select status, count(*)::int n from public.instalment_plans group by 1 order by 1`)));
}

// ───────── Admin reports: every query in lib/reports/load.ts runs against the seeded data ─────────
{
  const src = readFileSync(path.join(root, "lib/reports/load.ts"), "utf8");
  // Bind the rate as a parameter, the way postgres.js sends it in production (a literal would hide type errors).
  const queries = [...src.matchAll(/sql`([\s\S]*?)`/g)].map((m) => {
    const params = [];
    const text = m[1].replaceAll("${EUR_TO_RON}", () => (params.push(5.4), `$${params.length}`));
    return { text, params };
  });
  let i = 0;
  for (const { text: q, params } of queries) {
    i += 1;
    await db.query(q, params).then((r) => console.log(`report query ${i}: ok (${r.rows.length} rows)`), (e) => console.log(`report query ${i}: FAIL ${e.message}`));
  }
}

// ───────── 0014: artist alerts can be stored as reminders ─────────
{
  const ev = (await one(`select id from public.events where status = 'on_sale' limit 1`))[0].id;
  const ok = await db.query(`insert into public.event_reminders (user_id, event_id, notify_at, source) values ($1, $2, now(), 'artist') on conflict do nothing`, [FAN, ev]).then(() => "stored", (e) => e.message);
  const bad = await db.query(`insert into public.event_reminders (user_id, event_id, notify_at, source) values ($1, $2, now(), 'spam')`, [ORG, ev]).then(() => "accepted", () => "refused");
  const forged = await as("authenticated", FAN, `insert into public.event_reminders (user_id, event_id, notify_at, source) values ('${FAN}', '${ev}', now(), 'artist') on conflict do nothing returning 1`).then(() => "accepted", () => "refused");
  console.log("artist alerts:", JSON.stringify({ artistSource: ok, unknownSource: bad, fanForgesArtistAlert: forged, bios: (await one(`select count(*) filter (where bio is not null and bio_ro is not null)::int n, count(*)::int total from public.artists where slug is not null`))[0] }));
}

// ───────── 0015: organizers can edit their texts and logo, not the verified badge or the name ─────────
{
  const org = (await one(`select id from public.organizers where owner_id = $1`, [ORG]))[0].id;
  const verified = await as("authenticated", ORG, `update public.organizers set verified = true where id = '${org}' returning id`).then(() => "accepted", () => "refused");
  const renamed = await as("authenticated", ORG, `update public.organizers set name = 'Untold' where id = '${org}' returning id`).then(() => "accepted", () => "refused");
  const bio = await as("authenticated", ORG, `update public.organizers set bio = coalesce(bio, '') where id = '${org}' returning id`).then((r) => `ok (${r.length} row)`, (e) => e.message);
  console.log("organizer columns:", JSON.stringify({ setVerified: verified, rename: renamed, editBio: bio }));
}
