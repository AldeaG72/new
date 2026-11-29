"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, getViewer } from "@/lib/supabase/server";

/** Follow / unfollow an artist (RLS: a user only writes their own follows). */
export async function toggleFollowArtist(formData: FormData) {
  const artistId = String(formData.get("artistId") ?? "");
  const slug = String(formData.get("slug") ?? "");
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/a/${slug}`)}`);
  const supabase = await createClient();
  const { data: existing } = await supabase.from("follows").select("target_id").eq("user_id", viewer.id).eq("target_type", "artist").eq("target_id", artistId).maybeSingle();
  if (existing) await supabase.from("follows").delete().eq("user_id", viewer.id).eq("target_type", "artist").eq("target_id", artistId);
  else await supabase.from("follows").insert({ user_id: viewer.id, target_type: "artist", target_id: artistId });
  revalidatePath(`/a/${slug}`);
  revalidatePath("/artisti");
}
