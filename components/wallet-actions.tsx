"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { Check, Copy, Gift, Loader2, Share2, Tag } from "lucide-react";
import { cancelGift, cancelListing, giftTicket, listTicket, type TicketActionState } from "@/app/actions/tickets";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export type WalletState = {
  ticketId: string;
  currency: string;
  paidCents: number;
  listing: { id: string; priceCents: number } | null;
  gift: { id: string; to: string; link: string } | null;
};

const field = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg focus:border-accent focus:outline-none";

function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-accent-fg transition-transform active:scale-[0.97] disabled:opacity-60">
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Sell on the market or give as a gift, right under the ticket. */
export function WalletActions({ s }: { s: WalletState }) {
  const t = useTranslations("wallet");
  const locale = useLocale();
  const [open, setOpen] = useState<null | "sell" | "gift">(null);
  const [sellState, sell] = useActionState<TicketActionState, FormData>(listTicket, null);
  const [giftState, gift] = useActionState<TicketActionState, FormData>(giftTicket, null);
  const [copied, setCopied] = useState(false);
  const max = Math.floor(s.paidCents * 0.9);
  const [price, setPrice] = useState((max / 100).toFixed(2));
  const priceCents = Math.round(Number(price.replace(",", ".")) * 100) || 0;
  const m = (c: number) => formatMoney(c, s.currency, locale);

  // Already on the market or sent as a gift: show that state and how to undo it.
  if (s.listing)
    return (
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Tag className="size-4 text-accent" aria-hidden /> {t("listed", { price: m(s.listing.priceCents) })}
        </span>
        <form action={cancelListing}>
          <input type="hidden" name="listingId" value={s.listing.id} />
          <button type="submit" className="text-sm font-semibold text-accent hover:underline">{t("unlist")}</button>
        </form>
      </div>
    );
  if (s.gift)
    return (
      <div className="mt-2 space-y-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <Gift className="size-4 text-accent" aria-hidden /> {t("giftPending", { to: s.gift.to })}
        </p>
        <ShareLink link={s.gift.link} copied={copied} setCopied={setCopied} />
        <form action={cancelGift}>
          <input type="hidden" name="giftId" value={s.gift.id} />
          <button type="submit" className="text-sm font-semibold text-accent hover:underline">{t("cancelGift")}</button>
        </form>
      </div>
    );

  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        {(["sell", "gift"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setOpen(open === k ? null : k)}
            aria-expanded={open === k}
            className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors", open === k ? "border-accent bg-accent/10 text-accent" : "border-line hover:bg-surface")}
          >
            {k === "sell" ? <Tag className="size-4" aria-hidden /> : <Gift className="size-4" aria-hidden />}
            {t(k)}
          </button>
        ))}
      </div>
      <AnimatePresence initial={false} mode="wait">
        {open && (
          <motion.div
            key={open}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            className="overflow-hidden"
          >
            {open === "sell" ? (
              <form action={sell} className="mt-3 space-y-3 rounded-2xl border border-line bg-surface p-4">
                <input type="hidden" name="ticketId" value={s.ticketId} />
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("price", { currency: s.currency })}</span>
                  <input name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={field} aria-describedby={`cap-${s.ticketId}`} />
                </label>
                <p id={`cap-${s.ticketId}`} className="text-xs text-muted">{t("cap", { paid: m(s.paidCents), max: m(max) })}</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-bg p-3 text-sm tabular-nums">
                  <dt className="text-muted">{t("fee")}</dt>
                  <dd className="text-right">−{m(Math.round(priceCents * 0.2))}</dd>
                  <dt className="font-semibold">{t("youGet")}</dt>
                  <dd className="text-right font-semibold text-accent">{m(priceCents - Math.round(priceCents * 0.2))}</dd>
                </dl>
                {sellState && !sellState.ok && <p role="alert" className="text-sm text-danger">{t(`errors.${sellState.error ?? "failed"}`)}</p>}
                <Submit>{t("putOnMarket")}</Submit>
              </form>
            ) : giftState?.ok ? (
              <div className="mt-3 space-y-2 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm">
                <p className="flex items-center gap-2 font-semibold">
                  <Check className="size-4 text-accent" aria-hidden /> {giftState.delivered ? t("giftDelivered") : t("giftLinkReady")}
                </p>
                {giftState.link && <ShareLink link={giftState.link} copied={copied} setCopied={setCopied} />}
              </div>
            ) : (
              <form action={gift} className="mt-3 space-y-3 rounded-2xl border border-line bg-surface p-4">
                <input type="hidden" name="ticketId" value={s.ticketId} />
                <p className="text-sm text-muted">{t("giftHelp")}</p>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("email")}</span>
                  <input name="email" type="email" autoComplete="off" className={field} />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("phone")}</span>
                  <input name="phone" type="tel" autoComplete="off" placeholder="+40 7xx xxx xxx" className={field} />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("message")}</span>
                  <textarea name="message" maxLength={280} rows={2} className={cn(field, "py-2")} />
                </label>
                {giftState && !giftState.ok && <p role="alert" className="text-sm text-danger">{t(`errors.${giftState.error ?? "failed"}`)}</p>}
                <Submit>{t("sendGift")}</Submit>
              </form>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ShareLink({ link, copied, setCopied }: { link: string; copied: boolean; setCopied: (v: boolean) => void }) {
  const t = useTranslations("wallet");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-bg px-2 py-1.5 text-xs">{link}</code>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold hover:bg-surface"
      >
        {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
        {copied ? t("copied") : t("copy")}
      </button>
      {typeof navigator !== "undefined" && "share" in navigator && (
        <button type="button" onClick={() => void navigator.share({ url: link, title: "biletzel" }).catch(() => null)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold hover:bg-surface">
          <Share2 className="size-3.5" aria-hidden /> {t("share")}
        </button>
      )}
    </div>
  );
}
