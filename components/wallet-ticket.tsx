"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { QrCode } from "lucide-react";
import { TicketQr } from "@/components/ticket-qr";
import { WalletActions, type WalletState } from "@/components/wallet-actions";
import { cn } from "@/lib/utils";

export type WalletTicketData = {
  id: string;
  slug: string;
  title: string;
  when: string;
  place: string;
  typeName: string;
  seq: number;
  cover: string | null;
  /** Upcoming and valid: it can be shown at the gate. */
  usable: boolean;
};

/**
 * A ticket in "My tickets": printed card stock with a stub. The stub's button opens the
 * rotating QR right under the ticket, the way you'd pull a ticket out at the door.
 */
export type InstalmentBadge = { title: string; note: string; paid: number; of: number; defaulted: boolean };

export function WalletTicket({
  ticket,
  defaultOpen = false,
  labels,
  wallet,
  instalments,
}: {
  ticket: WalletTicketData;
  defaultOpen?: boolean;
  labels: { showQr: string; hideQr: string; no: string };
  wallet?: WalletState;
  /** Bought in instalments and not fully paid: held, no QR until the last instalment. */
  instalments?: InstalmentBadge;
}) {
  // On the market, sent as a gift or still being paid off: the QR stays closed.
  const locked = Boolean(wallet?.listing || wallet?.gift || instalments);
  const showQr = ticket.usable && !locked;
  const [open, setOpen] = useState(defaultOpen && showQr);
  const panelId = `qr-${ticket.id}`;

  return (
    <li className={cn(!ticket.usable && "opacity-60 grayscale")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-[22px]">
        <Link href={`/e/${ticket.slug}`} className="relative flex min-w-0 gap-4 bg-paper p-3 pr-5 text-ink">
          <div className="relative hidden aspect-square w-24 shrink-0 overflow-hidden rounded-2xl sm:block">
            {ticket.cover && <Image src={ticket.cover} alt="" fill sizes="96px" className="object-cover" />}
          </div>
          <div className="min-w-0 self-center py-1">
            <p className="text-xs font-semibold text-ink/60">{ticket.when}</p>
            <p className="truncate font-poster text-2xl font-black leading-tight sm:text-3xl">{ticket.title}</p>
            <p className="truncate text-sm text-ink/70">
              {ticket.typeName} · {ticket.place}
            </p>
          </div>
          {/* Perforation with notches on the edge the stub tears from */}
          <span aria-hidden className="absolute inset-y-3 right-0 border-r-2 border-dashed border-ink/30" />
          <span aria-hidden className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-bg" />
          <span aria-hidden className="absolute -bottom-2.5 -right-2.5 size-5 rounded-full bg-bg" />
        </Link>
        <div className={cn("flex w-24 flex-col items-center justify-center gap-1 px-2 py-3 sm:w-28", ticket.usable ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted")}>
          <span className="text-[11px] font-semibold opacity-70">{labels.no}</span>
          <span className="font-poster text-3xl font-black tabular-nums leading-none">{ticket.seq}</span>
          {showQr && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={panelId}
              aria-label={open ? labels.hideQr : labels.showQr}
              title={open ? labels.hideQr : labels.showQr}
              className="mt-1 grid size-10 place-items-center rounded-full bg-accent-fg text-accent transition-transform active:scale-90"
            >
              <QrCode className="size-5" aria-hidden />
            </button>
          )}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open && showQr && (
          <motion.div
            id={panelId}
            key="qr"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 34 }}
            className="overflow-hidden"
          >
            <div className="pt-4">
              <TicketQr ticketId={ticket.id} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {instalments && (
        <div className={cn("mt-2 rounded-2xl border px-4 py-3 text-sm", instalments.defaulted ? "border-danger/40 bg-danger/10" : "border-warning/40 bg-warning/10")}>
          <p className="font-semibold">{instalments.title}</p>
          {!instalments.defaulted && (
            <div className="mt-2 flex gap-1" aria-hidden>
              {Array.from({ length: instalments.of }, (_, i) => (
                <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < instalments.paid ? "bg-accent" : "bg-fg/15")} />
              ))}
            </div>
          )}
          {instalments.note && <p className="mt-1.5 text-muted">{instalments.note}</p>}
        </div>
      )}
      {wallet && <WalletActions s={wallet} />}
    </li>
  );
}
