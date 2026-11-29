import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CheckCircle2, XCircle } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { healthChecks } from "@/lib/health";
import { getViewer } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Status · biletzel" };
export const dynamic = "force-dynamic";

// Spec section 10 — if something breaks during evaluation, this page says what.
export default async function StatusPage() {
  const [t, viewer, checks] = await Promise.all([getTranslations("status"), getViewer(), healthChecks()]);
  const allOk = checks.every((c) => c.ok);
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="py-8">
        <h1 className="font-display text-3xl font-bold">{t("title")}</h1>
        <p className={cn("mt-3 inline-flex rounded-full px-4 py-1.5 text-sm font-semibold", allOk ? "bg-accent/15 text-accent" : "bg-warning/15 text-warning")}>
          {allOk ? t("allOk") : t("degraded")}
        </p>
        <ul className="mt-6 space-y-3">
          {checks.map((c) => (
            <li key={c.name} className="flex items-center justify-between gap-4 rounded-card border border-line bg-surface p-4">
              <span className="flex items-center gap-3">
                {c.ok ? <CheckCircle2 className="size-6 text-accent" aria-hidden /> : <XCircle className="size-6 text-danger" aria-hidden />}
                <span>
                  <span className="block font-semibold">{t(`names.${c.name}`)}</span>
                  <span className="block text-xs text-muted">{c.detail}</span>
                </span>
              </span>
              <span className="text-sm tabular-nums text-muted">{c.ms} ms</span>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-muted">{t("checkedAt", { time: new Date().toISOString().replace("T", " ").slice(0, 19) })} UTC</p>
      </main>
    </div>
  );
}
