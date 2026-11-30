import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ArtistBrowser } from "@/components/artist-browser";
import { BottomNav } from "@/components/bottom-nav";
import { SiteHeader } from "@/components/site-header";
import { followedArtistIds, getArtists } from "@/lib/artists";
import { getViewer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Artiști · biletzel" };
export const dynamic = "force-dynamic";

/** Every artist on biletzel: the ones you follow first, then those with shows coming. */
export default async function ArtistsPage() {
  const [t, viewer, artists] = await Promise.all([getTranslations("artist"), getViewer(), getArtists()]);
  const followed = new Set(await followedArtistIds(viewer?.id ?? null));
  const sorted = [...artists].sort((a, b) => b.upcoming - a.upcoming || Number(b.real_person) - Number(a.real_person) || a.name.localeCompare(b.name));
  return (
    <div className="mx-auto min-h-dvh w-full max-w-6xl px-5 pb-28 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="py-8">
        <h1 className="font-poster text-6xl font-black leading-none">{t("listTitle")}</h1>
        <p className="mt-2 max-w-2xl text-muted">{t("listText")}</p>
        <ArtistBrowser
          signedIn={Boolean(viewer)}
          items={sorted.map((a) => ({
            id: a.id,
            name: a.name,
            slug: a.slug,
            image: a.image_url,
            genres: a.genres,
            upcoming: a.upcoming,
            followers: a.followers,
            cities: a.cities,
            next: a.next ? { title: a.next.title, startsAt: a.next.startsAt, city: a.next.city } : null,
            followed: followed.has(a.id),
          }))}
        />
      </main>
      <BottomNav />
    </div>
  );
}
