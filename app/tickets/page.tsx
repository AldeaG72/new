import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BottomNav } from "@/components/bottom-nav";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { SiteHeader } from "@/components/site-header";
import { WalletTicket } from "@/components/wallet-ticket";
import { siteUrl } from "@/lib/email";
import { formatEventDate } from "@/lib/format";
import { createClient, getViewer } from "@/lib/supabase/server";

type Row = {
  id: string;
  order_id: string;
  seq: number;
  status: string;
  paid_cents: number | null;
  ticket_types: {
    name: string;
    price_cents: number;
    currency: string;
    events: { title: string; slug: string; starts_at: string; cover_image_url: string | null; venues: { name: string; city: string } | null } | null;
  } | null;
};

// A5: the fan's tickets through RLS, with a rotating signed QR for upcoming events and
// "You were here" for past ones.
export default async function TicketsPage() {
  const [t, locale, viewer] = await Promise.all([getTranslations("tickets"), getLocale(), getViewer()]);

  if (!viewer) {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-28 pt-5 sm:px-8">
        <SiteHeader viewer={null} />
        <main className="space-y-4 py-14">
          <h1 className="font-poster text-5xl font-black">{t("title")}</h1>
          <p className="text-muted">{t("signIn")}</p>
          <DemoLoginButtons only="fan" next="/tickets" />
        </main>
        <BottomNav />
      </div>
    );
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("tickets")
    .select("id, order_id, seq, status, paid_cents, ticket_types(name, price_cents, currency, events(title, slug, starts_at, cover_image_url, venues(name, city)))")
    .eq("owner_id", viewer.id)
    .returns<Row[]>();
  // What's on the market or waiting for a gift's recipient (RLS: the viewer's own rows).
  const [{ data: listings }, { data: gifts }] = await Promise.all([
    supabase.from("resale_listings").select("id, ticket_id, price_cents").eq("seller_id", viewer.id).in("status", ["active", "reserved"]),
    supabase.from("ticket_gifts").select("id, ticket_id, to_email, to_phone, token").eq("from_user", viewer.id).eq("status", "pending"),
  ]);
  const listingOf = new Map((listings ?? []).map((l) => [l.ticket_id, { id: l.id, priceCents: l.price_cents }]));
  const giftOf = new Map((gifts ?? []).map((g) => [g.ticket_id, { id: g.id, to: g.to_email ?? g.to_phone ?? "", link: `${siteUrl()}/gift/${g.token}` }]));

  const rows = (data ?? []).filter((r) => r.ticket_types?.events);

  // Tickets bought in instalments are held until the last one is paid (RLS: own plans only).
  const { data: plans } = await supabase
    .from("instalment_plans")
    .select("order_id, instalments, status, currency, instalment_payments(seq, amount_cents, due_at, status)")
    .eq("user_id", viewer.id);
  const fmtMoney = (c: number, cur: string) => new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "en-GB", { style: "currency", currency: cur }).format(c / 100);
  const fmtDay = (d: string) => new Intl.DateTimeFormat(locale === "ro" ? "ro-RO" : "en-GB", { day: "numeric", month: "short", timeZone: "Europe/Bucharest" }).format(new Date(d));
  const planOf = new Map(
    (plans ?? []).map((p) => {
      const pays = (p.instalment_payments as { seq: number; amount_cents: number; due_at: string; status: string }[]).sort((a, b) => a.seq - b.seq);
      const next = pays.find((x) => x.status === "scheduled");
      return [
        p.order_id,
        {
          status: p.status as string,
          paid: pays.filter((x) => x.status === "paid").length,
          of: p.instalments as number,
          next: next ? t("instalmentNext", { amount: fmtMoney(next.amount_cents, p.currency), date: fmtDay(next.due_at) }) : null,
        },
      ];
    }),
  );
  const now = Date.now();
  const byDate = (a: Row, b: Row) => a.ticket_types!.events!.starts_at.localeCompare(b.ticket_types!.events!.starts_at);
  const upcoming = rows.filter((r) => new Date(r.ticket_types!.events!.starts_at).getTime() >= now).sort(byDate);
  const past = rows.filter((r) => new Date(r.ticket_types!.events!.starts_at).getTime() < now).sort(byDate).reverse();

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-28 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="py-8">
        <h1 className="font-poster text-5xl font-black leading-none">{t("title")}</h1>
        {rows.length === 0 && (
          <p className="mt-6 text-muted">
            {t("empty")}{" "}
            <Link href="/" className="text-accent hover:underline">
              →
            </Link>
          </p>
        )}
        {[{ title: t("upcoming"), list: upcoming }, { title: t("past"), list: past }].map(
          ({ title, list }) =>
            list.length > 0 && (
              <section key={title} className="mt-8">
                <h2 className="mb-3 font-display text-xl font-bold">{title}</h2>
                <ul className="space-y-4">
                  {list.map((r, i) => {
                    const e = r.ticket_types!.events!;
                    const isUpcoming = title === t("upcoming");
                    return (
                      <WalletTicket
                        key={r.id}
                        defaultOpen={i === 0}
                        labels={{ showQr: t("showQr"), hideQr: t("hideQr"), no: t("stubNo") }}
                        instalments={(() => {
                          const p = planOf.get(r.order_id);
                          if (!p || p.status === "completed") return undefined;
                          return {
                            title: p.status === "defaulted" ? t("instalmentDefaulted") : t("instalmentHeld", { paid: p.paid, of: p.of }),
                            note: p.status === "defaulted" ? t("instalmentDefaultedNote") : p.next ?? "",
                            paid: p.paid,
                            of: p.of,
                            defaulted: p.status === "defaulted",
                          };
                        })()}
                        ticket={{
                          id: r.id,
                          slug: e.slug,
                          title: e.title,
                          when: formatEventDate(e.starts_at, locale, e.venues?.city),
                          place: [e.venues?.name, e.venues?.city].filter(Boolean).join(", "),
                          typeName: r.ticket_types!.name,
                          seq: r.seq,
                          cover: e.cover_image_url,
                          usable: isUpcoming && r.status === "valid",
                        }}
                        wallet={
                          isUpcoming && r.status === "valid" && !(planOf.get(r.order_id) && planOf.get(r.order_id)!.status !== "completed")
                            ? {
                                ticketId: r.id,
                                currency: r.ticket_types!.currency,
                                paidCents: r.paid_cents ?? r.ticket_types!.price_cents,
                                listing: listingOf.get(r.id) ?? null,
                                gift: giftOf.get(r.id) ?? null,
                              }
                            : undefined
                        }
                      />
                    );
                  })}
                </ul>
              </section>
            ),
        )}
      </main>
      <BottomNav />
    </div>
  );
}
