import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Repeat2 } from "lucide-react";
import { MarketTicket, type MarketTicketView } from "@/components/market-ticket";
import { formatEventDate, formatMoney } from "@/lib/format";
import { getMarketListings, type MarketListing } from "@/lib/market";

async function views(listings: MarketListing[], withEvent: boolean): Promise<MarketTicketView[]> {
  const locale = await getLocale();
  return listings.map((l) => ({
    id: l.id,
    href: `/e/${l.event.slug}/market/${l.id}`,
    price: formatMoney(l.priceCents, l.currency, locale),
    original: formatMoney(l.originalCents, l.currency, locale),
    savePct: Math.max(0, Math.round((1 - l.priceCents / l.originalCents) * 100)),
    typeName: l.typeName,
    typeDescription: l.typeDescription,
    vip: l.vip,
    eventTitle: withEvent ? l.event.title : undefined,
    when: formatEventDate(l.event.startsAt, locale, l.event.city),
    place: withEvent ? [l.event.venue, l.event.city].filter(Boolean).join(", ") : null,
  }));
}

async function labels() {
  const t = await getTranslations("market");
  return { buy: t("buy"), was: t("was"), save: t("save", { pct: "{pct}" }), vip: t("vip") };
}

/** Event page: every ticket fans are reselling for this event. Hidden when there are none. */
export async function EventMarket({ eventId }: { eventId: string }) {
  const listings = await getMarketListings({ eventId });
  if (listings.length === 0) return null;
  const [t, items, l] = await Promise.all([getTranslations("market"), views(listings, false), labels()]);
  return (
    <section aria-labelledby="market-title">
      <h2 id="market-title" className="mb-1 flex items-center gap-2 font-display text-xl font-bold">
        <Repeat2 className="size-5 text-accent" aria-hidden /> {t("eventTitle")}
      </h2>
      <p className="mb-4 text-sm text-muted">{t("eventText")}</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((v) => (
          <li key={v.id}>
            <MarketTicket t={v} labels={l} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Home page: the whole market in one swipeable row. */
export async function HomeMarket() {
  const listings = await getMarketListings({ limit: 16 });
  if (listings.length === 0) return null;
  const [t, items, l] = await Promise.all([getTranslations("market"), views(listings, true), labels()]);
  return (
    <section aria-labelledby="home-market" className="mt-12">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 id="home-market" className="font-poster text-4xl font-black leading-none">{t("homeTitle")}</h2>
          <p className="mt-1 text-sm text-muted">{t("homeText")}</p>
        </div>
        <Link href="/market" className="shrink-0 text-sm font-semibold text-accent hover:underline">
          {t("seeAll")}
        </Link>
      </div>
      <ul className="-mx-5 flex gap-4 overflow-x-auto px-5 pb-3 [scrollbar-width:thin] sm:-mx-8 sm:px-8" data-lenis-prevent-wheel>
        {items.map((v) => (
          <li key={v.id}>
            <MarketTicket t={v} labels={l} compact />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** /market: everything for sale, grouped by event. */
export async function FullMarket() {
  const listings = await getMarketListings({ limit: 200 });
  const [t, items, l] = await Promise.all([getTranslations("market"), views(listings, true), labels()]);
  if (items.length === 0) return <p className="mt-8 text-muted">{t("empty")}</p>;
  return (
    <ul className="mt-8 grid gap-4 md:grid-cols-2">
      {items.map((v) => (
        <li key={v.id}>
          <MarketTicket t={v} labels={l} />
        </li>
      ))}
    </ul>
  );
}
