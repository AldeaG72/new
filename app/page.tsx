import { useTranslations } from "next-intl";
import { Gauge, ShieldCheck, Sparkles, Ticket, Building2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { LocaleSwitcher } from "@/components/locale-switcher";

// Step 1 landing. Demo-login buttons are wired in step 3; the feed replaces this page in step 4.
export default function Home() {
  const t = useTranslations("landing");
  const common = useTranslations("common");

  const pillars = [
    { icon: ShieldCheck, title: t("pillarFans"), text: t("pillarFansText") },
    { icon: Sparkles, title: t("pillarAi"), text: t("pillarAiText") },
    { icon: Gauge, title: t("pillarScale"), text: t("pillarScaleText") },
  ];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 pb-10 pt-5 sm:px-8">
      <header className="flex items-center justify-between">
        <Logo />
        <LocaleSwitcher />
      </header>

      <main className="flex flex-1 flex-col justify-center py-14">
        <p className="mb-4 inline-flex w-fit rounded-full border border-line px-3 py-1 text-xs font-medium text-muted">
          {t("eyebrow")}
        </p>
        <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-balance sm:text-6xl">
          {t("headline")}
        </h1>
        <p className="mt-5 max-w-2xl text-base text-muted text-pretty sm:text-lg">{t("sub")}</p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            disabled
            title={common("soon")}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70"
          >
            <Ticket className="size-5" aria-hidden />
            {t("demoFan")}
          </button>
          <button
            type="button"
            disabled
            title={common("soon")}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 font-semibold transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-70"
          >
            <Building2 className="size-5" aria-hidden />
            {t("demoOrganizer")}
          </button>
        </div>

        <ul className="mt-14 grid gap-3 sm:grid-cols-3">
          {pillars.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-card border border-line bg-surface p-5">
              <Icon className="mb-3 size-6 text-accent" aria-hidden />
              <h2 className="font-display text-lg font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
