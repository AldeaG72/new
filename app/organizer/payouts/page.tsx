import { getLocale, getTranslations } from "next-intl/server";
import { OrgNav } from "@/components/org-nav";
import { SiteHeader } from "@/components/site-header";
import { formatMoney } from "@/lib/format";
import { requireOrganizer } from "@/lib/organizer-tools";

type Ev = { id: string; title: string; starts_at: string; currency: string; status: string };

/**
 * Payouts: what fans paid for each event, minus refunds and the platform's fee, and when the
 * money is paid out. Market resales don't count here: those are between fans (and biletzel).
 */
export default async function OrgPayouts() {
  const { viewer, org, db } = await requireOrganizer("/organizer/payouts");
  const [t, locale] = await Promise.all([getTranslations("orgTools"), getLocale()]);
  const [{ data: agreement }, { data: events }] = await Promise.all([
    db.from("organizer_agreements").select("commission_pct, fee_per_ticket_cents, payout_schedule, status").eq("organizer_id", org.id).maybeSingle(),
    db.from("events").select("id, title, starts_at, currency, status").eq("organizer_id", org.id).neq("status", "draft").order("starts_at", { ascending: false }).returns<Ev[]>(),
  ]);
  // Default terms until the platform signs an agreement with this organizer.
  const terms = agreement ?? { commission_pct: 5, fee_per_ticket_cents: 200, payout_schedule: "after_event", status: "pending" };
  const ids = (events ?? []).map((e) => e.id);
  const [{ data: paid }, { data: refunded }, { data: tickets }] = await Promise.all([
    db.from("orders").select("id, event_id, total_cents").eq("status", "paid").in("event_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    db.from("orders").select("event_id, total_cents").eq("status", "refunded").in("event_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    db.from("tickets").select("ticket_types!inner(event_id)").in("ticket_types.event_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  // Orders still being paid in instalments are not settled to the organizer until fully paid.
  const paidIds = (paid ?? []).map((o) => o.id);
  const { data: open } = paidIds.length
    ? await db.from("instalment_plans").select("order_id").in("order_id", paidIds).in("status", ["pending", "active"])
    : { data: [] as { order_id: string }[] };
  const openIds = new Set((open ?? []).map((o) => o.order_id));
  const settled = (paid ?? []).filter((o) => !openIds.has(o.id));
  const sum = (rows: { event_id: string; total_cents: number }[] | null, id: string) => (rows ?? []).filter((r) => r.event_id === id).reduce((s, r) => s + r.total_cents, 0);
  const ticketCount = (id: string) => (tickets ?? []).filter((r) => (r as unknown as { ticket_types: { event_id: string } }).ticket_types.event_id === id).length;

  const rows = (events ?? []).map((e) => {
    const gross = sum(settled, e.id);
    const fee = Math.round((gross * terms.commission_pct) / 100) + ticketCount(e.id) * terms.fee_per_ticket_cents;
    return { ...e, gross, refunds: sum(refunded, e.id), fee, net: Math.max(0, gross - fee) };
  });
  const totals = rows.reduce((s, r) => ({ gross: s.gross + r.gross, fee: s.fee + r.fee, net: s.net + r.net, refunds: s.refunds + r.refunds }), { gross: 0, fee: 0, net: 0, refunds: 0 });
  const cur = rows[0]?.currency ?? "RON";
  const m = (c: number, currency = cur) => formatMoney(c, currency, locale);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <OrgNav current="payouts" />
      <h1 className="mt-8 font-poster text-5xl font-black leading-none">{t("payoutsTitle")}</h1>
      <p className="mt-2 max-w-2xl text-muted">
        {t("payoutsTerms", { pct: terms.commission_pct, fee: m(terms.fee_per_ticket_cents), schedule: t(`schedule.${terms.payout_schedule}`) })}
        {terms.status !== "active" && ` ${t("payoutsPending")}`}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["gross", "fee", "refunds", "net"] as const).map((k) => (
          <div key={k} className="rounded-card border border-line bg-surface p-4">
            <p className="text-xs text-muted">{t(`pay.${k}`)}</p>
            <p className={`font-poster text-3xl font-black tabular-nums ${k === "net" ? "text-accent" : ""}`}>{m(totals[k])}</p>
          </div>
        ))}
      </div>

      {/* Phones: one card per event */}
      <ul className="mt-6 space-y-3 md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="rounded-card border border-line bg-surface p-4">
            <p className="font-semibold">
              {r.title}
              {r.status === "canceled" && <span className="ml-2 rounded-full bg-danger/15 px-2 py-0.5 text-xs text-danger">{t("canceled")}</span>}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-y-1 text-sm tabular-nums">
              <dt className="text-muted">{t("pay.gross")}</dt>
              <dd className="text-right">{m(r.gross, r.currency)}</dd>
              <dt className="text-muted">{t("pay.fee")}</dt>
              <dd className="text-right">−{m(r.fee, r.currency)}</dd>
              <dt className="text-muted">{t("pay.refunds")}</dt>
              <dd className="text-right text-muted">{m(r.refunds, r.currency)}</dd>
              <dt className="font-semibold">{t("pay.net")}</dt>
              <dd className="text-right font-semibold text-accent">{m(r.net, r.currency)}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <div className="mt-6 hidden overflow-x-auto rounded-card border border-line md:block">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-surface text-xs text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">{t("pay.event")}</th>
              <th className="px-4 py-3 text-right font-medium">{t("pay.gross")}</th>
              <th className="px-4 py-3 text-right font-medium">{t("pay.fee")}</th>
              <th className="px-4 py-3 text-right font-medium">{t("pay.refunds")}</th>
              <th className="px-4 py-3 text-right font-medium">{t("pay.net")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3">
                  <span className="font-semibold">{r.title}</span>
                  {r.status === "canceled" && <span className="ml-2 rounded-full bg-danger/15 px-2 py-0.5 text-xs text-danger">{t("canceled")}</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{m(r.gross, r.currency)}</td>
                <td className="px-4 py-3 text-right tabular-nums">−{m(r.fee, r.currency)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-muted">{m(r.refunds, r.currency)}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{m(r.net, r.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">{t("payoutsNote")}</p>
    </div>
  );
}
