import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Whether this viewer asked to be told when the event's sale opens. */
export async function hasReminder(eventId: string, userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("event_reminders").select("event_id").eq("user_id", userId).eq("event_id", eventId).maybeSingle();
  return Boolean(data);
}

/** The oldest reminder that is due and not yet seen (fans' own or an organizer's nudge). */
export async function dueReminder(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("event_reminders")
    .select("event_id, source, events(title, slug, status)")
    .eq("user_id", userId)
    .is("seen_at", null)
    .lte("notify_at", new Date().toISOString())
    .order("notify_at", { ascending: true })
    .limit(5);
  const rows = (data ?? []) as unknown as { event_id: string; source: "fan" | "organizer" | "artist"; events: { title: string; slug: string; status: string } | null }[];
  return rows.find((r) => r.events && (r.events.status === "on_sale" || r.events.status === "published")) ?? null;
}

/** Opening the event page counts as seeing its reminder. */
export async function markReminderSeen(eventId: string, userId: string) {
  const supabase = await createClient();
  await supabase
    .from("event_reminders")
    .update({ seen_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("event_id", eventId)
    .is("seen_at", null)
    .lte("notify_at", new Date().toISOString());
}
