import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/avatars";
import { BottomNav } from "@/components/bottom-nav";
import { DemoLoginButtons } from "@/components/demo-login-buttons";
import { ShareToggle } from "@/components/share-toggle";
import { SiteHeader } from "@/components/site-header";
import { formatEventDate } from "@/lib/format";
import { createClient, getViewer } from "@/lib/supabase/server";

// A6 — profile: genres, city, friends, followed organizers, events attended + privacy toggle (E).
export default async function ProfilePage() {
  const [t, tg, locale, viewer] = await Promise.all([getTranslations("profile"), getTranslations("genres"), getLocale(), getViewer()]);
  if (!viewer) {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-28 pt-5 sm:px-8">
        <SiteHeader viewer={null} />
        <main className="space-y-4 py-14">
          <p>{t("signIn")}</p>
          <DemoLoginButtons only="fan" next="/me" />
        </main>
        <BottomNav />
      </div>
    );
  }

  const supabase = await createClient();
  const [{ data: profile }, { data: friendRows }, { data: follows }, { data: tickets }] = await Promise.all([
    supabase.from("profiles").select("display_name, city, favorite_genres, share_attendance").eq("id", viewer.id).single(),
    supabase.from("friendships").select("friend_id").eq("user_id", viewer.id),
    supabase.from("follows").select("target_id").eq("user_id", viewer.id).eq("target_type", "organizer"),
    supabase.from("tickets").select("id, ticket_types(events(title, slug, starts_at, venues(city)))").eq("owner_id", viewer.id),
  ]);
  const friendIds = (friendRows ?? []).map((f) => f.friend_id);
  const orgIds = (follows ?? []).map((f) => f.target_id);
  const [{ data: friends }, { data: orgs }] = await Promise.all([
    friendIds.length ? supabase.from("profiles").select("id, display_name").in("id", friendIds) : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
    orgIds.length ? supabase.from("organizers").select("id, name").in("id", orgIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  type T = { id: string; ticket_types: { events: { title: string; slug: string; starts_at: string; venues: { city: string } | null } | null } | null };
  const past = ((tickets ?? []) as unknown as T[])
    .map((x) => x.ticket_types?.events)
    .filter((e): e is NonNullable<typeof e> => !!e && Date.parse(e.starts_at) < Date.now())
    .filter((e, i, a) => a.findIndex((x) => x.slug === e.slug) === i);

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-28 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <main className="space-y-8 py-8">
        <header className="flex items-center gap-4">
          <Avatar name={profile?.display_name ?? viewer.displayName} size={64} />
          <div>
            <h1 className="font-poster text-5xl font-black leading-none">{profile?.display_name}</h1>
            <p className="text-muted">{t("city")}: {profile?.city ?? "—"}</p>
          </div>
        </header>

        <ShareToggle initial={profile?.share_attendance ?? true} />

        <section>
          <h2 className="mb-2 font-display text-lg font-bold">{t("genres")}</h2>
          <div className="flex flex-wrap gap-2">
            {(profile?.favorite_genres ?? []).map((g: string) => (
              <span key={g} className="rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-sm text-accent">{tg.has(g) ? tg(g) : g}</span>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-2 font-display text-lg font-bold">{t("friends")} · {friends?.length ?? 0}</h2>
          <ul className="flex flex-wrap gap-2">
            {(friends ?? []).map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm">
                <Avatar name={f.display_name} size={28} /> {f.display_name}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="mb-2 font-display text-lg font-bold">{t("following")}</h2>
          {orgs?.length ? (
            <ul className="space-y-1">{orgs.map((o) => <li key={o.id} className="rounded-lg bg-surface px-3 py-2">{o.name}</li>)}</ul>
          ) : (
            <p className="text-sm text-muted">{t("none")}</p>
          )}
        </section>

        <section>
          <h2 className="mb-2 font-display text-lg font-bold">{t("been")}</h2>
          {past.length ? (
            <ul className="space-y-2">
              {past.map((e) => (
                <li key={e.slug}>
                  <Link href={`/e/${e.slug}`} className="block rounded-card border border-line bg-surface p-3 hover:border-fg/30">
                    <p className="font-semibold">{e.title}</p>
                    <p className="text-xs text-muted">{formatEventDate(e.starts_at, locale, e.venues?.city)} · {e.venues?.city}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("none")}</p>
          )}
        </section>
      </main>
      <BottomNav />
    </div>
  );
}
