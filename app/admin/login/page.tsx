import { getTranslations } from "next-intl/server";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/supabase/server";

export default async function AdminLogin() {
  const [t, viewer] = await Promise.all([getTranslations("admin"), getViewer()]);
  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="space-y-4 py-14">
        <h1 className="font-display text-3xl font-bold">{t("signIn")}</h1>
        <p className="max-w-xl text-muted">{t("signInText")}</p>
        <DemoLoginButtons only="admin" next="/admin" />
      </main>
    </div>
  );
}
