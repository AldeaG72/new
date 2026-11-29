import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Stat } from "@/components/admin/ui";
import { MiniBars } from "@/components/admin/mini-chart";
import { requireAdmin } from "@/lib/admin/server";
import { EUR_TO_RON, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";

type Row = { key: string; label: string; sub: string; tickets: number; revenue: number; cash: number; card: number };

/** Sales report for counter sales, grouped by cashier or by point of sale (RON, EUR converted). */
export async function PosReport({ by }: { by: "cashier" | "pos" }) {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const ron = `case when s.currency = 'EUR' then s.amount_cents * ${EUR_TO_RON} else s.amount_cents end`;
  const { rows, perDay } = await withSql(async (sql) => ({
    rows: await sql<Row[]>`
      select ${sql.unsafe(by === "cashier" ? "c.id::text" : "p.id::text")} as key,
             ${sql.unsafe(by === "cashier" ? "c.name" : "p.name")} as label,
             ${sql.unsafe(by === "cashier" ? "p.name" : "p.city")} as sub,
             sum(s.quantity)::int tickets,
             sum(${sql.unsafe(ron)})::bigint revenue,
             sum(case when s.payment = 'cash' then ${sql.unsafe(ron)} else 0 end)::bigint cash,
             sum(case when s.payment = 'card' then ${sql.unsafe(ron)} else 0 end)::bigint card
      from public.pos_sales s join public.cashiers c on c.id = s.cashier_id join public.points_of_sale p on p.id = s.pos_id
      group by 1, 2, 3 order by revenue desc`,
    perDay: await sql<{ day: string; cash: string; card: string }[]>`
      select s.sold_at::date::text as day,
             sum(case when s.payment = 'cash' then ${sql.unsafe(ron)} else 0 end)::bigint cash,
             sum(case when s.payment = 'card' then ${sql.unsafe(ron)} else 0 end)::bigint card
      from public.pos_sales s group by 1 order by 1`,
  }));
  const m = (c: number | string) => formatMoney(Number(c), "RON", locale);
  const total = rows.reduce((s, r) => s + Number(r.revenue), 0);
  const tickets = rows.reduce((s, r) => s + r.tickets, 0);
  const cash = rows.reduce((s, r) => s + Number(r.cash), 0);
  return (
    <AdminPage title={t(by === "cashier" ? "items.posByCashier" : "items.posByPos")} subtitle={tp("posReport", { rate: EUR_TO_RON })}>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={t("col.revenue")} value={m(total)} accent />
        <Stat label={t("col.tickets")} value={formatNumber(tickets, locale)} />
        <Stat label={t("col.cash")} value={m(cash)} hint={total ? `${Math.round((cash / total) * 100)}%` : undefined} />
        <Stat label={t("col.card")} value={m(total - cash)} />
      </div>
      <section className="mb-6 rounded-card border border-line bg-surface p-5">
        <MiniBars data={perDay.map((d) => ({ day: d.day, cash: Number(d.cash) / 100, card: Number(d.card) / 100 }))} series={[{ key: "cash", name: t("col.cash") }, { key: "card", name: t("col.card") }]} height={220} />
      </section>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.key}
        empty={t("common.none")}
        columns={[
          { key: "label", label: by === "cashier" ? t("col.cashier") : t("col.pos"), render: (r) => <span><span className="font-medium">{r.label}</span><span className="block text-xs text-muted">{r.sub}</span></span> },
          { key: "tickets", label: t("col.tickets"), align: "right", render: (r) => formatNumber(r.tickets, locale) },
          { key: "cash", label: t("col.cash"), align: "right", render: (r) => m(r.cash) },
          { key: "card", label: t("col.card"), align: "right", render: (r) => m(r.card) },
          { key: "revenue", label: t("col.revenue"), align: "right", render: (r) => <span className="font-semibold">{m(r.revenue)}</span> },
        ]}
      />
    </AdminPage>
  );
}
