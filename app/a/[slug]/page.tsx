import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Info } from "lucide-react";
import { BottomNav } from "@/components/bottom-nav";
import { EventCard } from "@/components/event-card";
import { FollowButton } from "@/components/follow-button";
import ScrollVelocity from "@/components/react-bits/scroll-velocity";
import SplitText from "@/components/react-bits/split-text";
import { SiteHeader } from "@/components/site-header";
import { getArtistPage } from "@/lib/artists";
import type { PublicEvent } from "@/lib/events";
import { getViewer } from "@/lib/supabase/server";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getArtistPage((await params).slug, null);
  return page ? { title: `${page.artist.name} · biletzel` } : {};
}

const initials = (name: string) =>
  name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

/** Artist profile: follow them and see every concert, festival and ticket launch they're part of. */
export default async function ArtistPage({ params }: Props) {
  const { slug } = await params;
  const [t, viewer] = await Promise.all([getTranslations("artist"), getViewer()]);
  const page = await getArtistPage(slug, viewer?.id ?? null);
  if (!page) notFound();
  const { artist } = page;

  const block = (key: string, list: PublicEvent[]) =>
    list.length > 0 && (
      <section key={key} className="mt-12">
        <h2 className="mb-4 font-poster text-4xl font-black leading-none">{t(`sections.${key}`)}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
        </div>
      </section>
    );
  const nothing = page.launches.length + page.concerts.length + page.festivals.length === 0;

  return (
    <div className="pb-28 md:pb-12">
      <div className="mx-auto w-full max-w-6xl px-5 pt-5 sm:px-8">
        <SiteHeader viewer={viewer} />
        <Link href="/artisti" className="mt-6 inline-block text-sm text-muted hover:text-fg">
          {t("all")}
        </Link>

        <header className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end">
          {/* The photo an admin set for this artist; otherwise a monogram */}
          {artist.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- admin-provided URL on any host
            <img src={artist.image_url} alt={artist.name} className="size-28 shrink-0 rounded-full object-cover ring-4 ring-accent sm:size-36" />
          ) : (
            <div aria-hidden className="grid size-28 shrink-0 place-items-center rounded-full bg-accent font-poster text-5xl font-black text-accent-fg sm:size-36 sm:text-6xl">
              {initials(artist.name)}
            </div>
          )}
          <div className="min-w-0">
            <p className="flex flex-wrap gap-2">
              {artist.genres.map((g) => (
                <span key={g} className="rounded-full border border-line px-3 py-1 text-xs font-medium text-muted">
                  {g}
                </span>
              ))}
            </p>
            <SplitText
              tag="h1"
              text={artist.name}
              trigger="load"
              splitType="chars"
              effect="flip"
              delay={22}
              duration={0.8}
              textAlign="left"
              className="mt-2 font-poster text-[clamp(3.5rem,11vw,9rem)] font-black leading-[0.85]"
            />
          </div>
        </header>

        {artist.image_url && artist.image_credit && (
          <p className="mt-3 text-xs text-muted">
            {t("photoCredit", { credit: artist.image_credit })}
            {artist.image_source && (
              <>
                {" · "}
                <a href={artist.image_source} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-fg">
                  Wikimedia Commons
                </a>
              </>
            )}
          </p>
        )}

        <div className="mt-6">
          <FollowButton artistId={artist.id} slug={artist.slug} following={page.following} count={page.followers} signedIn={Boolean(viewer)} />
        </div>

        {artist.real_person && (
          <p role="note" className="mt-6 flex items-start gap-2 rounded-card border border-warning/40 bg-warning/10 p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> {t("demoNotice", { name: artist.name })}
          </p>
        )}
      </div>

      {/* Tour-poster band with the name, drifting with the scroll */}
      <div aria-hidden className="mt-10 overflow-hidden">
        <ScrollVelocity
          texts={[artist.name.toUpperCase()]}
          velocity={30}
          numCopies={6}
          separator="✦"
          gap={24}
          className="font-poster font-black"
          scrollerClassName="!text-6xl md:!text-8xl !leading-none !tracking-normal !font-poster !drop-shadow-none text-transparent [-webkit-text-stroke:1.5px_var(--color-line)]"
        />
      </div>

      <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        {nothing ? (
          <p className="mt-10 max-w-xl text-muted">{t("nothing")}</p>
        ) : (
          <>
            {block("launches", page.launches)}
            {block("concerts", page.concerts)}
            {block("festivals", page.festivals)}
          </>
        )}
        {block("past", page.past)}
      </main>
      <BottomNav />
    </div>
  );
}
