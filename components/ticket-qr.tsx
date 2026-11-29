"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { motion } from "framer-motion";
import { RefreshCw } from "lucide-react";

/** Big QR that re-signs itself every 30 seconds (a screenshot is useless within a minute). */
export function TicketQr({ ticketId }: { ticketId: string }) {
  const t = useTranslations("tickets");
  const [svg, setSvg] = useState<string | null>(null);
  const [validUntil, setValidUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    async function refresh() {
      try {
        const res = await fetch(`/api/tickets/${ticketId}/qr`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "error");
        const markup = await QRCode.toString(data.token, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0a0a0b", light: "#ffffff" } });
        if (cancelled) return;
        setSvg(markup);
        setValidUntil(data.validUntil);
        setError(null);
        timer = setTimeout(refresh, Math.max(1_000, data.validUntil - Date.now() + 200));
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
        timer = setTimeout(refresh, 5_000);
      }
    }
    void refresh();
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [ticketId]);

  const left = Math.max(0, validUntil - now);
  return (
    <div className="mx-auto w-full max-w-xs">
      <motion.div
        key={validUntil}
        initial={{ opacity: 0.4, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="aspect-square overflow-hidden rounded-2xl bg-white p-3"
        aria-label={t("qrLabel")}
        role="img"
      >
        {svg ? <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="size-full animate-pulse rounded-xl bg-neutral-200" />}
      </motion.div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${(left / 30_000) * 100}%` }} />
      </div>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
        <RefreshCw className="size-3.5" aria-hidden /> {error ? t("qrError") : t("qrHint")}
      </p>
    </div>
  );
}
