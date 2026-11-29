import { getTranslations } from "next-intl/server";
import { createAccreditationGroup } from "@/lib/admin/actions";
import { AdminPage, DataTable, input } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";
type Row = { id: string; name: string; color: string; zones: string[]; quota: number; title: string; used: number };

export default async function AdminAccGroups() {
  await requireAdmin();
  const [t, tp] = await Promise.all([getTranslations("admin"), getTranslations("adminPages")]);
  const { rows, events } = await withSql(async (sql) => ({
    rows: await sql<Row[]>`
      select g.id, g.name, g.color, g.zones, g.quota, e.title,
             (select count(*)::int from public.accreditations a where a.group_id = g.id and a.status = 'active') used
      from public.accreditation_groups g join public.events e on e.id = g.event_id order by e.title, g.name`,
    events: await sql<{ id: string; title: string }[]>`select id, title from public.events where status in ('on_sale','published','sold_out') order by starts_at limit 60`,
  }));
  return (
    <AdminPage title={t("items.accGroups")} subtitle={tp("accGroups")}>
      <form action={createAccreditationGroup} className="mb-6 grid gap-2 rounded-card border border-line bg-surface p-4 md:grid-cols-[2fr_1.2fr_1.5fr_90px_70px_auto]">
        <select name="eventId" required className={input}>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</select>
        <input name="name" required placeholder={t("col.name")} className={input} />
        <input name="zones" placeholder={tp("zonesHint")} className={input} />
        <input name="quota" type="number" min={1} defaultValue={50} className={input} aria-label={t("col.quota")} />
        <input name="color" type="color" defaultValue="#a6e51f" className="min-h-11 w-full rounded-xl border border-line bg-bg" aria-label="Color" />
        <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg">{t("common.create")}</button>
      </form>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "name", label: t("col.group"), render: (r) => <span className="inline-flex items-center gap-2 font-medium"><span className="size-3 rounded-full" style={{ background: r.color }} />{r.name}</span> },
          { key: "event", label: t("col.event"), render: (r) => r.title },
          { key: "zones", label: t("col.zones"), render: (r) => r.zones.join(", ") || "—" },
          { key: "used", label: t("col.used"), align: "right", render: (r) => `${r.used} / ${r.quota}` },
          { key: "bar", label: "", render: (r) => <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (r.used / r.quota) * 100)}%` }} /></div> },
        ]}
      />
    </AdminPage>
  );
}
