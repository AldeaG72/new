import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CircleAlert } from "lucide-react";
import { signIn, signUp } from "@/app/actions/auth";
import { DemoAccounts } from "@/components/demo-accounts";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Login · biletzel" };

type SP = { mode?: string; as?: string; error?: string; next?: string; email?: string; name?: string };

const field = "min-h-12 w-full rounded-xl border border-line bg-bg px-4 text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none";

export default async function LoginPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [sp, t, viewer] = await Promise.all([searchParams, getTranslations("login"), getViewer()]);
  const next = sp.next?.startsWith("/") && !sp.next.startsWith("//") ? sp.next : null;
  // Signed in with nowhere specific to go: home. With a `next` (a page this account can't open),
  // stay here so the visitor can switch to another account.
  if (viewer && !next) redirect(viewer.role === "organizer" ? "/organizer" : viewer.role === "admin" ? "/admin" : viewer.role === "staff" ? "/scan" : "/");

  const signup = sp.mode === "signup";
  const organizer = signup && sp.as === "organizer";
  const tab = (mode: "signin" | "signup") => {
    const q = new URLSearchParams();
    if (mode === "signup") q.set("mode", "signup");
    if (next) q.set("next", next);
    return `/login${q.size ? `?${q}` : ""}`;
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      {viewer && (
        <p role="note" className="mt-6 rounded-card border border-warning/40 bg-warning/10 p-3 text-sm">
          {t("switchAccount", { name: viewer.displayName })}
        </p>
      )}
      <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <section className="rounded-card border border-line bg-surface p-6 sm:p-8">
          <div role="tablist" className="mb-6 grid grid-cols-2 gap-1 rounded-full border border-line bg-bg p-1">
            {(["signin", "signup"] as const).map((m) => (
              <Link
                key={m}
                href={tab(m)}
                role="tab"
                aria-selected={(m === "signup") === signup}
                className={cn(
                  "flex min-h-10 items-center justify-center rounded-full text-sm font-semibold",
                  (m === "signup") === signup ? "bg-accent text-accent-fg" : "text-muted hover:text-fg",
                )}
              >
                {t(`tabs.${m}`)}
              </Link>
            ))}
          </div>

          <h1 className="font-poster text-5xl font-black leading-none">{t(organizer ? "orgTitle" : signup ? "signupTitle" : "signinTitle")}</h1>
          <p className="mt-1 text-muted">{t(organizer ? "orgText" : signup ? "signupText" : "signinText")}</p>

          {sp.error && (
            <p role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
              {t.has(`errors.${sp.error}`) ? t(`errors.${sp.error}`) : t("errors.failed")}
            </p>
          )}

          <form action={signup ? signUp : signIn} className="mt-6 space-y-4">
            {next && <input type="hidden" name="next" value={next} />}
            {organizer && <input type="hidden" name="as" value="organizer" />}
            {organizer && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t("name")}</span>
                <input name="name" required minLength={2} maxLength={60} autoComplete="name" defaultValue={sp.name} className={field} />
              </label>
            )}
            {signup && !organizer && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">{t("firstName")}</span>
                    <input name="first_name" required maxLength={60} autoComplete="given-name" className={field} />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">{t("lastName")}</span>
                    <input name="last_name" required maxLength={60} autoComplete="family-name" className={field} />
                  </label>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">{t("birthDate")}</span>
                    <input name="birth_date" type="date" required autoComplete="bday" max={new Date().toISOString().slice(0, 10)} className={field} />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">{t("gender")}</span>
                    <select name="gender" required defaultValue="" autoComplete="sex" className={field}>
                      <option value="" disabled>{t("genderPick")}</option>
                      <option value="female">{t("genderFemale")}</option>
                      <option value="male">{t("genderMale")}</option>
                      <option value="other">{t("genderOther")}</option>
                    </select>
                  </label>
                </div>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("address")}</span>
                  <input name="address" required minLength={3} maxLength={200} autoComplete="street-address" placeholder={t("addressPlaceholder")} className={field} />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("city")}</span>
                  <input name="city" required minLength={2} maxLength={60} autoComplete="address-level2" className={field} />
                </label>
                <p className="text-xs text-muted">{t("whyDetails")}</p>
              </>
            )}
            {organizer && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t("org")}</span>
                <input name="org" required minLength={2} maxLength={80} autoComplete="organization" placeholder={t("orgPlaceholder")} className={field} />
              </label>
            )}
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t("email")}</span>
              <input name="email" type="email" required autoComplete="email" defaultValue={sp.email} className={field} />
            </label>
            {signup && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t("phone")}</span>
                <input name="phone" type="tel" autoComplete="tel" placeholder="+40 7xx xxx xxx" aria-describedby="phone-hint" className={field} />
                <span id="phone-hint" className="block text-xs text-muted">{t("phoneHint")}</span>
              </label>
            )}
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t("password")}</span>
              <input
                name="password"
                type="password"
                required
                minLength={signup ? 8 : 1}
                autoComplete={signup ? "new-password" : "current-password"}
                aria-describedby={signup ? "pw-hint" : undefined}
                className={field}
              />
              {signup && <span id="pw-hint" className="block text-xs text-muted">{t("passwordHint")}</span>}
            </label>
            <button type="submit" className="flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-6 font-semibold text-accent-fg hover:brightness-95">
              {t(signup ? "submitSignup" : "submitSignin")}
            </button>
          </form>

          <p className="mt-5 text-sm text-muted">
            {signup ? (
              <>
                {t("haveAccount")}{" "}
                <Link href={tab("signin")} className="font-semibold text-accent hover:underline">{t("tabs.signin")}</Link>
              </>
            ) : (
              <>
                {t("noAccount")}{" "}
                <Link href={tab("signup")} className="font-semibold text-accent hover:underline">{t("tabs.signup")}</Link>
              </>
            )}
            {!organizer && (
              <>
                {" · "}
                <Link href="/pro" className="font-semibold text-accent hover:underline">{t("areOrganizer")}</Link>
              </>
            )}
          </p>
          {signup && <p className="mt-3 text-xs text-muted">{t("prototypeNote")}</p>}
        </section>

        <aside className="rounded-card border border-line bg-surface p-6 sm:p-8">
          <p className="inline-flex rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            {t("demoEyebrow")}
          </p>
          <h2 className="mt-3 font-display text-2xl font-bold">{t("demoTitle")}</h2>
          <p className="mt-1 mb-5 text-sm text-muted">{t("demoText")}</p>
          <DemoAccounts next={next} />
        </aside>
      </div>
    </div>
  );
}
