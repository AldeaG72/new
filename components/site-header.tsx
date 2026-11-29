import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LayoutDashboard, LogOut } from "lucide-react";
import { signOut } from "@/app/actions/auth";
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

export async function SiteHeader({ viewer }: { viewer: Viewer | null }) {
  const t = await getTranslations("auth");
  return (
    <header className="flex items-center justify-between gap-3">
      <Link href="/" aria-label="biletzel" className="rounded-lg">
        <Logo withSlogan />
      </Link>
      <div className="flex items-center gap-2">
        <LocaleSwitcher />
        {viewer && (
          <div className="flex items-center gap-2">
            {viewer.role === "organizer" && (
              <Link
                href="/organizer"
                className="hidden min-h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium hover:bg-surface sm:inline-flex"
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
                <span className="absolute -bottom-1 -right-1 rounded-full bg-accent px-1.5 text-[10px] font-bold leading-4 text-accent-fg">
                  {t("demoBadge")}
                </span>
              )}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                aria-label={t("signOut")}
                title={t("signOut")}
                className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg"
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
