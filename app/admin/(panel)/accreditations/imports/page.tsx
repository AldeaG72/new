import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";
type Row = { id: string; file_name: string; rows_total: number; rows_ok: number; rows_failed: number; errors: { row: number; error: string }[]; created_at: string; group_name: string | null; title: string };

export default async function AdminAccImports() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const rows = await withSql((sql) => sql<Row[]>`
    select i.id, i.file_name, i.rows_total, i.rows_ok, i.rows_failed, i.errors, i.created_at, g.name group_name, e.title
    from public.accreditation_imports i left join public.accreditation_groups g on g.id = i.group_id join public.events e on e.id = i.event_id
    order by i.created_at desc limit 100`);
  return (
    <AdminPage title={t("items.accImports")} subtitle={tp("accImports")}>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "date", label: t("col.date"), render: (r) => new Date(r.created_at).toLocaleString(locale === "ro" ? "ro-RO" : "en-GB", { dateStyle: "short", timeStyle: "short" }) },
          { key: "file", label: t("col.file"), render: (r) => <span className="font-mono text-xs">{r.file_name}</span> },
          { key: "event", label: t("col.event"), render: (r) => `${r.title} · ${r.group_name ?? "—"}` },
          { key: "rows", label: t("col.rows"), align: "right", render: (r) => r.rows_total },
          { key: "ok", label: t("col.ok"), align: "right", render: (r) => <span className="text-accent">{r.rows_ok}</span> },
          { key: "failed", label: t("col.failed"), align: "right", render: (r) => <span className={r.rows_failed ? "text-danger" : ""}>{r.rows_failed}</span> },
          { key: "errors", label: t("col.errors"), render: (r) => <span className="text-xs text-muted">{(r.errors ?? []).slice(0, 3).map((e) => `#${e.row}: ${e.error}`).join(" · ") || "—"}</span> },
        ]}
      />
    </AdminPage>
  );
}
