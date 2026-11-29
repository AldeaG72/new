import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill } from "@/components/admin/ui";
import { requireAdmin, short } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatMoney } from "@/lib/format";
import { stripe, stripeConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";
type Row = { id: string; created_at: string; total_cents: number; currency: string; display_name: string; title: string; last_error: string | null; stripe_payment_intent_id: string | null };

// Credit notes: refunded orders (admin refunds, late payments after sold out) + Stripe's own record.
export default async function AdminRefunds() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const rows = await withSql((sql) => sql<Row[]>`
    select o.id, o.created_at, o.total_cents, o.currency, p.display_name, e.title, o.last_error, o.stripe_payment_intent_id
    from public.orders o join public.profiles p on p.id = o.user_id join public.events e on e.id = o.event_id
    where o.status = 'refunded' order by o.created_at desc limit 100`);
  const stripeRefunds = stripeConfigured() ? await stripe().refunds.list({ limit: 100 }).then((r) => r.data).catch(() => []) : [];
  const byPi = new Map(stripeRefunds.map((r) => [String(r.payment_intent), r]));
  return (
    <AdminPage title={t("items.refunds")} subtitle={tp("refunds")}>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={tp("noRefunds")}
        columns={[
          { key: "number", label: t("col.number"), render: (r) => <span className="font-mono text-xs">CN-{short(r.id).toUpperCase()}</span> },
          { key: "customer", label: t("col.customer"), render: (r) => r.display_name },
          { key: "event", label: t("col.event"), render: (r) => r.title },
          { key: "reason", label: tp("reason"), render: (r) => (r.last_error === "late_payment_sold_out" ? tp("reasonLate") : tp("reasonAdmin")) },
          { key: "amount", label: t("col.amount"), align: "right", render: (r) => formatMoney(r.total_cents, r.currency, locale) },
          { key: "stripe", label: "Stripe", render: (r) => {
            const s = r.stripe_payment_intent_id ? byPi.get(r.stripe_payment_intent_id) : undefined;
            return s ? <span className="flex items-center gap-2"><Pill value={s.status ?? "pending"} /><span className="font-mono text-xs text-muted">{s.id}</span></span> : <span className="text-xs text-muted">{tp("noStripe")}</span>;
          } },
        ]}
      />
    </AdminPage>
  );
}
