import { getTranslations } from "next-intl/server";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { GateScanner } from "@/components/gate-scanner";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/supabase/server";

// Section 9 (if time): organizer gate scanner.
export default async function ScanPage() {
  const [t, viewer] = await Promise.all([getTranslations("scan"), getViewer()]);
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <header className="py-8">
        <h1 className="font-poster text-5xl font-black leading-none">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("intro")}</p>
        <p className="mt-2 text-xs text-muted">{t("demoNote")}</p>
      </header>
      {viewer?.role === "organizer" || viewer?.role === "staff" ? (
        <GateScanner />
      ) : (
        <div className="space-y-4">
          <p>{t("signIn")}</p>
          <DemoLoginButtons only="organizer" next="/scan" />
        </div>
      )}
    </div>
  );
}
