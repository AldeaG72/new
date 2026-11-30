import "server-only";
import { emailHtml, emailOf, sendEmail, siteUrl } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Artists were just added to a public event: tell everyone who follows them (an in-app
 * reminder right away, and an email). A follower of several of the artists hears once.
 */
export async function alertArtistFollowers(event: { id: string; slug: string; title: string; status: string }, artistIds: string[]) {
  if (!artistIds.length || !["published", "on_sale"].includes(event.status)) return 0;
  const db = createServiceClient();
  const [{ data: follows }, { data: artists }] = await Promise.all([
    db.from("follows").select("user_id, target_id").eq("target_type", "artist").in("target_id", artistIds).limit(2000),
    db.from("artists").select("id, name").in("id", artistIds),
  ]);
  const names = new Map((artists ?? []).map((a) => [a.id, a.name as string]));
  const byUser = new Map<string, string[]>();
  for (const f of follows ?? []) byUser.set(f.user_id, [...(byUser.get(f.user_id) ?? []), names.get(f.target_id) ?? ""]);
  if (byUser.size === 0) return 0;

  const now = new Date().toISOString();
  await db
    .from("event_reminders")
    .upsert([...byUser.keys()].map((user_id) => ({ user_id, event_id: event.id, notify_at: now, source: "artist" })), { onConflict: "user_id,event_id", ignoreDuplicates: true });

  for (const [userId, who] of [...byUser.entries()].slice(0, 300)) {
    const to = await emailOf(userId);
    if (!to || to.endsWith(".pulse.test")) continue; // demo accounts get the in-app reminder only
    const list = who.filter(Boolean).join(", ");
    await sendEmail({
      to,
      kind: "artist_new_show",
      subject: `${list} · eveniment nou: ${event.title}`,
      html: emailHtml({
        title: `${list} are un eveniment nou`,
        lines: [`${event.title} tocmai a fost anunțat pe biletzel.`, "Îți spunem și când se pun biletele în vânzare, dacă apeși „Anunță-mă” pe pagina evenimentului."],
        cta: { label: "Vezi evenimentul", href: `${siteUrl()}/e/${event.slug}` },
      }),
    });
  }
  return byUser.size;
}
