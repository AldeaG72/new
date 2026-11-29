import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill } from "@/components/admin/ui";
import { requireAdmin, short } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";
type Row = { id: string; issued_at: string; status: string; seq: number; holder: string; title: string; type: string };

// Digital tickets are "shipped" to the fan's wallet in the app (with a rotating QR) on issue.
export default async function AdminDeliveries() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const rows = await withSql((sql) => sql<Row[]>`
    select t.id, t.issued_at, t.status, t.seq, p.display_name holder, e.title, tt.name type
    from public.tickets t join public.profiles p on p.id = t.owner_id join public.ticket_types tt on tt.id = t.ticket_type_id
    join public.events e on e.id = tt.event_id order by t.issued_at desc limit 100`);
  return (
    <AdminPage title={t("items.deliveries")} subtitle={tp("deliveries")}>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "id", label: t("col.id"), render: (r) => <span className="font-mono text-xs">{short(r.id)}</span> },
          { key: "date", label: t("col.date"), render: (r) => new Date(r.issued_at).toLocaleString(locale === "ro" ? "ro-RO" : "en-GB", { dateStyle: "short", timeStyle: "short" }) },
          { key: "holder", label: t("col.holder"), render: (r) => r.holder },
          { key: "event", label: t("col.event"), render: (r) => `${r.title} · ${r.type} #${r.seq}` },
          { key: "channel", label: t("col.channel"), render: () => tp("channelApp") },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status === "void" ? "void" : "delivered"} /> },
        ]}
      />
    </AdminPage>
  );
}
