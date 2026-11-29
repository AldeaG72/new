import { getTranslations } from "next-intl/server";
import { OrgNav } from "@/components/org-nav";
import { SiteHeader } from "@/components/site-header";
import { createVenue } from "@/app/organizer/tools-actions";
import { CITY_COORDS, requireOrganizer } from "@/lib/organizer-tools";

const field = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg focus:border-accent focus:outline-none";

export default async function OrgVenues({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { viewer, org, db } = await requireOrganizer("/organizer/venues");
  const [t, { error }] = await Promise.all([getTranslations("orgTools"), searchParams]);
  const { data: venues } = await db.from("venues").select("id, name, city, address, capacity").eq("organizer_id", org.id).order("name");
  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <OrgNav current="venues" />
      <h1 className="mt-8 font-poster text-5xl font-black leading-none">{t("venuesTitle")}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t("venuesText")}</p>

      <form action={createVenue} className="mt-6 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
        <input name="name" required minLength={2} maxLength={100} placeholder={t("vName")} aria-label={t("vName")} className={`${field} lg:col-span-2`} />
        <select name="city" required aria-label={t("vCity")} className={field} defaultValue="">
          <option value="" disabled>{t("vCity")}</option>
          {Object.keys(CITY_COORDS).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input name="capacity" type="number" min={1} required placeholder={t("vCapacity")} aria-label={t("vCapacity")} className={field} />
        <input name="address" maxLength={200} placeholder={t("vAddress")} aria-label={t("vAddress")} className={field} />
        {error && <p role="alert" className="text-sm text-danger sm:col-span-2 lg:col-span-5">{t("missing")}</p>}
        <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg sm:col-span-2 lg:col-span-5 lg:justify-self-start">{t("vAdd")}</button>
      </form>

      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {(venues ?? []).length === 0 && <li className="text-muted">{t("vNone")}</li>}
        {(venues ?? []).map((v) => (
          <li key={v.id} className="rounded-card border border-line bg-surface p-4">
            <p className="font-poster text-2xl font-black leading-tight">{v.name}</p>
            <p className="text-sm text-muted">{[v.address, v.city].filter(Boolean).join(", ")} · {t("vCap", { count: v.capacity })}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
