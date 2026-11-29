"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, getViewer } from "@/lib/supabase/server";

const slugOk = (s: string) => /^[a-z0-9-]{1,120}$/.test(s);

/** "Notify me": a reminder for when the sale opens (RLS: only the viewer's own rows). */
export async function toggleReminder(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const slug = String(formData.get("slug") ?? "");
  if (!slugOk(slug)) return;
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/e/${slug}`)}`);

  const supabase = await createClient();
  const { data: existing } = await supabase.from("event_reminders").select("event_id").eq("user_id", viewer.id).eq("event_id", eventId).maybeSingle();
  if (existing) {
    await supabase.from("event_reminders").delete().eq("user_id", viewer.id).eq("event_id", eventId);
  } else {
    const { data: event } = await supabase.from("events").select("onsale_at").eq("id", eventId).single();
    if (!event) return;
    await supabase.from("event_reminders").insert({ user_id: viewer.id, event_id: eventId, notify_at: event.onsale_at ?? new Date().toISOString(), source: "fan" });
  }
  revalidatePath(`/e/${slug}`);
}

/** Hides a reminder banner once the fan has seen it. */
export async function dismissReminder(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  const supabase = await createClient();
  await supabase.from("event_reminders").update({ seen_at: new Date().toISOString() }).eq("user_id", viewer.id).eq("event_id", String(formData.get("eventId") ?? ""));
  revalidatePath("/", "layout");
}
