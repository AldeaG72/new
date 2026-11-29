"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { browserClient } from "@/lib/supabase/browser";

/**
 * D2 — live updates: subscribes to this event's orders through Supabase Realtime (RLS lets
 * only the organizer see them). When an order turns paid, the dashboard refreshes in place.
 */
export function LiveOrders({ eventId }: { eventId: string }) {
  const t = useTranslations("dashboard");
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = browserClient();
    const channel = supabase
      .channel(`orders:${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `event_id=eq.${eventId}` }, (payload: { new: unknown }) => {
        const row = payload.new as { status?: string; total_cents?: number } | null;
        if (row?.status !== "paid") return;
        setToast(row.total_cents ?? 0);
        router.refresh();
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setToast(null), 5000);
      })
      .subscribe((status: string) => setConnected(status === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [eventId, router]);

  return (
    <>
      <span className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs font-medium" aria-live="polite">
        <span className={`size-2 rounded-full ${connected ? "animate-pulse bg-accent" : "bg-muted"}`} aria-hidden />
        {connected ? t("live") : t("connecting")}
      </span>
      <AnimatePresence>
        {toast !== null && (
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="fixed bottom-6 right-6 z-50 rounded-card border border-accent bg-surface px-5 py-3 font-semibold shadow-2xl"
          >
            {t("newOrder")}
          </motion.p>
        )}
      </AnimatePresence>
    </>
  );
}
