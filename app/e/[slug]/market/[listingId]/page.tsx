import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { MarketTicket } from "@/components/market-ticket";
import { ResaleCheckout, ResaleSignIn } from "@/components/resale-checkout";
import { SiteHeader } from "@/components/site-header";
import { formatEventDate, formatMoney } from "@/lib/format";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  price_cents: number;
  paid_cents: number;
  currency: string;
  status: string;
  seller_id: string;
  reserved_by: string | null;
  reserved_until: string | null;
  buyer_id: string | null;
  tickets: { ticket_types: { name: string; description: string | null; wave: number | null } | null } | null;
  events: { title: string; slug: string; starts_at: string; venues: { name: string; city: string } | null } | null;
};

/** Buying a ticket from the fans' market. The seller is never named. */
export default async function ResalePage({ params }: { params: Promise<{ slug: string; listingId: string }> }) {
  const { slug, listingId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(listingId)) notFound();
  const [t, tc, locale, viewer] = await Promise.all([getTranslations("market"), getTranslations("checkout"), getLocale(), getViewer()]);
  const { data } = await createServiceClient()
    .from("resale_listings")
    .select("id, price_cents, paid_cents, currency, status, seller_id, reserved_by, reserved_until, buyer_id, tickets(ticket_types(name, description, wave)), events(title, slug, starts_at, venues(name, city))")
    .eq("id", listingId)
    .returns<Row[]>()
    .maybeSingle();
  const l = data as Row | null;
  if (!l || !l.events || l.events.slug !== slug) notFound();

  const tt = l.tickets?.ticket_types;
  const ev = l.events;
  const when = formatEventDate(ev.starts_at, locale, ev.venues?.city);
  const open = l.status === "active" || (l.status === "reserved" && (l.reserved_by === viewer?.id || (l.reserved_until && new Date(l.reserved_until).getTime() < Date.now())));
  const boughtByMe = l.status === "sold" && viewer && l.buyer_id === viewer.id;
  const own = viewer?.id === l.seller_id;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <p role="note" className="mt-5 rounded-card border border-accent/40 bg-accent/10 p-3 text-sm font-medium">{tc("demoBanner")}</p>
      <header className="mt-6">
        <h1 className="font-poster text-5xl font-black leading-none">{t("buyTitle")}</h1>
        <p className="mt-1 text-muted">{ev.title} · {when}</p>
      </header>
      <div className="mt-6">
        <MarketTicket
          labels={{ buy: "", was: t("was"), save: t("save", { pct: "{pct}" }), vip: t("vip") }}
          t={{
            id: l.id,
            href: `/e/${slug}`,
            price: formatMoney(l.price_cents, l.currency, locale),
            original: formatMoney(l.paid_cents, l.currency, locale),
            savePct: Math.max(0, Math.round((1 - l.price_cents / l.paid_cents) * 100)),
            typeName: tt?.name ?? "",
            typeDescription: tt?.description ?? null,
            vip: tt?.wave === null,
            eventTitle: ev.title,
            when,
            place: [ev.venues?.name, ev.venues?.city].filter(Boolean).join(", "),
          }}
        />
      </div>
      <p className="mt-4 text-sm text-muted">{t("howItWorks")}</p>

      {!viewer ? (
        <ResaleSignIn next={`/e/${slug}/market/${listingId}`} label={t("signIn")} />
      ) : own ? (
        <p className="mt-6 rounded-card border border-line bg-surface p-4 text-sm">{t("errors.own_listing")}</p>
      ) : boughtByMe || open ? (
        <ResaleCheckout
          listingId={l.id}
          publishableKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? ""}
          receipt={{
            event: { title: ev.title, when, city: ev.venues?.city ?? null },
            ticket: { name: `${tt?.name ?? ""} · Market`, price_cents: l.price_cents },
            qty: 1,
            extras: [],
            promo: "",
            totalCents: l.price_cents,
            discountCents: 0,
            currency: l.currency,
          }}
        />
      ) : (
        <p className="mt-6 rounded-card border border-line bg-surface p-4 text-sm">{t("errors.unavailable")}</p>
      )}
    </div>
  );
}
