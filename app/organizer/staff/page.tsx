import { getTranslations } from "next-intl/server";
import { ScanLine } from "lucide-react";
import { OrgNav } from "@/components/org-nav";
import { SiteHeader } from "@/components/site-header";
import { createStaff, removeStaff } from "@/app/organizer/tools-actions";
import { requireOrganizer } from "@/lib/organizer-tools";

const field = "min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg focus:border-accent focus:outline-none";

/** Scanner-only accounts for the door team: they can check tickets, nothing else. */
export default async function OrgStaff({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { viewer, org, db } = await requireOrganizer("/organizer/staff");
  const [t, { error }] = await Promise.all([getTranslations("orgTools"), searchParams]);
  const { data: staff } = await db.from("organizer_staff").select("user_id, created_at, profiles(display_name)").eq("organizer_id", org.id).order("created_at");
  const emails = new Map<string, string>();
  for (const s of staff ?? []) {
    const { data } = await db.auth.admin.getUserById(s.user_id);
    if (data.user?.email) emails.set(s.user_id, data.user.email);
  }
  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <OrgNav current="staff" />
      <h1 className="mt-8 font-poster text-5xl font-black leading-none">{t("staffTitle")}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t("staffText")}</p>

      <form action={createStaff} className="mt-6 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-3">
        <input name="name" required minLength={2} maxLength={60} placeholder={t("sName")} aria-label={t("sName")} className={field} />
        <input name="email" type="email" required placeholder={t("sEmail")} aria-label={t("sEmail")} autoComplete="off" className={field} />
        <input name="password" type="password" required minLength={8} placeholder={t("sPassword")} aria-label={t("sPassword")} autoComplete="new-password" className={field} />
        <p className="text-xs text-muted sm:col-span-3">{t("sHint")}</p>
        {error && <p role="alert" className="text-sm text-danger sm:col-span-3">{t(error === "taken" ? "sTaken" : "missing")}</p>}
        <button type="submit" className="min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg sm:col-span-3 sm:justify-self-start">{t("sCreate")}</button>
      </form>

      <ul className="mt-6 space-y-2">
        {(staff ?? []).length === 0 && <li className="text-muted">{t("sNone")}</li>}
        {(staff ?? []).map((s) => (
          <li key={s.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4">
            <p className="flex items-center gap-3">
              <ScanLine className="size-5 text-accent" aria-hidden />
              <span>
                <span className="block font-semibold">{(s as unknown as { profiles: { display_name: string } | null }).profiles?.display_name}</span>
                <span className="block text-sm text-muted">{emails.get(s.user_id)}</span>
              </span>
            </p>
            <form action={removeStaff}>
              <input type="hidden" name="userId" value={s.user_id} />
              <button type="submit" className="min-h-9 rounded-full border border-line px-4 text-sm font-semibold hover:border-danger hover:text-danger">{t("sRemove")}</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
