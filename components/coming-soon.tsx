import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Construction } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/supabase/server";

/** Temporary screen for routes that later steps fill in (keeps every link working meanwhile). */
export async function ComingSoon({ messageKey }: { messageKey: "ticketsSoon" | "profileSoon" | "checkoutSoon" | "waitlistSoon" }) {
  const [t, viewer] = await Promise.all([getTranslations("pages"), getViewer()]);
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-28 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="flex flex-1 flex-col items-start justify-center gap-4">
        <Construction className="size-8 text-accent" aria-hidden />
        <p className="max-w-md text-lg">{t(messageKey)}</p>
        <Link href="/" className="text-sm font-medium text-accent hover:underline">
          {t("back")}
        </Link>
      </main>
      <BottomNav />
    </div>
  );
}
