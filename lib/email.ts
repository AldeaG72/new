import "server-only";
import { createServiceClient } from "@/lib/supabase/server";

/** Absolute site URL for links in emails. */
export const siteUrl = () =>
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** One plain, readable layout for every notification: title, a few lines, one button. */
export function emailHtml({ title, lines, cta }: { title: string; lines: string[]; cta?: { label: string; href: string } }) {
  return `<!doctype html><html lang="ro"><body style="margin:0;background:#0a0a0b;font-family:Inter,Arial,sans-serif;color:#f5f5f4">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
  <p style="margin:0 0 24px;font-weight:800;font-size:20px;color:#a6e51f">biletzel</p>
  <div style="background:#ece6d8;color:#17150f;border-radius:20px;padding:28px">
    <h1 style="margin:0 0 12px;font-size:26px;line-height:1.1">${esc(title)}</h1>
    ${lines.map((l) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.5">${esc(l)}</p>`).join("")}
    ${cta ? `<p style="margin:20px 0 0"><a href="${esc(cta.href)}" style="display:inline-block;background:#17150f;color:#ece6d8;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px">${esc(cta.label)}</a></p>` : ""}
  </div>
  <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa">Prototip biletzel. Date de test, plăți doar în modul de test Stripe.</p>
</div></body></html>`;
}

/**
 * Records the email in the outbox, then sends it through Resend when RESEND_API_KEY is set.
 * Never throws: a notification must not break a purchase, a gift or a resale.
 */
export async function sendEmail({ to, subject, html, kind }: { to: string | null | undefined; subject: string; html: string; kind: string }) {
  if (!to) return;
  const admin = createServiceClient();
  const { data: row } = await admin.from("email_outbox").insert({ to_email: to, subject, html, kind }).select("id").single();
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (row) await admin.from("email_outbox").update({ status: "skipped", error: "RESEND_API_KEY not set" }).eq("id", row.id);
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "biletzel <onboarding@resend.dev>", to: [to], subject, html }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (row) {
      await admin
        .from("email_outbox")
        .update(res.ok ? { status: "sent", provider_id: data.id ?? null, sent_at: new Date().toISOString() } : { status: "failed", error: data.message ?? `HTTP ${res.status}` })
        .eq("id", row.id);
    }
  } catch (e) {
    if (row) await admin.from("email_outbox").update({ status: "failed", error: (e as Error).message }).eq("id", row.id);
  }
}

/** The login email of an account (service role). */
export async function emailOf(userId: string) {
  const { data } = await createServiceClient().auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}
