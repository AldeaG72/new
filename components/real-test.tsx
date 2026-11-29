"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Zap } from "lucide-react";

/** C4 — runs the real 200-request reservation test on production Redis. */
export function RealTest() {
  const t = useTranslations("control");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<string | null>(null);
  const [good, setGood] = useState<boolean | null>(null);

  async function run() {
    setBusy(true);
    try {
      const res = await fetch("/api/sandbox/test", { method: "POST" });
      const d = await res.json();
      if (res.status === 429) {
        setOut(t("realBusy", { s: d.retryInSeconds ?? 60 }));
        setGood(null);
      } else {
        setOut(t("realResult", { ok: d.ok, refused: d.refused, stock: d.finalStock, ms: d.ms }));
        setGood(d.ok === 50 && d.finalStock === 0);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-10 rounded-card border border-line bg-surface p-6">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold">
        <Zap className="size-5 text-accent" aria-hidden /> {t("realTitle")}
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-muted">{t("realText")}</p>
      <button type="button" onClick={() => void run()} disabled={busy} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg disabled:opacity-60">
        {busy && <Loader2 className="size-5 animate-spin" aria-hidden />} {busy ? t("realRunning") : t("realRun")}
      </button>
      {out && (
        <p role="status" className={`mt-4 rounded-card p-4 font-display text-lg font-bold ${good ? "bg-accent/15 text-accent" : "bg-surface-2"}`}>
          {out}
        </p>
      )}
    </section>
  );
}
