import "server-only";
import { redirect } from "next/navigation";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

/**
 * Every admin page and action calls this first. Only a signed-in user whose profile role is
 * 'admin' gets the service-role client (which bypasses RLS); everyone else is sent away.
 */
export async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") redirect("/admin/login");
  return { viewer, db: createServiceClient() };
}

export const short = (id: string) => id.slice(0, 8);
