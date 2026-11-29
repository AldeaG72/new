import { getLocale, getTranslations } from "next-intl/server";
import { refundOrder } from "@/lib/admin/actions";
import { AdminPage, btn, DataTable, Pill, SearchBar } from "@/components/admin/ui";
import { requireAdmin, short } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatMoney } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = { id: string; created_at: string; status: string; total_cents: number; discount_cents: number; currency: string; title: string; display_name: string; items: number };

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireAdmin();
  const [{ q = "", status = "" }, t, tp, locale] = await Promise.all([searchParams, getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const like = `%${q.trim()}%`;
  const { rows, total } = await withSql(async (sql) => {
    const rows = await sql<Row[]>`
      select o.id, o.created_at, o.status, o.total_cents, o.discount_cents, o.currency, e.title, p.display_name,
             (select coalesce(sum(quantity),0)::int from public.order_items i where i.order_id = o.id) items
      from public.orders o join public.events e on e.id = o.event_id join public.profiles p on p.id = o.user_id
      where (${q} = '' or o.id::text like ${q.trim() + "%"} or e.title ilike ${like} or p.display_name ilike ${like})
        and (${status} = '' or o.status::text = ${status})
      order by o.created_at desc limit 100`;
    const [{ count }] = await sql`select count(*)::int from public.orders`;
    return { rows, total: count as number };
  });

  return (
    <AdminPage title={t("items.orders")} subtitle={tp("orders")}>
      <SearchBar
        placeholder={t("common.search")}
        q={q}
        extra={
          <select name="status" defaultValue={status} className="min-h-11 rounded-xl border border-line bg-bg px-3">
            <option value="">{t("common.all")}</option>
            {["paid", "pending", "refunded", "expired", "failed"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        }
      />
      <p className="mb-2 text-xs text-muted">{t("common.showing", { shown: rows.length, total })}</p>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "id", label: t("col.id"), render: (r) => <span className="font-mono text-xs">{short(r.id)}</span> },
          { key: "date", label: t("col.date"), render: (r) => new Date(r.created_at).toLocaleString(locale === "ro" ? "ro-RO" : "en-GB", { dateStyle: "short", timeStyle: "short" }) },
          { key: "customer", label: t("col.customer"), render: (r) => r.display_name },
          { key: "event", label: t("col.event"), render: (r) => r.title },
          { key: "items", label: t("col.items"), align: "right", render: (r) => r.items },
          { key: "discount", label: t("col.discount"), align: "right", render: (r) => (r.discount_cents ? `−${formatMoney(r.discount_cents, r.currency, locale)}` : "—") },
          { key: "total", label: t("col.total"), align: "right", render: (r) => formatMoney(r.total_cents, r.currency, locale) },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status} /> },
          {
            key: "actions",
            label: t("col.actions"),
            render: (r) =>
              r.status === "paid" ? (
                <form action={refundOrder}>
                  <input type="hidden" name="orderId" value={r.id} />
                  <button type="submit" className={btn}>{tp("refund")}</button>
                </form>
              ) : null,
          },
        ]}
      />
    </AdminPage>
  );
}
