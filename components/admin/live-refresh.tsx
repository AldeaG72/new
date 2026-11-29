"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Keeps a server-rendered report live: re-fetches it every few seconds while the tab is visible.
 * Filters and sorting in the table survive the refresh (only the rows change).
 */
export function LiveRefresh({ generatedAt, seconds = 15 }: { generatedAt: string; seconds?: number }) {
  const t = useTranslations("reports.ui");
  const locale = useLocale();
  const router = useRouter();
  const [on, setOn] = useState(true);

  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [on, router, seconds]);

  const time = new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(generatedAt));
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-3 pr-1 text-sm">
      <span className="relative flex size-2.5" aria-hidden>
        {on && <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />}
        <span className={cn("relative inline-flex size-2.5 rounded-full", on ? "bg-accent" : "bg-muted")} />
      </span>
      <span className="font-semibold">{on ? t("live") : t("paused")}</span>
      <span className="text-muted" aria-live="polite">{t("updated", { time })}</span>
      <button
        type="button"
        onClick={() => setOn((v) => !v)}
        aria-label={on ? t("pause") : t("resume")}
        className="grid size-8 place-items-center rounded-full hover:bg-bg"
      >
        {on ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
