import { getLocale, getTranslations } from "next-intl/server";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { EventCreator } from "@/components/event-creator";
import { SiteHeader } from "@/components/site-header";
import { EXAMPLES } from "@/lib/ai/examples";
import { aiConfigured } from "@/lib/ai/generate";
import type { GeneratedEvent, Venue } from "@/lib/ai/schema";
import { getPublicEvents } from "@/lib/events";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

// D1 — create an event with AI.
export default async function NewEventPage() {
  const [t, locale, viewer] = await Promise.all([getTranslations("creator"), getLocale(), getViewer()]);

  if (!viewer || viewer.role !== "organizer") {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-5xl px-5 pb-16 pt-5 sm:px-8">
        <SiteHeader viewer={viewer} />
        <main className="space-y-4 py-14">
          <h1 className="font-poster text-5xl font-black leading-none">{t("title")}</h1>
          <p className="text-muted">{t("errors.organizer_only")}</p>
          <DemoLoginButtons only="organizer" next="/organizer/new" />
        </main>
      </div>
    );
  }

  const venues: Venue[] = [];
  for (const e of await getPublicEvents()) {
    if (e.venues && !venues.some((v) => v.id === e.venues!.id)) venues.push({ id: e.venues.id, name: e.venues.name, city: e.venues.city, country: e.venues.country, capacity: e.venues.capacity });
  }
  // Plus the organizer's own venues, even before they host anything.
  const db = createServiceClient();
  const { data: org } = await db.from("organizers").select("id").eq("owner_id", viewer.id).maybeSingle();
  if (org) {
    const { data: own } = await db.from("venues").select("id, name, city, country, capacity").eq("organizer_id", org.id);
    for (const v of own ?? []) if (!venues.some((x) => x.id === v.id)) venues.push(v);
  }
  venues.sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));

  const examples = EXAMPLES.map((ex) => ({
    prompt: locale === "ro" ? ex.prompt.ro : ex.prompt.en,
    draft: { ...ex.draft, venue_id: venues.find((v) => v.name === ex.venueName)?.id ?? venues[0].id } as GeneratedEvent,
  }));

  return (
    <div className="mx-auto min-h-dvh w-full max-w-7xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <header className="py-8">
        <h1 className="font-poster text-5xl font-black leading-none sm:text-6xl">{t("title")}</h1>
        <p className="mt-1 max-w-2xl text-muted">{t("subtitle")}</p>
      </header>
      <EventCreator examples={examples} venues={venues} aiLive={aiConfigured()} />
    </div>
  );
}
