"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { allow, limits } from "@/lib/redis";

const DEMO_ORGANIZER_EMAIL = "organizer@demo.pulse.test";

async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

/**
 * One-click demo login. The fan gets a private copy of the template demo fan; the organizer
 * signs in to the shared demo organizer. Passwords never reach the browser.
 */
export async function demoLogin(formData: FormData) {
  const asked = formData.get("role");
  const role = asked === "organizer" ? "organizer" : asked === "admin" ? "admin" : "fan";
  const next = String(formData.get("next") ?? "");

  if (!(await allow(limits.demoLogin, `${role}:${await clientIp()}`))) {
    redirect("/?error=rate_limited");
  }

  const supabase = await createClient();
  let email: string;
  let password: string;

  if (role === "organizer") {
    email = DEMO_ORGANIZER_EMAIL;
    password = process.env.DEMO_ORGANIZER_PASSWORD ?? "";
  } else if (role === "admin") {
    email = "admin@demo.pulse.test";
    password = process.env.DEMO_ADMIN_PASSWORD ?? "";
  } else {
    password = randomBytes(24).toString("base64url");
    const admin = createServiceClient();
    const { data: userId, error } = await admin.rpc("create_demo_fan", { p_password: password });
    if (error || !userId) {
      console.error("[demo-login] create_demo_fan failed", error?.message);
      redirect("/?error=demo_unavailable");
    }
    // Same formula as create_demo_fan() in supabase/migrations/0004_demo_visitors.sql.
    email = `fan-${String(userId).replace(/-/g, "").slice(0, 12)}@visitors.pulse.test`;
  }

  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    console.error("[demo-login] sign-in failed", role, error.message);
    redirect("/?error=demo_unavailable");
  }

  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : null;
  redirect(safeNext ?? (role === "organizer" ? "/organizer" : role === "admin" ? "/admin" : "/"));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
