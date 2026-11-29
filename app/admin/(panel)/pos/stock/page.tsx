import { getLocale, getTranslations } from "next-intl/server";
import { allocateStock } from "@/lib/admin/actions";
import { AdminPage, DataTable, input } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = { id: string; pos: string; cashier: string; title: string; type: string; allocated: number; sold: number };

// Cashier stock: tickets allocated from inventory to each cashier for counter sales.
export default async function AdminCashierStock() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const { rows, cashiers, types } = await withSql(async (sql) => ({
    rows: await sql<Row[]>`
      select cs.id, p.name pos, c.name cashier, e.title, tt.name type, cs.allocated, cs.sold
      from public.cashier_stock cs join public.cashiers c on c.id = cs.cashier_id join public.points_of_sale p on p.id = c.pos_id
      join public.ticket_types tt on tt.id = cs.ticket_type_id join public.events e on e.id = tt.event_id
      order by p.name, c.name, e.title`,
    cashiers: await sql<{ id: string; name: string; pos: string }[]>`select c.id, c.name, p.name pos from public.cashiers c join public.points_of_sale p on p.id = c.pos_id order by p.name, c.name`,
    types: await sql<{ id: string; label: string }[]>`
      select tt.id, e.title || ' · ' || tt.name as label from public.ticket_types tt join public.events e on e.id = tt.event_id
      where e.status = 'on_sale' order by e.starts_at, tt.sort_order limit 120`,
  }));
  const n = (x: number) => formatNumber(x, locale);
  return (
    <AdminPage title={t("items.posStock")} subtitle={tp("posStock")}>
      <form action={allocateStock} className="mb-6 grid gap-2 rounded-card border border-line bg-surface p-4 md:grid-cols-[1.5fr_2fr_100px_auto]">
        <select name="cashierId" className={input}>{cashiers.map((c) => <option key={c.id} value={c.id}>{c.pos} · {c.name}</option>)}</select>
        <select name="ticketTypeId" className={input}>{types.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        <input name="qty" type="number" min={1} max={1000} defaultValue={50} className={input} aria-label={t("col.allocated")} />
        <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg">{tp("allocate")}</button>
      </form>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "pos", label: t("col.pos"), render: (r) => r.pos },
          { key: "cashier", label: t("col.cashier"), render: (r) => r.cashier },
          { key: "event", label: t("col.event"), render: (r) => `${r.title} · ${r.type}` },
          { key: "allocated", label: t("col.allocated"), align: "right", render: (r) => n(r.allocated) },
          { key: "sold", label: t("col.sold"), align: "right", render: (r) => n(r.sold) },
          { key: "left", label: t("col.left"), align: "right", render: (r) => <span className={r.allocated - r.sold < 10 ? "text-warning" : ""}>{n(r.allocated - r.sold)}</span> },
        ]}
      />
    </AdminPage>
  );
}
