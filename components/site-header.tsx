import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BellRing, LayoutDashboard, LogOut, Ticket, User, X } from "lucide-react";
import { redis } from "@/lib/redis";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { dismissReminder } from "@/app/actions/reminders";
import { dueReminder } from "@/lib/reminders";
import { Logo } from "@/components/logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import type { Viewer } from "@/lib/supabase/server";

function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** In-app banner (spec B3.3): a waitlist ticket is reserved for this fan. */
async function OfferBanner({ viewer }: { viewer: Viewer }) {
  const t = await getTranslations("banner");
  const supabase = await createClient();
  const { data } = await supabase
    .from("waitlist_entries")
    .select("reservation_id, offered_until, events(title, slug)")
    .eq("user_id", viewer.id)
    .eq("status", "offered")
    .gt("offered_until", new Date().toISOString())
    .limit(1);
  const offer = data?.[0] as unknown as { reservation_id: string; events: { title: string; slug: string } | null } | undefined;
  if (!offer?.events) return null;
  return (
    <p role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent bg-accent/10 p-3 text-sm font-medium">
      <span className="flex items-center gap-2">
        <BellRing className="size-4 text-accent" aria-hidden /> {t("offer", { title: offer.events.title })}
      </span>
      <Link href={`/e/${offer.events.slug}/checkout?res=${offer.reservation_id}`} className="min-h-10 rounded-full bg-accent px-4 py-2 font-semibold text-accent-fg">
        {t("pay")}
      </Link>
    </p>
  );
}

/** "Notify me" / organizer reminder: the sale this viewer was waiting for has opened. */
async function ReminderBanner({ viewer }: { viewer: Viewer }) {
  const due = await dueReminder(viewer.id);
  if (!due?.events) return null;
  const t = await getTranslations("banner");
  return (
    <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent bg-accent/10 p-3 text-sm font-medium">
      <span className="flex items-center gap-2">
        <BellRing className="size-4 text-accent" aria-hidden />
        {t(due.source === "organizer" ? "reminderOrganizer" : due.source === "artist" ? "reminderArtist" : "reminderSale", { title: due.events.title })}
      </span>
      <span className="flex items-center gap-2">
        <Link href={`/e/${due.events.slug}`} className="min-h-10 rounded-full bg-accent px-4 py-2 font-semibold text-accent-fg">
          {t("reminderOpen")}
        </Link>
        <form action={dismissReminder}>
          <input type="hidden" name="eventId" value={due.event_id} />
          <button type="submit" aria-label={t("reminderDismiss")} title={t("reminderDismiss")} className="hit-44 grid size-10 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg">
            <X className="size-4" aria-hidden />
          </button>
        </form>
      </span>
    </div>
  );
}

export async function SiteHeader({ viewer }: { viewer: Viewer | null }) {
  // "Online now" for the admin panel: a 5-minute presence key per signed-in user.
  if (viewer && redis) void redis.set(`online:${viewer.id}`, Date.now(), { ex: 300 }).catch(() => null);
  return (
    <>
      <HeaderBar viewer={viewer} />
      {viewer && viewer.role === "fan" && <OfferBanner viewer={viewer} />}
      {viewer && <ReminderBanner viewer={viewer} />}
    </>
  );
}

async function HeaderBar({ viewer }: { viewer: Viewer | null }) {
  const [t, tn] = await Promise.all([getTranslations("auth"), getTranslations("nav")]);
  return (
    <header className="flex items-center justify-between gap-3">
      <Link href="/" aria-label="biletzel" className="rounded-lg">
        <Logo withSlogan />
      </Link>
      <div className="flex items-center gap-2">
        {/* Discovery links for everyone, from tablets up (phones have the bottom bar) */}
        <Link href="/market" className="hit-44 hidden min-h-10 items-center rounded-full px-3 text-sm font-medium text-muted hover:bg-surface hover:text-fg lg:inline-flex">
          {tn("market")}
        </Link>
        <Link href="/artisti" className="hit-44 hidden min-h-10 items-center rounded-full px-3 text-sm font-medium text-muted hover:bg-surface hover:text-fg lg:inline-flex">
          {tn("artists")}
        </Link>
        <LocaleSwitcher />
        {!viewer && (
          <>
            <Link href="/pro" className="hit-44 hidden min-h-10 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-fg sm:inline-flex">
              {t("areOrganizer")}
            </Link>
            <Link href="/login" className="hit-44 inline-flex min-h-10 items-center whitespace-nowrap rounded-full bg-accent px-3 text-sm font-semibold text-accent-fg hover:brightness-95 sm:px-4">
              <span className="sm:hidden">{t("loginShort")}</span>
              <span className="hidden sm:inline">{t("loginSignup")}</span>
            </Link>
          </>
        )}
        {viewer && (
          <div className="flex items-center gap-2">
            {/* Phones get these in the bottom navigation; from tablets up they live here. */}
            <Link href="/tickets" className="hit-44 hidden min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted hover:bg-surface hover:text-fg md:inline-flex">
              <Ticket className="size-4" aria-hidden />
              {tn("tickets")}
            </Link>
            <Link href="/me" className="hit-44 hidden min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted hover:bg-surface hover:text-fg md:inline-flex">
              <User className="size-4" aria-hidden />
              {tn("profile")}
            </Link>
            {viewer.role === "admin" && (
              <Link
                href="/admin"
                className="hit-44 hidden min-h-10 items-center gap-1.5 rounded-full border border-accent/50 px-3 text-sm font-medium text-accent hover:bg-surface sm:inline-flex"
              >
                <LayoutDashboard className="size-4" aria-hidden />
                {t("adminPanel")}
              </Link>
            )}
            {viewer.role === "organizer" && (
              <Link
                href="/organizer"
                className="hit-44 hidden min-h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium hover:bg-surface sm:inline-flex"
              >
                <LayoutDashboard className="size-4" aria-hidden />
                {t("organizerDashboard")}
              </Link>
            )}
            <span
              title={t("signedInAs", { name: viewer.displayName })}
              className="relative grid size-10 place-items-center rounded-full bg-surface-2 text-sm font-bold"
            >
              {initials(viewer.displayName) || "?"}
              {viewer.isDemo && (
                <span className="absolute -bottom-1 -right-1 rounded-full bg-accent px-1.5 text-[11px] font-bold leading-4 text-accent-fg">
                  {t("demoBadge")}
                </span>
              )}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                aria-label={t("signOut")}
                title={t("signOut")}
                className="hit-44 grid size-10 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg"
              >
                <LogOut className="size-5" aria-hidden />
              </button>
            </form>
          </div>
        )}
      </div>
    </header>
  );
}
