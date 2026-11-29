import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BottomNav } from "@/components/bottom-nav";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { SiteHeader } from "@/components/site-header";
import { WalletTicket } from "@/components/wallet-ticket";
import { formatEventDate } from "@/lib/format";
import { createClient, getViewer } from "@/lib/supabase/server";

type Row = {
  id: string;
  seq: number;
  status: string;
  ticket_types: {
    name: string;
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
    .select("id, seq, status, ticket_types(name, events(title, slug, starts_at, cover_image_url, venues(name, city)))")
    .eq("owner_id", viewer.id)
    .returns<Row[]>();

  const rows = (data ?? []).filter((r) => r.ticket_types?.events);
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
