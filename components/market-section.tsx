import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Repeat2 } from "lucide-react";
import { MarketBrowser, type MarketItem } from "@/components/market-browser";
import { MarketMarquee } from "@/components/market-marquee";
import { MarketTicket, type MarketTicketView } from "@/components/market-ticket";
import { formatEventDate, formatMoney } from "@/lib/format";
import { getMarketListings, type MarketListing } from "@/lib/market";
import { EUR_TO_RON } from "@/lib/reports/shared";

async function views(listings: MarketListing[], withEvent: boolean): Promise<MarketTicketView[]> {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("market")]);
  return listings.map((l) => ({
    id: l.id,
    href: `/e/${l.event.slug}/market/${l.id}`,
    price: formatMoney(l.priceCents, l.currency, locale),
    original: formatMoney(l.originalCents, l.currency, locale),
    savePct: Math.max(0, Math.round((1 - l.priceCents / l.originalCents) * 100)),
    typeName: l.typeName,
    // A ticket resold from a pack is one ticket, not the whole pack.
    typeDescription: l.packOf > 1 ? t("fromPack", { size: l.packOf }) : l.typeDescription,
    vip: l.vip,
    eventTitle: withEvent ? l.event.title : undefined,
    when: formatEventDate(l.event.startsAt, locale, l.event.city),
    place: withEvent ? [l.event.venue, l.event.city].filter(Boolean).join(", ") : null,
  }));
}

async function labels() {
  const t = await getTranslations("market");
  return { buy: t("buy"), was: t("was"), save: t("save", { pct: "{pct}" }), vip: t("vip"), from: t("from") };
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
  const listings = await getMarketListings({ limit: 120 });
  if (listings.length === 0) return null;
  // One ticket per event and ticket type: the cheapest (listings come cheapest first), with how
  // many more fans are selling. Eleven near-identical stubs in a row read like a glitch.
  const groups = new Map<string, { first: MarketListing; count: number }>();
  for (const l of listings) {
    const key = `${l.event.slug}|${l.typeName}`;
    const g = groups.get(key);
    if (g) g.count += 1;
    else groups.set(key, { first: l, count: 1 });
  }
  const picked = [...groups.values()].slice(0, 16);
  const [t, base, l] = await Promise.all([getTranslations("market"), views(picked.map((g) => g.first), true), labels()]);
  const items = base.map((v, i) => {
    const forSaleLabel = t("forSale", { count: picked[i].count });
    const many = picked[i].count > 1;
    return { ...v, count: picked[i].count, forSaleLabel, label: t(many ? "ticketLabelMany" : "ticketLabel", { event: v.eventTitle ?? "", type: v.typeName, when: v.when, price: v.price, original: v.original, forSale: forSaleLabel }) };
  });
  return (
    <section aria-labelledby="home-market" className="mt-12">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 id="home-market" className="font-display text-2xl font-bold">{t("homeTitle")}</h2>
          <p className="mt-1 text-sm text-muted">{t("homeText")}</p>
        </div>
        <Link href="/market" className="hit-44 shrink-0 text-sm font-semibold text-accent hover:underline">
          {t("seeAll")}
        </Link>
      </div>
      <MarketMarquee count={items.length}>
        {items.map((v) => (
          <MarketTicket key={v.id} t={v} labels={l} compact />
        ))}
      </MarketMarquee>
    </section>
  );
}

/** /market: everything for sale, searchable and filterable (search, city, genre, date, VIP, order). */
export async function FullMarket({ query = "" }: { query?: string } = {}) {
  const listings = await getMarketListings({ limit: 200 });
  const [t, base, l] = await Promise.all([getTranslations("market"), views(listings, true), labels()]);
  if (base.length === 0) return <p className="mt-8 text-muted">{t("empty")}</p>;
  const items: MarketItem[] = base.map((v, i) => {
    const x = listings[i];
    return {
      view: { ...v, label: t("ticketLabel", { event: v.eventTitle ?? "", type: v.typeName, when: v.when, price: v.price, original: v.original }) },
      title: x.event.title,
      venue: x.event.venue,
      city: x.event.city,
      genres: x.event.genres,
      artists: x.event.artists,
      startsAt: x.event.startsAt,
      vip: x.vip,
      priceRon: x.currency === "EUR" ? Math.round(x.priceCents * EUR_TO_RON) : x.priceCents,
      savePct: v.savePct,
    };
  });
  return <MarketBrowser items={items} labels={l} initialQuery={query} />;
}
