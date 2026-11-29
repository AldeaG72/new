"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { deliverGift } from "@/lib/gifts";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

import { reason, type TicketActionState } from "@/lib/gifts";

export type { TicketActionState };

function refresh() {
  revalidatePath("/tickets");
  revalidateTag("events");
}

/** Puts one of the viewer's tickets on the market (price in major units, max 90% of what was paid). */
export async function listTicket(_prev: TicketActionState, formData: FormData): Promise<TicketActionState> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "sign_in" };
  const price = Math.round(Number(String(formData.get("price") ?? "").replace(",", ".")) * 100);
  if (!Number.isFinite(price)) return { ok: false, error: "price_too_low" };
  const { error } = await createServiceClient().rpc("create_listing", { p_user: viewer.id, p_ticket: String(formData.get("ticketId")), p_price: price });
  if (error) return { ok: false, error: reason(error.message) };
  refresh();
  return { ok: true };
}

export async function cancelListing(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  await createServiceClient().rpc("cancel_listing", { p_user: viewer.id, p_listing: String(formData.get("listingId")) });
  refresh();
}

/**
 * Gives a ticket away. An existing account (by email or phone) gets it at once; anyone else
 * gets a claim link (by email when we have the address, otherwise the giver shares the link).
 */
export async function giftTicket(_prev: TicketActionState, formData: FormData): Promise<TicketActionState> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, error: "sign_in" };
  const email = String(formData.get("email") ?? "").trim().slice(0, 200);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 30);
  const message = String(formData.get("message") ?? "").trim().slice(0, 280);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "bad_email" };
  const result = await deliverGift({ fromId: viewer.id, fromName: viewer.displayName, ticketId: String(formData.get("ticketId")), email, phone, message });
  if (!result?.ok) return result;
  refresh();
  return result;
}

export async function cancelGift(formData: FormData) {
  const viewer = await getViewer();
  if (!viewer) return;
  await createServiceClient().rpc("cancel_gift", { p_user: viewer.id, p_gift: String(formData.get("giftId")) });
  refresh();
}
