import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CircleAlert, Gauge, LayoutDashboard, ShieldCheck, Sparkles } from "lucide-react";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { SiteHeader } from "@/components/site-header";
import { createClient, getViewer, type Viewer } from "@/lib/supabase/server";

// Landing + demo entry. The personal feed replaces the welcome card in step 4.
export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [t, ta, viewer, { error }] = await Promise.all([
    getTranslations("landing"),
    getTranslations("auth"),
    getViewer(),
    searchParams,
  ]);

  const pillars = [
    { icon: ShieldCheck, title: t("pillarFans"), text: t("pillarFansText") },
    { icon: Sparkles, title: t("pillarAi"), text: t("pillarAiText") },
    { icon: Gauge, title: t("pillarScale"), text: t("pillarScaleText") },
  ];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 pb-10 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />

      <main className="flex flex-1 flex-col justify-center py-14">
        {error && (
          <p role="alert" className="mb-6 flex items-start gap-2 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {error === "rate_limited" ? ta("errorRateLimited") : ta("errorDemoUnavailable")}
          </p>
        )}

        <p className="mb-4 inline-flex w-fit rounded-full border border-line px-3 py-1 text-xs font-medium text-muted">
          {t("eyebrow")}
        </p>
        <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-balance sm:text-6xl">
          {t("headline")}
        </h1>
        <p className="mt-5 max-w-2xl text-base text-muted text-pretty sm:text-lg">{t("sub")}</p>

        <div className="mt-8">
          {viewer ? <SignedIn viewer={viewer} /> : (
            <>
              <DemoLoginButtons />
              <p className="mt-3 max-w-xl text-sm text-muted">{ta("demoFanNote")}</p>
            </>
          )}
        </div>

        <ul className="mt-14 grid gap-3 sm:grid-cols-3">
          {pillars.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-card border border-line bg-surface p-5">
              <Icon className="mb-3 size-6 text-accent" aria-hidden />
              <h2 className="font-display text-lg font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}

async function SignedIn({ viewer }: { viewer: Viewer }) {
  const [t, ta] = await Promise.all([getTranslations("welcome"), getTranslations("auth")]);

  if (viewer.role === "organizer") {
    return (
      <Link
        href="/organizer"
        className="inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg hover:brightness-95"
      >
        <LayoutDashboard className="size-5" aria-hidden />
        {ta("organizerDashboard")}
      </Link>
    );
  }

  // Counts come through RLS as the signed-in fan: proof the session and policies work.
  const supabase = await createClient();
  const [tickets, friends, follows] = await Promise.all([
    supabase.from("tickets").select("id", { count: "exact", head: true }).eq("owner_id", viewer.id),
    supabase.from("friendships").select("friend_id", { count: "exact", head: true }).eq("user_id", viewer.id),
    supabase.from("follows").select("target_id", { count: "exact", head: true }).eq("user_id", viewer.id),
  ]);

  return (
    <div className="rounded-card border border-line bg-surface p-5">
      <h2 className="font-display text-xl font-semibold">{t("title", { name: viewer.displayName })}</h2>
      <ul className="mt-3 flex flex-wrap gap-2 text-sm">
        {[t("tickets", { count: tickets.count ?? 0 }), t("friends", { count: friends.count ?? 0 }), t("following", { count: follows.count ?? 0 })].map(
          (label) => (
            <li key={label} className="rounded-full bg-surface-2 px-3 py-1.5 font-medium">
              {label}
            </li>
          ),
        )}
      </ul>
      <p className="mt-3 text-sm text-muted">{t("feedSoon")}</p>
    </div>
  );
}
