import { getLocale, getTranslations } from "next-intl/server";
import { setEventStatus } from "@/lib/admin/actions";
import { AdminPage, btn, DataTable, Pill, SearchBar, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatEventDate, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = { id: string; title: string; slug: string; status: string; starts_at: string; city: string | null; organizer: string; sold: number; total: number; types: string; created_by_ai: boolean };

// Catalog: every event and its ticket types (the platform's "products"), all organizers, all statuses.
export default async function AdminCatalog({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await requireAdmin();
  const [{ q = "", status = "" }, t, tp, locale] = await Promise.all([searchParams, getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const like = `%${q.trim()}%`;
  const rows = await withSql((sql) => sql<Row[]>`
    select e.id, e.title, e.slug, e.status, e.starts_at, v.city, g.name organizer, e.created_by_ai,
           coalesce(sum(tt.quantity_sold),0)::int sold, coalesce(sum(tt.quantity_total),0)::int total,
           coalesce(string_agg(tt.name, ', ' order by tt.sort_order), '') types
    from public.events e join public.organizers g on g.id = e.organizer_id left join public.venues v on v.id = e.venue_id
    left join public.ticket_types tt on tt.event_id = e.id
    where (${q} = '' or e.title ilike ${like} or g.name ilike ${like} or v.city ilike ${like})
      and (${status} = '' or e.status::text = ${status}) and not e.is_sandbox
    group by e.id, v.city, g.name order by e.starts_at desc limit 200`);
  return (
    <AdminPage title={t("items.events")} subtitle={tp("catalog")}>
      <SearchBar
        placeholder={t("common.search")}
        q={q}
        extra={
          <select name="status" defaultValue={status} className="min-h-11 rounded-xl border border-line bg-bg px-3">
            <option value="">{t("common.all")}</option>
            {["draft", "published", "on_sale", "sold_out", "ended"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        }
      />
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "event", label: t("col.event"), render: (r) => <span><TextLink href={`/e/${r.slug}`}>{r.title}</TextLink>{r.created_by_ai && <span className="ml-2 rounded-full bg-accent/15 px-1.5 text-[10px] font-bold text-accent">AI</span>}<span className="block text-xs text-muted">{r.types}</span></span> },
          { key: "organizer", label: t("col.organizer"), render: (r) => r.organizer },
          { key: "date", label: t("col.date"), render: (r) => <span className="whitespace-nowrap">{formatEventDate(r.starts_at, locale, r.city)}</span> },
          { key: "city", label: t("col.city"), render: (r) => r.city ?? "—" },
          { key: "sold", label: t("col.sold"), align: "right", render: (r) => `${formatNumber(r.sold, locale)} / ${formatNumber(r.total, locale)}` },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status} /> },
          {
            key: "actions",
            label: t("col.actions"),
            render: (r) => (
              <form action={setEventStatus} className="flex gap-1">
                <input type="hidden" name="eventId" value={r.id} />
                <select name="status" defaultValue={r.status} className="min-h-9 rounded-lg border border-line bg-bg px-2 text-xs">
                  {["draft", "published", "on_sale", "sold_out", "ended"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button type="submit" className={btn}>{t("common.save")}</button>
              </form>
            ),
          },
        ]}
      />
    </AdminPage>
  );
}
