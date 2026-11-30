import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { AdminPage, DataTable, Pill, Stat, TextLink, type Compare } from "@/components/admin/ui";
import { ChartSwitch, type ChartPoint, type ChartSeries } from "@/components/admin/chart-switch";
import { DashboardFilters } from "@/components/admin/dashboard-filters";
import { parseSelection, previousRange } from "@/lib/admin/period";
import { requireAdmin, short } from "@/lib/admin/server";
import { DASH_SQL } from "@/lib/admin/dashboard-sql";
import { EUR_TO_RON, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";
import { demoCycle } from "@/lib/queue/cycle";
import { REPORT_IDS } from "@/lib/reports/shared";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

/** Admin dashboard: money collected for the chosen events and period, against the period before. */
export default async function AdminDashboard({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const [t, tr, tc, locale, sp] = await Promise.all([getTranslations("adminDash"), getTranslations("reports"), getTranslations("charts"), getLocale(), searchParams]);
  const n = (x: number) => formatNumber(x, locale);
  // Whole lei: a dashboard figure is read at a glance (the reports keep the bani).
  const ron = (cents: number) => formatMoney(Math.round(cents / 100) * 100, "RON", locale);

  const sel = parseSelection(sp);
  const { from, to } = sel.period;
  const prev = previousRange(from, to);
  const ids = sel.events.length ? sel.events : null;

  const data = await withSql(async (sql) => {
    const params = [ids, from, to, prev?.from ?? null, prev?.to ?? null];
    const [money, perDay, counts, perf, recent, eventList] = await Promise.all([
      sql.unsafe(DASH_SQL[0], params as never),
      // One row per day (and per event when events are picked) in the period.
      sql.unsafe(DASH_SQL[1], params.slice(0, 3) as never),
      sql.unsafe(DASH_SQL[2], params as never),
      // Performance of the chosen events (or the 10 that collected most in the period).
      sql.unsafe(DASH_SQL[3], params.slice(0, 3) as never),
      sql.unsafe(DASH_SQL[4], params.slice(0, 3) as never),
      sql`select e.id, e.title, e.starts_at, v.city from public.events e left join public.venues v on v.id = e.venue_id
          where e.status <> 'draft' and not e.is_sandbox order by e.starts_at desc`,
    ]);
    return { money: money[0], perDay, counts: counts[0], perf, recent, eventList };
  });

  const m = Object.fromEntries(Object.entries(data.money).map(([k, v]) => [k, Number(v)])) as Record<string, number>;
  const c = data.counts as Record<string, number>;
  const cycle = demoCycle();
  const titleOf = new Map((data.eventList as unknown as { id: string; title: string }[]).map((e) => [e.id, e.title]));

  const label = prev ? t("prevPeriod", { days: prev.days }) : "";
  /** Change against the period before; the tone says good or bad, not up or down. */
  const vs = (cur: number, before: number, what = label): Compare | undefined => {
    if (!prev) return undefined;
    if (before <= 0) return { text: cur > 0 ? t("vsNew", { label: what }) : t("vsFlat", { label: what }), tone: "neutral" };
    const pct = Math.round(((cur - before) / before) * 100);
    // A near-empty period before (e.g. a new event) gives absurd percentages: cap the display.
    const shown = pct > 999 ? "> +999%" : `${pct > 0 ? "+" : ""}${pct}%`;
    return { text: t("vsPct", { pct: shown, label: what }), tone: pct === 0 ? "neutral" : pct > 0 ? "good" : "bad" };
  };
  const collected = m.online + m.pos;

  // Chart: per event when events are picked, otherwise online vs points of sale.
  const rows = data.perDay as unknown as { day: string; online: string; pos: string; by_event: Record<string, number> }[];
  const perEvent = sel.events.length > 0;
  const series: ChartSeries[] = perEvent ? sel.events.map((id) => ({ key: id, name: titleOf.get(id) ?? short(id) })) : [{ key: "online", name: t("online") }, { key: "pos", name: t("pos") }];
  const points: ChartPoint[] = rows.map((r) => {
    const base: ChartPoint = { label: r.day.slice(5), total: (Number(r.online) + Number(r.pos)) / 100 };
    if (perEvent) for (const id of sel.events) base[id] = Number(r.by_event?.[id] ?? 0) / 100;
    else Object.assign(base, { online: Number(r.online) / 100, pos: Number(r.pos) / 100 });
    return base;
  });
  const pieSlices = series.map((s) => ({ name: s.name, value: points.reduce((sum, p) => sum + Number(p[s.key] ?? 0), 0) }));
  const peak = points.reduce<ChartPoint | null>((a, b) => (!a || Number(b.total) > Number(a.total) ? b : a), null);
  const peakDay = peak && rows.length ? new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "numeric", month: "short" }).format(new Date(`${rows[points.indexOf(peak)].day}T12:00:00Z`)) : "";
  const queue = cycle.saleOpen ? t("queueOpen") : cycle.waitingRoomOpen ? t("queueRoom") : t("queueClosed");
  const periodText =
    sel.period.preset === "all" ? t("periodAll") : sel.period.preset === "custom" ? t("periodCustom", { from: from ?? "", to: to ?? "" }) : t("periodLast", { days: sel.period.preset });
  const perf = data.perf as unknown as { id: string; title: string; slug: string; starts_at: string; status: string; city: string; capacity: number; collected: string; tickets: number; orders: number }[];

  return (
    <AdminPage title={t("title")} subtitle={t("subtitle")}>
      <DashboardFilters
        events={(data.eventList as unknown as { id: string; title: string; starts_at: Date; city: string | null }[]).map((e) => ({ id: e.id, title: e.title, startsAt: new Date(e.starts_at).toISOString(), city: e.city }))}
        value={sel}
      />

      {/* 1 · The figure the page exists for */}
      <Stat
        big
        label={t("collectedIn", { period: periodText })}
        value={ron(collected)}
        compare={vs(collected, m.online_prev + m.pos_prev)}
        hint={t(perEvent ? "collectedTotalSel" : "collectedTotal", { total: ron(m.total), rate: EUR_TO_RON, count: sel.events.length })}
      />

      {/* 2 · Supporting figures, each against the period before */}
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-5">
        <Stat label={t("onlineP")} value={ron(m.online)} compare={vs(m.online, m.online_prev)} />
        <Stat label={t("posP")} value={ron(m.pos)} compare={vs(m.pos, m.pos_prev)} />
        <Stat label={t("ordersP")} value={n(c.orders)} compare={vs(c.orders, c.orders_prev)} />
        <Stat label={t("ticketsP")} value={n(c.tickets)} compare={vs(c.tickets, c.tickets_prev)} />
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

      {/* 3 · The chart answers one question in its title; the admin picks the chart type */}
      <section className="mt-6 rounded-card border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">{peak && Number(peak.total) > 0 ? t("peakTitle", { day: peakDay, amount: ron(Number(peak.total) * 100) }) : t("chart")}</h2>
        <p className="mb-3 text-sm text-muted">{t(perEvent ? "chartSubEvents" : "chartSub", { period: periodText })}</p>
        <ChartSwitch id="dashboard" data={points} series={series} total={{ key: "total", name: tc("collected") }} pie={pieSlices} unit="RON" highlightMax />
      </section>

      {/* 4 · Records: the events' performance, then the latest orders */}
      <section className="mt-6">
        <h2 className="mb-3 font-display text-lg font-bold">{perEvent ? t("perfSelected") : t("perfTop")}</h2>
        <DataTable
          rows={perf}
          rowKey={(r) => r.id}
          empty={t("perfEmpty")}
          columns={[
            { key: "event", label: t("event"), render: (r) => <TextLink href={`/e/${r.slug}`}>{r.title}</TextLink> },
            { key: "date", label: t("date"), render: (r) => new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(r.starts_at)) },
            { key: "city", label: t("city"), render: (r) => r.city },
            { key: "status", label: t("status"), render: (r) => <Pill value={r.status} /> },
            { key: "collected", label: t("collectedCol"), align: "right", render: (r) => ron(Number(r.collected)) },
            { key: "orders", label: t("ordersCol"), align: "right", render: (r) => n(r.orders) },
            { key: "tickets", label: t("ticketsCol"), align: "right", render: (r) => n(r.tickets) },
            { key: "fill", label: t("fill"), align: "right", render: (r) => (r.capacity ? `${Math.round((100 * r.tickets) / r.capacity)}%` : "—") },
          ]}
        />
      </section>

      <section className="mt-6">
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
