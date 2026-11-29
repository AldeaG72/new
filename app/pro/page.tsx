import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight, BarChart3, Building2, CalendarClock, Headphones, Layers, Megaphone, MessagesSquare, QrCode, ScanLine,
  ShieldCheck, Sparkles, Store, Ticket, Timer, Users, Waves,
} from "lucide-react";
import { demoLogin } from "@/app/actions/auth";
import { SiteHeader } from "@/components/site-header";
import { getViewer } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "biletzel pentru organizatori" };

const SEGMENTS = ["venue", "promoter", "festival"] as const;
const SEG_ICON = { venue: Building2, promoter: Megaphone, festival: Waves };
const FEATURES = [
  { key: "reach", icon: Users, bullets: ["feed", "friends", "waitlist"] },
  { key: "insights", icon: BarChart3, bullets: ["live", "waves", "advice"] },
  { key: "ops", icon: ScanLine, bullets: ["ai", "scan", "upsells"] },
] as const;
const STATS = ["buyers", "hold", "qr", "langs"] as const;

const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg hover:brightness-95";
const secondary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 font-semibold hover:bg-surface-2";

function Ctas({ t, signedIn }: { t: Awaited<ReturnType<typeof getTranslations>>; signedIn: boolean }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link href={signedIn ? "/organizer" : "/login?mode=signup&as=organizer"} className={primary}>
        {t(signedIn ? "ctaDashboard" : "ctaStart")} <ArrowRight className="size-4" aria-hidden />
      </Link>
      {!signedIn && (
        <form action={demoLogin}>
          <input type="hidden" name="role" value="organizer" />
          <button type="submit" className={cn(secondary, "w-full")}>{t("ctaDemo")}</button>
        </form>
      )}
    </div>
  );
}

