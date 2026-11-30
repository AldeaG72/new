"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { alertArtistFollowers } from "@/lib/artist-alerts";
import { emailHtml, emailOf, sendEmail, siteUrl } from "@/lib/email";
import { CITY_COORDS, ownEventFor, requireOrganizer } from "@/lib/organizer-tools";
import { redis } from "@/lib/redis";
import { keys } from "@/lib/redis/store";
import { stripe, stripeConfigured } from "@/lib/stripe";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

// ───────── Events ─────────

/** Edit the details fans see. Prices and stock stay with the wave tools on the dashboard. */
export async function updateEvent(formData: FormData) {
  const eventId = str(formData, "eventId", 40);
  const { org, db } = await requireOrganizer(`/organizer/events/${eventId}/edit`);
  const ev = await ownEventFor(org.id, eventId);
  if (!ev || ev.status === "canceled") return;
  const startsLocal = str(formData, "startsAt", 20);
  const starts = startsLocal ? new Date(startsLocal) : null;
  const venueId = str(formData, "venueId", 40);
  // Only shared venues or this organizer's own.
  const { data: venue } = await db.from("venues").select("id, organizer_id").eq("id", venueId).maybeSingle();
  const venueOk = venue && (!venue.organizer_id || venue.organizer_id === org.id);
  await db
    .from("events")
    .update({
      title: str(formData, "title", 120) || ev.title,
      description: str(formData, "description", 2000) || ev.description,
      description_ro: str(formData, "descriptionRo", 2000) || null,
      starts_at: starts && !Number.isNaN(starts.getTime()) ? starts.toISOString() : ev.starts_at,
      venue_id: venueOk ? venueId : ev.venue_id,
    })
    .eq("id", eventId);

  // Line-up: keep the order picked; artists new to the event trigger an alert to their followers.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const wanted = [...new Set(formData.getAll("artists").map(String).filter((x) => UUID.test(x)))].slice(0, 30);
  const { data: before } = await db.from("event_artists").select("artist_id").eq("event_id", eventId);
  const had = new Set((before ?? []).map((r) => r.artist_id as string));
  const { data: known } = wanted.length ? await db.from("artists").select("id").in("id", wanted) : { data: [] as { id: string }[] };
  const valid = wanted.filter((id) => (known ?? []).some((k) => k.id === id));
  const removed = [...had].filter((id) => !valid.includes(id));
  if (removed.length) await db.from("event_artists").delete().eq("event_id", eventId).in("artist_id", removed);
  if (valid.length) await db.from("event_artists").upsert(valid.map((artist_id, i) => ({ event_id: eventId, artist_id, billing_order: i })), { onConflict: "event_id,artist_id" });
  const added = valid.filter((id) => !had.has(id));
  const told = await alertArtistFollowers({ id: ev.id, slug: ev.slug, title: str(formData, "title", 120) || ev.title, status: ev.status }, added);

  revalidateTag("events");
  redirect(`/organizer/events/${eventId}?saved=1${told ? `&told=${told}` : ""}`);
}

/**
 * Cancel: the event leaves the site, every paid order is refunded (Stripe test mode), market
 * sales of it are refunded too, and every ticket holder gets an email.
 */
export async function cancelEvent(formData: FormData) {
  const eventId = str(formData, "eventId", 40);
  const { org, db } = await requireOrganizer(`/organizer/events/${eventId}/edit`);
  if (formData.get("confirm") !== "on") redirect(`/organizer/events/${eventId}/edit?error=confirm`);
  const ev = await ownEventFor(org.id, eventId);
  if (!ev || ev.status === "canceled") return;

  const { data: holders } = await db.from("tickets").select("owner_id, ticket_types!inner(event_id)").eq("ticket_types.event_id", eventId).in("status", ["valid"]);
  await db.from("events").update({ status: "canceled" }).eq("id", eventId);

  const { data: orders } = await db.from("orders").select("id").eq("event_id", eventId).eq("status", "paid");
  for (const o of orders ?? []) {
    const { data } = await db.rpc("refund_order", { p_order_id: o.id });
    const r = data as { payment_intent: string | null; lines: { ticket_type_id: string; qty: number }[] } | null;
    if (r?.payment_intent && stripeConfigured()) {
      await stripe().refunds.create({ payment_intent: r.payment_intent, reason: "requested_by_customer" }, { idempotencyKey: `cancel-refund:${o.id}` }).catch(() => null);
    }
    if (redis && r) for (const l of r.lines) await redis.del(keys.stock(eventId, l.ticket_type_id)).catch(() => null);
  }
  const { data: sales } = await db.from("resale_listings").select("id, status, stripe_payment_intent_id").eq("event_id", eventId);
  for (const l of sales ?? []) {
    if (l.status === "sold" && l.stripe_payment_intent_id && stripeConfigured()) {
      await stripe().refunds.create({ payment_intent: l.stripe_payment_intent_id, reason: "requested_by_customer" }, { idempotencyKey: `cancel-resale-refund:${l.id}` }).catch(() => null);
    }
  }
  await db.from("resale_listings").update({ status: "cancelled" }).eq("event_id", eventId).in("status", ["active", "reserved"]);

  const people = [...new Set((holders ?? []).map((h) => h.owner_id))];
  for (const id of people) {
    await sendEmail({
      to: await emailOf(id),
      kind: "event_canceled",
      subject: `Eveniment anulat: ${ev.title}`,
      html: emailHtml({ title: "Evenimentul a fost anulat", lines: [`${org.name} a anulat „${ev.title}”.`, "Banii pentru bilete se întorc automat pe card (în prototip, rambursarea e în modul de test Stripe)."] }),
    });
  }
  revalidateTag("events");
  redirect(`/organizer?canceled=${encodeURIComponent(ev.title)}`);
}

