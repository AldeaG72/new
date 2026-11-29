import "server-only";
import { randomBytes } from "node:crypto";
import { emailHtml, emailOf, sendEmail, siteUrl } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase/server";

// Not a server action: the sender is passed in, so only trusted server code may call this.

export type TicketActionState = { ok: boolean; error?: string; link?: string; delivered?: boolean } | null;

const KNOWN = ["not_owner", "not_valid", "event_over", "locked", "price_too_low", "price_over_cap", "no_recipient", "self_gift", "not_cancellable"];
export const reason = (message?: string) => KNOWN.find((k) => message?.includes(k)) ?? "failed";

/** Shared by the wallet form and by gifts bought at checkout. */
export async function deliverGift({ fromId, fromName, ticketId, email, phone, message }: { fromId: string; fromName: string; ticketId: string; email?: string; phone?: string; message?: string }): Promise<TicketActionState> {
  const admin = createServiceClient();
  const token = randomBytes(18).toString("base64url");
  const { data, error } = await admin.rpc("gift_ticket", {
    p_from: fromId,
    p_ticket: ticketId,
    p_email: email || null,
    p_phone: phone || null,
    p_message: message || null,
    p_token: token,
  });
  if (error) return { ok: false, error: reason(error.message) };
  const res = data as { status: "delivered" | "pending"; to_user?: string };
  const { data: info } = await admin.from("tickets").select("ticket_types(name, events(title, slug))").eq("id", ticketId).single();
  const ev = (info as unknown as { ticket_types: { name: string; events: { title: string; slug: string } } } | null)?.ticket_types;
  const link = `${siteUrl()}/gift/${token}`;
  const note = message ? [`Mesajul lui ${fromName}: „${message}”`] : [];

  if (res.status === "delivered" && res.to_user) {
    await sendEmail({
      to: await emailOf(res.to_user),
      kind: "gift_received",
      subject: `${fromName} ți-a trimis un bilet: ${ev?.events.title ?? ""}`,
      html: emailHtml({ title: "Ai primit un bilet", lines: [`${fromName} ți-a trimis un bilet ${ev?.name ?? ""} la ${ev?.events.title ?? ""}.`, ...note, "Îl găsești în contul tău, la Biletele mele."], cta: { label: "Vezi biletul", href: `${siteUrl()}/tickets` } }),
    });
    return { ok: true, delivered: true };
  }
  await sendEmail({
    to: email || null,
    kind: "gift_invite",
    subject: `${fromName} ți-a trimis un bilet: ${ev?.events.title ?? ""}`,
    html: emailHtml({ title: "Ai primit un bilet cadou", lines: [`${fromName} ți-a trimis un bilet ${ev?.name ?? ""} la ${ev?.events.title ?? ""}.`, ...note, "Creează-ți un cont gratuit (sau intră în cel pe care îl ai) și biletul apare la Biletele mele."], cta: { label: "Primește biletul", href: link } }),
  });
  return { ok: true, delivered: false, link };
}