/** "Sunt organizator": the pitch to event organizers, with sign-up and the demo organizer account. */
export default async function ProPage({ searchParams }: { searchParams: Promise<{ for?: string }> }) {
  const [{ for: seg }, t, viewer] = await Promise.all([searchParams, getTranslations("pro"), getViewer()]);
  const active = SEGMENTS.find((s) => s === seg) ?? "venue";
  const organizerSignedIn = viewer?.role === "organizer";
  const SegIcon = SEG_ICON[active];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-20 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />

      {/* Hero */}
      <section className="relative overflow-hidden py-14 sm:py-20">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-accent/15 blur-3xl" />
        <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          <Ticket className="size-3.5" aria-hidden /> {t("eyebrow")}
        </p>
        <h1 className="max-w-4xl font-display text-4xl font-bold leading-[1.04] tracking-tight text-balance sm:text-6xl">{t("headline")}</h1>
        <p className="mt-5 max-w-2xl text-lg text-fg/90 text-pretty sm:text-xl">{t("sub")}</p>
        <div className="mt-8">
          <Ctas t={t} signedIn={organizerSignedIn} />
          <p className="mt-3 text-sm text-muted">{t("ctaNote")}</p>
        </div>
      </section>

      {/* Who it is for */}
      <section aria-labelledby="seg-title" className="rounded-[1.75rem] border border-line bg-surface p-6 sm:p-10">
        <h2 id="seg-title" className="font-display text-3xl font-bold">{t("segTitle")}</h2>
        <div role="tablist" className="mt-6 inline-flex flex-wrap gap-1 rounded-full border border-line bg-bg p-1">
          {SEGMENTS.map((s) => (
            <Link
              key={s}
              href={`/pro?for=${s}#seg-title`}
              scroll={false}
              role="tab"
              aria-selected={s === active}
              className={cn("min-h-10 rounded-full px-5 py-2 text-sm font-semibold", s === active ? "bg-accent text-accent-fg" : "text-muted hover:text-fg")}
            >
              {t(`seg.${s}.tab`)}
            </Link>
          ))}
        </div>
        <div className="mt-8 grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
          <div>
            <h3 className="font-display text-2xl font-bold sm:text-3xl">{t(`seg.${active}.title`)}</h3>
            <p className="mt-3 text-muted">{t(`seg.${active}.text`)}</p>
            <ul className="mt-5 space-y-2">
              {(["a", "b", "c"] as const).map((k) => (
                <li key={k} className="flex items-start gap-2">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                  {t(`seg.${active}.${k}`)}
                </li>
              ))}
            </ul>
          </div>
          <div aria-hidden className="grid aspect-[4/3] place-items-center rounded-3xl border border-line bg-[radial-gradient(circle_at_30%_20%,rgba(166,229,31,0.18),transparent_60%)]">
            <SegIcon className="size-24 text-accent" strokeWidth={1.25} />
          </div>
        </div>
      </section>

      {/* Figures (from the prototype itself, not market claims) */}
      <section aria-label={t("statsLabel")} className="grid grid-cols-2 gap-4 py-14 md:grid-cols-4">
        {STATS.map((s) => (
          <div key={s}>
            <p className="font-display text-4xl font-bold text-accent sm:text-5xl">{t(`stats.${s}.value`)}</p>
            <p className="mt-1 text-sm text-muted">{t(`stats.${s}.label`)}</p>
          </div>
        ))}
      </section>

      {/* Features */}
      <section className="space-y-6">
        <h2 className="max-w-3xl font-display text-3xl font-bold sm:text-4xl">{t("featuresTitle")}</h2>
        {FEATURES.map(({ key, icon: Icon, bullets }, i) => (
          <article key={key} className={cn("grid items-center gap-8 rounded-[1.75rem] border border-line bg-surface p-6 sm:p-10 md:grid-cols-2", i % 2 === 1 && "md:[&>*:first-child]:order-2")}>
            <div>
              <h3 className="font-display text-2xl font-bold sm:text-3xl">
                {t(`features.${key}.title`)} <span className="text-muted">{t(`features.${key}.title2`)}</span>
              </h3>
              <p className="mt-3 text-muted">{t(`features.${key}.text`)}</p>
              <Link href={organizerSignedIn ? "/organizer" : "/login?mode=signup&as=organizer"} className="mt-5 inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
                {t("ctaStart")} <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            <ul className="grid gap-3">
              {bullets.map((b) => (
                <li key={b} className="flex items-start gap-3 rounded-2xl border border-line bg-bg p-4">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-accent">
                    <BulletIcon name={b} fallback={Icon} />
                  </span>
                  <span>
                    <span className="block font-semibold">{t(`bullets.${b}.title`)}</span>
                    <span className="block text-sm text-muted">{t(`bullets.${b}.text`)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      {/* With you */}
      <section className="grid gap-4 py-14 md:grid-cols-2">
        {([["built", MessagesSquare], ["support", Headphones]] as const).map(([k, Icon]) => (
          <div key={k} className="rounded-[1.75rem] border border-line bg-surface p-6 sm:p-8">
            <Icon className="size-7 text-accent" aria-hidden />
            <h3 className="mt-4 font-display text-2xl font-bold">{t(`${k}.title`)}</h3>
            <p className="mt-2 text-muted">{t(`${k}.text`)}</p>
          </div>
        ))}
      </section>

      {/* How to start */}
      <section aria-labelledby="steps-title">
        <h2 id="steps-title" className="font-display text-3xl font-bold">{t("stepsTitle")}</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {(["one", "two", "three"] as const).map((k, i) => (
            <li key={k} className="rounded-2xl border border-line p-5">
              <span className="font-display text-sm font-bold text-accent">0{i + 1}</span>
              <p className="mt-2 font-semibold">{t(`steps.${k}.title`)}</p>
              <p className="mt-1 text-sm text-muted">{t(`steps.${k}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Final call */}
      <section className="mt-14 rounded-[1.75rem] border border-accent/40 bg-accent/10 p-8 text-center sm:p-12">
        <h2 className="mx-auto max-w-2xl font-display text-3xl font-bold sm:text-4xl">{t("finalTitle")}</h2>
        <p className="mx-auto mt-3 max-w-xl text-muted">{t("finalText")}</p>
        <div className="mt-6 flex justify-center">
          <Ctas t={t} signedIn={organizerSignedIn} />
        </div>
      </section>
    </div>
  );
}

const BULLET_ICONS = {
  feed: Sparkles, friends: Users, waitlist: Timer, live: BarChart3, waves: Layers, advice: CalendarClock,
  ai: Sparkles, scan: QrCode, upsells: Store,
} as const;

function BulletIcon({ name, fallback: Fallback }: { name: string; fallback: typeof ShieldCheck }) {
  const Icon = BULLET_ICONS[name as keyof typeof BULLET_ICONS] ?? Fallback;
  return <Icon className="size-5" aria-hidden />;
}
