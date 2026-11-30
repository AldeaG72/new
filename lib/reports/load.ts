import "server-only";
import { getTranslations } from "next-intl/server";
import { withSql } from "@/lib/admin/sql";
import { EUR_TO_RON, type Column, type ReportData, type ReportId, type Row } from "@/lib/reports/shared";

type T = Awaited<ReturnType<typeof getTranslations<"reports">>>;
type Sql = Parameters<Parameters<typeof withSql>[0]>[0];

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d == null ? null : String(d));
const num = (v: unknown) => (v == null ? null : Number(v));
const short = (id: unknown) => String(id ?? "").slice(0, 8);
const ron = (cents: number, currency: string) => (currency === "EUR" ? Math.round(cents * EUR_TO_RON) : cents);
const money = (cents: number, locale: string) =>
  new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "en-GB", { style: "currency", currency: "RON", maximumFractionDigits: 0 }).format(cents / 100);
const int = (n: number, locale: string) => new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "en-GB").format(n);

/** Every report: columns (labels in the visitor's language), rows, and a few headline figures. */
export async function loadReport(id: ReportId, locale: string): Promise<ReportData> {
  const t = await getTranslations("reports");
  const base = { id, title: t(`${id}.title`), description: t(`${id}.description`), generatedAt: new Date().toISOString() };
  const body = await withSql((sql) => LOADERS[id](sql, t, locale));
  return { ...base, ...body, ...EXTRAS[id](t) };
}

const s = (t: T, key: string) => ({ key, label: t(`col.${key}`) });
/** Per report: which column is the event, which date the period uses, and what the chart shows. */
const EXTRAS: Record<ReportId, (t: T) => Partial<ReportData>> = {
  accounting: (t) => ({ eventKey: "event", periodKey: "paid_at", chart: { category: "event", total: s(t, "collected"), series: [s(t, "commission"), s(t, "organizer_net"), s(t, "platform_retained")], money: true } }),
  sales: (t) => ({ eventKey: "event", chart: { category: "event", total: s(t, "revenue"), series: [s(t, "revenue")], money: true } }),
  demographics: (t) => ({ eventKey: "event", chart: { category: "value", series: [s(t, "holders")], money: false }, initialFilters: { dimension: "age" } }),
  traffic: (t) => ({ eventKey: "event", periodKey: "starts_at", chart: { category: "slot", total: s(t, "expected_arrivals"), series: [s(t, "expected_arrivals"), s(t, "checked_in")], money: false, keepOrder: true } }),
  daily: (t) => ({ eventKey: "event", periodKey: "day", chart: { category: "day", total: s(t, "cash_net"), series: [s(t, "card_cash"), s(t, "instalments_cash")], money: true, chronological: true } }),
  bundles: (t) => ({ eventKey: "event", chart: { category: "event", total: s(t, "revenue"), series: [s(t, "revenue")], money: true } }),
  artists: (t) => ({ chart: { category: "artist", total: s(t, "followers"), series: [s(t, "followers"), s(t, "new_followers")], money: false } }),
  instalments: (t) => ({ eventKey: "event", periodKey: "created_at", chart: { category: "status", total: s(t, "paid_amount"), series: [s(t, "paid_amount"), s(t, "remaining"), s(t, "platform_retained")], money: true } }),
};

type Body = Pick<ReportData, "columns" | "rows" | "summary">;
const col = (t: T, key: string, type: Column["type"], extra: Partial<Column> = {}): Column => ({ key, label: t(`col.${key}`), type, ...extra });
const enumOf = (t: T, group: string, values: string[]) => Object.fromEntries(values.map((v) => [v, t(`enum.${group}.${v}`)]));

