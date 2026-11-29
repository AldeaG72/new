"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { loadStripe, type Stripe as StripeJs } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { motion } from "framer-motion";
import { CircleAlert, Loader2 } from "lucide-react";
import { PurchaseReceipt, type ReceiptData } from "@/components/purchase-receipt";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  eventId: string;
  slug: string;
  /** Printed on the receipt. */
  event: ReceiptData["event"];
  ticket: { id: string; name: string; price_cents: number; currency: string };
  qty: number;
  upsells: { id: string; name: string; price_cents: number }[];
  currency: string;
  publishableKey: string;
  /** A reservation already made for this fan (waitlist offer) — pay it instead of reserving. */
  existingReservationId?: string;
  /** Instalment plans that end at least 7 days before the event (empty: pay in full only). */
  instalmentOptions?: number[];
};

type Phase =
  | { kind: "reserving" }
  | { kind: "held" }
  | { kind: "payment"; orderId: string; clientSecret: string; totalCents: number; discountCents: number; instalments: number; firstCents: number }
  | { kind: "processing"; receipt: ReceiptData }
  | { kind: "done"; tickets: number; receipt: ReceiptData }
  | { kind: "refunded" }
  | { kind: "expired" }
  | { kind: "error"; code: string };

/** Length of a checkout hold (the ring around the timer drains over it). */
const HOLD_MS = 8 * 60_000;

const stripePromises = new Map<string, Promise<StripeJs | null>>();
const getStripe = (key: string) => {
  if (!stripePromises.has(key)) stripePromises.set(key, loadStripe(key));
  return stripePromises.get(key)!;
};

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

