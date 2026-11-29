import { getTranslations } from "next-intl/server";
import { setAccreditationStatus } from "@/lib/admin/actions";
import { AdminPage, btn, DataTable, Pill, SearchBar } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";
type Row = { id: string; full_name: string; company: string | null; email: string | null; code: string; status: string; group_name: string; color: string; zones: string[]; title: string };

export default async function AdminAccreditations({ searchParams }: { searchParams: Promise<{ q?: string; group?: string }> }) {
  await requireAdmin();
  const [{ q = "", group = "" }, t, tp] = await Promise.all([searchParams, getTranslations("admin"), getTranslations("adminPages")]);
  const like = `%${q.trim()}%`;
  const { rows, groups } = await withSql(async (sql) => ({
    rows: await sql<Row[]>`
      select a.id, a.full_name, a.company, a.email, a.code, a.status, g.name group_name, g.color, g.zones, e.title
      from public.accreditations a join public.accreditation_groups g on g.id = a.group_id join public.events e on e.id = a.event_id
      where (${q} = '' or a.full_name ilike ${like} or a.company ilike ${like} or a.code ilike ${like})
        and (${group} = '' or g.id::text = ${group})
      order by a.created_at desc, a.full_name limit 200`,
    groups: await sql<{ id: string; name: string; title: string }[]>`select g.id, g.name, e.title from public.accreditation_groups g join public.events e on e.id = g.event_id order by e.title, g.name`,
  }));
  return (
    <AdminPage title={t("items.accList")} subtitle={tp("accList")}>
      <SearchBar
        placeholder={t("common.search")}
        q={q}
        extra={
          <select name="group" defaultValue={group} className="min-h-11 rounded-xl border border-line bg-bg px-3">
            <option value="">{t("common.all")}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.title} · {g.name}</option>)}
          </select>
        }
      />
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "name", label: t("col.name"), render: (r) => <span className="font-medium">{r.full_name}</span> },
          { key: "company", label: t("col.company"), render: (r) => r.company ?? "—" },
          { key: "group", label: t("col.group"), render: (r) => <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: r.color }} />{r.group_name}</span> },
          { key: "zones", label: t("col.zones"), render: (r) => r.zones.join(", ") },
          { key: "event", label: t("col.event"), render: (r) => r.title },
          { key: "code", label: t("col.code"), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status} /> },
          {
            key: "actions",
            label: t("col.actions"),
            render: (r) => (
              <form action={setAccreditationStatus}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="status" value={r.status === "active" ? "revoked" : "active"} />
                <button type="submit" className={btn}>{r.status === "active" ? tp("revoke") : tp("restore")}</button>
              </form>
            ),
          },
        ]}
      />
    </AdminPage>
  );
}
