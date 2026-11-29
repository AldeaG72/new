"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/server";
import { connect, purgeLaunchState, resetDemo } from "@/lib/db/ops.mjs";
import { redis } from "@/lib/redis";
import { keys } from "@/lib/redis/store";
import { stripe, stripeConfigured } from "@/lib/stripe";
import { offerForEvent } from "@/lib/waitlist";

const back = (path: string) => revalidatePath(path);

// ───────── Sales ─────────

/** Credit note: refund in Stripe (test), void the tickets, put the stock back (waitlist first). */
export async function refundOrder(formData: FormData) {
  const { db } = await requireAdmin();
  const orderId = String(formData.get("orderId"));
  const { data, error } = await db.rpc("refund_order", { p_order_id: orderId });
  if (error) throw new Error(error.message);
  const r = data as { event_id: string; payment_intent: string | null; lines: { ticket_type_id: string; qty: number }[] };
  if (r.payment_intent && stripeConfigured()) {
    await stripe().refunds.create({ payment_intent: r.payment_intent, reason: "requested_by_customer" }, { idempotencyKey: `admin-refund:${orderId}` }).catch(() => null);
  }
  if (redis) for (const l of r.lines) await redis.incrby(keys.stock(r.event_id, l.ticket_type_id), l.qty);
  await offerForEvent(r.event_id);
  revalidateTag("events");
  back("/admin/sales/orders");
}

// ───────── Tickets ─────────

export async function voidTicket(formData: FormData) {
  const { db } = await requireAdmin();
  await db.from("tickets").update({ status: "void" }).eq("id", String(formData.get("ticketId"))).in("status", ["valid", "used"]);
  back("/admin/tickets");
}

export async function setDefaultTemplate(formData: FormData) {
  const { db } = await requireAdmin();
  const id = String(formData.get("templateId"));
  await db.from("ticket_templates").update({ is_default: false }).neq("id", id);
  await db.from("ticket_templates").update({ is_default: true }).eq("id", id);
  back("/admin/tickets/templates");
}

// ───────── Catalog ─────────

/** Turns a fan account into an organizer: role, app metadata and an organizer profile to own events. */
export async function makeOrganizer(formData: FormData) {
  const { db } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const { data: profile } = await db.from("profiles").select("id, display_name, role").eq("id", id).single();
  if (!profile || profile.role !== "fan") return;
  await db.auth.admin.updateUserById(id, { app_metadata: { role: "organizer" } });
  await db.from("profiles").update({ role: "organizer" }).eq("id", id);
  const { data: existing } = await db.from("organizers").select("id").eq("owner_id", id).maybeSingle();
  if (!existing) {
    const base = profile.display_name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "organizator";
    await db.from("organizers").insert({ owner_id: id, name: profile.display_name, slug: `${base}-${id.slice(0, 6)}`, verified: false });
  }
  back("/admin/customers");
}

export async function setEventStatus(formData: FormData) {
  const { db } = await requireAdmin();
  const status = String(formData.get("status"));
  if (!["draft", "published", "on_sale", "sold_out", "ended"].includes(status)) return;
  await db.from("events").update({ status }).eq("id", String(formData.get("eventId")));
  revalidateTag("events");
  back("/admin/catalog");
}

// ───────── Points of sale ─────────

export async function createPos(formData: FormData) {
  const { db } = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  if (!name || !city) return;
  const { data: pos } = await db
    .from("points_of_sale")
    .insert({ name, city, kind: String(formData.get("kind") ?? "box_office"), address: String(formData.get("address") ?? "") || null })
    .select("id")
    .single();
  const cashier = String(formData.get("cashier") ?? "").trim();
  if (pos && cashier) await db.from("cashiers").insert({ pos_id: pos.id, name: cashier });
  back("/admin/pos");
}

export async function allocateStock(formData: FormData) {
  const { db } = await requireAdmin();
  const cashierId = String(formData.get("cashierId"));
  const ticketTypeId = String(formData.get("ticketTypeId"));
  const qty = Math.max(1, Math.min(1000, Number(formData.get("qty")) || 0));
  const { data: existing } = await db.from("cashier_stock").select("id, allocated").eq("cashier_id", cashierId).eq("ticket_type_id", ticketTypeId).maybeSingle();
  if (existing) await db.from("cashier_stock").update({ allocated: existing.allocated + qty }).eq("id", existing.id);
  else await db.from("cashier_stock").insert({ cashier_id: cashierId, ticket_type_id: ticketTypeId, allocated: qty });
  back("/admin/pos/stock");
}

// ───────── Accreditations ─────────

export async function createAccreditationGroup(formData: FormData) {
  const { db } = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  await db.from("accreditation_groups").insert({
    event_id: String(formData.get("eventId")),
    name,
    color: String(formData.get("color") ?? "#a6e51f"),
    zones: String(formData.get("zones") ?? "").split(",").map((z) => z.trim()).filter(Boolean),
    quota: Math.max(1, Number(formData.get("quota")) || 50),
  });
  back("/admin/accreditations/groups");
}

