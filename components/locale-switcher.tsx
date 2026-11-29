"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { setLocale } from "@/app/actions/locale";
import { locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

/** Each language named in itself, for screen readers; the button shows the short code. */
const NAMES: Record<string, string> = { en: "English", ro: "Română" };

export function LocaleSwitcher({ className }: { className?: string }) {
  const current = useLocale();
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div
      role="group"
      aria-label={t("language")}
      className={cn(
        "inline-flex rounded-full border border-line bg-surface p-1 text-xs font-semibold",
        pending && "opacity-60",
        className,
      )}
    >
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={current === l}
          aria-label={NAMES[l]}
          lang={l}
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await setLocale(l);
              router.refresh();
            })
          }
          className={cn(
            "hit-44 min-h-8 min-w-10 rounded-full px-3 uppercase transition-colors",
            current === l ? "bg-fg text-bg" : "text-muted hover:text-fg",
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
