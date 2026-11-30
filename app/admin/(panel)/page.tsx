import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { AdminPage, DataTable, Pill, Stat, TextLink, type Compare } from "@/components/admin/ui";
import { PeakBars } from "@/components/admin/mini-chart";
import { requireAdmin, short } from "@/lib/admin/server";
import { EUR_TO_RON, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";
import { demoCycle } from "@/lib/queue/cycle";
import { REPORT_IDS } from "@/lib/reports/shared";

export const dynamic = "force-dynamic";

// Money actually collected, in RON: card orders paid in full, every instalment paid so far
// (an instalment order counts only as it is paid), and point-of-sale sales.
const COLLECTED = `
  with card as (
    select o.paid_at ts, case when o.currency = 'EUR' then o.total_cents * ${EUR_TO_RON} else o.total_cents end ron
    from public.orders o left join public.instalment_plans p on p.order_id = o.id
    where o.status = 'paid' and p.id is null
  ), inst as (
    select x.paid_at ts, case when pl.currency = 'EUR' then x.amount_cents * ${EUR_TO_RON} else x.amount_cents end ron
    from public.instalment_payments x join public.instalment_plans pl on pl.id = x.plan_id
    where x.status = 'paid'
  ), online as (select ts, ron from card union all select ts, ron from inst),
  pos as (
    select sold_at ts, case when currency = 'EUR' then amount_cents * ${EUR_TO_RON} else amount_cents end ron from public.pos_sales
  )`;

/** Admin dashboard: what the platform collected, how that compares with last week, and what needs a look. */
export default async function AdminDashboard() {
  await requireAdmin();
  const [t, tr, locale] = await Promise.all([getTranslations("adminDash"), getTranslations("reports"), getLocale()]);
  const n = (x: number) => formatNumber(x, locale);
  // Whole lei: a dashboard figure is read at a glance (the reports keep the bani).
  const ron = (cents: number) => formatMoney(Math.round(cents / 100) * 100, "RON", locale);

  const data = await withSql(async (sql) => {
    const [money, perDay, counts, recent, top] = await Promise.all([
      sql.unsafe(`${COLLECTED}
        select
          (select coalesce(sum(ron), 0) from online) + (select coalesce(sum(ron), 0) from pos) as total,
          (select coalesce(sum(ron), 0) from online where ts >= now() - interval '7 days') as online7,
          (select coalesce(sum(ron), 0) from online where ts >= now() - interval '14 days' and ts < now() - interval '7 days') as online_prev,
          (select coalesce(sum(ron), 0) from pos where ts >= now() - interval '7 days') as pos7,
          (select coalesce(sum(ron), 0) from pos where ts >= now() - interval '14 days' and ts < now() - interval '7 days') as pos_prev`),
      sql.unsafe(`${COLLECTED}
        select d::date::text as day,
               (select coalesce(sum(ron), 0) from online where (ts at time zone 'Europe/Bucharest')::date = d::date) as online,
               (select coalesce(sum(ron), 0) from pos where (ts at time zone 'Europe/Bucharest')::date = d::date) as pos
        from generate_series((now() at time zone 'Europe/Bucharest')::date - 13, (now() at time zone 'Europe/Bucharest')::date, interval '1 day') d
        order by 1`),
      sql`select
            (select count(*)::int from public.orders where status = 'paid' and (paid_at at time zone 'Europe/Bucharest')::date = (now() at time zone 'Europe/Bucharest')::date) orders_today,
            (select count(*)::int from public.orders where status = 'paid' and (paid_at at time zone 'Europe/Bucharest')::date = (now() at time zone 'Europe/Bucharest')::date - 1) orders_yesterday,
            (select count(*)::int from public.tickets where issued_at >= now() - interval '7 days' and status in ('valid', 'used')) tickets7,
            (select count(*)::int from public.tickets where issued_at >= now() - interval '14 days' and issued_at < now() - interval '7 days' and status in ('valid', 'used')) tickets_prev,
            (select coalesce(sum(case when pl.currency = 'EUR' then x.amount_cents * ${EUR_TO_RON}::numeric else x.amount_cents end), 0)::bigint
               from public.instalment_payments x join public.instalment_plans pl on pl.id = x.plan_id
              where pl.status = 'active' and x.status = 'scheduled') instalments_due,
            (select count(distinct pl.id)::int from public.instalment_plans pl join public.instalment_payments x on x.plan_id = pl.id
              where pl.status = 'active' and x.status = 'scheduled' and x.due_at < now() and x.attempts > 0) instalments_behind,
            (select count(*)::int from public.events where status = 'on_sale') on_sale,
            (select count(*)::int from public.organizers) organizers,
            (select count(*)::int from public.profiles where role = 'fan') fans,
            (select count(*)::int from public.orders where status = 'refunded') refunds,
            (select count(*)::int from public.waitlist_entries where status in ('waiting', 'offered')) waitlist`,
      sql`select o.id, o.paid_at, o.total_cents, o.currency, o.status, e.title, p.display_name, pl.instalments
          from public.orders o join public.events e on e.id = o.event_id join public.profiles p on p.id = o.user_id
          left join public.instalment_plans pl on pl.order_id = o.id
          where o.status in ('paid', 'refunded') order by o.paid_at desc nulls last limit 8`,
      sql`select e.title, e.slug, e.currency, sum(o.total_cents)::bigint cents, count(*)::int orders
          from public.orders o join public.events e on e.id = o.event_id where o.status = 'paid'
          group by e.id order by sum(o.total_cents) desc limit 5`,
    ]);
    return { money: money[0], perDay, counts: counts[0], recent, top };
  });

  const m = Object.fromEntries(Object.entries(data.money).map(([k, v]) => [k, Number(v)])) as Record<string, number>;
  const c = data.counts as Record<string, number>;
  const cycle = demoCycle();

  /** Change against the previous 7 days; the tone says good or bad, not up or down. */
  const vs = (cur: number, prev: number, label: string, higherIsGood = true): Compare => {
    if (prev <= 0) return { text: cur > 0 ? t("vsNew", { label }) : t("vsFlat", { label }), tone: "neutral" };
    const pct = Math.round(((cur - prev) / prev) * 100);
    const text = t("vsPct", { pct: `${pct > 0 ? "+" : ""}${pct}%`, label });
    return { text, tone: pct === 0 ? "neutral" : pct > 0 === higherIsGood ? "good" : "bad" };
  };
  const week = t("prevWeek");
  const collected7 = m.online7 + m.pos7;
  const days = (data.perDay as unknown as { day: string; online: string; pos: string }[]).map((r) => ({
    day: r.day,
    online: Number(r.online) / 100,
    pos: Number(r.pos) / 100,
    total: (Number(r.online) + Number(r.pos)) / 100,
  }));
  const peak = days.reduce((a, b) => (b.total > a.total ? b : a), days[0]);
  const peakDay = peak ? new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "numeric", month: "short" }).format(new Date(`${peak.day}T12:00:00Z`)) : "";
  const queue = cycle.saleOpen ? t("queueOpen") : cycle.waitingRoomOpen ? t("queueRoom") : t("queueClosed");

  return (
    <AdminPage title={t("title")} subtitle={t("subtitle")}>
      {/* 1 · The figure the page exists for */}
      <Stat
        big
        label={t("collected7")}
        value={ron(collected7)}
        compare={vs(collected7, m.online_prev + m.pos_prev, week)}
        hint={t("collectedTotal", { total: ron(m.total), rate: EUR_TO_RON })}
      />

      {/* 2 · Supporting figures, each against last week (or yesterday) */}
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
        <Stat label={t("online7")} value={ron(m.online7)} compare={vs(m.online7, m.online_prev, week)} />
        <Stat label={t("pos7")} value={ron(m.pos7)} compare={vs(m.pos7, m.pos_prev, week)} />
        <Stat label={t("ordersToday")} value={n(c.orders_today)} compare={vs(c.orders_today, c.orders_yesterday, t("yesterday"))} />
        <Stat label={t("tickets7")} value={n(c.tickets7)} compare={vs(c.tickets7, c.tickets_prev, week)} />
        <Stat
          label={t("instalmentsDue")}
          value={ron(c.instalments_due)}
          compare={{ text: t("instalmentsBehind", { count: c.instalments_behind }), tone: c.instalments_behind > 0 ? "bad" : "neutral" }}
        />
      </div>
      <p className="mt-3 text-sm text-muted">
        {t("context", { onSale: n(c.on_sale), organizers: n(c.organizers), fans: n(c.fans), waitlist: n(c.waitlist), refunds: n(c.refunds) })}{" "}
        · {t("queue")}: <span className="text-fg">{queue}</span> (Midnight Bloom)
      </p>

      {/* 3 · The chart answers one question in its title */}
      <section className="mt-6 rounded-card border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">{peak && peak.total > 0 ? t("peakTitle", { day: peakDay, amount: ron(peak.total * 100) }) : t("chart")}</h2>
        <p className="mb-3 text-sm text-muted">{t("chartSub")}</p>
        <PeakBars data={days} valueKey="total" label={t("collectedShort")} breakdown={[{ key: "online", name: t("online") }, { key: "pos", name: t("pos") }]} />
      </section>

      {/* 4 · Records */}
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-lg font-bold">{t("recent")}</h2>
          <DataTable
            rows={data.recent as unknown as { id: string; paid_at: string; total_cents: number; currency: string; status: string; title: string; display_name: string; instalments: number | null }[]}
            rowKey={(r) => r.id}
            empty="—"
            columns={[
              { key: "id", label: "ID", render: (r) => <TextLink href={`/admin/sales/orders?q=${r.id}`}>{short(r.id)}</TextLink> },
              { key: "event", label: t("event"), render: (r) => r.title },
              { key: "customer", label: t("customer"), render: (r) => r.display_name },
              { key: "total", label: t("total"), align: "right", render: (r) => formatMoney(r.total_cents, r.currency, locale) },
              { key: "status", label: t("status"), render: (r) => (r.instalments && r.status === "paid" ? <Pill value="pending" label={t("inInstalments", { n: r.instalments })} /> : <Pill value={r.status} />) },
            ]}
          />
        </section>
        <section>
          <h2 className="mb-3 font-display text-lg font-bold">{t("top")}</h2>
          <DataTable
            rows={data.top as unknown as { title: string; slug: string; currency: string; cents: string; orders: number }[]}
            rowKey={(r) => r.slug}
            empty="—"
            columns={[
              { key: "event", label: t("event"), render: (r) => <TextLink href={`/e/${r.slug}`}>{r.title}</TextLink> },
              { key: "orders", label: t("orders"), align: "right", render: (r) => n(r.orders) },
              { key: "revenue", label: t("revenue"), align: "right", render: (r) => formatMoney(Number(r.cents), r.currency, locale) },
            ]}
          />
        </section>
      </div>

      {/* Where to go next: the detailed reports */}
      <section className="mt-8">
        <h2 className="mb-3 font-display text-lg font-bold">{t("reports")}</h2>
        <ul className="flex flex-wrap gap-2">
          {REPORT_IDS.map((id) => (
            <li key={id}>
              <Link href={`/admin/reports/${id}`} className="group inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium hover:border-accent">
                {tr(`${id}.title`)}
                <ArrowRight className="size-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </AdminPage>
  );
}
