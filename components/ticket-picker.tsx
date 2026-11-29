"use client";

import { useId, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Bell, BellRing, Lock, Minus, Plus } from "lucide-react";
import { motion } from "framer-motion";
import { toggleReminder } from "@/app/actions/reminders";
import { RollingNumber } from "@/components/motion/rolling-number";
import { Countdown } from "@/components/countdown";
import { remaining, waveStates, type WaveState } from "@/lib/engine/waves";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

type TT = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  currency: string;
  quantity_total: number;
  quantity_sold: number;
  wave: number | null;
  bundle_size?: number;
};

export type PickerPhase = "before_launch" | "on_sale" | "sold_out" | "past";

function NotifyButton({ on, label, hint }: { on: boolean; label: string; hint?: string }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button
        type="submit"
        disabled={pending}
        aria-pressed={on}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line font-medium hover:bg-surface disabled:opacity-60"
      >
        <motion.span
          key={String(on)}
          initial={false}
          animate={on ? { rotate: [0, -22, 18, -12, 6, 0] } : { rotate: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
          className="inline-grid origin-top"
        >
          {on ? <BellRing className="size-4 text-accent" aria-hidden /> : <Bell className="size-4" aria-hidden />}
        </motion.span>
        {label}
      </button>
      {hint && <p className="mt-1.5 text-center text-xs text-muted">{hint}</p>}
    </>
  );
}

/** A2 — ticket types by wave + quantity + the main button, which changes with the event state. */
export function TicketPicker({
  slug,
  phase,
  onsaleAt,
  maxPerOrder,
  types,
  queued = false,
  waitingRoom = false,
  eventId,
  reminded = false,
}: {
  eventId: string;
  /** The viewer asked to be told when the sale opens. */
  reminded?: boolean;
  slug: string;
  phase: PickerPhase;
  onsaleAt: string | null;
  maxPerOrder: number;
  types: TT[];
  /** Sale open with an active virtual queue → "Join the queue" instead of "Buy". */
  queued?: boolean;
  /** 15 minutes before a queued launch → "Enter the waiting room". */
  waitingRoom?: boolean;
}) {
  const t = useTranslations("event");
  const locale = useLocale();
  const uid = useId(); // the picker renders twice (mobile + desktop): keep their selection outlines apart
  const states = useMemo(() => waveStates(types), [types]);
  const firstActive = types.find((x) => states[x.id] === "active")?.id ?? null;
  const [selected, setSelected] = useState<string | null>(firstActive);
  const [qty, setQty] = useState(1);

  const sel = types.find((x) => x.id === selected) ?? null;
  // A pack counts as several tickets toward the per-order limit (always at least one pack).
  const perUnit = Math.max(1, sel?.bundle_size ?? 1);
  const maxQty = sel ? Math.min(Math.max(1, Math.floor(maxPerOrder / perUnit)), remaining(sel)) : maxPerOrder;
  const canPick = phase === "on_sale" || phase === "before_launch";

  return (
    <div className="space-y-3">
      <ul className="space-y-2" role="radiogroup" aria-label={t("selectTicket")}>
        {types.map((tt) => {
          const state: WaveState = states[tt.id];
          const disabled = state !== "active" || !canPick;
          const left = remaining(tt);
          return (
            <li key={tt.id}>
              <button
                type="button"
                role="radio"
                aria-checked={selected === tt.id}
                disabled={disabled}
                onClick={() => {
                  setSelected(tt.id);
                  setQty(1);
                }}
                className={cn(
                  "relative flex w-full items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 text-left transition-colors",
                  disabled ? "cursor-not-allowed opacity-60" : "hover:border-fg/40",
                )}
              >
                {selected === tt.id && !disabled && (
                  <motion.span
                    layoutId={`${uid}-selection`}
                    aria-hidden
                    className="pointer-events-none absolute -inset-px rounded-card border-2 border-accent bg-accent/[0.06]"
                    transition={{ type: "spring", stiffness: 480, damping: 36 }}
                  />
                )}
                <span className="relative min-w-0">
                  <span className={cn("block font-semibold", state === "sold_out" && "line-through")}>{tt.name}</span>
                  <span className="block text-xs text-muted">
                    {state === "locked" ? (
                      <span className="inline-flex items-center gap-1">
                        <Lock className="size-3" aria-hidden />
                        {t("waveLocked")}
                      </span>
                    ) : state === "sold_out" ? (
                      t("waveSoldOut")
                    ) : (
                      <>
                        {tt.description}
                        {left <= Math.max(20, tt.quantity_total * 0.1) && <> · {t("left", { count: left })}</>}
                      </>
                    )}
                  </span>
                </span>
                <span className={cn("relative shrink-0 font-display text-lg font-bold tabular-nums", state === "sold_out" && "line-through")}>
                  {formatMoney(tt.price_cents, tt.currency, locale)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {phase === "on_sale" && sel && (
        <div className="flex items-center justify-between rounded-card border border-line bg-surface p-3">
          <div>
            <p className="text-sm font-medium">{t("quantity")}</p>
            <p className="text-xs text-muted">{t("maxPerOrder", { count: maxPerOrder })}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="−"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              disabled={qty <= 1}
              className="grid size-11 place-items-center rounded-full border border-line disabled:opacity-40"
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <output aria-live="polite" className="w-8 text-center font-display text-lg font-bold tabular-nums">
              <RollingNumber value={qty} />
            </output>
            <button
              type="button"
              aria-label="+"
              onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
              disabled={qty >= maxQty}
              className="grid size-11 place-items-center rounded-full border border-line disabled:opacity-40"
            >
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}

      {phase === "on_sale" && sel && (
        <Link
          href={`/e/${slug}/${queued ? "queue" : "checkout"}?type=${sel.id}&qty=${qty}`}
          className="flex min-h-14 w-full items-center justify-between rounded-full bg-accent px-6 font-semibold text-accent-fg transition-transform hover:brightness-95 active:scale-[0.98]"
        >
          <span>{queued ? t("joinQueue") : t("buy")}</span>
          <RollingNumber value={sel.price_cents * qty}>{formatMoney(sel.price_cents * qty, sel.currency, locale)}</RollingNumber>
        </Link>
      )}

      {phase === "before_launch" && onsaleAt && (
        <div className="space-y-2">
          <div className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-surface-2 px-6 font-semibold">
            {t("launchIn")} <span className="font-display text-xl text-accent"><Countdown to={onsaleAt} /></span>
          </div>
          {waitingRoom && (
            <Link
              href={`/e/${slug}/queue${sel ? `?type=${sel.id}&qty=1` : ""}`}
              className="flex min-h-14 w-full items-center justify-center rounded-full bg-accent px-6 font-semibold text-accent-fg hover:brightness-95"
            >
              {t("enterWaitingRoom")}
            </Link>
          )}
          {/* Saved for the account (signed-out visitors are sent to sign in first). */}
          <form action={toggleReminder}>
            <input type="hidden" name="eventId" value={eventId} />
            <input type="hidden" name="slug" value={slug} />
            <NotifyButton on={reminded} label={reminded ? t("notifySet") : t("notify")} hint={reminded ? t("notifyHint") : undefined} />
          </form>
        </div>
      )}

      {phase === "sold_out" && (
        <Link
          href={`/e/${slug}/waitlist`}
          className="flex min-h-14 w-full items-center justify-center rounded-full bg-fg px-6 font-semibold text-bg hover:opacity-90"
        >
          {t("waitlist")}
        </Link>
      )}

      {phase === "past" && <p className="rounded-card bg-surface-2 p-4 text-center text-sm text-muted">{t("past")}</p>}
    </div>
  );
}
