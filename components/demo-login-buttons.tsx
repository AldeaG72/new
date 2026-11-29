import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Building2, LogIn } from "lucide-react";

const primary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg hover:brightness-95 sm:w-auto";
const secondary = "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 font-semibold hover:bg-surface-2 sm:w-auto";

/**
 * The two entry points: "Login / Sign up" (existing account, new account or one of the
 * three demo accounts) and "Sunt organizator" (the organizer pitch). `next` brings the
 * visitor back to the page that asked them to sign in.
 */
export async function DemoLoginButtons({ next, only }: { next?: string; only?: "fan" | "organizer" | "admin" }) {
  const t = await getTranslations("auth");
  const login = `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link href={login} className={primary}>
        <LogIn className="size-5" aria-hidden /> {t("loginSignup")}
      </Link>
      {(only === undefined || only === "organizer") && (
        <Link href="/pro" className={secondary}>
          <Building2 className="size-5" aria-hidden /> {t("areOrganizer")}
        </Link>
      )}
    </div>
  );
}
