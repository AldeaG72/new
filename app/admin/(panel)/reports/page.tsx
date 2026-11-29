import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { AdminPage, DataTable, Stat } from "@/components/admin/ui";
import { MiniBars } from "@/components/admin/mini-chart";
import { requireAdmin } from "@/lib/admin/server";
import { EUR_TO_RON, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";
import { REPORT_IDS } from "@/lib/reports/shared";

export const dynamic = "force-dynamic";
type Agg = { label: string; orders: number; tickets: number; revenue: string };

// Sales reports: platform-wide, by day, organizer, city and event (RON, EUR converted).
export default async function AdminReports() {
  await requireAdmin();
  const [t, tp, tr, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getTranslations("reports"), getLocale()]);
  const ron = `case when o.currency = 'EUR' then o.total_cents * ${EUR_TO_RON} else o.total_cents end`;
  const qty = `(select coalesce(sum(i.quantity),0) from public.order_items i where i.order_id = o.id and i.ticket_type_id is not null)`;
  const r = await withSql(async (sql) => {
    const by = (expr: string) => sql<Agg[]>`
      select ${sql.unsafe(expr)} as label, count(*)::int orders, sum(${sql.unsafe(qty)})::int tickets, sum(${sql.unsafe(ron)})::bigint revenue
      from public.orders o join public.events e on e.id = o.event_id join public.organizers g on g.id = e.organizer_id
      left join public.venues v on v.id = e.venue_id
      where o.status = 'paid' group by 1 order by revenue desc limit 12`;
    const [summary] = await sql`
      select count(*)::int orders, coalesce(sum(${sql.unsafe(ron)}),0)::bigint revenue, coalesce(avg(${sql.unsafe(ron)}),0)::bigint aov,
             coalesce(sum(o.discount_cents),0)::bigint discounts,
             (select count(*)::int from public.orders where status = 'refunded') refunds
      from public.orders o where o.status = 'paid'`;
    const perDay = await sql<{ day: string; revenue: string; orders: number }[]>`
      select o.paid_at::date::text as day, sum(${sql.unsafe(ron)})::bigint revenue, count(*)::int orders
      from public.orders o where o.status = 'paid' and o.paid_at > now() - interval '30 days' group by 1 order by 1`;
    return { summary, perDay, organizers: await by("g.name"), cities: await by("coalesce(v.city, '—')"), events: await by("e.title") };
  });
  const m = (c: number | string) => formatMoney(Number(c), "RON", locale);
  const s = r.summary as Record<string, number>;
  const table = (title: string, rows: Agg[], label: string) => (
    <section>
      <h2 className="mb-3 font-display text-lg font-bold">{title}</h2>
      <DataTable<Agg>
        rows={rows}
        rowKey={(x) => x.label}
        empty={t("common.none")}
        columns={[
          { key: "label", label, render: (x) => x.label },
          { key: "orders", label: t("col.orders"), align: "right", render: (x) => formatNumber(x.orders, locale) },
          { key: "tickets", label: t("col.tickets"), align: "right", render: (x) => formatNumber(x.tickets, locale) },
          { key: "revenue", label: t("col.revenue"), align: "right", render: (x) => m(x.revenue) },
        ]}
      />
    </section>
  );
  return (
    <AdminPage title={t("items.reportsOverview")} subtitle={tp("reports", { rate: EUR_TO_RON })}>
      {/* The detailed reports: live, filterable per column, exportable to XLSX / CSV */}
      <p className="mb-3 text-sm text-muted">{tr("ui.reportsIntro")}</p>
      <ul className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {REPORT_IDS.map((id) => (
          <li key={id}>
            <Link href={`/admin/reports/${id}`} className="group flex h-full flex-col justify-between gap-3 rounded-card border border-line bg-surface p-4 hover:border-accent">
              <span>
                <span className="block font-display text-base font-bold">{tr(`${id}.title`)}</span>
                <span className="mt-1 line-clamp-3 block text-xs text-muted">{tr(`${id}.description`)}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
                {tr("ui.open")} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={t("col.revenue")} value={m(s.revenue)} accent />
        <Stat label={t("col.orders")} value={formatNumber(s.orders, locale)} />
        <Stat label={tp("aov")} value={m(s.aov)} />
        <Stat label={tp("discounts")} value={m(s.discounts)} />
        <Stat label={t("items.refunds")} value={formatNumber(s.refunds, locale)} />
      </div>
      <section className="mb-6 rounded-card border border-line bg-surface p-5">
        <h2 className="mb-3 font-display text-lg font-bold">{tp("perDay")}</h2>
        <MiniBars data={r.perDay.map((d) => ({ day: d.day, revenue: Number(d.revenue) / 100 }))} series={[{ key: "revenue", name: t("col.revenue") }]} />
      </section>
      <div className="grid gap-6 xl:grid-cols-2">
        {table(tp("byOrganizer"), r.organizers, t("col.organizer"))}
        {table(tp("byCity"), r.cities, t("col.city"))}
      </div>
      <div className="mt-6">{table(tp("byEvent"), r.events, t("col.event"))}</div>
    </AdminPage>
  );
}
