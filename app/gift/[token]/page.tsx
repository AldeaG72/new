import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Gift } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { formatEventDate } from "@/lib/format";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Un bilet pentru tine · biletzel" };
export const dynamic = "force-dynamic";

type Gift = {
  status: string;
  to_user: string | null;
  from_user: string;
  message: string | null;
  profiles: { display_name: string } | null;
  tickets: { ticket_types: { name: string; events: { title: string; starts_at: string; venues: { name: string; city: string } | null } | null } | null } | null;
};

async function claim(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/gift/${token}`)}`);
  const { error } = await createServiceClient().rpc("claim_gift", { p_user: viewer.id, p_token: token });
  if (error) redirect(`/gift/${token}?error=${["already_claimed", "cancelled", "self_gift", "not_found"].find((k) => error.message.includes(k)) ?? "failed"}`);
  redirect("/tickets");
}

/** The link a gift's recipient gets: see the ticket, sign in or create an account, claim it. */
export default async function GiftPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ token }, { error }, t, locale, viewer] = await Promise.all([params, searchParams, getTranslations("gift"), getLocale(), getViewer()]);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) notFound();
  const { data } = await createServiceClient()
    .from("ticket_gifts")
    .select("status, to_user, from_user, message, profiles!ticket_gifts_from_user_fkey(display_name), tickets(ticket_types(name, events(title, starts_at, venues(name, city))))")
    .eq("token", token)
    .maybeSingle();
  const g = data as unknown as Gift | null;
  if (!g) notFound();
  const ev = g.tickets?.ticket_types?.events;
  const next = `/gift/${token}`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="py-10">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent">
          <Gift className="size-4" aria-hidden /> {t("eyebrow", { name: g.profiles?.display_name ?? "" })}
        </p>
        {/* The present itself: the ticket, on card stock */}
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] overflow-hidden rounded-[22px]">
          <div className="relative bg-paper p-5 text-ink">
            <span aria-hidden className="absolute inset-y-3 right-0 border-r-2 border-dashed border-ink/30" />
            <span aria-hidden className="absolute -right-2.5 -top-2.5 size-5 rounded-full bg-bg" />
            <span aria-hidden className="absolute -bottom-2.5 -right-2.5 size-5 rounded-full bg-bg" />
            <p className="text-xs font-semibold text-ink/60">{ev ? formatEventDate(ev.starts_at, locale, ev.venues?.city) : ""}</p>
            <p className="font-poster text-4xl font-black leading-none">{ev?.title}</p>
            <p className="mt-1 text-sm text-ink/70">
              {g.tickets?.ticket_types?.name} · {[ev?.venues?.name, ev?.venues?.city].filter(Boolean).join(", ")}
            </p>
          </div>
          <div className="grid w-24 place-items-center bg-accent text-accent-fg">
            <Gift className="size-9" aria-hidden />
          </div>
        </div>
        {g.message && <blockquote className="mt-5 border-l-2 border-accent pl-4 text-lg">„{g.message}”</blockquote>}

        {error && <p role="alert" className="mt-5 rounded-card border border-danger/40 bg-danger/10 p-3 text-sm">{t(`errors.${error}`)}</p>}

        {g.status === "claimed" ? (
          <p className="mt-6 rounded-card border border-line bg-surface p-4">{g.to_user === viewer?.id ? t("yours") : t("taken")}</p>
        ) : g.status === "cancelled" ? (
          <p className="mt-6 rounded-card border border-line bg-surface p-4">{t("errors.cancelled")}</p>
        ) : viewer ? (
          <form action={claim} className="mt-6">
            <input type="hidden" name="token" value={token} />
            <button type="submit" className="inline-flex min-h-14 items-center rounded-full bg-accent px-7 font-semibold text-accent-fg transition-transform active:scale-[0.98]">
              {t("claim")}
            </button>
            <p className="mt-2 text-sm text-muted">{t("claimAs", { name: viewer.displayName })}</p>
          </form>
        ) : (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/login?mode=signup&next=${encodeURIComponent(next)}`} className="inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-fg">
              {t("signup")}
            </Link>
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="inline-flex min-h-12 items-center rounded-full border border-line px-6 font-semibold hover:bg-surface">
              {t("signin")}
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