// ───────── Venues ─────────

export async function createVenue(formData: FormData) {
  const { org, db } = await requireOrganizer("/organizer/venues");
  const city = str(formData, "city", 60);
  const where = CITY_COORDS[city];
  const name = str(formData, "name", 100);
  const capacity = Math.round(Number(formData.get("capacity")));
  if (!where || name.length < 2 || !(capacity > 0)) redirect("/organizer/venues?error=missing");
  await db.from("venues").insert({ name, city, country: where.country, lat: where.lat, lng: where.lng, address: str(formData, "address", 200) || null, capacity, organizer_id: org.id });
  revalidatePath("/organizer/venues");
}

// ───────── Promo codes ─────────

export async function createOrgPromo(formData: FormData) {
  const { org, db } = await requireOrganizer("/organizer/promo");
  const code = str(formData, "code", 20).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const kind = formData.get("kind") === "fixed" ? "fixed" : "percent";
  const raw = Number(String(formData.get("value") ?? "").replace(",", "."));
  const eventId = str(formData, "eventId", 40);
  if (code.length < 3 || !(raw > 0)) redirect("/organizer/promo?error=missing");
  if (eventId && !(await ownEventFor(org.id, eventId))) redirect("/organizer/promo?error=missing");
  const { error } = await db.from("promo_codes").insert({
    code,
    kind,
    value: kind === "percent" ? Math.min(100, Math.round(raw)) : Math.round(raw * 100),
    event_id: eventId || null,
    organizer_id: org.id,
    max_uses: Number(formData.get("maxUses")) || null,
    ends_at: formData.get("endsAt") ? new Date(String(formData.get("endsAt"))).toISOString() : null,
  });
  if (error) redirect("/organizer/promo?error=taken");
  revalidatePath("/organizer/promo");
}

export async function toggleOrgPromo(formData: FormData) {
  const { org, db } = await requireOrganizer("/organizer/promo");
  await db.from("promo_codes").update({ active: formData.get("active") === "true" }).eq("id", str(formData, "id", 40)).eq("organizer_id", org.id);
  revalidatePath("/organizer/promo");
}

// ───────── Gate staff ─────────

/** A scanner-only account for the door team. The organizer passes the password on in person. */
export async function createStaff(formData: FormData) {
  const { org, db } = await requireOrganizer("/organizer/staff");
  const name = str(formData, "name", 60);
  const email = str(formData, "email", 200).toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) redirect("/organizer/staff?error=missing");
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name }, app_metadata: { role: "staff" } });
  if (error || !data.user) redirect(`/organizer/staff?error=${/already|registered|exists/i.test(error?.message ?? "") ? "taken" : "failed"}`);
  await db.from("profiles").update({ role: "staff" }).eq("id", data.user.id);
  await db.from("organizer_staff").insert({ organizer_id: org.id, user_id: data.user.id });
  await sendEmail({
    to: email,
    kind: "staff_invite",
    subject: `Cont de scanare la intrare: ${org.name}`,
    html: emailHtml({ title: "Ai un cont de personal la intrare", lines: [`${org.name} ți-a creat un cont pentru scanarea biletelor.`, "Parola ți-o dă organizatorul. După conectare ajungi direct în scanner."], cta: { label: "Intră în cont", href: `${siteUrl()}/login?next=/scan` } }),
  });
  revalidatePath("/organizer/staff");
}

export async function removeStaff(formData: FormData) {
  const { org, db } = await requireOrganizer("/organizer/staff");
  const userId = str(formData, "userId", 40);
  const { data: row } = await db.from("organizer_staff").select("id").eq("organizer_id", org.id).eq("user_id", userId).maybeSingle();
  if (!row) return;
  await db.auth.admin.deleteUser(userId);
  revalidatePath("/organizer/staff");
}

// ───────── Artists ─────────

export async function requestArtist(formData: FormData) {
  const { viewer, org, db } = await requireOrganizer("/organizer");
  const name = str(formData, "name", 80);
  if (name.length < 2) return;
  await db.from("artist_requests").insert({ organizer_id: org.id, requested_by: viewer.id, name, note: str(formData, "note", 300) || null });
  revalidatePath("/organizer");
}
