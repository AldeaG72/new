import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill, Stat, btn, input } from "@/components/admin/ui";
import { createPromo, togglePromo } from "@/lib/admin/actions";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatMoney, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = {
  id: string; code: string; kind: "percent" | "fixed"; value: number; event_title: string | null; max_uses: number | null; uses: number;
  ends_at: string | null; active: boolean; discount_cents: number; currency: string | null;
};

// Cart price rules → promo codes: a percent or fixed discount, optionally limited to one event, a use cap and an end date.
export default async function AdminMarketing() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const { rows, events } = await withSql(async (sql) => {
    const rows = await sql<Row[]>`
      select p.id, p.code, p.kind, p.value, e.title event_title, p.max_uses, p.uses, p.ends_at, p.active,
        coalesce((select sum(o.discount_cents)::int from public.orders o where o.promo_code_id = p.id and o.status = 'paid'), 0) discount_cents,
        (select o.currency from public.orders o where o.promo_code_id = p.id limit 1) currency
      from public.promo_codes p left join public.events e on e.id = p.event_id
      order by p.created_at desc`;
    const events = await sql<{ id: string; title: string }[]>`select id, title from public.events where status in ('published','on_sale') order by starts_at`;
    return { rows, events };
  });
  const active = rows.filter((r) => r.active).length;
  const uses = rows.reduce((s, r) => s + r.uses, 0);
  const date = (d: string) => new Date(d).toLocaleDateString(locale === "ro" ? "ro-RO" : "en-GB");

  return (
    <AdminPage title={t("items.promoCodes")} subtitle={tp("promoIntro")}>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label={tp("promoActive")} value={formatNumber(active, locale)} accent />
        <Stat label={tp("promoUses")} value={formatNumber(uses, locale)} />
        <Stat label={tp("promoTotal")} value={formatNumber(rows.length, locale)} />
      </div>

      <form action={createPromo} className="mb-6 grid gap-3 rounded-card border border-line bg-surface p-4 md:grid-cols-6">
        <label className="grid gap-1 text-xs text-muted md:col-span-1">
          {tp("code")}
          <input name="code" required minLength={3} maxLength={20} placeholder="VARA25" className={`${input} uppercase text-fg`} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          {tp("discountKind")}
          <select name="kind" className={`${input} text-fg`}>
            <option value="percent">%</option>
            <option value="fixed">{tp("fixedAmount")}</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          {tp("value")}
          <input name="value" type="number" min={1} step="0.01" required className={`${input} text-fg`} />
        </label>
        <label className="grid gap-1 text-xs text-muted md:col-span-1">
          {t("col.event")}
          <select name="eventId" className={`${input} text-fg`}>
            <option value="">{tp("allEvents")}</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          {tp("maxUses")}
          <input name="maxUses" type="number" min={1} className={`${input} text-fg`} />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          {tp("endsAt")}
          <input name="endsAt" type="date" className={`${input} text-fg`} />
        </label>
        <div className="md:col-span-6">
          <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg">{tp("createPromo")}</button>
        </div>
      </form>

      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "code", label: tp("code"), render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
          { key: "value", label: tp("value"), render: (r) => (r.kind === "percent" ? `−${r.value}%` : `−${formatMoney(r.value, "RON", locale)}`) },
          { key: "event", label: t("col.event"), render: (r) => r.event_title ?? tp("allEvents") },
          { key: "uses", label: tp("usesCol"), align: "right", render: (r) => `${formatNumber(r.uses, locale)}${r.max_uses ? ` / ${formatNumber(r.max_uses, locale)}` : ""}` },
          { key: "discount", label: tp("discounts"), align: "right", render: (r) => formatMoney(r.discount_cents, r.currency ?? "RON", locale) },
          { key: "ends", label: tp("endsAt"), render: (r) => (r.ends_at ? date(r.ends_at) : "—") },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.active ? "active" : "suspended"} /> },
          {
            key: "act",
            label: "",
            render: (r) => (
              <form action={togglePromo}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="active" value={String(!r.active)} />
                <button type="submit" className={btn}>{r.active ? tp("disable") : tp("enable")}</button>
              </form>
            ),
          },
        ]}
      />
    </AdminPage>
  );
}
