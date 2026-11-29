import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BottomNav } from "@/components/bottom-nav";
import { Avatar } from "@/components/avatars";
import { SiteHeader } from "@/components/site-header";
import { getArtists } from "@/lib/artists";
import { getViewer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Artiști · biletzel" };
export const dynamic = "force-dynamic";

/** Every artist on biletzel: the ones with shows coming first. */
export default async function ArtistsPage() {
  const [t, viewer, artists] = await Promise.all([getTranslations("artist"), getViewer(), getArtists()]);
  const sorted = [...artists].sort((a, b) => Number(b.real_person) - Number(a.real_person) || b.upcoming - a.upcoming || a.name.localeCompare(b.name));
  return (
    <div className="mx-auto min-h-dvh w-full max-w-6xl px-5 pb-28 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="py-8">
        <h1 className="font-poster text-6xl font-black leading-none">{t("listTitle")}</h1>
        <p className="mt-2 max-w-2xl text-muted">{t("listText")}</p>
        {/* A poster wall: names set big, the busier the artist the bolder the line */}
        <ul className="mt-8 flex flex-wrap items-baseline gap-x-6 gap-y-2">
          {sorted.map((a) => (
            <li key={a.id}>
              <Link
                href={`/a/${a.slug}`}
                className={`inline-flex items-center gap-3 font-poster font-black leading-none transition-colors hover:text-accent ${a.upcoming > 0 ? "text-5xl text-fg sm:text-6xl" : "text-3xl text-muted sm:text-4xl"}`}
              >
                {a.image_url && <Avatar name={a.name} src={a.image_url} size={a.upcoming > 0 ? 48 : 32} />}
                {a.name}
              </Link>
              <span className="ml-1 align-top text-xs font-semibold text-accent">{a.upcoming > 0 ? a.upcoming : ""}</span>
            </li>
          ))}
        </ul>
      </main>
      <BottomNav />
    </div>
  );
}
