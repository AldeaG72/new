"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { motion } from "framer-motion";
import { RollingNumber } from "@/components/motion/rolling-number";
import { Loader2, ShieldCheck, Users } from "lucide-react";
import { Countdown } from "@/components/countdown";
import { formatNumber } from "@/lib/format";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: { sitekey: string; callback: (t: string) => void; "error-callback"?: () => void }) => string;
      reset: (id?: string) => void;
    };
  }
}

type Status =
  | { stage: "waiting_room"; inRoom: boolean; launchAt: number }
  | { stage: "closed"; launchAt: number }
  | { stage: "not_joined"; launchAt: number }
  | { stage: "in_line" | "admitted"; position: number; ahead: number; etaSeconds: number | null; admittedUpTo: number; total: number; ratePerMin: number; launchAt: number };

/** A3 — queue screen: invisible Turnstile, join, then poll every 3 s until admitted. */
export function QueueClient({ eventId, slug, siteKey, next, virtualCount }: { eventId: string; slug: string; siteKey: string; next: string; virtualCount: number }) {
  const t = useTranslations("queue");
  const locale = useLocale();
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const joinedFor = useRef<number | null>(null);

  // Join with a fresh Turnstile token whenever we are not yet in this cycle's line / room.
  async function join() {
    if (joining) return;
    setJoining(true);
    try {
      const token = await getTurnstileToken(siteKey, box.current!);
      const res = await fetch("/api/queue/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId, turnstileToken: token, website: "" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "generic");
      joinedFor.current = data.launchAt;
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setJoining(false);
    }
  }

  useEffect(() => {
    let alive = true;
    async function poll() {
      const res = await fetch(`/api/queue/status?eventId=${eventId}`, { cache: "no-store" });
      const data = (await res.json()) as Status;
      if (!alive) return;
      setStatus(data);
      const needsJoin = (data.stage === "waiting_room" && !data.inRoom) || data.stage === "not_joined";
      if (needsJoin && joinedFor.current !== data.launchAt) await join();
      if (data.stage === "admitted") setTimeout(() => router.replace(next), 1100);
    }
    void poll();
    const id = setInterval(poll, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  const inLine = status && (status.stage === "in_line" || status.stage === "admitted") ? status : null;
  const progress = inLine ? Math.min(1, inLine.admittedUpTo / Math.max(1, inLine.position)) : 0;

  return (
    <div className="mt-6 space-y-5">
      <div ref={box} className="hidden" />
      <p className="flex items-start gap-2 rounded-card border border-line bg-surface p-4 text-sm">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden /> {t("rules")}
      </p>

      {!status || joining ? (
        <p className="flex items-center gap-2 text-muted" aria-live="polite">
          <Loader2 className="size-5 animate-spin" aria-hidden /> {t("joining")}
        </p>
      ) : status.stage === "waiting_room" ? (
        <section className="rounded-card border border-accent/40 bg-accent/10 p-6 text-center">
          <h2 className="font-display text-2xl font-bold">{t("waitingRoom")}</h2>
          <p className="mt-1 text-muted">{t("waitingText")}</p>
          <p className="mt-4 text-sm text-muted">{t("startsIn")}</p>
          <p className="font-display text-4xl font-bold text-accent">
            <Countdown to={new Date(status.launchAt).toISOString()} onDoneReload={false} />
          </p>
        </section>
      ) : status.stage === "closed" ? (
        <section className="rounded-card border border-line bg-surface p-6 text-center">
          <p className="text-muted">{t("closed")}</p>
          <p className="font-display text-4xl font-bold text-accent">
            <Countdown to={new Date(status.launchAt).toISOString()} onDoneReload={false} />
          </p>
        </section>
      ) : inLine ? (
        <section className="rounded-card border border-line bg-surface p-6" aria-live="polite">
          {inLine.stage === "admitted" ? (
            // The door stamp: lands hard, slightly crooked, like an ink stamp on a ticket.
            <div className="grid place-items-center py-4">
              <motion.p
                initial={{ scale: 1.8, rotate: -14, opacity: 0 }}
                animate={{ scale: 1, rotate: -6, opacity: 1 }}
                transition={{ type: "spring", stiffness: 520, damping: 22 }}
                className="rounded-xl border-4 border-accent px-6 py-2 text-center font-poster text-4xl font-black text-accent"
              >
                {t("admitted")}
              </motion.p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted">{t("position")}</p>
              <p className="font-poster text-7xl font-black tabular-nums">#{formatNumber(inLine.position, locale)}</p>
              <p className="mt-2 font-medium">
                <RollingNumber value={inLine.ahead}>{t("ahead", { count: inLine.ahead })}</RollingNumber>
              </p>
              <p className="text-sm text-muted">
                {t("eta")}: {t("etaValue", { min: Math.floor((inLine.etaSeconds ?? 0) / 60) })}
              </p>
            </>
          )}
          <div className="mt-5 h-3 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <motion.div className="h-full rounded-full bg-accent" animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.6 }} />
          </div>
          <p className="mt-2 text-xs text-muted">{t("rate", { rate: formatNumber(inLine.ratePerMin, locale) })}</p>
        </section>
      ) : null}

      {error && <p role="alert" className="text-sm text-danger">{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.generic")}</p>}

      <p className="flex items-start gap-2 text-xs text-muted">
        <Users className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {t("virtual", { count: formatNumber(virtualCount, locale) })}
      </p>
      <Link href={`/e/${slug}`} className="inline-block text-sm text-accent hover:underline">
        {t("back")}
      </Link>
    </div>
  );
}

let scriptPromise: Promise<void> | null = null;
function loadTurnstile() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("bot_check_failed"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

async function getTurnstileToken(siteKey: string, el: HTMLElement): Promise<string> {
  await loadTurnstile();
  return new Promise((resolve, reject) => {
    el.innerHTML = "";
    const holder = document.createElement("div");
    el.appendChild(holder);
    window.turnstile!.render(holder, { sitekey: siteKey, callback: resolve, "error-callback": () => reject(new Error("bot_check_failed")) });
  });
}
