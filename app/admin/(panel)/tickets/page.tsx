import { getLocale, getTranslations } from "next-intl/server";
import { voidTicket } from "@/lib/admin/actions";
import { AdminPage, btn, DataTable, Pill, SearchBar } from "@/components/admin/ui";
import { requireAdmin, short } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";
type Row = { id: string; seq: number; status: string; issued_at: string; used_at: string | null; holder: string; title: string; type: string; order_id: string };

// Manage tickets: find any ticket on the platform by id, holder or event; void it if needed.
export default async function AdminTickets({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireAdmin();
  const [{ q = "", status = "" }, t, tp, locale] = await Promise.all([searchParams, getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const like = `%${q.trim()}%`;
  const { rows, total } = await withSql(async (sql) => {
    const rows = await sql<Row[]>`
      select t.id, t.seq, t.status, t.issued_at, t.used_at, p.display_name holder, e.title, tt.name type, t.order_id
      from public.tickets t join public.profiles p on p.id = t.owner_id join public.ticket_types tt on tt.id = t.ticket_type_id
      join public.events e on e.id = tt.event_id
      where (${q} = '' or t.id::text like ${q.trim() + "%"} or p.display_name ilike ${like} or e.title ilike ${like})
        and (${status} = '' or t.status::text = ${status})
      order by t.issued_at desc limit 100`;
    const [{ count }] = await sql`select count(*)::int from public.tickets`;
    return { rows, total: count as number };
  });
  const fmt = (d: string) => new Date(d).toLocaleString(locale === "ro" ? "ro-RO" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  return (
    <AdminPage title={t("items.manageTickets")} subtitle={tp("tickets")}>
      <SearchBar
        placeholder={t("common.search")}
        q={q}
        extra={
          <select name="status" defaultValue={status} className="min-h-11 rounded-xl border border-line bg-bg px-3">
            <option value="">{t("common.all")}</option>
            {["valid", "used", "void", "transferred", "resold"].map((s) => <option key={s} value={s}>{s}</option>)}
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
          { key: "event", label: t("col.event"), render: (r) => r.title },
          { key: "type", label: t("col.type"), render: (r) => `${r.type} #${r.seq}` },
          { key: "holder", label: t("col.holder"), render: (r) => r.holder },
          { key: "date", label: t("col.date"), render: (r) => fmt(r.issued_at) },
          { key: "used", label: t("col.used"), render: (r) => (r.used_at ? fmt(r.used_at) : "—") },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status} /> },
          {
            key: "actions",
            label: t("col.actions"),
            render: (r) =>
              r.status === "valid" ? (
                <form action={voidTicket}>
                  <input type="hidden" name="ticketId" value={r.id} />
                  <button type="submit" className={btn}>{tp("void")}</button>
                </form>
              ) : null,
          },
        ]}
      />
    </AdminPage>
  );
}
