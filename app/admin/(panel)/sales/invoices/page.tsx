import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatMoney } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = { id: string; number: number; paid_at: string; total_cents: number; currency: string; display_name: string; title: string; organizer: string };

// Invoices are issued for every paid order (numbered by payment time). VAT 19% included for RON.
export default async function AdminInvoices() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const rows = await withSql((sql) => sql<Row[]>`
    select * from (
      select o.id, row_number() over (order by o.paid_at)::int as number, o.paid_at, o.total_cents, o.currency,
             p.display_name, e.title, g.name organizer
      from public.orders o join public.profiles p on p.id = o.user_id join public.events e on e.id = o.event_id
      join public.organizers g on g.id = e.organizer_id where o.status = 'paid') x
    order by number desc limit 100`);
  const year = new Date().getFullYear();
  return (
    <AdminPage title={t("items.invoices")} subtitle={tp("invoices")}>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "number", label: t("col.number"), render: (r) => <span className="font-mono text-xs">BZ-{year}-{String(r.number).padStart(6, "0")}</span> },
          { key: "date", label: t("col.date"), render: (r) => new Date(r.paid_at).toLocaleDateString(locale === "ro" ? "ro-RO" : "en-GB") },
          { key: "customer", label: t("col.customer"), render: (r) => r.display_name },
          { key: "event", label: t("col.event"), render: (r) => r.title },
          { key: "organizer", label: t("col.organizer"), render: (r) => r.organizer },
          { key: "net", label: t("col.net"), align: "right", render: (r) => formatMoney(r.currency === "RON" ? Math.round(r.total_cents / 1.19) : r.total_cents, r.currency, locale) },
          { key: "vat", label: t("col.vat"), align: "right", render: (r) => (r.currency === "RON" ? formatMoney(r.total_cents - Math.round(r.total_cents / 1.19), r.currency, locale) : "—") },
          { key: "total", label: t("col.total"), align: "right", render: (r) => formatMoney(r.total_cents, r.currency, locale) },
        ]}
      />
    </AdminPage>
  );
}
