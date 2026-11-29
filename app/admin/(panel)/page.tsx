import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill, Stat, TextLink } from "@/components/admin/ui";
import { MiniBars } from "@/components/admin/mini-chart";
import { requireAdmin, short } from "@/lib/admin/server";
import { EUR_TO_RON, toRon, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";
import { demoCycle } from "@/lib/queue/cycle";

export const dynamic = "force-dynamic";

// Admin dashboard: the whole platform at a glance.
export default async function AdminDashboard() {
  await requireAdmin();
  const [t, locale] = await Promise.all([getTranslations("adminDash"), getLocale()]);
  const n = (x: number) => formatNumber(x, locale);

  const data = await withSql(async (sql) => {
    const [online, pos, counts, perDay, recent, top] = await Promise.all([
      sql`select currency, coalesce(sum(total_cents),0)::bigint cents, count(*)::int orders from public.orders where status = 'paid' group by currency`,
      sql`select currency, coalesce(sum(amount_cents),0)::bigint cents, coalesce(sum(quantity),0)::int qty from public.pos_sales group by currency`,
      sql`select
            (select count(*)::int from public.orders where status = 'paid' and paid_at >= date_trunc('day', now())) orders_today,
            (select count(*)::int from public.tickets where status in ('valid','used')) tickets,
            (select count(*)::int from public.events where status = 'on_sale') on_sale,
            (select count(*)::int from public.organizers) organizers,
            (select count(*)::int from public.profiles where role = 'fan') fans,
            (select count(*)::int from public.orders where status = 'refunded') refunds,
            (select count(*)::int from public.waitlist_entries where status in ('waiting','offered')) waitlist`,
      sql`select d::date::text as day,
            coalesce((select sum(case when o.currency = 'EUR' then o.total_cents * ${EUR_TO_RON}::numeric else o.total_cents end) from public.orders o where o.status = 'paid' and o.paid_at::date = d::date), 0)::bigint as online,
            coalesce((select sum(case when p.currency = 'EUR' then p.amount_cents * ${EUR_TO_RON}::numeric else p.amount_cents end) from public.pos_sales p where p.sold_at::date = d::date), 0)::bigint as pos
          from generate_series(now() - interval '13 days', now(), interval '1 day') d order by 1`,
      sql`select o.id, o.paid_at, o.total_cents, o.currency, o.status, e.title, p.display_name
          from public.orders o join public.events e on e.id = o.event_id join public.profiles p on p.id = o.user_id
          where o.status in ('paid','refunded') order by o.paid_at desc nulls last limit 8`,
      sql`select e.title, e.slug, e.currency, sum(o.total_cents)::bigint cents, count(*)::int orders
          from public.orders o join public.events e on e.id = o.event_id where o.status = 'paid'
          group by e.id order by sum(o.total_cents) desc limit 5`,
    ]);
    return { online, pos, counts: counts[0], perDay, recent, top };
  });

  const ron = (rows: { currency: string; cents: string | number }[]) => rows.reduce((s, r) => s + toRon(Number(r.cents), r.currency), 0);
  const onlineRon = ron(data.online as never);
  const posRon = ron(data.pos as never);
  const c = data.counts as Record<string, number>;
  const cycle = demoCycle();

  return (
    <AdminPage title={t("title")} subtitle={t("subtitle")}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("gmv")} value={formatMoney(onlineRon + posRon, "RON", locale)} hint={t("fx", { rate: EUR_TO_RON })} accent />
        <Stat label={t("online")} value={formatMoney(onlineRon, "RON", locale)} />
        <Stat label={t("pos")} value={formatMoney(posRon, "RON", locale)} />
        <Stat label={t("ordersToday")} value={n(c.orders_today)} />
        <Stat label={t("tickets")} value={n(c.tickets)} />
        <Stat label={t("onSale")} value={n(c.on_sale)} />
        <Stat label={t("organizers")} value={n(c.organizers)} />
        <Stat label={t("fans")} value={n(c.fans)} />
        <Stat label={t("refunds")} value={n(c.refunds)} />
        <Stat label={t("waitlist")} value={n(c.waitlist)} />
        <Stat label={t("queue")} value={cycle.saleOpen ? t("queueOpen") : cycle.waitingRoomOpen ? t("queueRoom") : t("queueClosed")} hint="Midnight Bloom" />
      </div>

      <section className="mt-6 rounded-card border border-line bg-surface p-5">
        <h2 className="mb-3 font-display text-lg font-bold">{t("chart")}</h2>
        <MiniBars
          data={(data.perDay as unknown as { day: string; online: string; pos: string }[]).map((r) => ({ day: r.day, online: Number(r.online) / 100, pos: Number(r.pos) / 100 }))}
          series={[{ key: "online", name: t("online") }, { key: "pos", name: t("pos") }]}
        />
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-lg font-bold">{t("recent")}</h2>
          <DataTable
            rows={data.recent as unknown as { id: string; paid_at: string; total_cents: number; currency: string; status: string; title: string; display_name: string }[]}
            rowKey={(r) => r.id}
            empty="—"
            columns={[
              { key: "id", label: "ID", render: (r) => <TextLink href={`/admin/sales/orders?q=${r.id}`}>{short(r.id)}</TextLink> },
              { key: "event", label: t("event"), render: (r) => r.title },
              { key: "customer", label: t("customer"), render: (r) => r.display_name },
              { key: "total", label: "Total", align: "right", render: (r) => formatMoney(r.total_cents, r.currency, locale) },
              { key: "status", label: "", render: (r) => <Pill value={r.status} /> },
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
    </AdminPage>
  );
}