export async function setAccreditationStatus(formData: FormData) {
  const { db } = await requireAdmin();
  await db.from("accreditations").update({ status: String(formData.get("status")) === "revoked" ? "revoked" : "active" }).eq("id", String(formData.get("id")));
  back("/admin/accreditations");
}

/** CSV import: name,company,email per line. Valid rows become accreditations; errors are kept. */
export async function importAccreditations(formData: FormData) {
  const { db, viewer } = await requireAdmin();
  const groupId = String(formData.get("groupId"));
  const { data: group } = await db.from("accreditation_groups").select("id, event_id, quota").eq("id", groupId).single();
  if (!group) return;
  const fileName = String(formData.get("fileName") || "import.csv");
  const lines = String(formData.get("csv") ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = lines[0]?.toLowerCase().startsWith("name") ? lines.slice(1) : lines;
  const { count: existing } = await db.from("accreditations").select("id", { count: "exact", head: true }).eq("group_id", groupId).eq("status", "active");
  const seen = new Set<string>();
  const good: { full_name: string; company: string | null; email: string | null }[] = [];
  const errors: { row: number; error: string }[] = [];
  rows.forEach((line, i) => {
    const [name, company, email] = line.split(/[;,]/).map((x) => x?.trim() ?? "");
    if (!name || name.length < 3) return errors.push({ row: i + 1, error: "missing name" });
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return errors.push({ row: i + 1, error: "invalid email" });
    if (seen.has(name.toLowerCase())) return errors.push({ row: i + 1, error: "duplicate person" });
    if ((existing ?? 0) + good.length >= group.quota) return errors.push({ row: i + 1, error: "group quota reached" });
    seen.add(name.toLowerCase());
    good.push({ full_name: name, company: company || null, email: email || null });
  });
  const { data: imp } = await db
    .from("accreditation_imports")
    .insert({ event_id: group.event_id, group_id: groupId, file_name: fileName, rows_total: rows.length, rows_ok: good.length, rows_failed: errors.length, errors, created_by: viewer.id })
    .select("id")
    .single();
  if (good.length && imp) {
    await db.from("accreditations").insert(
      good.map((g) => ({ ...g, event_id: group.event_id, group_id: groupId, import_id: imp.id, code: `ACR-${randomBytes(4).toString("hex").toUpperCase()}` })),
    );
  }
  redirect("/admin/accreditations/imports");
}

// ───────── Marketing ─────────

export async function createPromo(formData: FormData) {
  const { db } = await requireAdmin();
  const code = String(formData.get("code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const kind = String(formData.get("kind")) === "fixed" ? "fixed" : "percent";
  const raw = Number(formData.get("value")) || 0;
  if (code.length < 3 || raw <= 0) return;
  const eventId = String(formData.get("eventId") ?? "");
  await db.from("promo_codes").insert({
    code,
    kind,
    value: kind === "percent" ? Math.min(100, Math.round(raw)) : Math.round(raw * 100),
    event_id: eventId || null,
    max_uses: Number(formData.get("maxUses")) || null,
    ends_at: formData.get("endsAt") ? new Date(String(formData.get("endsAt"))).toISOString() : null,
  });
  back("/admin/marketing");
}

export async function togglePromo(formData: FormData) {
  const { db } = await requireAdmin();
  await db.from("promo_codes").update({ active: String(formData.get("active")) === "true" }).eq("id", String(formData.get("id")));
  back("/admin/marketing");
}

// ───────── System ─────────

export async function refreshEventsCache() {
  await requireAdmin();
  revalidateTag("events");
  back("/admin/system");
}

export async function purgeRedisState() {
  await requireAdmin();
  await purgeLaunchState();
  revalidateTag("events");
  back("/admin/system");
}

export async function resetDemoData() {
  await requireAdmin();
  const sql = connect();
  try {
    await resetDemo(sql);
  } finally {
    await sql.end({ timeout: 2 });
  }
  await purgeLaunchState();
  revalidateTag("events");
  redirect("/admin/login"); // the admin account itself was recreated
}

// ───────── Artists (created by the platform, on organizers' request) ─────────

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const GENRES = ["techno", "rock", "hip-hop", "indie", "jazz", "pop"];

export async function createArtist(formData: FormData) {
  const { db } = await requireAdmin();
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  if (name.length < 2) return;
  const genres = formData.getAll("genres").map(String).filter((g) => GENRES.includes(g));
  const base = slugify(name) || "artist";
  const { data: clash } = await db.from("artists").select("id").eq("slug", base).maybeSingle();
  const { data: created } = await db
    .from("artists")
    .insert({ name, genres, slug: clash ? `${base}-${Date.now().toString(36)}` : base, real_person: formData.get("real") === "on" })
    .select("id")
    .single();
  const requestId = String(formData.get("requestId") ?? "");
  if (requestId && created) await db.from("artist_requests").update({ status: "created", artist_id: created.id }).eq("id", requestId);
  back("/admin/catalog/artists");
}

export async function rejectArtistRequest(formData: FormData) {
  const { db } = await requireAdmin();
  await db.from("artist_requests").update({ status: "rejected" }).eq("id", String(formData.get("requestId")));
  back("/admin/catalog/artists");
}
