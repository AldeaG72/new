import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CheckoutClient } from "@/components/checkout-client";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { SiteHeader } from "@/components/site-header";
import { getPublicEvent } from "@/lib/events";
import { formatEventDate } from "@/lib/format";
import { ownedLiveReservation } from "@/lib/checkout";
import { getViewer } from "@/lib/supabase/server";
import { INSTALMENT_OPTIONS, instalmentsAllowed } from "@/lib/instalments";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ type?: string; qty?: string; res?: string }> };

// A4 — checkout. The reservation is made on entry; prices shown here are informative only,
// the server recomputes every amount from the database.
export default async function CheckoutPage({ params, searchParams }: Props) {
  const [{ slug }, sp, t, locale, viewer] = await Promise.all([params, searchParams, getTranslations("checkout"), getLocale(), getViewer()]);
  const event = await getPublicEvent(slug);
  if (!event) notFound();

  // ?res=… resumes a reservation made for this fan elsewhere (a waitlist offer, spec B3).
  const offered = viewer && sp.res ? await ownedLiveReservation(sp.res, viewer.id) : null;
  const typeId = offered?.lines[0]?.ticketTypeId ?? sp.type;
  const type = event.ticket_types.find((x) => x.id === typeId) ?? null;
  const qty = offered?.lines[0]?.qty ?? Math.min(event.max_per_order, Math.max(1, Number(sp.qty) || 1));
  const here = `/e/${slug}/checkout?type=${sp.type ?? ""}&qty=${qty}`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <p role="note" className="mt-5 rounded-card border border-accent/40 bg-accent/10 p-3 text-sm font-medium">
        {t("demoBanner")}
      </p>
      <header className="mt-6">
        <h1 className="font-poster text-5xl font-black leading-none">{t("title")}</h1>
        <p className="mt-1 text-muted">
          {event.title} · {formatEventDate(event.starts_at, locale, event.venues?.city)} · {event.venues?.city}
        </p>
      </header>

      {!viewer ? (
        <section className="mt-8 space-y-4">
          <p>{t("signIn")}</p>
          <DemoLoginButtons only="fan" next={here} />
        </section>
      ) : !type ? (
        notFound()
      ) : (
        <CheckoutClient
          eventId={event.id}
          slug={event.slug}
          event={{ title: event.title, when: formatEventDate(event.starts_at, locale, event.venues?.city), city: event.venues?.city ?? null }}
          ticket={{ id: type.id, name: type.name, price_cents: type.price_cents, currency: type.currency }}
          qty={qty}
          upsells={event.upsells.map((u) => ({ id: u.id, name: locale === "ro" && u.name_ro ? u.name_ro : u.name, price_cents: u.price_cents }))}
          currency={event.currency}
          publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
          existingReservationId={offered?.reservationId}
          instalmentOptions={INSTALMENT_OPTIONS.filter((n) => instalmentsAllowed(n, event.starts_at))}
        />
      )}
    </div>
  );
}
