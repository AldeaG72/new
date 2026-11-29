import "server-only";
import { currentWave, remaining } from "@/lib/engine/waves";
import { effectiveOnsale } from "@/lib/events";
import { liveTicketTypes } from "@/lib/launch";
import { redis } from "@/lib/redis";
import { createClient, type Viewer } from "@/lib/supabase/server";

export type DashboardType = { id: string; name: string; wave: number | null; price_cents: number; quantity_total: number; quantity_sold: number; sort_order: number };

export type Recommendation =
  | { kind: "open_next_wave"; wave: number; soldPct: number }
  | { kind: "send_reminder"; dropPct: number; followers: number }
  | { kind: "add_date"; waitlist: number }
  | { kind: "simulate"; hours: number };

/** Everything the organizer dashboard (D2) needs, read as the organizer through RLS. */
export async function loadDashboard(eventId: string, viewer: Viewer) {
  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("id, title, slug, status, starts_at, onsale_at, is_demo_launch, currency, page_views, max_per_order, queue_rate_per_min, presale_followers, organizer_id, venues(name, city, capacity), ticket_types(id, name, wave, price_cents, quantity_total, quantity_sold, sort_order)")
    .eq("id", eventId)
    .single();
  if (!event) return null;
  const { data: org } = await supabase.from("organizers").select("id").eq("id", event.organizer_id).eq("owner_id", viewer.id).maybeSingle();
  if (!org) return null; // not theirs (RLS already hides other organizers' drafts)

  const venue = event.venues as unknown as { name: string; city: string; capacity: number } | null;
  let types = (event.ticket_types as DashboardType[]).sort((a, b) => a.sort_order - b.sort_order);
  // Live stock from Redis when the event is selling (spec rule 1).
  if (["on_sale", "published"].includes(event.status)) {
    try {
      const live = await liveTicketTypes({ id: event.id, ticket_types: types.map((t) => ({ ...t, description: null, currency: event.currency, bundle_size: 1 })) });
      types = types.map((t) => ({ ...t, quantity_sold: live.find((l) => l.id === t.id)?.quantity_sold ?? t.quantity_sold }));
    } catch {
      /* Redis unavailable: fall back to Postgres numbers */
    }
  }

  const [{ data: orders }, { count: waitlist }, { count: followers }, pvLive] = await Promise.all([
    supabase.from("orders").select("id, paid_at, total_cents, user_id, order_items(ticket_type_id, quantity)").eq("event_id", eventId).eq("status", "paid").order("paid_at"),
    supabase.from("waitlist_entries").select("id", { count: "exact", head: true }).eq("event_id", eventId).in("status", ["waiting", "offered"]),
    supabase.from("follows").select("user_id", { count: "exact", head: true }).eq("target_type", "organizer").eq("target_id", event.organizer_id),
    redis ? redis.get<number>(`pv:${eventId}`) : Promise.resolve(0),
  ]);

  // Sales per day, split by ticket type (chart) + KPIs.
  const byDay = new Map<string, Record<string, number>>();
  let revenue = 0;
  const buyers = new Set<string>();
  const now = Date.now();
  let last24 = 0, thisWeek = 0, lastWeek = 0;
  for (const o of orders ?? []) {
    revenue += o.total_cents;
    buyers.add(o.user_id);
    const day = (o.paid_at ?? "").slice(0, 10);
    const row = byDay.get(day) ?? {};
    for (const it of (o.order_items as { ticket_type_id: string | null; quantity: number }[]) ?? []) {
      if (!it.ticket_type_id) continue;
      row[it.ticket_type_id] = (row[it.ticket_type_id] ?? 0) + it.quantity;
      const age = now - Date.parse(o.paid_at!);
      if (age < 86_400_000) last24 += it.quantity;
      if (age < 7 * 86_400_000) thisWeek += it.quantity;
      else if (age < 14 * 86_400_000) lastWeek += it.quantity;
    }
    byDay.set(day, row);
  }
  const series = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, row]) => ({ day, ...row }));

  const total = types.reduce((s, t) => s + t.quantity_total, 0);
  const sold = types.reduce((s, t) => s + t.quantity_sold, 0);
  const views = (event.page_views ?? 0) + Number(pvLive ?? 0);

  // D2 recommendations — explainable rules, not AI.
  const recs: Recommendation[] = [];
  const cw = currentWave(types);
  const cur = types.find((t) => t.wave === cw);
  if (cur && event.onsale_at) {
    const soldPct = cur.quantity_sold / cur.quantity_total;
    const elapsed = (now - Date.parse(event.onsale_at)) / (Date.parse(event.starts_at) - Date.parse(event.onsale_at));
    const hasNext = types.some((t) => t.wave !== null && cw !== null && t.wave > cw);
    if (soldPct > 0.8 && elapsed < 0.5 && hasNext) recs.push({ kind: "open_next_wave", wave: cw!, soldPct: Math.round(soldPct * 100) });
  }
  if (lastWeek > 0 && thisWeek < lastWeek * 0.6) recs.push({ kind: "send_reminder", dropPct: Math.round((1 - thisWeek / lastWeek) * 100), followers: followers ?? 0 });
  if ((waitlist ?? 0) > total * 0.05) recs.push({ kind: "add_date", waitlist: waitlist ?? 0 });
  const onsale = effectiveOnsale(event);
  const hoursToLaunch = onsale ? (Date.parse(onsale) - now) / 3_600_000 : -1;
  if (hoursToLaunch > 0 && hoursToLaunch < 24) recs.push({ kind: "simulate", hours: Math.ceil(hoursToLaunch) });

  return {
    event,
    venue,
    types,
    states: Object.fromEntries(types.map((t) => [t.id, remaining(t) === 0 ? "sold_out" : t.wave === null || t.wave === cw ? "active" : "locked"])) as Record<string, string>,
    currentWave: cw,
    series,
    kpis: {
      revenue,
      sold,
      total,
      pct: total ? sold / total : 0,
      perHour: Math.round((last24 / 24) * 10) / 10,
      views,
      conversion: views ? buyers.size / views : 0,
      thisWeek,
      lastWeek,
      waitlist: waitlist ?? 0,
      followers: followers ?? 0,
    },
    recs,
  };
}
