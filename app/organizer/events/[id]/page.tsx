import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Lightbulb } from "lucide-react";
import { FuturePriceForm, LaunchSettingsForm, OpenNextWaveButton, RecommendationActions } from "@/components/dashboard-actions";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { LiveOrders } from "@/components/live-orders";
import { RollingNumber } from "@/components/motion/rolling-number";
import { SalesChart } from "@/components/sales-chart";
import { SiteHeader } from "@/components/site-header";
import { formatEventDate, formatMoney, formatNumber } from "@/lib/format";
import { loadDashboard } from "@/lib/organizer";
import { getViewer } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

// D2 — the event dashboard: KPIs, live sales chart, waves with actions, explainable
// recommendations and launch settings. Everything is read as the organizer through RLS.
export default async function EventDashboard({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ told?: string }> }) {
  const [{ id }, t, locale, viewer, sp] = await Promise.all([params, getTranslations("dashboard"), getLocale(), getViewer(), searchParams]);
  const told = Math.max(0, Number(sp.told) || 0);
  if (!viewer || viewer.role !== "organizer") {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-5xl px-5 pt-5 sm:px-8">
        <SiteHeader viewer={viewer} />
        <div className="py-14">
          <DemoLoginButtons only="organizer" next={`/organizer/events/${id}`} />
        </div>
      </div>
    );
  }
  const d = await loadDashboard(id, viewer);
  if (!d) notFound();
  const { event, venue, types, kpis } = d;
  const cur = event.currency;
  const next = types.filter((x) => x.wave !== null && d.currentWave !== null && x.wave > d.currentWave).sort((a, b) => a.wave! - b.wave!)[0];

  const stats = [
    // "key" changes when the figure changes, so a live order rolls the tile to its new value.
    { label: t("revenue"), key: kpis.revenue, value: formatMoney(kpis.revenue, cur, locale) },
    { label: t("sold"), key: kpis.sold, value: `${formatNumber(kpis.sold, locale)} / ${formatNumber(kpis.total, locale)}` },
    { label: t("pct"), key: Math.round(kpis.pct * 100), value: `${Math.round(kpis.pct * 100)}%` },
    { label: t("perHour"), key: kpis.perHour, value: formatNumber(kpis.perHour, locale) },
    { label: t("views"), key: kpis.views, value: formatNumber(kpis.views, locale) },
    { label: t("conversion"), key: Math.round(kpis.conversion * 1000), value: `${(kpis.conversion * 100).toFixed(1)}%` },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <header className="flex flex-wrap items-end justify-between gap-4 py-8">
        <div>
          <Link href="/organizer" className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
            <ArrowLeft className="size-4" aria-hidden /> {t("back")}
          </Link>
          {told > 0 && (
            <p role="status" className="mb-3 rounded-card border border-accent/40 bg-accent/10 px-4 py-2 text-sm font-medium">{t("artistFansTold", { count: told })}</p>
          )}
          <h1 className="font-poster text-5xl font-black leading-none">{event.title}</h1>
          <p className="text-muted">
            {formatEventDate(event.starts_at, locale, venue?.city)} · {venue?.name}, {venue?.city}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/organizer/events/${event.id}/edit`} className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm font-semibold hover:bg-surface">
            {t("editEvent")}
          </Link>
          <LiveOrders eventId={event.id} />
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-card border border-line bg-surface p-4">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="font-display text-2xl font-bold tabular-nums">
              <RollingNumber value={s.key}>{s.value}</RollingNumber>
            </p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 font-display text-lg font-bold">{t("chart")}</h2>
            {d.series.length ? <SalesChart series={d.series} types={types.map((x) => ({ id: x.id, name: x.name }))} /> : <p className="text-sm text-muted">{t("chartEmpty")}</p>}
          </section>

          <section className="rounded-card border border-line bg-surface p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">{t("waves")}</h2>
              {next && <OpenNextWaveButton eventId={event.id} />}
            </div>
            {/* Phones: one row per wave as a small card */}
            <ul className="space-y-2 md:hidden">
              {types.map((x) => {
                const state = d.states[x.id];
                return (
                  <li key={x.id} className="rounded-xl border border-line p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{x.name}</span>
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", state === "active" ? "bg-accent/15 text-accent" : state === "sold_out" ? "bg-danger/15 text-danger" : "bg-surface-2 text-muted")}>
                        {t(`state.${state}`)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-3 text-sm tabular-nums">
                      {state === "locked" && x.wave !== null ? (
                        <FuturePriceForm eventId={event.id} ticketTypeId={x.id} price={x.price_cents / 100} />
                      ) : (
                        <span>{formatMoney(x.price_cents, cur, locale)}</span>
                      )}
                      <span className="text-muted">
                        {formatNumber(x.quantity_sold, locale)} / {formatNumber(x.quantity_total, locale)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="py-2">{t("colType")}</th>
                    <th className="py-2">{t("colPrice")}</th>
                    <th className="py-2 text-right">{t("colSold")}</th>
                    <th className="py-2 text-right">{t("colStock")}</th>
                    <th className="py-2 pl-4">{t("colState")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {types.map((x) => {
                    const state = d.states[x.id];
                    return (
                      <tr key={x.id}>
                        <td className="py-3 font-medium">{x.name}</td>
                        <td className="py-3">
                          {state === "locked" && x.wave !== null ? (
                            <FuturePriceForm eventId={event.id} ticketTypeId={x.id} price={x.price_cents / 100} />
                          ) : (
                            formatMoney(x.price_cents, cur, locale)
                          )}
                        </td>
                        <td className="py-3 text-right tabular-nums">{formatNumber(x.quantity_sold, locale)}</td>
                        <td className="py-3 text-right tabular-nums">{formatNumber(x.quantity_total - x.quantity_sold, locale)}</td>
                        <td className="py-3 pl-4">
                          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", state === "active" ? "bg-accent/15 text-accent" : state === "sold_out" ? "bg-danger/15 text-danger" : "bg-surface-2 text-muted")}>
                            {t(`state.${state}`)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold">
              <Lightbulb className="size-5 text-accent" aria-hidden /> {t("recs")}
            </h2>
            {d.recs.length === 0 ? (
              <p className="text-sm text-muted">{t("noRecs")}</p>
            ) : (
              <ul className="space-y-4">
                {d.recs.map((r) => (
                  <li key={r.kind} className="rounded-xl border-l-2 border-accent bg-accent/5 p-3 text-sm">
                    {t(`rec.${r.kind}`, r as unknown as Record<string, number>)}
                    <RecommendationActions kind={r.kind} eventId={event.id} slug={event.slug} nextTypeId={next?.id} nextPrice={next ? next.price_cents / 100 : undefined} rate={event.queue_rate_per_min} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-card border border-line bg-surface p-5">
            <h2 className="mb-3 font-display text-lg font-bold">{t("settings")}</h2>
            <LaunchSettingsForm eventId={event.id} slug={event.slug} rate={event.queue_rate_per_min} max={event.max_per_order} presale={event.presale_followers} />
          </section>
        </aside>
      </div>
    </div>
  );
}
