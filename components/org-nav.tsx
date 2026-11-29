import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/organizer", key: "events" },
  { href: "/organizer/venues", key: "venues" },
  { href: "/organizer/promo", key: "promo" },
  { href: "/organizer/staff", key: "staff" },
  { href: "/organizer/payouts", key: "payouts" },
] as const;

/** The organizer's sections, as tabs under the header. */
export async function OrgNav({ current }: { current: (typeof LINKS)[number]["key"] }) {
  const t = await getTranslations("orgTools.nav");
  return (
    <nav aria-label={t("label")} className="mt-6 flex flex-wrap gap-1 rounded-3xl border border-line bg-surface p-1 sm:rounded-full">
      {LINKS.map((l) => (
        <Link
          key={l.key}
          href={l.href}
          aria-current={current === l.key ? "page" : undefined}
          className={cn("whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold", current === l.key ? "bg-accent text-accent-fg" : "text-muted hover:text-fg")}
        >
          {t(l.key)}
        </Link>
      ))}
    </nav>
  );
}
