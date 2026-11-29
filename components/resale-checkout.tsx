"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { loadStripe, type Stripe as StripeJs } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { CircleAlert, Loader2 } from "lucide-react";
import { PurchaseReceipt, type ReceiptData } from "@/components/purchase-receipt";
import { formatMoney } from "@/lib/format";

const stripes = new Map<string, Promise<StripeJs | null>>();
const getStripe = (k: string) => (stripes.has(k) ? stripes.get(k)! : (stripes.set(k, loadStripe(k)), stripes.get(k)!));

type Phase =
  | { kind: "idle" }
  | { kind: "reserving" }
  | { kind: "payment"; clientSecret: string }
  | { kind: "processing" }
  | { kind: "done" }
  | { kind: "error"; code: string };

/** Buying a ticket from the fans' market: hold it, pay, then the ticket moves to this account. */
export function ResaleCheckout({ listingId, publishableKey, receipt }: { listingId: string; publishableKey: string; receipt: Omit<ReceiptData, "orderId"> }) {
  const t = useTranslations("market");
  const locale = useLocale();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  async function start() {
    setPhase({ kind: "reserving" });
    const res = await fetch("/api/resale/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ listingId }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setPhase({ kind: "error", code: data.error ?? "failed" });
    setPhase({ kind: "payment", clientSecret: data.clientSecret });
  }

  useEffect(() => {
    if (phase.kind !== "processing") return;
    const id = setInterval(async () => {
      const res = await fetch(`/api/resale/${listingId}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data.status === "sold" && data.mine) setPhase({ kind: "done" });
    }, 1500);
    return () => clearInterval(id);
  }, [phase, listingId]);

  if (phase.kind === "processing" || phase.kind === "done")
    return <PurchaseReceipt data={{ ...receipt, orderId: listingId }} tickets={phase.kind === "done" ? 1 : null} />;

  return (
    <div className="mt-6 space-y-4">
      {phase.kind === "error" && (
        <p role="alert" className="flex items-start gap-2 rounded-card border border-danger/40 bg-danger/10 p-4 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          {t.has(`errors.${phase.code}`) ? t(`errors.${phase.code}`) : t("errors.failed")}
        </p>
      )}
      {(phase.kind === "idle" || phase.kind === "reserving" || phase.kind === "error") && (
        <button
          type="button"
          onClick={() => void start()}
          disabled={phase.kind === "reserving"}
          className="flex min-h-14 w-full items-center justify-between rounded-full bg-accent px-6 font-semibold text-accent-fg transition-transform hover:brightness-95 active:scale-[0.98] disabled:opacity-70"
        >
          <span className="flex items-center gap-2">
            {phase.kind === "reserving" && <Loader2 className="size-5 animate-spin" aria-hidden />}
            {t("hold")}
          </span>
          <span className="tabular-nums">{formatMoney(receipt.totalCents, receipt.currency, locale)}</span>
        </button>
      )}
      {phase.kind === "payment" && (
        <Elements
          stripe={getStripe(publishableKey)}
          options={{
            clientSecret: phase.clientSecret,
            locale: locale === "ro" ? "ro" : "en",
            appearance: { theme: "night", variables: { colorPrimary: "#a6e51f", colorBackground: "#141416", borderRadius: "12px" } },
          }}
        >
          <Pay amount={formatMoney(receipt.totalCents, receipt.currency, locale)} onPaid={() => setPhase({ kind: "processing" })} />
        </Elements>
      )}
      <p className="text-center text-xs text-muted">{t("held")}</p>
    </div>
  );
}

function Pay({ amount, onPaid }: { amount: string; onPaid: () => void }) {
  const t = useTranslations("checkout");
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!stripe || !elements) return;
        setBusy(true);
        setError(null);
        const { error: err } = await stripe.confirmPayment({ elements, redirect: "if_required" });
        setBusy(false);
        if (err) return setError(err.message ?? t("errors.generic"));
        onPaid();
      }}
      className="space-y-4 rounded-card border border-line bg-surface p-5"
    >
      <PaymentElement />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button type="submit" disabled={busy || !stripe} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg disabled:opacity-60">
        {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
        {t("pay", { amount })}
      </button>
    </form>
  );
}

export function ResaleSignIn({ next, label }: { next: string; label: string }) {
  return (
    <Link href={`/login?next=${encodeURIComponent(next)}`} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-fg">
      {label}
    </Link>
  );
}
