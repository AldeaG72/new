"use server";

import { revalidatePath } from "next/cache";
import { createClient, getViewer } from "@/lib/supabase/server";

/** Module E privacy toggle: when off, the person disappears from friends' "going" lists at once. */
export async function setShareAttendance(share: boolean) {
  const viewer = await getViewer();
  if (!viewer) return;
  const supabase = await createClient(); // RLS + column grant: only this field of one's own profile
  await supabase.from("profiles").update({ share_attendance: share }).eq("id", viewer.id);
  revalidatePath("/me");
}
