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
    redirect("/login?error=rate_limited");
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
      redirect("/login?error=demo_unavailable");
    }
    // Same formula as create_demo_fan() in supabase/migrations/0004_demo_visitors.sql.
    email = `fan-${String(userId).replace(/-/g, "").slice(0, 12)}@visitors.pulse.test`;
  }

  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    console.error("[demo-login] sign-in failed", role, error.message);
    redirect("/login?error=demo_unavailable");
  }

  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : null;
  redirect(safeNext ?? (role === "organizer" ? "/organizer" : role === "admin" ? "/admin" : "/"));
}

const safePath = (next: FormDataEntryValue | null) => {
  const s = String(next ?? "");
  return s.startsWith("/") && !s.startsWith("//") ? s : null;
};
const homeFor = (role: string | undefined) => (role === "organizer" ? "/organizer" : role === "admin" ? "/admin" : role === "staff" ? "/scan" : "/");

function loginUrl(params: Record<string, string | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  return `/login?${q.toString()}`;
}

/** Email + password sign-in for any account (fan, organizer, admin). */
export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safePath(formData.get("next"));
  if (!email || !password) redirect(loginUrl({ error: "missing", next }));
  if (!(await allow(limits.signIn, `${await clientIp()}`))) redirect(loginUrl({ error: "rate_limited", next }));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) redirect(loginUrl({ error: "invalid", next, email }));
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  redirect(next ?? homeFor(profile?.role));
}

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "organizator";

/**
 * Creates an account. Fans by default; "Sunt organizator" sign-ups also get an organizer
 * profile. The role is set in app metadata by the server only (see migration 0008).
 */
export async function signUp(formData: FormData) {
  const as = formData.get("as") === "organizer" ? "organizer" : "fan";
  // Fans give their name, date of birth, sex and address (used, aggregated, in event demographics).
  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const firstName = text("first_name", 60);
  const lastName = text("last_name", 60);
  const birthDate = text("birth_date", 10);
  const gender = ["female", "male", "other"].includes(text("gender", 10)) ? text("gender", 10) : "";
  const address = text("address", 200);
  const city = text("city", 60);
  const name = as === "fan" ? `${firstName} ${lastName}`.trim().slice(0, 60) : text("name", 60);
  const orgName = String(formData.get("org") ?? "").trim().slice(0, 80);
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const phone = String(formData.get("phone") ?? "").replace(/[^0-9+]/g, "").slice(0, 16);
  const next = safePath(formData.get("next"));
  const back = (error: string) => redirect(loginUrl({ mode: "signup", as: as === "organizer" ? "organizer" : null, error, next, email, name }));

  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (as === "organizer" && orgName.length < 2)) back("missing");
  if (as === "fan") {
    if (!firstName || !lastName || !gender || address.length < 3 || city.length < 2) back("missing");
    const born = new Date(`${birthDate}T00:00:00Z`);
    const age = (Date.now() - born.getTime()) / (365.25 * 86_400_000);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(age) || age < 14 || age > 110) back("birth_date");
  }
  if (password.length < 8) back("weak_password");
  if (email.endsWith(".pulse.test")) back("taken");
  if (!(await allow(limits.signUp, `${await clientIp()}`))) back("rate_limited");

  const admin = createServiceClient();
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // prototype: no confirmation email is sent
    user_metadata:
      as === "fan"
        ? { display_name: name, first_name: firstName, last_name: lastName, birth_date: birthDate, gender, address, city }
        : { display_name: name },
    app_metadata: { role: as },
  });
  if (error || !created.user) {
    if (!/already|registered|exists/i.test(error?.message ?? "")) console.error("[sign-up] createUser failed", error?.message);
    back(/already|registered|exists/i.test(error?.message ?? "") ? "taken" : "failed");
  }

  if (as === "fan") {
    // The profile trigger reads these from the metadata; write them again in case it ran first.
    const { error: demoError } = await admin
      .from("profiles")
      .update({ first_name: firstName, last_name: lastName, birth_date: birthDate, gender, address, city })
      .eq("id", created!.user!.id);
    if (demoError) console.error("[sign-up] profile details not saved", demoError.message);
  }

  if (phone.length >= 8) {
    const { error: phoneError } = await admin.from("profiles").update({ phone }).eq("id", created!.user!.id);
    if (phoneError) console.error("[sign-up] phone not saved", phoneError.message); // e.g. already used by another account
  }

  if (as === "organizer") {
    // Set the role explicitly as well: the auth service may write app metadata after the
    // insert that creates the profile, so the trigger alone could see no role.
    const { error: roleError } = await admin.from("profiles").update({ role: "organizer" }).eq("id", created!.user!.id);
    if (roleError) console.error("[sign-up] organizer role failed", roleError.message);
    const base = slugify(orgName);
    const slug = `${base}-${created!.user!.id.slice(0, 6)}`;
    const { error: orgError } = await admin.from("organizers").insert({ owner_id: created!.user!.id, name: orgName, slug, verified: false });
    if (orgError) console.error("[sign-up] organizer insert failed", orgError.message);
  }

  const supabase = await createClient();
  await supabase.auth.signOut();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) back("failed");
  redirect(next ?? homeFor(as));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
