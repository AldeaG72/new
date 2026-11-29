import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { supabaseAnonKey, supabaseConfigured, supabaseUrl } from "./env";

/** Per-request client acting as the signed-in user (RLS applies). */
export async function createClient() {
  if (!supabaseConfigured) throw new Error("Supabase is not configured");
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: the middleware refreshes the session instead.
        }
      },
    },
  });
}

/** Service-role client — bypasses RLS. Server only; never pass its results to the browser blindly. */
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !key) throw new Error("Supabase service role is not configured");
  return createSupabaseClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type Viewer = {
  id: string;
  displayName: string;
  role: "fan" | "organizer" | "admin" | "staff";
  isDemo: boolean;
};

/** The signed-in user with their profile, or null. Never throws (e.g. local dev without Supabase). */
export async function getViewer(): Promise<Viewer | null> {
  if (!supabaseConfigured) return null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name, role, is_demo")
      .eq("id", user.id)
      .single();
    return {
      id: user.id,
      displayName: profile?.display_name ?? user.email ?? "",
      role: (profile?.role as Viewer["role"]) ?? "fan",
      isDemo: profile?.is_demo ?? false,
    };
  } catch {
    return null;
  }
}
