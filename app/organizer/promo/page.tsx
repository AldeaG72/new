import { getLocale, getTranslations } from "next-intl/server";
import { OrgNav } from "@/components/org-nav";
import { SiteHeader } from "@/components/site-header";
import { createOrgPromo, toggleOrgPromo } from "@/app/organizer/tools-actions";
import { formatMoney } from "@/lib/format";
import { requireOrganizer } from "@/lib/organizer-tools";
import { cn } from "@/lib/utils";

const field = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg focus:border-accent focus:outline-none";

export default async function OrgPromo({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { viewer, org, db } = await requireOrganizer("/organizer/promo");
  const [t, locale, { error }] = await Promise.all([getTranslations("orgTools"), getLocale(), searchParams]);
  const [{ data: promos }, { data: events }] = await Promise.all([
    db.from("promo_codes").select("id, code, kind, value, uses, max_uses, ends_at, active, events(title)").eq("organizer_id", org.id).order("created_at", { ascending: false }),
    db.from("events").select("id, title, currency").eq("organizer_id", org.id).in("status", ["published", "on_sale", "draft"]).order("starts_at"),
  ]);
  const cur = events?.[0]?.currency ?? "RON";
  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <OrgNav current="promo" />
      <h1 className="mt-8 font-poster text-5xl font-black leading-none">{t("promoTitle")}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t("promoText")}</p>

      <form action={createOrgPromo} className="mt-6 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-3 lg:grid-cols-6">
        <input name="code" required minLength={3} maxLength={20} placeholder="VARA25" aria-label={t("pCode")} className={`${field} uppercase`} />
        <select name="kind" aria-label={t("pKind")} className={field}>
          <option value="percent">%</option>
          <option value="fixed">{t("pFixed")}</option>
        </select>
        <input name="value" type="number" min={1} step="0.01" required placeholder={t("pValue")} aria-label={t("pValue")} className={field} />
        <select name="eventId" aria-label={t("pEvent")} className={`${field} lg:col-span-2`}>
          <option value="">{t("pAllEvents")}</option>
          {(events ?? []).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <input name="maxUses" type="number" min={1} placeholder={t("pMax")} aria-label={t("pMax")} className={field} />
        {error && <p role="alert" className="text-sm text-danger sm:col-span-3 lg:col-span-6">{t(error === "taken" ? "pTaken" : "missing")}</p>}
        <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg sm:col-span-3 lg:col-span-6 lg:justify-self-start">{t("pCreate")}</button>
      </form>

      <ul className="mt-6 space-y-2">
        {(promos ?? []).length === 0 && <li className="text-muted">{t("pNone")}</li>}
        {(promos ?? []).map((p) => {
          const ev = (p as unknown as { events: { title: string } | null }).events;
          return (
            <li key={p.id} className={cn("flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4", !p.active && "opacity-60")}>
              <div>
                <p className="font-mono font-bold">{p.code}</p>
                <p className="text-sm text-muted">
                  {p.kind === "percent" ? `−${p.value}%` : `−${formatMoney(p.value, cur, locale)}`} · {ev?.title ?? t("pAllEvents")} · {t("pUses", { uses: p.uses, max: p.max_uses ?? "∞" })}
                </p>
              </div>
              <form action={toggleOrgPromo}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="active" value={String(!p.active)} />
                <button type="submit" className="min-h-9 rounded-full border border-line px-4 text-sm font-semibold hover:border-accent">{p.active ? t("pDisable") : t("pEnable")}</button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