export function CheckoutClient({ eventId, slug, event, ticket, qty, upsells, currency, publishableKey, existingReservationId, instalmentOptions = [] }: Props) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const [phase, setPhase] = useState<Phase>({ kind: "reserving" });
  const [reservation, setReservation] = useState<{ id: string; expiresAt: number } | null>(null);
  const [extras, setExtras] = useState<Record<string, boolean>>({});
  const [promo, setPromo] = useState("");
  const [promoError, setPromoError] = useState(false);
  const [gift, setGift] = useState<{ on: boolean; email: string; phone: string; message: string }>({ on: false, email: "", phone: "", message: "" });
  const giftReady = !gift.on || Boolean(gift.email.trim() || gift.phone.trim());
  const [plan, setPlan] = useState(1);
  const [now, setNow] = useState(() => Date.now());
  const started = useRef(false);
  const storageKey = `pulse:res:${eventId}:${ticket.id}:${qty}`;

  // 1) Reserve on entry (or resume the reservation from a refresh).
  const reserve = useCallback(async () => {
    setPhase({ kind: "reserving" });
    if (existingReservationId) sessionStorage.setItem(storageKey, existingReservationId);
    const saved = sessionStorage.getItem(storageKey);
    if (saved) {
      const r = await api<{ expiresAt: number; status: string }>(`/api/reserve?id=${saved}`);
      if (r.ok && r.data.status === "held") {
        setReservation({ id: saved, expiresAt: r.data.expiresAt });
        setPhase({ kind: "held" });
        return;
      }
      sessionStorage.removeItem(storageKey);
    }
    const r = await api<{ reservationId: string; expiresAt: number; reason?: string }>("/api/reserve", {
      method: "POST",
      body: JSON.stringify({ eventId, lines: [{ ticketTypeId: ticket.id, qty }] }),
    });
    if (!r.ok) {
      setPhase({ kind: "error", code: r.data.reason ?? r.data.error ?? "generic" });
      return;
    }
    sessionStorage.setItem(storageKey, r.data.reservationId);
    setReservation({ id: r.data.reservationId, expiresAt: r.data.expiresAt });
    setPhase({ kind: "held" });
  }, [eventId, qty, storageKey, ticket.id, existingReservationId]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void reserve();
  }, [reserve]);

  // 2) Visible 8-minute timer; on expiry release stock and expire the order.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const remainingMs = reservation ? reservation.expiresAt - now : 0;
  const active = phase.kind === "held" || phase.kind === "payment";
  useEffect(() => {
    if (!reservation || !active || remainingMs > 0) return;
    sessionStorage.removeItem(storageKey);
    void api("/api/checkout/cancel", {
      method: "POST",
      body: JSON.stringify({ reservationId: reservation.id, orderId: phase.kind === "payment" ? phase.orderId : undefined }),
    });
    setPhase({ kind: "expired" });
  }, [active, phase, remainingMs, reservation, storageKey]);

  const chosen = upsells.filter((u) => extras[u.id]);
  const estimate = ticket.price_cents * qty + chosen.reduce((s, u) => s + u.price_cents, 0);

  // 3) Create the order + PaymentIntent (one Idempotency-Key per attempt).
  async function toPayment() {
    if (!reservation) return;
    setPromoError(false);
    const code = promo.trim();
    const r = await api<{ orderId: string; clientSecret: string; totalCents: number; discountCents: number; instalments: number; firstCents: number; error?: string }>("/api/checkout", {
      method: "POST",
      headers: { "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({
        reservationId: reservation.id,
        upsells: chosen.map((u) => ({ upsellId: u.id, qty: 1 })),
        promo: code || undefined,
        gift: gift.on ? { email: gift.email.trim(), phone: gift.phone.trim(), message: gift.message.trim() } : undefined,
        instalments: gift.on ? 1 : plan,
      }),
    });
    if (!r.ok) {
      if (r.data.error === "promo_invalid" || r.data.error === "invalid_body") return setPromoError(true);
      setPhase(r.data.error === "reservation_expired" ? { kind: "expired" } : { kind: "error", code: r.data.error ?? "generic" });
      return;
    }
    setPhase({ kind: "payment", orderId: r.data.orderId, clientSecret: r.data.clientSecret, totalCents: r.data.totalCents, discountCents: r.data.discountCents ?? 0, instalments: r.data.instalments ?? 1, firstCents: r.data.firstCents ?? r.data.totalCents });
  }

  // 5) After Stripe confirms in the browser, wait for the webhook to issue the tickets.
  useEffect(() => {
    if (phase.kind !== "processing") return;
    const id = setInterval(async () => {
      const r = await api<{ status: string; tickets: number }>(`/api/orders/${phase.receipt.orderId}`);
      if (r.data.status === "paid" && r.data.tickets > 0) {
        sessionStorage.removeItem(storageKey);
        setPhase({ kind: "done", tickets: r.data.tickets, receipt: phase.receipt });
      } else if (r.data.status === "refunded") setPhase({ kind: "refunded" });
    }, 1500);
    return () => clearInterval(id);
  }, [phase, storageKey]);

  const mmss = useMemo(() => {
    const s = Math.max(0, Math.ceil(remainingMs / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }, [remainingMs]);

  if (phase.kind === "reserving")
    return (
      <p className="mt-10 flex items-center gap-2 text-muted">
        <Loader2 className="size-5 animate-spin" aria-hidden /> {t("reserving")}
      </p>
    );

  if (phase.kind === "error")
    return (
      <div role="alert" className="mt-8 space-y-4 rounded-card border border-danger/40 bg-danger/10 p-5">
        <p className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          {t.has(`errors.${phase.code}`) ? t(`errors.${phase.code}`) : t("errors.generic")}
        </p>
        <Link href={`/e/${slug}`} className="inline-block text-sm font-medium text-accent hover:underline">
          ← {slug}
        </Link>
      </div>
    );

  if (phase.kind === "expired")
    return (
      <div role="alert" className="mt-8 space-y-3 rounded-card border border-warning/40 bg-warning/10 p-5">
        <h2 className="font-display text-xl font-bold">{t("expiredTitle")}</h2>
        <p className="text-muted">{t("expiredText")}</p>
        <button type="button" onClick={() => void reserve()} className="min-h-12 rounded-full bg-accent px-6 font-semibold text-accent-fg">
          {t("tryAgain")}
        </button>
      </div>
    );

  // 6) The receipt printer: "confirming" while the webhook works, then the paper prints.
  // Same component for both phases, so it keeps its state and the paper feeds out of the slot.
  if (phase.kind === "processing" || phase.kind === "done")
    return <PurchaseReceipt data={phase.receipt} tickets={phase.kind === "done" ? phase.tickets : null} />;

  if (phase.kind === "refunded")
    return <p role="alert" className="mt-8 rounded-card border border-warning/40 bg-warning/10 p-5">{t("refunded")}</p>;

  const lowTime = remainingMs < 60_000;
  return (
    <div className="mt-6 space-y-6">
      <p
        aria-live="polite"
        className={cn(
          "sticky top-3 z-10 flex items-center justify-between rounded-full border px-5 py-3 font-semibold backdrop-blur",
          lowTime ? "border-danger/50 bg-danger/15" : "border-line bg-surface/90",
        )}
      >
        <span className="flex items-center gap-2">
          {/* The hold drains visibly: a ring that empties over the 8 minutes */}
          <svg viewBox="0 0 24 24" className="size-6 -rotate-90" aria-hidden>
            <circle cx="12" cy="12" r="9.5" fill="none" strokeWidth="3" className="stroke-fg/15" />
            <circle
              cx="12"
              cy="12"
              r="9.5"
              fill="none"
              strokeWidth="3"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1 1"
              strokeDashoffset={1 - Math.min(1, Math.max(0, remainingMs / HOLD_MS))}
              className={cn("transition-[stroke-dashoffset] duration-500 ease-linear", lowTime ? "stroke-danger" : "stroke-accent")}
            />
          </svg>
          {t("heldFor")}
        </span>
        <motion.span
          animate={lowTime ? { scale: [1, 1.08, 1] } : { scale: 1 }}
          transition={lowTime ? { duration: 1, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}
          className={cn("font-display text-xl tabular-nums", lowTime ? "text-danger" : "text-accent")}
        >
          {mmss}
        </motion.span>
      </p>

      <section className="rounded-card border border-line bg-surface p-5">
        <h2 className="mb-3 font-display text-lg font-bold">{t("summary")}</h2>
        <div className="flex justify-between">
          <span>
            {ticket.name} · {t("perTicket", { qty, price: formatMoney(ticket.price_cents, ticket.currency, locale) })}
          </span>
          <span className="tabular-nums">{formatMoney(ticket.price_cents * qty, currency, locale)}</span>
        </div>
        {upsells.length > 0 && (
          <fieldset className="mt-4 space-y-2" disabled={phase.kind === "payment"}>
            <legend className="mb-2 text-sm font-medium text-muted">{t("extras")}</legend>
            {upsells.map((u) => (
              <label key={u.id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line px-3">
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 accent-[var(--color-accent)]"
                    checked={!!extras[u.id]}
                    onChange={(e) => setExtras((x) => ({ ...x, [u.id]: e.target.checked }))}
                  />
                  {u.name}
                </span>
                <span className="text-sm tabular-nums text-muted">+{formatMoney(u.price_cents, currency, locale)}</span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="mt-4">
          <label htmlFor="promo" className="mb-1 block text-sm font-medium text-muted">{t("promo")}</label>
          <input
            id="promo"
            value={promo}
            onChange={(e) => {
              setPromo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20));
              setPromoError(false);
            }}
            disabled={phase.kind === "payment"}
            placeholder={t("promoPlaceholder")}
            aria-invalid={promoError}
            aria-describedby={promoError ? "promo-error" : undefined}
            className={cn("min-h-11 w-full rounded-xl border bg-bg px-3 font-mono uppercase disabled:opacity-60", promoError ? "border-danger" : "border-line")}
          />
          {promoError && <p id="promo-error" role="alert" className="mt-1 text-sm text-danger">{t("promoInvalid")}</p>}
        </div>
        <div className="mt-4 rounded-xl border border-line p-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
            <input
              type="checkbox"
              className="size-5 accent-[var(--color-accent)]"
              checked={gift.on}
              disabled={phase.kind === "payment"}
              onChange={(e) => setGift((g) => ({ ...g, on: e.target.checked }))}
            />
            {t("giftToggle")}
          </label>
          {gift.on && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input type="email" placeholder={t("giftEmail")} aria-label={t("giftEmail")} value={gift.email} disabled={phase.kind === "payment"} onChange={(e) => setGift((g) => ({ ...g, email: e.target.value }))} className="min-h-11 rounded-xl border border-line bg-bg px-3 disabled:opacity-60" />
              <input type="tel" placeholder={t("giftPhone")} aria-label={t("giftPhone")} value={gift.phone} disabled={phase.kind === "payment"} onChange={(e) => setGift((g) => ({ ...g, phone: e.target.value }))} className="min-h-11 rounded-xl border border-line bg-bg px-3 disabled:opacity-60" />
              <input placeholder={t("giftMessage")} aria-label={t("giftMessage")} maxLength={280} value={gift.message} disabled={phase.kind === "payment"} onChange={(e) => setGift((g) => ({ ...g, message: e.target.value }))} className="min-h-11 rounded-xl border border-line bg-bg px-3 disabled:opacity-60 sm:col-span-2" />
              <p className="text-xs text-muted sm:col-span-2">{t("giftHint")}</p>
            </div>
          )}
        </div>
        <fieldset className="mt-4 rounded-xl border border-line p-3" disabled={phase.kind === "payment"}>
          <legend className="px-1 text-sm font-medium text-muted">{t("payment")}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {[1, ...instalmentOptions].map((n) => {
              const total = phase.kind === "payment" ? phase.totalCents : estimate;
              const off = n > 1 && gift.on;
              return (
                <label
                  key={n}
                  className={cn(
                    "flex min-h-14 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
                    off ? "cursor-not-allowed border-line opacity-50" : "border-line",
                  )}
                >
                  <input type="radio" name="plan" className="sr-only" checked={plan === n && !off} disabled={off} onChange={() => setPlan(n)} />
                  <span className="font-semibold">{n === 1 ? t("payFull") : t("payInstalments", { n })}</span>
                  <span className="tabular-nums text-muted">
                    {n === 1 ? formatMoney(total, currency, locale) : t("perInstalment", { n, amount: formatMoney(Math.round(total / n), currency, locale) })}
                  </span>
                </label>
              );
            })}
          </div>
          {instalmentOptions.length === 0 ? (
            <p className="mt-2 text-xs text-muted">{t("instalmentsUnavailable")}</p>
          ) : gift.on ? (
            <p className="mt-2 text-xs text-muted">{t("instalmentsNoGift")}</p>
          ) : plan > 1 ? (
            <p className="mt-2 text-xs text-muted">{t("instalmentsNote")}</p>
          ) : null}
        </fieldset>
        {phase.kind === "payment" && phase.discountCents > 0 && (
          <div className="mt-3 flex justify-between text-accent">
            <span>{t("discount", { code: promo })}</span>
            <span className="tabular-nums">−{formatMoney(phase.discountCents, currency, locale)}</span>
          </div>
        )}
        <div className="mt-4 flex justify-between border-t border-line pt-4 font-display text-xl font-bold">
          <span>{t("total")}</span>
          <span className="tabular-nums">{formatMoney(phase.kind === "payment" ? phase.totalCents : estimate, currency, locale)}</span>
        </div>
      </section>

      {phase.kind === "held" && (
        <button
          type="button"
          onClick={() => void toPayment()}
          disabled={!giftReady}
          className="flex min-h-14 w-full items-center justify-center rounded-full bg-accent px-6 font-semibold text-accent-fg hover:brightness-95"
        >
          {t("continue")}
        </button>
      )}

      {phase.kind === "payment" && reservation && (
        <>
          <Elements
            stripe={getStripe(publishableKey)}
            options={{
              clientSecret: phase.clientSecret,
              locale: locale === "ro" ? "ro" : "en",
              appearance: {
                theme: "night",
                variables: { colorPrimary: "#a6e51f", colorBackground: "#141416", borderRadius: "12px", fontFamily: "Inter, system-ui, sans-serif" },
              },
            }}
          >
            <PayForm
              reservationId={reservation.id}
              amount={formatMoney(phase.instalments > 1 ? phase.firstCents : phase.totalCents, currency, locale)}
              label={phase.instalments > 1 ? t("payFirst", { amount: formatMoney(phase.firstCents, currency, locale) }) : undefined}
              onPaid={() =>
                setPhase({
                  kind: "processing",
                  receipt: {
                    event,
                    ticket: { name: ticket.name, price_cents: ticket.price_cents },
                    qty,
                    extras: chosen.map((u) => ({ name: u.name, price_cents: u.price_cents })),
                    promo: promo.trim(),
                    orderId: phase.orderId,
                    totalCents: phase.totalCents,
                    discountCents: phase.discountCents,
                    currency,
                  },
                })
              }
              onExtended={(expiresAt) => setReservation({ id: reservation.id, expiresAt })}
            />
          </Elements>
          <button type="button" onClick={() => setPhase({ kind: "held" })} className="text-sm font-medium text-muted hover:text-fg">
            {t("change")}
          </button>
        </>
      )}
      <p className="text-center text-xs text-muted">{t("secure")}</p>
    </div>
  );
}

function PayForm({
  reservationId,
  amount,
  label,
  onPaid,
  onExtended,
}: {
  reservationId: string;
  amount: string;
  label?: string;
  onPaid: () => void;
  onExtended: (expiresAt: number) => void;
}) {
  const t = useTranslations("checkout");
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    // One +2 minute extension so the payment can't expire halfway (spec B2).
    const ext = await api<{ expiresAt: number }>("/api/reserve/extend", { method: "POST", body: JSON.stringify({ reservationId }) });
    if (ext.ok) onExtended(ext.data.expiresAt);
    const { error: stripeError } = await stripe.confirmPayment({ elements, redirect: "if_required" });
    if (stripeError) {
      // Declined (e.g. 4000 0000 0000 0002): the reservation stays valid, try another card.
      setError(stripeError.message ?? t("errors.generic"));
      setBusy(false);
      return;
    }
    onPaid();
  }

  return (
    <form onSubmit={pay} className="space-y-4">
      <div className="rounded-card border border-line bg-surface p-4">
        <PaymentElement options={{ layout: "tabs" }} />
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-card border border-danger/40 bg-danger/10 p-3 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg disabled:opacity-70"
      >
        {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
        {busy ? t("paying") : label ?? t("pay", { amount })}
      </button>
    </form>
  );
}
