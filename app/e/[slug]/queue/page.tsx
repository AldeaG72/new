import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { QueueClient } from "@/components/queue-client";
import { SiteHeader } from "@/components/site-header";
import { getPublicEvent } from "@/lib/events";
import { VIRTUAL_INITIAL } from "@/lib/queue/cycle";
import { getViewer } from "@/lib/supabase/server";
import { turnstileSiteKey } from "@/lib/turnstile";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ type?: string; qty?: string }> };

// A3 — the queue. After admission the fan is sent to checkout with the ticket they picked.
export default async function QueuePage({ params, searchParams }: Props) {
  const [{ slug }, sp, t, viewer] = await Promise.all([params, searchParams, getTranslations("queue"), getViewer()]);
  const event = await getPublicEvent(slug);
  if (!event || !event.is_demo_launch) notFound();

  const firstType = event.ticket_types.find((x) => x.wave === 0) ?? event.ticket_types[0];
  const type = event.ticket_types.find((x) => x.id === sp.type) ?? firstType;
  const qty = Math.min(event.max_per_order, Math.max(1, Number(sp.qty) || 1));
  const next = `/e/${slug}/checkout?type=${type.id}&qty=${qty}`;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <header className="mt-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">{t("title")}</p>
        <h1 className="font-poster text-5xl font-black leading-none">{event.title}</h1>
      </header>
      {viewer ? (
        <QueueClient eventId={event.id} slug={slug} siteKey={turnstileSiteKey()} next={next} virtualCount={VIRTUAL_INITIAL} />
      ) : (
        <section className="mt-8 space-y-4">
          <p>{t("signIn")}</p>
          <DemoLoginButtons only="fan" next={`/e/${slug}/queue?type=${type.id}&qty=${qty}`} />
        </section>
      )}
    </div>
  );
}
