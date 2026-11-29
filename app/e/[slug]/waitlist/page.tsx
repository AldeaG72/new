import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { SiteHeader } from "@/components/site-header";
import { WaitlistClient } from "@/components/waitlist-client";
import { getPublicEvent } from "@/lib/events";
import { createClient, getViewer } from "@/lib/supabase/server";
import { waitlistPosition } from "@/lib/waitlist";

// B3 — waitlist for a sold-out event.
export default async function WaitlistPage({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, t, viewer] = await Promise.all([params, getTranslations("waitlist"), getViewer()]);
  const event = await getPublicEvent(slug);
  if (!event) notFound();
  const types = event.ticket_types.map((x) => ({ id: x.id, name: x.name }));
  const defaultType = (event.ticket_types.find((x) => x.wave === 2) ?? event.ticket_types[0]).id;

  let position: number | null = null;
  let offer: { reservationId: string; until: string; ticketTypeId: string; qty: number } | null = null;
  let chosen = defaultType;
  if (viewer) {
    const supabase = await createClient(); // RLS: own entries only
    const { data: entries } = await supabase
      .from("waitlist_entries")
      .select("ticket_type_id, status, reservation_id, offered_until, quantity")
      .eq("event_id", event.id)
      .in("status", ["waiting", "offered"]);
    const live = entries?.find((e) => e.status === "offered" && e.offered_until && Date.parse(e.offered_until) > Date.now());
    if (live?.reservation_id) offer = { reservationId: live.reservation_id, until: live.offered_until!, ticketTypeId: live.ticket_type_id, qty: live.quantity };
    const waiting = entries?.find((e) => e.status === "waiting");
    if (waiting) {
      chosen = waiting.ticket_type_id;
      position = await waitlistPosition(viewer.id, event.id, waiting.ticket_type_id).catch(() => null);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <header className="mt-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">{t("title")}</p>
        <h1 className="font-poster text-5xl font-black leading-none">{event.title}</h1>
        <p className="mt-2 text-muted">{t("intro")}</p>
      </header>
      {viewer ? (
        <WaitlistClient eventId={event.id} slug={slug} types={types} initialPosition={position} initialType={chosen} offer={offer} />
      ) : (
        <section className="mt-8 space-y-4">
          <p>{t("signIn")}</p>
          <DemoLoginButtons only="fan" next={`/e/${slug}/waitlist`} />
        </section>
      )}
    </div>
  );
}
