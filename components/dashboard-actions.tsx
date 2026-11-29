"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { openNextWave, sendReminder, setFutureWavePrice, updateLaunchSettings } from "@/app/organizer/events/[id]/actions";

function useAction() {
  const t = useTranslations("dashboard");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message: string }>) =>
    start(async () => {
      const r = await fn();
      const [key, count] = r.message.split(":");
      setMsg(t.has(`msg.${key}`) ? t(`msg.${key}`, { count: count ?? "" }) : r.message);
    });
  return { pending, msg, run, t };
}

const btn = "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium hover:border-accent disabled:opacity-50";

export function OpenNextWaveButton({ eventId }: { eventId: string }) {
  const { pending, msg, run, t } = useAction();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={btn} disabled={pending} onClick={() => run(() => openNextWave(eventId))}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} {t("openNext")}
      </button>
      {msg && <span className="text-xs text-muted" role="status">{msg}</span>}
    </span>
  );
}

export function FuturePriceForm({ eventId, ticketTypeId, price }: { eventId: string; ticketTypeId: string; price: number }) {
  const { pending, msg, run, t } = useAction();
  const [value, setValue] = useState(price);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <input type="number" min={1} value={value} onChange={(e) => setValue(Number(e.target.value))} className="min-h-10 w-24 rounded-lg border border-line bg-bg px-2 text-sm" aria-label={t("setPrice")} />
      <button type="button" className={btn} disabled={pending} onClick={() => run(() => setFutureWavePrice(eventId, ticketTypeId, value))}>
        {t("setPrice")}
      </button>
      {msg && <span className="text-xs text-muted" role="status">{msg}</span>}
    </span>
  );
}

export function RecommendationActions({ kind, eventId, slug, nextTypeId, nextPrice, rate }: { kind: string; eventId: string; slug: string; nextTypeId?: string; nextPrice?: number; rate: number }) {
  const { pending, msg, run, t } = useAction();
  const [demo, setDemo] = useState<string | null>(null);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {kind === "open_next_wave" && (
        <>
          <button type="button" className={btn} disabled={pending} onClick={() => run(() => openNextWave(eventId))}>{t("act.open_next_wave")}</button>
          {nextTypeId && nextPrice && (
            <button type="button" className={btn} disabled={pending} onClick={() => run(() => setFutureWavePrice(eventId, nextTypeId, Math.round(nextPrice * 1.1)))}>{t("act.raise")}</button>
          )}
        </>
      )}
      {kind === "send_reminder" && <button type="button" className={btn} disabled={pending} onClick={() => run(() => sendReminder(eventId))}>{t("act.send_reminder")}</button>}
      {kind === "add_date" && <button type="button" className={btn} onClick={() => setDemo(t("addDateDemo"))}>{t("act.add_date")}</button>}
      {kind === "simulate" && <Link href={`/control-room?event=${slug}&rate=${rate}`} className={btn}>{t("act.simulate")}</Link>}
      {(msg || demo) && <span className="text-xs text-muted" role="status">{msg ?? demo}</span>}
    </div>
  );
}

export function LaunchSettingsForm({ eventId, slug, rate, max, presale }: { eventId: string; slug: string; rate: number; max: number; presale: boolean }) {
  const { pending, msg, run, t } = useAction();
  return (
    <form action={(fd) => run(() => updateLaunchSettings(eventId, fd))} className="space-y-3">
      <label className="block text-sm">
        <span className="text-muted">{t("rate")}</span>
        <input name="rate" type="number" min={50} max={20000} defaultValue={rate} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3" />
      </label>
      <label className="block text-sm">
        <span className="text-muted">{t("max")}</span>
        <input name="max" type="number" min={1} max={10} defaultValue={max} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3" />
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input name="presale" type="checkbox" defaultChecked={presale} className="size-5 accent-[var(--color-accent)]" /> {t("presale")}
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg disabled:opacity-60">{t("save")}</button>
        <Link href={`/control-room?event=${slug}&rate=${rate}`} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 font-medium hover:bg-surface">{t("simulate")}</Link>
      </div>
      {msg && <p className="text-xs text-muted" role="status">{msg}</p>}
    </form>
  );
}