const LOADERS: Record<ReportId, (sql: Sql, t: T, locale: string) => Promise<Body>> = {
  // ───────── Accounting: one row per ticket, with what was paid and who gets what ─────────
  async accounting(sql, t, locale) {
    const rows = await sql`
      select k.id ticket_id, o.id order_id, coalesce(o.paid_at, o.created_at) paid_at, e.title event, g.name organizer,
             tt.name ticket_type, tt.bundle_size, nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') full_name,
             p.display_name, u.email, o.currency, o.status order_status, k.status ticket_status,
             (tt.price_cents / greatest(tt.bundle_size, 1))::int list_price, coalesce(k.paid_cents, 0) paid,
             coalesce(a.commission_pct, 5)::float pct, coalesce(a.fee_per_ticket_cents, 200) fee_fixed,
             ip.instalments, ip.status plan_status, ip.total_cents plan_total,
             coalesce((select sum(amount_cents) from public.instalment_payments x where x.plan_id = ip.id and x.status = 'paid'), 0)::int plan_paid
      from public.tickets k
      join public.orders o on o.id = k.order_id
      join public.ticket_types tt on tt.id = k.ticket_type_id
      join public.events e on e.id = tt.event_id
      join public.organizers g on g.id = e.organizer_id
      left join public.organizer_agreements a on a.organizer_id = g.id
      left join public.profiles p on p.id = o.user_id
      left join auth.users u on u.id = o.user_id
      left join public.instalment_plans ip on ip.order_id = o.id
      where o.status in ('paid', 'refunded', 'failed')
      order by coalesce(o.paid_at, o.created_at) desc
      limit 6000`;
    const out: Row[] = rows.map((r) => {
      const paid = Number(r.paid);
      const share = r.plan_total ? Number(r.plan_paid) / Number(r.plan_total) : 1;
      const status: string =
        r.order_status === "refunded" ? "refunded" : r.plan_status === "defaulted" ? "defaulted" : r.plan_status === "active" || r.plan_status === "pending" ? "instalments_open" : "paid";
      const collected = status === "refunded" ? 0 : Math.round(paid * share);
      const earns = status === "paid" || status === "instalments_open";
      const commission = earns ? Math.round((paid * Number(r.pct)) / 100) + Number(r.fee_fixed) : 0;
      return {
        paid_at: iso(r.paid_at),
        order: short(r.order_id),
        ticket: short(r.ticket_id),
        event: r.event,
        organizer: r.organizer,
        ticket_type: r.bundle_size > 1 ? `${r.ticket_type} (1/${r.bundle_size})` : r.ticket_type,
        buyer: r.full_name ?? r.display_name,
        email: r.email,
        payment: r.instalments ? `instalments_${r.instalments}` : "card",
        status,
        ticket_status: r.ticket_status,
        currency: r.currency,
        list_price: num(r.list_price),
        discount: Math.max(0, Number(r.list_price) - paid),
        paid,
        collected,
        commission,
        organizer_net: earns ? Math.max(0, paid - commission) : 0,
        platform_retained: status === "defaulted" ? collected : 0,
      };
    });
    const sum = (k: string) => out.reduce((s, r) => s + ron(Number(r[k] ?? 0), String(r.currency)), 0);
    return {
      columns: [
        col(t, "paid_at", "datetime"), col(t, "order", "text"), col(t, "ticket", "text"), col(t, "event", "text"), col(t, "organizer", "text"),
        col(t, "ticket_type", "text"), col(t, "buyer", "text"), col(t, "email", "text"),
        col(t, "payment", "enum", { enumLabels: enumOf(t, "payment", ["card", "instalments_3", "instalments_6"]) }),
        col(t, "status", "enum", { enumLabels: enumOf(t, "saleStatus", ["paid", "instalments_open", "defaulted", "refunded"]) }),
        col(t, "ticket_status", "enum", { enumLabels: enumOf(t, "ticketStatus", ["valid", "used", "void", "transferred", "resold"]) }),
        col(t, "currency", "enum"), col(t, "list_price", "money", { currencyKey: "currency", noTotal: true }), col(t, "discount", "money", { currencyKey: "currency" }),
        col(t, "paid", "money", { currencyKey: "currency" }), col(t, "collected", "money", { currencyKey: "currency" }),
        col(t, "commission", "money", { currencyKey: "currency" }), col(t, "organizer_net", "money", { currencyKey: "currency" }),
        col(t, "platform_retained", "money", { currencyKey: "currency" }),
      ],
      rows: out,
      summary: [
        { label: t("sum.tickets"), value: int(out.length, locale) },
        { label: t("sum.collected"), value: money(sum("collected"), locale), accent: true },
        { label: t("sum.commission"), value: money(sum("commission"), locale) },
        { label: t("sum.organizerNet"), value: money(sum("organizer_net"), locale) },
        { label: t("sum.retained"), value: money(sum("platform_retained"), locale) },
      ],
    };
  },

  // ───────── Sales: one row per ticket type, live stock and revenue ─────────
  async sales(sql, t, locale) {
    const rows = await sql`
      select e.title event, g.name organizer, v.city, e.starts_at, e.status::text event_status, tt.name ticket_type, tt.bundle_size,
             tt.price_cents, tt.currency, tt.quantity_total, tt.quantity_sold,
             count(k.id) filter (where o.status = 'paid')::int tickets,
             coalesce(sum(k.paid_cents) filter (where o.status = 'paid'), 0)::bigint revenue,
             count(k.id) filter (where o.status = 'refunded')::int refunded,
             count(k.id) filter (where o.status = 'paid' and ip.id is not null)::int via_instalments,
             count(distinct o.id) filter (where o.status = 'paid' and o.paid_at > now() - interval '24 hours')::int orders_24h
      from public.ticket_types tt
      join public.events e on e.id = tt.event_id
      join public.organizers g on g.id = e.organizer_id
      left join public.venues v on v.id = e.venue_id
      left join public.tickets k on k.ticket_type_id = tt.id
      left join public.orders o on o.id = k.order_id
      left join public.instalment_plans ip on ip.order_id = o.id and ip.status <> 'defaulted'
      where e.status <> 'draft' and not e.is_sandbox
      group by e.id, g.name, v.city, tt.id
      order by e.starts_at, tt.sort_order`;
    const out: Row[] = rows.map((r) => ({
      event: r.event, organizer: r.organizer, city: r.city, starts_at: iso(r.starts_at), event_status: r.event_status,
      ticket_type: r.ticket_type, bundle_size: r.bundle_size, price: Number(r.price_cents), currency: r.currency,
      capacity: r.quantity_total, sold: r.quantity_sold, available: Math.max(0, r.quantity_total - r.quantity_sold),
      sold_pct: r.quantity_total ? Math.round((1000 * r.quantity_sold) / r.quantity_total) / 10 : 0,
      tickets: r.tickets, revenue: Number(r.revenue), refunded: r.refunded, via_instalments: r.via_instalments, orders_24h: r.orders_24h,
    }));
    const rev = out.reduce((s, r) => s + ron(Number(r.revenue), String(r.currency)), 0);
    return {
      columns: [
        col(t, "event", "text"), col(t, "organizer", "text"), col(t, "city", "enum"), col(t, "starts_at", "datetime"),
        col(t, "event_status", "enum", { enumLabels: enumOf(t, "eventStatus", ["published", "on_sale", "sold_out", "ended", "canceled"]) }),
        col(t, "ticket_type", "text"), col(t, "bundle_size", "number", { noTotal: true }), col(t, "price", "money", { currencyKey: "currency", noTotal: true }),
        col(t, "currency", "enum"), col(t, "capacity", "number"), col(t, "sold", "number"), col(t, "available", "number"), col(t, "sold_pct", "percent"),
        col(t, "tickets", "number"), col(t, "revenue", "money", { currencyKey: "currency" }), col(t, "refunded", "number"),
        col(t, "via_instalments", "number"), col(t, "orders_24h", "number"),
      ],
      rows: out,
      summary: [
        { label: t("sum.revenue"), value: money(rev, locale), accent: true },
        { label: t("sum.tickets"), value: int(out.reduce((s, r) => s + Number(r.tickets), 0), locale) },
        { label: t("sum.orders24h"), value: int(out.reduce((s, r) => s + Number(r.orders_24h), 0), locale) },
        { label: t("sum.ticketTypes"), value: int(out.length, locale) },
      ],
    };
  },

  // ───────── Demographics: who holds the tickets, per event (age at the event, sex, city) ─────────
  async demographics(sql, t, locale) {
    const rows = await sql`
      with h as (
        select e.id eid, e.title event, g.name organizer, e.starts_at,
               case when p.birth_date is null then 'unknown'
                    else (select case when a < 18 then 'u18' when a < 25 then '18_24' when a < 35 then '25_34' when a < 45 then '35_44' when a < 55 then '45_54' else '55_plus' end
                          from (select date_part('year', age(e.starts_at::date, p.birth_date))::int a) x) end age_band,
               date_part('year', age(e.starts_at::date, p.birth_date))::int age,
               coalesce(p.gender, 'unknown') gender, coalesce(nullif(p.city, ''), '—') city
        from public.tickets k
        join public.ticket_types tt on tt.id = k.ticket_type_id
        join public.events e on e.id = tt.event_id
        join public.organizers g on g.id = e.organizer_id
        join public.profiles p on p.id = k.owner_id
        where k.status in ('valid', 'used') and not e.is_sandbox
      )
      select eid, event, organizer, starts_at, dimension, value, count(*)::int holders,
             sum(count(*)) over (partition by eid, dimension)::int total, round(avg(age)::numeric, 1)::float avg_age
      from (
        select eid, event, organizer, starts_at, 'age' dimension, age_band value, age from h
        union all select eid, event, organizer, starts_at, 'gender', gender, age from h
        union all select eid, event, organizer, starts_at, 'city', city, age from h
      ) x
      group by eid, event, organizer, starts_at, dimension, value
      order by starts_at, event, dimension, holders desc`;
    const values = [...new Set(rows.filter((r) => r.dimension !== "city").map((r) => String(r.value)))];
    const valueLabels = Object.fromEntries(values.map((v) => [v, t(`enum.demo.${v}`)]));
    const out: Row[] = rows.map((r) => ({
      event: r.event, organizer: r.organizer, starts_at: iso(r.starts_at), dimension: r.dimension, value: r.value,
      holders: r.holders, share: r.total ? Math.round((1000 * r.holders) / r.total) / 10 : 0, avg_age: r.avg_age,
    }));
    const all = await sql`
      select count(*)::int n, count(*) filter (where p.gender = 'female')::int f, count(*) filter (where p.gender = 'male')::int m,
             round(avg(date_part('year', age(e.starts_at::date, p.birth_date)))::numeric, 1)::float avg_age,
             count(*) filter (where p.birth_date is null)::int unknown
      from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id join public.events e on e.id = tt.event_id
      join public.profiles p on p.id = k.owner_id where k.status in ('valid', 'used') and not e.is_sandbox`;
    const a = all[0];
    const pct = (x: number) => (a.n ? `${Math.round((100 * x) / a.n)}%` : "—");
    return {
      columns: [
        col(t, "event", "text"), col(t, "organizer", "text"), col(t, "starts_at", "datetime"),
        col(t, "dimension", "enum", { enumLabels: enumOf(t, "dimension", ["age", "gender", "city"]) }),
        { ...col(t, "value", "text"), enumLabels: valueLabels },
        col(t, "holders", "number"), col(t, "share", "percent"), col(t, "avg_age", "number", { noTotal: true }),
      ],
      rows: out.map((r) => ({ ...r, value: valueLabels[String(r.value)] ?? r.value })),
      summary: [
        { label: t("sum.holders"), value: int(a.n, locale) },
        { label: t("sum.avgAge"), value: a.avg_age == null ? "—" : String(a.avg_age), accent: true },
        { label: t("sum.women"), value: pct(a.f) },
        { label: t("sum.men"), value: pct(a.m) },
        { label: t("sum.unknownAge"), value: int(a.unknown, locale) },
      ],
    };
  },

  // ───────── Expected traffic at the gates: arrivals per half hour from doors opening ─────────
  async traffic(sql, t, locale) {
    // Share of the crowd arriving in each 30-minute slot from doors (90 min before the start).
    const CURVE = [0.08, 0.17, 0.27, 0.25, 0.15, 0.08];
    const events = await sql`
      select e.id, e.title event, coalesce(v.name, '—') venue, coalesce(v.city, '—') city, e.starts_at, coalesce(v.capacity, 0) capacity,
             count(k.id) filter (where k.status in ('valid', 'used'))::int expected,
             count(k.id) filter (where k.status = 'used')::int checked_in,
             coalesce(json_agg(k.used_at) filter (where k.used_at is not null), '[]') scans
      from public.events e
      left join public.venues v on v.id = e.venue_id
      left join public.ticket_types tt on tt.event_id = e.id
      left join public.tickets k on k.ticket_type_id = tt.id
      where e.status in ('on_sale', 'sold_out', 'published') and not e.is_sandbox
        and e.starts_at > now() - interval '1 day' and e.starts_at < now() + interval '60 days'
      group by e.id, v.name, v.city, v.capacity
      order by e.starts_at`;
    const now = Date.now();
    const out: Row[] = [];
    for (const e of events) {
      const doors = new Date(e.starts_at).getTime() - 90 * 60_000;
      const scans = (e.scans as string[]).map((s) => new Date(s).getTime());
      let cum = 0;
      CURVE.forEach((w, i) => {
        const from = doors + i * 30 * 60_000;
        const to = from + 30 * 60_000;
        const expected = Math.round(e.expected * w);
        cum += expected;
        out.push({
          event: e.event, city: e.city, venue: e.venue, starts_at: iso(e.starts_at), doors_at: new Date(doors).toISOString(),
          slot_from: new Date(from).toISOString(), slot_to: new Date(to).toISOString(),
          expected_arrivals: expected, expected_cumulative: cum, crowd_pct: e.expected ? Math.round((1000 * cum) / e.expected) / 10 : 0,
          checked_in: scans.filter((s) => s >= from && s < to).length,
          ticket_holders: e.expected, capacity: e.capacity,
          slot_status: now >= to ? "past" : now >= from ? "now" : "upcoming",
          slot: `${-90 + i * 30 >= 0 ? "+" : "−"}${Math.abs(-90 + i * 30)}…${-60 + i * 30 >= 0 ? "+" : "−"}${Math.abs(-60 + i * 30)} min`,
        });
      });
    }
    const soon = events.filter((e) => new Date(e.starts_at).getTime() < now + 7 * 86_400_000);
    return {
      columns: [
        col(t, "event", "text"), col(t, "city", "enum"), col(t, "venue", "text"), col(t, "starts_at", "datetime"), col(t, "doors_at", "datetime"),
        col(t, "slot", "text"), col(t, "slot_from", "datetime"), col(t, "slot_to", "datetime"),
        col(t, "expected_arrivals", "number"), col(t, "expected_cumulative", "number", { noTotal: true }), col(t, "crowd_pct", "percent"),
        col(t, "checked_in", "number"), col(t, "ticket_holders", "number", { noTotal: true }), col(t, "capacity", "number", { noTotal: true }),
        col(t, "slot_status", "enum", { enumLabels: enumOf(t, "slot", ["upcoming", "now", "past"]) }),
      ],
      rows: out,
      summary: [
        { label: t("sum.events60"), value: int(events.length, locale) },
        { label: t("sum.expected7"), value: int(soon.reduce((s, e) => s + e.expected, 0), locale), accent: true },
        { label: t("sum.checkedIn"), value: int(events.reduce((s, e) => s + e.checked_in, 0), locale) },
        { label: t("sum.peak"), value: t("sum.peakValue") },
      ],
    };
  },

  // ───────── Daily: per day and event (orders, tickets, booked value, cash in, refunds) ─────────
  async daily(sql, t, locale) {
    const orders = await sql`
      select (o.paid_at at time zone 'Europe/Bucharest')::date::text as day, e.title event, g.name organizer, o.currency,
             count(*)::int orders,
             sum((select count(*) from public.tickets k where k.order_id = o.id))::int tickets,
             sum(o.total_cents)::bigint booked, sum(o.discount_cents)::bigint discounts,
             sum(case when ip.id is null and o.status in ('paid', 'refunded') then o.total_cents else 0 end)::bigint card_cash,
             sum(case when o.status = 'refunded' then o.total_cents else 0 end)::bigint refunds,
             count(*) filter (where ip.id is not null)::int instalment_orders
      from public.orders o
      join public.events e on e.id = o.event_id
      join public.organizers g on g.id = e.organizer_id
      left join public.instalment_plans ip on ip.order_id = o.id
      where o.paid_at > now() - interval '90 days' and o.status in ('paid', 'refunded', 'failed') and not e.is_sandbox
        and (o.status <> 'failed' or ip.id is not null)
      group by 1, 2, 3, 4`;
    const inst = await sql`
      select (x.paid_at at time zone 'Europe/Bucharest')::date::text as day, e.title event, g.name organizer, o.currency, sum(x.amount_cents)::bigint collected
      from public.instalment_payments x
      join public.instalment_plans p on p.id = x.plan_id
      join public.orders o on o.id = p.order_id
      join public.events e on e.id = o.event_id
      join public.organizers g on g.id = e.organizer_id
      where x.status = 'paid' and x.paid_at > now() - interval '90 days'
      group by 1, 2, 3, 4`;
    const map = new Map<string, Row>();
    const key = (r: { day: string; event: string; currency: string }) => `${r.day}|${r.event}|${r.currency}`;
    const blank = (r: { day: string; event: string; organizer: string; currency: string }): Row => ({
      day: r.day, event: r.event, organizer: r.organizer, currency: r.currency, orders: 0, tickets: 0, booked: 0, discounts: 0,
      instalment_orders: 0, card_cash: 0, instalments_cash: 0, refunds: 0, cash_net: 0,
    });
    for (const r of orders) {
      const row = blank(r as never);
      Object.assign(row, { orders: r.orders, tickets: r.tickets, booked: Number(r.booked), discounts: Number(r.discounts), card_cash: Number(r.card_cash), refunds: Number(r.refunds), instalment_orders: r.instalment_orders });
      map.set(key(r as never), row);
    }
    for (const r of inst) {
      const row = map.get(key(r as never)) ?? blank(r as never);
      row.instalments_cash = Number(r.collected);
      map.set(key(r as never), row);
    }
    const out: Row[] = [...map.values()].map((r): Row => ({ ...r, cash_net: Number(r.card_cash) + Number(r.instalments_cash) - Number(r.refunds) }))
      .sort((a, b) => String(b.day).localeCompare(String(a.day)) || String(a.event).localeCompare(String(b.event)));
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Bucharest" });
    const todays = out.filter((r) => r.day === today);
    return {
      columns: [
        col(t, "day", "date"), col(t, "event", "text"), col(t, "organizer", "text"), col(t, "currency", "enum"),
        col(t, "orders", "number"), col(t, "tickets", "number"), col(t, "booked", "money", { currencyKey: "currency" }),
        col(t, "discounts", "money", { currencyKey: "currency" }), col(t, "instalment_orders", "number"),
        col(t, "card_cash", "money", { currencyKey: "currency" }), col(t, "instalments_cash", "money", { currencyKey: "currency" }),
        col(t, "refunds", "money", { currencyKey: "currency" }), col(t, "cash_net", "money", { currencyKey: "currency" }),
      ],
      rows: out,
      summary: [
        { label: t("sum.today"), value: money(todays.reduce((s, r) => s + ron(Number(r.cash_net), String(r.currency)), 0), locale), accent: true },
        { label: t("sum.ordersToday"), value: int(todays.reduce((s, r) => s + Number(r.orders), 0), locale) },
        { label: t("sum.ticketsToday"), value: int(todays.reduce((s, r) => s + Number(r.tickets), 0), locale) },
        { label: t("sum.days"), value: int(new Set(out.map((r) => r.day)).size, locale) },
      ],
    };
  },

  // ───────── Bundles: group packs, what they sold and what fans saved ─────────
  async bundles(sql, t, locale) {
    const rows = await sql`
      select e.title event, g.name organizer, e.starts_at, tt.name bundle, tt.bundle_size, tt.price_cents, tt.currency,
             tt.quantity_total, tt.quantity_sold,
             (select min(x.price_cents) from public.ticket_types x where x.event_id = e.id and x.bundle_size = 1 and x.wave is not null) single_price,
             count(k.id) filter (where o.status = 'paid')::int tickets,
             coalesce(sum(k.paid_cents) filter (where o.status = 'paid'), 0)::bigint revenue,
             max(o.paid_at) filter (where o.status = 'paid') last_sale
      from public.ticket_types tt
      join public.events e on e.id = tt.event_id
      join public.organizers g on g.id = e.organizer_id
      left join public.tickets k on k.ticket_type_id = tt.id
      left join public.orders o on o.id = k.order_id
      where tt.bundle_size > 1
      group by e.id, g.name, tt.id
      order by e.starts_at`;
    const out: Row[] = rows.map((r) => {
      const separate = r.single_price ? Number(r.single_price) * r.bundle_size : null;
      return {
        event: r.event, organizer: r.organizer, starts_at: iso(r.starts_at), bundle: r.bundle, bundle_size: r.bundle_size,
        price: Number(r.price_cents), currency: r.currency, separate_price: separate,
        saving_pct: separate ? Math.round((1000 * (separate - Number(r.price_cents))) / separate) / 10 : null,
        packs_sold: r.quantity_sold, packs_left: Math.max(0, r.quantity_total - r.quantity_sold), tickets: r.tickets,
        revenue: Number(r.revenue), last_sale: iso(r.last_sale),
      };
    });
    return {
      columns: [
        col(t, "event", "text"), col(t, "organizer", "text"), col(t, "starts_at", "datetime"), col(t, "bundle", "text"),
        col(t, "bundle_size", "number", { noTotal: true }), col(t, "price", "money", { currencyKey: "currency", noTotal: true }),
        col(t, "separate_price", "money", { currencyKey: "currency", noTotal: true }), col(t, "saving_pct", "percent"),
        col(t, "currency", "enum"), col(t, "packs_sold", "number"), col(t, "packs_left", "number"), col(t, "tickets", "number"),
        col(t, "revenue", "money", { currencyKey: "currency" }), col(t, "last_sale", "datetime"),
      ],
      rows: out,
      summary: [
        { label: t("sum.packs"), value: int(out.reduce((s, r) => s + Number(r.packs_sold), 0), locale), accent: true },
        { label: t("sum.tickets"), value: int(out.reduce((s, r) => s + Number(r.tickets), 0), locale) },
        { label: t("sum.revenue"), value: money(out.reduce((s, r) => s + ron(Number(r.revenue), String(r.currency)), 0), locale) },
        { label: t("sum.bundleTypes"), value: int(out.length, locale) },
      ],
    };
  },

  // ───────── Artists: who follows whom, what their shows sell, where their fans live ─────────
  async artists(sql, t, locale) {
    const rows = await sql`
      with fans as (
        select f.target_id artist_id, f.user_id, f.created_at, coalesce(nullif(p.city, ''), '—') city
        from public.follows f join public.profiles p on p.id = f.user_id where f.target_type = 'artist'
      ), shows as (
        select ea.artist_id, e.id event_id, e.starts_at, e.title, e.status
        from public.event_artists ea join public.events e on e.id = ea.event_id
        where e.status <> 'draft' and not e.is_sandbox
      )
      select a.id, a.name, a.real_person, a.genres,
             (select count(*)::int from fans where fans.artist_id = a.id) followers,
             (select count(*)::int from fans where fans.artist_id = a.id and fans.created_at > now() - interval '30 days') new_followers,
             (select count(*)::int from shows where shows.artist_id = a.id and shows.starts_at > now() and shows.status <> 'canceled') upcoming,
             (select count(*)::int from shows where shows.artist_id = a.id) events_total,
             (select count(*)::int from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id
               where tt.event_id in (select event_id from shows where shows.artist_id = a.id) and k.status in ('valid', 'used')) tickets,
             (select coalesce(sum(case when o.currency = 'EUR' then k.paid_cents * ${EUR_TO_RON}::numeric else k.paid_cents::numeric end), 0)::bigint
                from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id join public.orders o on o.id = k.order_id
               where tt.event_id in (select event_id from shows where shows.artist_id = a.id) and o.status = 'paid') revenue_ron,
             (select city from fans where fans.artist_id = a.id group by city order by count(*) desc, city limit 1) top_city,
             (select min(starts_at) from shows where shows.artist_id = a.id and shows.starts_at > now() and shows.status <> 'canceled') next_show
      from public.artists a
      where a.slug is not null
      order by followers desc, a.name`;
    const out: Row[] = rows.map((r) => ({
      artist: r.name, kind: r.real_person ? "real" : "fictional", genres: (r.genres as string[]).join(", "),
      followers: r.followers, new_followers: r.new_followers, upcoming: r.upcoming, events_total: r.events_total,
      tickets: r.tickets, revenue: Number(r.revenue_ron), currency: "RON", top_city: r.top_city ?? "—", next_show: iso(r.next_show),
    }));
    return {
      columns: [
        col(t, "artist", "text"), col(t, "kind", "enum", { enumLabels: enumOf(t, "artistKind", ["real", "fictional"]) }), col(t, "genres", "text"),
        col(t, "followers", "number"), col(t, "new_followers", "number"), col(t, "upcoming", "number"), col(t, "events_total", "number"),
        col(t, "tickets", "number"), col(t, "revenue", "money", { currencyKey: "currency" }), col(t, "top_city", "enum"), col(t, "next_show", "date"),
      ],
      rows: out,
      summary: [
        { label: t("sum.artists"), value: int(out.length, locale) },
        { label: t("sum.follows"), value: int(out.reduce((a, r) => a + Number(r.followers), 0), locale), accent: true },
        { label: t("sum.newFollows"), value: int(out.reduce((a, r) => a + Number(r.new_followers), 0), locale) },
        { label: t("sum.withShows"), value: int(out.filter((r) => Number(r.upcoming) > 0).length, locale) },
      ],
    };
  },

  // ───────── Instalments: every plan, what was paid, what is left, who stopped paying ─────────
  async instalments(sql, t, locale) {
    const rows = await sql`
      select ip.id, ip.created_at, ip.instalments, ip.total_cents, ip.currency, ip.status, ip.completed_at, ip.defaulted_at,
             ip.stripe_payment_method_id is not null real_card,
             o.id order_id, e.title event, e.starts_at, nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') full_name,
             p.display_name, p.phone, u.email,
             (select string_agg(distinct tt.name, ', ') from public.order_items i join public.ticket_types tt on tt.id = i.ticket_type_id where i.order_id = o.id) ticket_type,
             (select count(*) from public.tickets k where k.order_id = o.id)::int tickets,
             json_agg(json_build_object('seq', x.seq, 'amount', x.amount_cents, 'due', x.due_at, 'status', x.status, 'paid_at', x.paid_at,
                                        'attempts', x.attempts, 'error', x.last_error) order by x.seq) schedule
      from public.instalment_plans ip
      join public.orders o on o.id = ip.order_id
      join public.events e on e.id = o.event_id
      left join public.profiles p on p.id = ip.user_id
      left join auth.users u on u.id = ip.user_id
      join public.instalment_payments x on x.plan_id = ip.id
      group by ip.id, o.id, e.id, p.id, u.email
      order by ip.created_at desc`;
    const dfmt = new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "2-digit", month: "2-digit", timeZone: "Europe/Bucharest" });
    const now = Date.now();
    const out: Row[] = rows.map((r) => {
      const sched = r.schedule as { seq: number; amount: number; due: string; status: string; paid_at: string | null; attempts: number; error: string | null }[];
      const paid = sched.filter((s) => s.status === "paid");
      const next = sched.find((s) => s.status === "scheduled");
      const behind = r.status === "active" && next && new Date(next.due).getTime() < now && next.attempts > 0;
      const status = behind ? "behind" : r.status;
      const paidCents = paid.reduce((s, x) => s + x.amount, 0);
      return {
        created_at: iso(r.created_at), order: short(r.order_id), buyer: r.full_name ?? r.display_name, email: r.email, phone: r.phone,
        event: r.event, starts_at: iso(r.starts_at), ticket_type: r.ticket_type, tickets: r.tickets, plan: `${r.instalments}x`,
        currency: r.currency, total: r.total_cents, paid_amount: paidCents, remaining: status === "defaulted" ? 0 : r.total_cents - paidCents,
        progress: `${paid.length}/${r.instalments}`, next_due: next && status !== "defaulted" ? iso(next.due) : null,
        next_amount: next && status !== "defaulted" ? next.amount : null, attempts: next?.attempts ?? 0, last_error: next?.error ?? sched.at(-1)?.error ?? null,
        status, tickets_state: status === "completed" ? "available" : status === "defaulted" ? "cancelled" : "held",
        platform_retained: status === "defaulted" ? paidCents : 0,
        schedule: sched.map((s) => `${s.seq}${s.status === "paid" ? "✓" : s.status === "failed" ? "✗" : "·"} ${dfmt.format(new Date(s.due))}`).join("  "),
        card: r.real_card ? "stripe" : "demo",
        action: status === "active" || status === "behind" ? String(r.id) : null,
      };
    });
    const by = (s: string) => out.filter((r) => r.status === s);
    const sumRon = (rs: Row[], k: string) => rs.reduce((s, r) => s + ron(Number(r[k] ?? 0), String(r.currency)), 0);
    return {
      columns: [
        col(t, "created_at", "datetime"), col(t, "order", "text"), col(t, "buyer", "text"), col(t, "email", "text"), col(t, "phone", "text"),
        col(t, "event", "text"), col(t, "starts_at", "datetime"), col(t, "ticket_type", "text"), col(t, "tickets", "number"),
        col(t, "plan", "enum"), col(t, "currency", "enum"), col(t, "total", "money", { currencyKey: "currency" }),
        col(t, "paid_amount", "money", { currencyKey: "currency" }), col(t, "remaining", "money", { currencyKey: "currency" }),
        col(t, "progress", "text"), col(t, "next_due", "date"), col(t, "next_amount", "money", { currencyKey: "currency", noTotal: true }),
        col(t, "attempts", "number", { noTotal: true }), col(t, "last_error", "text"),
        col(t, "status", "enum", { enumLabels: enumOf(t, "plan", ["pending", "active", "behind", "completed", "defaulted", "canceled"]) }),
        col(t, "tickets_state", "enum", { enumLabels: enumOf(t, "ticketsState", ["held", "available", "cancelled"]) }),
        col(t, "platform_retained", "money", { currencyKey: "currency" }), col(t, "schedule", "text"),
        col(t, "card", "enum", { enumLabels: enumOf(t, "card", ["stripe", "demo"]) }), col(t, "action", "action"),
      ],
      rows: out,
      summary: [
        { label: t("sum.activePlans"), value: int(by("active").length + by("behind").length, locale) },
        { label: t("sum.behind"), value: int(by("behind").length, locale) },
        { label: t("sum.completed"), value: int(by("completed").length, locale) },
        { label: t("sum.defaulted"), value: int(by("defaulted").length, locale) },
        { label: t("sum.collected"), value: money(sumRon(out, "paid_amount"), locale), accent: true },
        { label: t("sum.outstanding"), value: money(sumRon(out, "remaining"), locale) },
        { label: t("sum.retained"), value: money(sumRon(out, "platform_retained"), locale) },
      ],
    };
  },
};
