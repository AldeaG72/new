import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BottomNav } from "@/components/bottom-nav";
import { FullMarket } from "@/components/market-section";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Market · biletzel" };
export const dynamic = "force-dynamic";

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [t, viewer, sp] = await Promise.all([getTranslations("market"), getViewer(), searchParams]);
  return (
    <div className="mx-auto min-h-dvh w-full max-w-6xl px-5 pb-28 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="py-8">
        <h1 className="font-poster text-6xl font-black leading-none">{t("homeTitle")}</h1>
        <p className="mt-2 max-w-2xl text-muted">{t("pageText")}</p>
        <FullMarket query={(sp.q ?? "").slice(0, 80)} />
      </main>
      <BottomNav />
    </div>
  );
}
