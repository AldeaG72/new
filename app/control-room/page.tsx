import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ControlRoom } from "@/components/control-room";
import { RealTest } from "@/components/real-test";
import { SiteHeader } from "@/components/site-header";
import { getPublicEvents } from "@/lib/events";
import { getViewer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Control room · biletzel" };

type Props = { searchParams: Promise<{ event?: string; tickets?: string; rate?: string }> };

// Module C — open to everyone; linked from the organizer dashboard with the event's own numbers.
export default async function ControlRoomPage({ searchParams }: Props) {
  const [t, viewer, sp] = await Promise.all([getTranslations("control"), getViewer(), searchParams]);
  const clamp = (v: string | undefined, min: number, max: number) => (v ? Math.min(max, Math.max(min, Math.round(Number(v)) || min)) : undefined);
  let tickets = clamp(sp.tickets, 1_000, 100_000);
  let title: string | undefined;
  if (sp.event) {
    const e = (await getPublicEvents()).find((x) => x.slug === sp.event);
    if (e) {
      title = e.title;
      tickets ??= Math.max(1_000, e.ticket_types.reduce((s, x) => s + x.quantity_total, 0));
    }
  }
  const initial = { ...(tickets ? { tickets, people: Math.min(200_000, Math.max(10_000, Math.round((tickets * 4) / 10_000) * 10_000)) } : {}), ...(sp.rate ? { ratePerMin: clamp(sp.rate, 500, 20_000) } : {}) };

  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <header className="py-8">
        <h1 className="font-display text-4xl font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("subtitle")}</p>
      </header>
      <ControlRoom initial={initial} prefilledTitle={title} />
      <RealTest />
    </div>
  );
}
