import { getTranslations } from "next-intl/server";
import { createPos } from "@/lib/admin/actions";
import { AdminPage, DataTable, input, Pill, Tag } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";
type Row = { id: string; name: string; kind: string; city: string; address: string | null; active: boolean; cashiers: string[] };

export default async function AdminPos() {
  await requireAdmin();
  const [t, tp] = await Promise.all([getTranslations("admin"), getTranslations("adminPages")]);
  const rows = await withSql((sql) => sql<Row[]>`
    select p.id, p.name, p.kind, p.city, p.address, p.active,
           coalesce((select array_agg(c.name order by c.name) from public.cashiers c where c.pos_id = p.id), '{}') cashiers
    from public.points_of_sale p order by p.city, p.name`);
  return (
    <AdminPage title={t("items.posManage")} subtitle={tp("pos")}>
      <form action={createPos} className="mb-6 grid gap-2 rounded-card border border-line bg-surface p-4 md:grid-cols-[2fr_1fr_1.3fr_1.5fr_1.3fr_auto]">
        <input name="name" required placeholder={t("col.name")} className={input} />
        <select name="kind" className={input}>
          {["box_office", "partner", "gate"].map((k) => <option key={k} value={k}>{tp(`kind.${k}`)}</option>)}
        </select>
        <input name="city" required placeholder={t("col.city")} className={input} />
        <input name="address" placeholder={tp("address")} className={input} />
        <input name="cashier" placeholder={tp("firstCashier")} className={input} />
        <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg">{t("common.create")}</button>
      </form>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "name", label: t("col.name"), render: (r) => <span className="font-medium">{r.name}</span> },
          { key: "kind", label: t("col.kind"), render: (r) => <Tag>{tp(`kind.${r.kind}`)}</Tag> },
          { key: "city", label: t("col.city"), render: (r) => `${r.city}${r.address ? ` · ${r.address}` : ""}` },
          { key: "cashiers", label: t("col.cashiers"), render: (r) => r.cashiers.join(", ") || "—" },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.active ? "active" : "suspended"} /> },
        ]}
      />
    </AdminPage>
  );
}
