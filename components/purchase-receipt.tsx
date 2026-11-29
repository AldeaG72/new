"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotionConfig } from "framer-motion";
import { Home, Ticket } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { LogoMark } from "@/components/logo";
import { RECEIPT_PRINT_MS, ReceiptPrinter, type ReceiptPrinterStage } from "@/components/receipt-printer";
import { formatMoney } from "@/lib/format";

export type ReceiptData = {
  event: { title: string; when: string; city: string | null };
  ticket: { name: string; price_cents: number };
  qty: number;
  extras: { name: string; price_cents: number }[];
  promo: string;
  orderId: string;
  totalCents: number;
  discountCents: number;
  currency: string;
};

/** Decorative barcode derived from the order id (the real entry pass is the rotating QR in the app). */
function Barcode({ seed }: { seed: string }) {
  const digits = seed.replace(/[^0-9a-f]/gi, "").slice(0, 28).split("");
  return (
    <div aria-hidden className="mt-5 flex h-10 items-stretch justify-center gap-[2px]">
      {digits.flatMap((d, i) => {
        const v = parseInt(d, 16);
        return [<span key={`b${i}`} className="bg-[#121212]" style={{ width: 1 + (v % 3) }} />, <span key={`s${i}`} style={{ width: 1 + ((v >> 2) % 2) }} />];
      })}
    </div>
  );
}

const Rule = ({ dashed }: { dashed?: boolean }) => (
  <div aria-hidden className={dashed ? "my-3 border-t border-dashed border-[#121212]/40" : "my-3 border-t border-[#121212]/80"} />
);

function Row({ label, value, strong, accent }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; accent?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${strong ? "text-base font-bold" : ""} ${accent ? "text-[#3d6b00]" : ""}`}>
      <dt className="min-w-0">{label}</dt>
      <dd className="shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * After payment: the printer shows "confirming" while the webhook issues the tickets,
 * then prints the receipt. Rendered for both the processing and done phases so the
 * paper animates from the slot instead of appearing.
 */
export function PurchaseReceipt({ data, tickets }: { data: ReceiptData; tickets: number | null }) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const reduce = useReducedMotionConfig();
  const [stage, setStage] = useState<ReceiptPrinterStage>("processing");
  const [paidAt, setPaidAt] = useState<Date | null>(null);

  useEffect(() => {
    if (tickets === null || stage !== "processing") return;
    setPaidAt(new Date());
    setStage("printing");
    const id = setTimeout(() => setStage("complete"), reduce ? 0 : RECEIPT_PRINT_MS + 120);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickets]);

  const m = (c: number) => formatMoney(c, data.currency, locale);
  const dateFmt = new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  const orderNo = data.orderId.replace(/-/g, "").slice(0, 10).toUpperCase();

  return (
    <div className="mt-8">
      <ReceiptPrinter.Root stage={stage} aria-label={t("printer.label")}>
        <ReceiptPrinter.Machine>
          <ReceiptPrinter.Header>
            <span className="flex items-center gap-2 pt-1.5">
              <LogoMark className="h-5 text-accent" />
              <span aria-hidden className={`size-1.5 rounded-full ${stage === "complete" ? "bg-accent shadow-[0_0_8px_var(--color-accent)]" : "animate-pulse bg-warning"}`} />
            </span>
            <Link
              href="/"
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/10 bg-gradient-to-b from-[#2c2c31] to-[#1a1a1d] px-3 text-xs font-semibold text-fg shadow-[0_2px_0_#000,inset_0_1px_0_rgba(255,255,255,0.1)] transition-transform active:translate-y-[2px] active:shadow-none"
            >
              <Home className="size-3" aria-hidden />
              {t("printer.home")}
            </Link>
          </ReceiptPrinter.Header>

          <ReceiptPrinter.Screen>
            <div className="space-y-4 font-mono text-sm">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{data.event.title}</p>
                  <p className="truncate text-muted">
                    {data.qty} × {data.ticket.name}
                  </p>
                </div>
                <strong className="shrink-0 text-accent tabular-nums">{m(data.totalCents)}</strong>
              </div>
              <ReceiptPrinter.Status>{t(`printer.${stage}`)}</ReceiptPrinter.Status>
            </div>
          </ReceiptPrinter.Screen>
        </ReceiptPrinter.Machine>

        <ReceiptPrinter.Output>
          <ReceiptPrinter.Paper>
            <header className="text-center">
              <LogoMark className="mx-auto h-7 text-[#121212]" />
              <p className="mt-1 font-brand text-lg font-extrabold tracking-tight">biletzel</p>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#121212]/60">Zone · Evenimente · Live</p>
            </header>
            <Rule />
            <h2 className="text-center text-xs font-bold uppercase tracking-[0.18em]">{t("receipt.title")}</h2>
            <p className="mt-2 text-center font-bold">{data.event.title}</p>
            <p className="text-center text-xs text-[#121212]/70">
              {data.event.when}
              {data.event.city ? ` · ${data.event.city}` : ""}
            </p>
            <Rule dashed />
            <dl className="space-y-1">
              <Row label={`${data.qty} × ${data.ticket.name}`} value={m(data.ticket.price_cents * data.qty)} />
              {data.extras.map((x) => (
                <Row key={x.name} label={`1 × ${x.name}`} value={m(x.price_cents)} />
              ))}
              {data.discountCents > 0 && <Row accent label={`${t("receipt.discount")} ${data.promo}`} value={`−${m(data.discountCents)}`} />}
            </dl>
            <Rule />
            <dl className="space-y-1">
              <Row strong label={t("receipt.total")} value={m(data.totalCents)} />
            </dl>
            <Rule dashed />
            <dl className="space-y-0.5 text-xs">
              <Row label={t("receipt.order")} value={`#${orderNo}`} />
              <Row label={t("receipt.date")} value={paidAt ? dateFmt.format(paidAt) : "—"} />
              <Row label={t("receipt.payment")} value={t("receipt.paymentValue")} />
            </dl>
            {/* Tear line, like the stub on the biletzel logo */}
            <div aria-hidden className="relative -mx-6 my-4 border-t-2 border-dashed border-[#121212]/50">
              <span className="absolute -left-2 -top-[9px] size-4 rounded-full bg-[#0a0a0b]" />
              <span className="absolute -right-2 -top-[9px] size-4 rounded-full bg-[#0a0a0b]" />
            </div>
            <p className="flex items-center justify-center gap-2 text-center text-xs font-bold">
              <Ticket className="size-4" aria-hidden />
              {t("receipt.tickets", { count: tickets ?? data.qty })}
            </p>
            <p className="mt-1 text-center text-xs text-[#121212]/70">{t("receipt.qr")}</p>
            <Barcode seed={data.orderId} />
            <p className="mt-4 text-center text-xs">{t("receipt.thanks")}</p>
          </ReceiptPrinter.Paper>
        </ReceiptPrinter.Output>
      </ReceiptPrinter.Root>

      {stage === "complete" && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="mt-6 flex flex-col items-center gap-2 text-center"
        >
          <h2 className="font-display text-2xl font-bold">{t("doneTitle")}</h2>
          <Link href="/tickets" className="inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-fg">
            {t("viewTickets")}
          </Link>
        </motion.div>
      )}
    </div>
  );
}
