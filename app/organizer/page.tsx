import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Gauge, ScanLine, Sparkles } from "lucide-react";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { OrgNav } from "@/components/org-nav";
import { SiteHeader } from "@/components/site-header";
import { requestArtist } from "@/app/organizer/tools-actions";
import { formatEventDate, formatMoney, formatNumber } from "@/lib/format";
import { createClient, getViewer } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type EventRow = {
  id: string;
  title: string;
  slug: string;
  status: "draft" | "published" | "on_sale" | "sold_out" | "ended" | "canceled";
  starts_at: string;
  currency: string;
  venues: { name: string; city: string } | null;
  ticket_types: { price_cents: number; quantity_total: number; quantity_sold: number }[];
};

const STATUS_STYLE: Record<EventRow["status"], string> = {
  draft: "bg-surface-2 text-muted",
  published: "bg-warning/15 text-warning",
  on_sale: "bg-accent/15 text-accent",
  sold_out: "bg-danger/15 text-danger",
  ended: "bg-surface-2 text-muted",
  canceled: "bg-danger/15 text-danger",
};

// D0: the organizer's event list. Everything is read as the signed-in organizer, so RLS
// guarantees only their own events (including drafts) come back.
export default async function OrganizerHome({ searchParams }: { searchParams: Promise<{ canceled?: string }> }) {
  const [t, locale, viewer, { canceled }] = await Promise.all([getTranslations("organizer"), getLocale(), getViewer(), searchParams]);

  if (!viewer || viewer.role !== "organizer") {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 pb-10 pt-5 sm:px-8">
        <SiteHeader viewer={viewer} />
        <main className="flex flex-1 flex-col items-start justify-center gap-4 py-14">
          <h1 className="font-poster text-5xl font-black leading-none">{t("notOrganizer")}</h1>
          <p className="text-muted">{t("signInPrompt")}</p>
          <DemoLoginButtons only="organizer" next="/organizer" />
        </main>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: org } = await supabase.from("organizers").select("id, name").eq("owner_id", viewer.id).single();
  const { data: events } = await supabase
    .from("events")
    .select("id, title, slug, status, starts_at, currency, venues(name, city), ticket_types(price_cents, quantity_total, quantity_sold)")
    .eq("organizer_id", org?.id ?? "00000000-0000-0000-0000-000000000000")
    .order("starts_at", { ascending: false })
    .returns<EventRow[]>();

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-10 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <OrgNav current="events" />
      <main className="py-10">
        {canceled && (
          <p role="status" className="mb-6 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">{t("canceledNotice", { title: canceled })}</p>
        )}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-poster text-5xl font-black leading-none">{t("title")}</h1>
            <p className="mt-1 text-muted">{t(viewer.isDemo ? "subtitle" : "subtitleOwn", { name: org?.name ?? viewer.displayName })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/organizer/new" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-accent-fg">
              <Sparkles className="size-4" aria-hidden /> {t("newEvent")}
            </Link>
            <Link href="/control-room" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-5 font-medium hover:bg-surface">
              <Gauge className="size-4" aria-hidden /> {t("simulate")}
            </Link>
            <Link href="/scan" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-5 font-medium hover:bg-surface">
              <ScanLine className="size-4" aria-hidden /> {t("scan")}
            </Link>
          </div>
        </div>

        {(events ?? []).length === 0 ? (
          <section className="mt-8 rounded-card border border-dashed border-line p-8 text-center sm:p-12">
            <Sparkles className="mx-auto size-8 text-accent" aria-hidden />
            <h2 className="mt-4 font-display text-2xl font-bold">{t("emptyTitle")}</h2>
            <p className="mx-auto mt-2 max-w-lg text-muted">{t("emptyText")}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link href="/organizer/new" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg">
                <Sparkles className="size-4" aria-hidden /> {t("emptyCta")}
              </Link>
              <Link href="/control-room" className="inline-flex min-h-12 items-center gap-2 rounded-full border border-line px-6 font-medium hover:bg-surface">
                <Gauge className="size-4" aria-hidden /> {t("emptyDemo")}
              </Link>
            </div>
          </section>
        ) : (
        <>
        {/* Phones: one card per event instead of a table that scrolls sideways */}
        <ul className="mt-8 space-y-3 md:hidden">
          {(events ?? []).map((e) => {
            const sold = e.ticket_types.reduce((s, tt) => s + tt.quantity_sold, 0);
            const total = e.ticket_types.reduce((s, tt) => s + tt.quantity_total, 0);
            const revenue = e.ticket_types.reduce((s, tt) => s + tt.quantity_sold * tt.price_cents, 0);
            const pct = total ? Math.round((sold / total) * 100) : 0;
            return (
              <li key={e.id}>
                <Link href={`/organizer/events/${e.id}`} className="block rounded-card border border-line bg-surface p-4 hover:border-fg/30">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold">{e.title}</p>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_STYLE[e.status])}>{t(`status.${e.status}`)}</span>
                  </div>
                  <p className="text-xs text-muted">{formatEventDate(e.starts_at, locale, e.venues?.city)} · {e.venues?.city}</p>
                  <div className="mt-3 flex items-end justify-between gap-3 text-sm tabular-nums">
                    <span>
                      {formatNumber(sold, locale)} / {formatNumber(total, locale)}
                      <span className="mt-1.5 block h-1.5 w-28 overflow-hidden rounded-full bg-surface-2">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                    <span className="font-semibold">{formatMoney(revenue, e.currency, locale)}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-8 hidden overflow-x-auto rounded-card border border-line md:block">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-surface text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">{t("colEvent")}</th>
                <th className="px-4 py-3 font-medium">{t("colDate")}</th>
                <th className="px-4 py-3 font-medium">{t("colStatus")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("colSold")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("colRevenue")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(events ?? []).map((e) => {
                const sold = e.ticket_types.reduce((s, tt) => s + tt.quantity_sold, 0);
                const total = e.ticket_types.reduce((s, tt) => s + tt.quantity_total, 0);
                const revenue = e.ticket_types.reduce((s, tt) => s + tt.quantity_sold * tt.price_cents, 0);
                const pct = total ? Math.round((sold / total) * 100) : 0;
                return (
                  <tr key={e.id} className="hover:bg-surface/60">
                    <td className="px-4 py-4">
                      <Link href={`/organizer/events/${e.id}`} className="font-semibold text-fg underline-offset-4 hover:text-accent hover:underline">
                        {e.title}
                      </Link>
                      <div className="text-xs text-muted">
                        {e.venues?.name}, {e.venues?.city}
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">{formatEventDate(e.starts_at, locale, e.venues?.city)}</td>
                    <td className="px-4 py-4">
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", STATUS_STYLE[e.status])}>
                        {t(`status.${e.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      {formatNumber(sold, locale)} / {formatNumber(total, locale)}
                      <div className="ml-auto mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">{formatMoney(revenue, e.currency, locale)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
        )}
        {/* Artists are added by biletzel: ask for one that isn't on the platform yet */}
        <section className="mt-12 rounded-card border border-line bg-surface p-5">
          <h2 className="font-display text-lg font-bold">{t("requestArtist")}</h2>
          <p className="mt-1 text-sm text-muted">{t("requestArtistText")}</p>
          <form action={requestArtist} className="mt-4 flex flex-wrap gap-2">
            <input name="name" required minLength={2} maxLength={80} placeholder={t("artistName")} aria-label={t("artistName")} className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-3" />
            <input name="note" maxLength={300} placeholder={t("artistNote")} aria-label={t("artistNote")} className="min-h-11 flex-[2] rounded-xl border border-line bg-bg px-3" />
            <button type="submit" className="min-h-11 rounded-full border border-line px-5 text-sm font-semibold hover:border-accent">{t("send")}</button>
          </form>
        </section>
      </main>
    </div>
  );
}
