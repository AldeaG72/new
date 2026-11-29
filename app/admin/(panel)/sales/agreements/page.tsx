import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { toRon, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = { id: string; name: string; commission_pct: string; fee_per_ticket_cents: number; payout_schedule: string; status: string; gross_ron: number; tickets: number };

// Settlement agreements: what each organizer pays the platform, and what the platform owes them.
export default async function AdminAgreements() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const rows = await withSql(async (sql) => {
    const r = await sql<(Omit<Row, "gross_ron"> & { gross: { currency: string; cents: number }[] | null })[]>`
      select a.id, g.name, a.commission_pct, a.fee_per_ticket_cents, a.payout_schedule, a.status,
        (select coalesce(sum(i.quantity),0)::int from public.orders o join public.events e on e.id = o.event_id
           join public.order_items i on i.order_id = o.id and i.ticket_type_id is not null
           where e.organizer_id = g.id and o.status = 'paid') tickets,
        (select json_agg(json_build_object('currency', x.currency, 'cents', x.cents)) from
           (select o.currency, sum(o.total_cents)::bigint cents from public.orders o join public.events e on e.id = o.event_id
            where e.organizer_id = g.id and o.status = 'paid' group by o.currency) x) gross
      from public.organizer_agreements a join public.organizers g on g.id = a.organizer_id order by g.name`;
    return r.map((x) => ({ ...x, gross_ron: (x.gross ?? []).reduce((s, g) => s + toRon(Number(g.cents), g.currency), 0) }));
  });
  return (
    <AdminPage title={t("items.agreements")} subtitle={tp("agreements")}>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "organizer", label: t("col.organizer"), render: (r) => r.name },
          { key: "commission", label: t("col.commission"), align: "right", render: (r) => `${Number(r.commission_pct)}%` },
          { key: "fee", label: t("col.fee"), align: "right", render: (r) => formatMoney(r.fee_per_ticket_cents, "RON", locale) },
          { key: "schedule", label: t("col.schedule"), render: (r) => tp(`schedule.${r.payout_schedule}`) },
          { key: "tickets", label: t("col.tickets"), align: "right", render: (r) => formatNumber(r.tickets, locale) },
          { key: "gross", label: t("col.gross"), align: "right", render: (r) => formatMoney(r.gross_ron, "RON", locale) },
          { key: "fee2", label: t("col.platformFee"), align: "right", render: (r) => formatMoney(Math.round((r.gross_ron * Number(r.commission_pct)) / 100 + r.tickets * r.fee_per_ticket_cents), "RON", locale) },
          { key: "payout", label: t("col.payout"), align: "right", render: (r) => formatMoney(Math.max(0, r.gross_ron - Math.round((r.gross_ron * Number(r.commission_pct)) / 100 + r.tickets * r.fee_per_ticket_cents)), "RON", locale) },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status} /> },
        ]}
      />
    </AdminPage>
  );
}
