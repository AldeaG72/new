import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, SearchBar, Tag, btn } from "@/components/admin/ui";
import { makeOrganizer } from "@/lib/admin/actions";
import { requireAdmin } from "@/lib/admin/server";
import { toRon, withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = { id: string; display_name: string; role: string; city: string | null; created_at: string; is_demo: boolean; orders: number; tickets: number; spend: { currency: string; cents: number }[] | null; email: string | null };

export default async function AdminCustomers({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  await requireAdmin();
  const [{ q = "", role = "" }, t, tp, locale] = await Promise.all([searchParams, getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const like = `%${q.trim()}%`;
  const { rows, total } = await withSql(async (sql) => {
    const rows = await sql<Row[]>`
      select p.id, p.display_name, p.role, p.city, p.created_at, p.is_demo, u.email,
        (select count(*)::int from public.orders o where o.user_id = p.id and o.status = 'paid') orders,
        (select count(*)::int from public.tickets k where k.owner_id = p.id and k.status in ('valid','used')) tickets,
        (select json_agg(json_build_object('currency', x.currency, 'cents', x.cents)) from
           (select currency, sum(total_cents)::bigint cents from public.orders o where o.user_id = p.id and o.status = 'paid' group by currency) x) spend
      from public.profiles p join auth.users u on u.id = p.id
      where (${q} = '' or p.display_name ilike ${like} or u.email ilike ${like} or p.city ilike ${like})
        and (${role} = '' or p.role::text = ${role})
      order by p.created_at desc limit 150`;
    const [{ count }] = await sql`select count(*)::int from public.profiles`;
    return { rows, total: count as number };
  });
  return (
    <AdminPage title={t("items.allCustomers")} subtitle={tp("customers")}>
      <SearchBar
        placeholder={t("common.search")}
        q={q}
        extra={
          <select name="role" defaultValue={role} className="min-h-11 rounded-xl border border-line bg-bg px-3">
            <option value="">{t("common.all")}</option>
            {["fan", "organizer", "admin"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        }
      />
      <p className="mb-2 text-xs text-muted">{t("common.showing", { shown: rows.length, total })}</p>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "name", label: t("col.name"), render: (r) => <span><span className="font-medium">{r.display_name}</span><span className="block text-xs text-muted">{r.email}</span></span> },
          { key: "role", label: t("col.role"), render: (r) => <span className="flex gap-1"><Tag>{r.role}</Tag>{r.is_demo && <Tag>demo</Tag>}</span> },
          { key: "city", label: t("col.city"), render: (r) => r.city ?? "—" },
          { key: "orders", label: t("col.orders"), align: "right", render: (r) => formatNumber(r.orders, locale) },
          { key: "tickets", label: t("col.tickets"), align: "right", render: (r) => formatNumber(r.tickets, locale) },
          { key: "spend", label: t("col.spend"), align: "right", render: (r) => formatMoney((r.spend ?? []).reduce((s, x) => s + toRon(Number(x.cents), x.currency), 0), "RON", locale) },
          { key: "created", label: t("col.created"), render: (r) => new Date(r.created_at).toLocaleDateString(locale === "ro" ? "ro-RO" : "en-GB") },
          {
            key: "act",
            label: "",
            render: (r) =>
              r.role === "fan" && !r.is_demo ? (
                <form action={makeOrganizer}>
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className={btn}>{tp("makeOrganizer")}</button>
                </form>
              ) : null,
          },
        ]}
      />
    </AdminPage>
  );
}
