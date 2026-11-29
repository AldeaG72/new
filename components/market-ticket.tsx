"use client";

import { useRef } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

gsap.registerPlugin(useGSAP);

export type MarketTicketView = {
  id: string;
  href: string;
  price: string;
  original: string;
  savePct: number;
  typeName: string;
  typeDescription: string | null;
  vip: boolean;
  eventTitle?: string;
  when: string;
  place?: string | null;
  /** How many tickets of this kind fans are selling; the card shows the cheapest. */
  count?: number;
  forSaleLabel?: string;
  /** The whole ticket in one sentence, for screen readers (the visible text is a stub layout). */
  label?: string;
};

/**
 * A resale ticket on the market: card stock with the lime stub carrying the price. It tilts
 * toward the pointer like a ticket you pick up to read; on touch and with reduced motion it stays flat.
 * The seller is never shown: only what the ticket is and what it costs.
 */
export function MarketTicket({ t, labels, compact = false }: { t: MarketTicketView; labels: { buy: string; was: string; save: string; vip: string; from?: string }; compact?: boolean }) {
  const card = useRef<HTMLAnchorElement>(null);

  useGSAP(
    (_ctx, contextSafe) => {
      const el = card.current;
      if (!el || !contextSafe) return;
      const mm = gsap.matchMedia();
      mm.add("(hover: hover) and (prefers-reduced-motion: no-preference)", () => {
        const rx = gsap.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" });
        const ry = gsap.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" });
        gsap.set(el, { transformPerspective: 900 });
        const move = contextSafe((e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          ry(((e.clientX - r.left) / r.width - 0.5) * 10);
          rx(-((e.clientY - r.top) / r.height - 0.5) * 8);
        });
        const leave = contextSafe(() => {
          rx(0);
          ry(0);
        });
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
        return () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerleave", leave);
        };
      });
      return () => mm.revert();
    },
    { scope: card },
  );

  return (
    <Link
      ref={card}
      href={t.href}
      aria-label={t.label}
      className={cn("group grid shrink-0 grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-[22px]", compact ? "w-[300px] sm:w-[340px]" : "w-full")}
    >
      <div className="relative min-w-0 bg-paper px-5 py-4 text-ink">
        <span aria-hidden className="absolute inset-y-3 right-0 border-r-2 border-dashed border-ink/30" />
        <span aria-hidden className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-bg" />
        <span aria-hidden className="absolute -bottom-2.5 -right-2.5 size-5 rounded-full bg-bg" />
        <p className="text-xs font-semibold text-ink/60">{t.when}</p>
        {/* The event is what identifies a resale ticket, so it gets two lines before anything is cut */}
        {t.eventTitle && <p className="mt-0.5 line-clamp-2 font-poster text-2xl font-black leading-[1.05]">{t.eventTitle}</p>}
        <p className={cn("flex items-center gap-1.5 font-semibold", t.eventTitle ? "mt-1 text-sm" : "mt-0.5 font-poster text-2xl font-black leading-tight")}>
          {t.vip && <Crown className="size-4 shrink-0 text-ink" aria-label={labels.vip} />}
          <span className="line-clamp-1">{t.typeName}</span>
        </p>
        {t.typeDescription && <p className={cn("mt-0.5 line-clamp-1 text-xs text-ink/65", compact && "max-sm:hidden")}>{t.typeDescription}</p>}
        {t.place && <p className="mt-0.5 line-clamp-1 text-xs text-ink/65">{t.place}</p>}
        {(t.count ?? 0) > 1 && t.forSaleLabel && <p className="mt-1 text-xs font-semibold text-ink">{t.forSaleLabel}</p>}
      </div>
      <div className="flex w-32 flex-col items-center justify-center gap-1 bg-accent px-2 py-3 text-center text-accent-fg sm:w-36">
        <span className="text-[11px] font-semibold opacity-70 line-through decoration-1">
          {labels.was} {t.original}
        </span>
        {(t.count ?? 0) > 1 && labels.from && <span className="-mb-1 text-[11px] font-semibold">{labels.from}</span>}
        <span className="whitespace-nowrap font-poster text-2xl font-black leading-none tabular-nums sm:text-[1.7rem]">{t.price}</span>
        {t.savePct > 0 && <span className="rounded-full bg-accent-fg px-2 py-0.5 text-[11px] font-bold text-accent">{labels.save.replace("{pct}", String(t.savePct))}</span>}
        <span className="mt-1 text-xs font-bold underline-offset-4 group-hover:underline">{labels.buy}</span>
      </div>
    </Link>
  );
}
