import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { formatMoney } from "@/lib/format";
import { stripe, stripeConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// Payment transactions straight from Stripe (test mode) — live data, not the app's own copy.
export default async function AdminTransactions() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const list = stripeConfigured() ? await stripe().paymentIntents.list({ limit: 50 }).then((r) => r.data).catch(() => []) : [];
  return (
    <AdminPage title={t("items.transactions")} subtitle={tp("transactions")}>
      <DataTable
        rows={list}
        rowKey={(r) => r.id}
        empty={t("common.none")}
        columns={[
          { key: "id", label: t("col.id"), render: (r) => <span className="font-mono text-xs">{r.id}</span> },
          { key: "date", label: t("col.date"), render: (r) => new Date(r.created * 1000).toLocaleString(locale === "ro" ? "ro-RO" : "en-GB", { dateStyle: "short", timeStyle: "short" }) },
          { key: "desc", label: t("col.event"), render: (r) => r.description ?? "—" },
          { key: "order", label: t("items.orders"), render: (r) => <span className="font-mono text-xs">{r.metadata?.orderId?.slice(0, 8) ?? "—"}</span> },
          { key: "amount", label: t("col.amount"), align: "right", render: (r) => formatMoney(r.amount, r.currency.toUpperCase(), locale) },
          { key: "status", label: t("col.status"), render: (r) => <Pill value={r.status} /> },
          { key: "mode", label: "", render: (r) => <span className="text-xs text-muted">{r.livemode ? "LIVE" : "test"}</span> },
        ]}
      />
    </AdminPage>
  );
}
